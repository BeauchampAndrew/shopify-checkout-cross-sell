# Reporting

`take_rate.py` computes the cross-sell report from the attribution stamps.
Zero dependencies (Python 3.9+, stdlib only).

```bash
# Straight from the Admin API (custom app token with read_orders)
SHOPIFY_ACCESS_TOKEN=shpat_... ./take_rate.py --shop your-store.myshopify.com --since 2026-08-01

# From any order-webhook mirror (NDJSON, one Shopify order payload per line)
./take_rate.py --input orders.ndjson --since 2026-08-01

# Match your config.js STAMP_PREFIX if you changed it
./take_rate.py --shop ... --prefix _xsell

# Machine-readable output (per-line detail included)
./take_rate.py --shop ... --json week.json
```

What it reports:

- **Take rate**: share of orders containing a stamped line. Denominator is
  web-checkout orders only by default (`--all-sources` to disable) — if part
  of your volume is Amazon or POS, those orders never saw your checkout.
- **Cross-sell line revenue** for the window.
- **Switched to subscription**: stamped orders where the added line was
  switched to a subscription before paying (the compounding number).
- **Breakdowns**: by surface (`checkout` vs `cart`), by anchor product, by
  slot (is your curation order right?), by size behavior (did preselection
  hold?), plus sub-switches by surface and a daily table.

The no-Orders-permission trick: Klaviyo's Shopify integration mirrors the full
order webhook including `line_items[].properties`. Export Placed Order events
as NDJSON and feed them to `--input`. Any other webhook sink works the same.
