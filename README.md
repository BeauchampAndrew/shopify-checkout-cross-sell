# shopify-checkout-cross-sell

A self-owned replacement for checkout upsell apps on Shopify Plus: cross-sell
offers and one-tap switch-to-subscription, built as native checkout UI
extension blocks, with attribution stamped on every order so you can measure
take rate, per-slot performance, and subscription conversion without a vendor
dashboard.

Built by [BS&Co](https://bsandco.us) for a store whose subscriptions don't run
through Shopify at all (no selling plans, external recurring billing), which
is exactly the setup app vendors can't support. The write-ups:

- [We Replaced Rebuy With Native Shopify Checkout Blocks (and Better Reporting)](https://bsandco.us/blog-post/rebuy-alternative-shopify-checkout-cross-sell)
- [One-Tap Subscription Switching on Shopify Checkout (No Selling Plans)](https://bsandco.us/blog-post/switch-to-subscription-shopify-checkout)

MIT licensed. Not affiliated with Shopify or Rebuy.

## What's in here

```
extension/        Checkout UI extension (Preact + Polaris web components)
  src/config.js       <- the ONLY file you should need to edit
  src/crossSell.js    offer selection + building (pure, tested)
  src/subscription.js switch-offer logic + attribution helpers (pure, tested)
  src/CrossSell.jsx   merchant-placeable cross-sell block
  src/SubSwitch.jsx   per-line switch-to-subscription card
  test/               node --test suite for the pure logic
theme-reference/  The same offers in a theme cart drawer (reference impl + the
                  hard-won lessons: jQuery instance roulette, property
                  preservation, MutationObserver re-rendering)
reporting/        take_rate.py: the report, from the Admin API or any order
                  mirror (works without the Orders permission)
```

## How it works

**Cross-sell block** (`purchase.checkout.block.render`, placeable anywhere in
the Checkout Editor): a hand-curated offer table maps each core product in the
cart to up to three offers, in priority order. Product "families" (trial kits,
promo SKUs) anchor their core product and are never offered back to someone
who has one. Sized products preselect the size already in the cart. Offers add
the one-time variant on purpose; the switch card is the subscription on-ramp.

**Switch card** (`purchase.checkout.cart-line-item.render-after`): under each
one-time line, "Switch to Subscription & Save $X on every order". It finds the
subscription variant with the same non-frequency options via the Storefront
API, computes savings from live prices, and swaps the variant in place with
one `updateCartLine` call. Works with selling-plan-less catalogs where
"subscription" is just a variant naming convention or SKU suffix. Renders
nothing when the checkout forbids line updates.

**Attribution**: every add and switch writes hidden line-item properties.
Underscore-prefixed properties never show to customers but land on the order
and stay queryable forever:

| property | meaning |
|---|---|
| `_xsell` | surface that sold it: `checkout` or `cart` |
| `_xsell_anchor` | which cart product earned the offer |
| `_xsell_slot` | position 1-3 in the offer list |
| `_xsell_size` | `preselected` / `changed` / `direct` |
| `_xsell_sub_switch` | line was switched to subscription, and where |

The switch **preserves** existing attributes (`updateCartLine` replaces the
whole set, so a naive swap destroys your cross-sell stamps).

## Quickstart

1. `shopify app init` (or use an existing app), then
   `shopify app generate extension --template checkout_ui`
2. Copy `extension/src/` over the generated extension's `src/` and merge the
   targeting entries from `extension/shopify.extension.toml` into its toml.
3. Edit `src/config.js`: your products, families, offer rows, and how your
   catalog marks subscription variants. That's the whole integration surface.
4. `node --test extension/test/` to sanity-check your config against the logic.
5. `shopify app dev` to preview; `shopify app deploy`, then place the
   cross-sell block in the Checkout Editor (it renders nothing until placed).
   The switch card needs no placement (fixed per-line target).
6. Run `reporting/take_rate.py` weekly (see `reporting/`).

Requires Shopify Plus (in-checkout extensions are Plus-only).

## Measuring it

```
$ SHOPIFY_ACCESS_TOKEN=shpat_... reporting/take_rate.py --shop store.myshopify.com --since 2026-08-01
take rate: 9/296 = 3.04%
cross-sell line revenue: $335.0
cross-sell orders switched to subscription: 4
by_source: {'checkout': 7, 'cart': 2}
by_slot: {'1': 5, '2': 3, '3': 1}
...
```

No Orders API access? Any full mirror of the order webhook works with
`--input orders.ndjson` (we use a Klaviyo Placed Order export; Klaviyo's
Shopify integration keeps `line_items[].properties`).

Two honest caveats to keep in your reports: take rate is per-order, not
per-impression (some carts legitimately render no offers), and AOV
comparisons between cross-sold and other orders carry selection bias (bigger
carts see more offers).
