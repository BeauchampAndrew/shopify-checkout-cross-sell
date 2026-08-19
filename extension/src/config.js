// ============================================================================
// EXAMPLE CONFIG — replace every product below with your own catalog.
// This file is the only one you should need to edit to launch.
// ============================================================================

// Prefix for the attribution line-item properties. Underscore-prefixed
// properties are hidden from customers by convention but land on the order
// and stay queryable forever. The reporting script reads the same prefix.
export const STAMP_PREFIX = '_xsell';

// How your catalog marks a subscription variant. Two common conventions are
// checked out of the box: explicit wording in the variant title/options, or a
// SKU suffix. Adjust to your catalog; explicit one-time wording always wins.
export const SUBSCRIPTION_RE = /subscription/i;
export const ONE_TIME_RE = /one[\s-]*time/i;
export const SUBSCRIPTION_SKU_RE = /-AS$/i; // e.g. "WIDGET-AS" = auto-ship

// Option names that represent purchase frequency rather than a physical
// attribute. The switch-to-subscription card keeps every option EXCEPT these
// when it looks for the matching subscription variant.
export const FREQUENCY_OPTION_RE = /frequency|purchase\s*type|plan/i;

// ---------------------------------------------------------------------------
// Cross-sell offer products. key -> target.
//   productId:   numeric Shopify product ID
//   handle:      product handle (cart-drawer builds use /products/{handle}.js)
//   title:       display title on the offer card
//   choiceOption: the option the customer picks in step 2 (omit = one-tap add)
//   pinned:      options locked to one value (e.g. a specific Color)
//   sizeAlias:   cart size (s/m/l/xl/xxl/xxxl) -> this product's option prefix
//   defaultChoice: option-value prefix to preselect when no size match
// ---------------------------------------------------------------------------
export const TARGETS = {
  'widget-classic': {
    productId: 1111111111111,
    handle: 'widget-classic',
    title: 'Widget Classic',
    choiceOption: 'Size',
  },
  'widget-pro': {
    productId: 2222222222222,
    handle: 'widget-pro',
    title: 'Widget Pro',
    choiceOption: 'Size',
    sizeAlias: {s: 'Small/Medium', m: 'Small/Medium', l: 'Large', xl: 'Extra Large', xxl: 'Extra Large'},
  },
  'widget-refills': {
    productId: 3333333333333,
    handle: 'widget-refills',
    title: 'Widget Refills',
    choiceOption: 'Amount',
  },
  'accessory-kit': {
    productId: 4444444444444,
    handle: 'accessory-kit',
    title: 'Accessory Kit',
    // no choiceOption: single variant, one-tap add
  },
};

// Product "families": offer/promo/trial products -> the core product whose
// row they anchor. Anything whose family is already in the cart is never
// offered (nobody sees an upsell for the thing they just added).
// Keys and members are numeric product IDs.
export const FAMILIES = [
  {core: 1111111111111, members: [5555555555555, 6666666666666]}, // classic + its trial kits
  {core: 2222222222222, members: []},
  {core: 3333333333333, members: []},
  {core: 4444444444444, members: []},
];

// Anchor rows in priority order. Row order = which cart product wins when
// several match (put your best sellers first). Column order = offer priority.
// Values are TARGETS keys.
export const ROWS = [
  {core: 1111111111111, offers: ['widget-refills', 'widget-pro', 'accessory-kit']},
  {core: 2222222222222, offers: ['widget-refills', 'widget-classic', 'accessory-kit']},
  {core: 3333333333333, offers: ['widget-classic', 'widget-pro', 'accessory-kit']},
];

// Anchor value stamped on adds: core product ID -> a stable, human-readable
// name (the product handle works well). Keeps reports readable.
export const ANCHOR_NAMES = {
  1111111111111: 'widget-classic',
  2222222222222: 'widget-pro',
  3333333333333: 'widget-refills',
  4444444444444: 'accessory-kit',
};

// Size-label prefixes -> canonical token, most specific first. Prefix-anchored
// so option values that merely contain a size word never match. Extend for
// your catalog's labels.
export const SIZE_PATTERNS = [
  [/^XXXL\b/i, 'XXXL'],
  [/^XXL\b/i, 'XXL'],
  [/^XL\b/i, 'XL'],
  [/^Extra Large\b/i, 'XL'],
  [/^Small\/Medium\b/i, 'M'],
  [/^Large\b/i, 'L'],
  [/^Medium\b/i, 'M'],
  [/^Small\b/i, 'S'],
  [/^L\b/i, 'L'],
  [/^M\b/i, 'M'],
  [/^S\b/i, 'S'],
];
