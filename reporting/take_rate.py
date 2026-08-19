#!/usr/bin/env python3
"""Cross-sell take-rate report from line-item property stamps.

Reads orders either straight from the Shopify Admin API or from a local
NDJSON file (one order JSON per line — any mirror of the order webhook works,
e.g. a Klaviyo Placed Order export, useful when your account lacks the Orders
permission). Computes take rate, revenue, and breakdowns from the attribution
stamps written by the extension/theme (see the repo README).

Usage:
  # Shopify Admin API (needs read_orders scope)
  SHOPIFY_ACCESS_TOKEN=shpat_... take_rate.py --shop your-store.myshopify.com --since 2026-08-01

  # Local NDJSON of Shopify order payloads
  take_rate.py --input orders.ndjson --since 2026-08-01

Options:
  --prefix _xsell       stamp prefix (must match the extension's config)
  --until YYYY-MM-DD    window end (default: now)
  --all-sources         include every order source (default: web checkout only)
  --json out.json       also dump computed stats + per-order detail
"""
import argparse, json, os, re, sys, urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

API_VERSION = "2024-10"


def fetch_shopify(shop, token, since, until):
    """All orders in the window via the Admin REST API (Link-header paging)."""
    fields = "id,name,created_at,source_name,total_price,line_items"
    url = (f"https://{shop}/admin/api/{API_VERSION}/orders.json"
           f"?status=any&limit=250&created_at_min={since}T00:00:00Z"
           + (f"&created_at_max={until}T00:00:00Z" if until else "")
           + f"&fields={fields}")
    orders = []
    while url:
        req = urllib.request.Request(url, headers={"X-Shopify-Access-Token": token})
        with urllib.request.urlopen(req) as resp:
            orders += json.load(resp)["orders"]
            link = resp.headers.get("Link", "")
        nxt = re.search(r'<([^>]+)>;\s*rel="next"', link)
        url = nxt.group(1) if nxt else None
    return orders


def load_ndjson(path):
    with open(path) as f:
        return [json.loads(line) for line in f if line.strip()]


def normalize(raw_orders):
    """Shopify order payloads -> the minimal shape the report needs."""
    orders = []
    for o in raw_orders:
        lines = []
        for li in o.get("line_items", []):
            props = li.get("properties") or []
            if isinstance(props, dict):
                props = [{"name": k, "value": v} for k, v in props.items()]
            pd = {p.get("name"): p.get("value") for p in props if isinstance(p, dict)}
            lines.append({
                "title": li.get("title"),
                "variant_title": li.get("variant_title") or "",
                "qty": li.get("quantity") or 1,
                "price": float(li.get("price") or 0),
                "props": pd,
            })
        orders.append({
            "name": o.get("name"),
            "dt": o.get("created_at") or o.get("dt") or "",
            "source": o.get("source_name") or o.get("source") or "",
            "value": float(o.get("total_price") or o.get("value") or 0),
            "lines": lines,
        })
    seen = {}
    for o in orders:  # webhooks can double-fire
        seen.setdefault(o["name"] or o["dt"], o)
    return sorted(seen.values(), key=lambda o: o["dt"])


def report(orders, prefix, web_only=True):
    switch_key = f"{prefix}_sub_switch"
    universe = [o for o in orders if not web_only or o["source"] == "web"]
    stamped_orders, detail = [], []
    by_source, by_anchor, by_slot, by_size = Counter(), Counter(), Counter(), Counter()
    switch_by_source = Counter()
    daily = defaultdict(lambda: [0, 0])  # date -> [orders, cross-sell orders]
    revenue = 0.0
    switched = 0

    for o in universe:
        day = o["dt"][:10]
        daily[day][0] += 1
        xsell_lines = [l for l in o["lines"] if prefix in l["props"]]
        for l in o["lines"]:
            if switch_key in l["props"]:
                switch_by_source[l["props"][switch_key]] += 1
        if not xsell_lines:
            continue
        stamped_orders.append(o)
        daily[day][1] += 1
        order_switched = False
        for l in xsell_lines:
            revenue += l["price"] * l["qty"]
            by_source[l["props"].get(prefix, "?")] += 1
            by_anchor[l["props"].get(f"{prefix}_anchor", "?")] += 1
            by_slot[l["props"].get(f"{prefix}_slot", "?")] += 1
            by_size[l["props"].get(f"{prefix}_size", "?")] += 1
            if switch_key in l["props"] or re.search(r"subscription", l["variant_title"], re.I):
                order_switched = True
            detail.append({"order": o["name"], "dt": o["dt"], "title": l["title"],
                           "variant": l["variant_title"], "price": l["price"],
                           "props": l["props"]})
        if order_switched:
            switched += 1

    n, x = len(universe), len(stamped_orders)
    return {
        "orders": n, "cross_sell_orders": x,
        "take_rate": round(100 * x / n, 2) if n else 0,
        "cross_sell_revenue": round(revenue, 2),
        "switched_to_subscription": switched,
        "by_source": dict(by_source), "by_anchor": dict(by_anchor),
        "by_slot": dict(by_slot), "by_size": dict(by_size),
        "sub_switches_by_source": dict(switch_by_source),
        "daily": {d: {"orders": v[0], "cross_sell": v[1]} for d, v in sorted(daily.items())},
        "detail": detail,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shop", help="your-store.myshopify.com (uses SHOPIFY_ACCESS_TOKEN)")
    ap.add_argument("--input", help="NDJSON file of Shopify order payloads")
    ap.add_argument("--since", help="YYYY-MM-DD (default: 7 days ago)")
    ap.add_argument("--until", help="YYYY-MM-DD (default: now)")
    ap.add_argument("--prefix", default="_xsell")
    ap.add_argument("--all-sources", action="store_true")
    ap.add_argument("--json", dest="json_out")
    args = ap.parse_args()

    since = args.since or (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%d")
    if args.input:
        raw = load_ndjson(args.input)
    elif args.shop:
        token = os.environ.get("SHOPIFY_ACCESS_TOKEN") or sys.exit("set SHOPIFY_ACCESS_TOKEN")
        raw = fetch_shopify(args.shop, token, since, args.until)
    else:
        sys.exit("pass --shop or --input (see --help)")

    orders = normalize(raw)
    orders = [o for o in orders if o["dt"][:10] >= since
              and (not args.until or o["dt"][:10] < args.until)]
    stats = report(orders, args.prefix, web_only=not args.all_sources)

    d = stats
    print(f"window: {since} -> {args.until or 'now'}"
          + ("" if args.all_sources else "  (web orders only)"))
    print(f"take rate: {d['cross_sell_orders']}/{d['orders']} = {d['take_rate']}%")
    print(f"cross-sell line revenue: ${d['cross_sell_revenue']}")
    print(f"cross-sell orders switched to subscription: {d['switched_to_subscription']}")
    for label in ("by_source", "by_anchor", "by_slot", "by_size", "sub_switches_by_source"):
        if d[label]:
            print(f"{label}: {dict(sorted(d[label].items(), key=lambda kv: -kv[1]))}")
    print("daily:")
    for day, v in d["daily"].items():
        print(f"  {day}  {v['cross_sell']:>3}/{v['orders']}")

    if args.json_out:
        with open(args.json_out, "w") as f:
            json.dump(stats, f, indent=2)
        print(f"wrote {args.json_out}")


if __name__ == "__main__":
    main()
