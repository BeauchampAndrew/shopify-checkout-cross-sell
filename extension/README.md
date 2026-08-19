# Checkout UI Extension

Two blocks, one config file. See the [root README](../README.md) for the
quickstart and the attribution property reference.

- `src/config.js` — your catalog: offer products, families, anchor rows,
  subscription-variant conventions, stamp prefix. **Edit this one.**
- `src/crossSell.js` — pure selection + offer building. No Shopify APIs, so
  `node --test test/` exercises it directly.
- `src/subscription.js` — pure switch-offer logic (matching subscription
  variant, live savings, cadence parsing) and the attribute helpers that keep
  stamps intact through `updateCartLine`.
- `src/CrossSell.jsx` — the merchant-placeable block
  (`purchase.checkout.block.render`). Queries variants via the Storefront API
  (`api_access` capability), guards on `instructions.lines.canAddCartLine`.
- `src/SubSwitch.jsx` — the per-line switch card
  (`purchase.checkout.cart-line-item.render-after`). Guards on
  `instructions.lines.canUpdateCartLine`; renders nothing when a swap isn't
  allowed or saves nothing.

Written for the Preact + Polaris web components flavor of checkout UI
extensions (API 2026-07). If you're on the legacy React flavor (2025-07 and
earlier), the pure logic files port unchanged; the JSX needs the older
component names.
