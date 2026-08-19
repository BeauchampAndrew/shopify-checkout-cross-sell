# Cart-Drawer Cross-Sell (Theme Reference)

The same offers as the checkout extension, rendered inside the theme's cart
drawer, stamping the same attribution properties with source `cart` instead of
`checkout`. This is a **reference implementation**, not a drop-in: it was
written against a jQuery theme whose drawer refreshes by re-fetching its own
section HTML (`/?section_id=...`). Your drawer will differ. The patterns below
are the part worth copying.

## What transfers to any theme

**1. Stamp attribution at add time.** `/cart/add.js` accepts `properties`;
underscore-prefixed keys are hidden from customers by convention but land on
the order:

```js
fetch('/cart/add.js', {
  method: 'POST',
  headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({
    id: variantId,
    quantity: 1,
    properties: {
      _xsell: 'cart',
      _xsell_anchor: 'widget-classic',
      _xsell_slot: '2',
      _xsell_size: 'preselected',
    },
  }),
});
```

Use the same keys as the checkout extension with a different source value, and
one reporting script covers both surfaces.

**2. Preserve properties through variant swaps.** Most themes change a line's
variant by removing the line and re-adding the new variant. That **drops all
line properties** unless you carry them over: fetch `/cart.js`, find the line
by `key`, and pass its `properties` (merged with any new stamps) into the
re-add. Without this, a cross-sold line that gets resized loses its
attribution silently. If the theme has a subscribe/upgrade control, stamp the
swap too (`_xsell_sub_switch: 'cart'`).

**3. Hide underscore properties everywhere the theme renders them.** Grep your
theme for `item.properties`. Any loop that prints them needs the standard
filter:

```liquid
{% assign first_char = p.first | slice: 0 %}
{% unless p.last == blank or first_char == '_' %} ... {% endunless %}
```

**4. Re-render with a MutationObserver, not jQuery events.** Real storefronts
load jQuery more than once (GTM tags and app embeds inject their own copies at
unpredictable times). A late copy replaces `window.$` after your handlers
bind; from then on, other scripts' ajax runs on the new instance and **jQuery
global events (`ajaxComplete`, custom `.trigger()` events) never reach
handlers bound on yours**. The failure is intermittent per page load — the
worst kind. DOM mutations are visible no matter which instance (or plain
`fetch`) touched the DOM:

```js
new MutationObserver(function () { render(); })
  .observe(document.querySelector('.js-cart-drawer-section'), {childList: true});
```

`childList` only, so painting into your own (deeper) container doesn't
re-trigger the observer. For the same reason, do your own post-add drawer
refresh with native `fetch` instead of hoping the theme's interceptors see
your request.

**5. Guard `$.when` results.** With multiple ajax promises, jQuery's `$.when`
hands each slot to the callback as a `[data, status, xhr]` array; with one, it
hands the bare data. Normalize by resolving your own single-value `Deferred`
per fetch (see `fetchProduct` in the example). Also remember jQuery swallows
exceptions inside Deferred callbacks — a thrown TypeError in your render just
silently ends the chain.

## Wiring it up

1. Add an empty container inside your drawer's markup, somewhere that survives
   the drawer's own refresh: `<div class="js-cart-cross-sell"></div>`
2. Load the script from `theme.liquid` after your cart JS:
   `<script src="{{ 'cart-cross-sell.js' | asset_url }}" defer="defer"></script>`
3. Replace the EXAMPLE config tables at the top of the script with your
   catalog (keep them in sync with the checkout extension's `config.js`).
4. Replace `YOUR-CART-DRAWER-SECTION` in `refreshDrawerSection` with your
   drawer's section handle, and the selectors with your drawer's classes.
5. Style the `cart-cross-sell-*` classes to match your theme.
