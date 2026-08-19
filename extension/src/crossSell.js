// Pure cross-sell selection + offer building. No Shopify APIs in here, so
// the whole file is unit-testable with plain fixtures (see ../test).

import {
  TARGETS,
  FAMILIES,
  ROWS,
  ANCHOR_NAMES,
  SIZE_PATTERNS,
  SUBSCRIPTION_RE,
  ONE_TIME_RE,
  SUBSCRIPTION_SKU_RE,
} from './config.js';

const FAMILY_CORE = {};
for (const f of FAMILIES) {
  FAMILY_CORE[f.core] = f.core;
  for (const m of f.members) FAMILY_CORE[m] = f.core;
}

/** Numeric product ID from a checkout-API gid ("gid://shopify/Product/123"). */
export function numericProductId(merchandise) {
  const gid = merchandise?.product?.id;
  if (!gid) return null;
  const match = /(\d+)$/.exec(String(gid));
  return match ? Number(match[1]) : null;
}

/** True when a variant is a subscription per the configured conventions:
 * explicit subscription wording in title/options, or the SKU suffix.
 * Explicit one-time wording always wins. */
export function isSubscriptionVariant(v) {
  const texts = [v.title ?? '', ...(v.selectedOptions ?? []).map((o) => o.value ?? '')];
  if (texts.some((t) => ONE_TIME_RE.test(t))) return false;
  if (texts.some((t) => SUBSCRIPTION_RE.test(t))) return true;
  return v.sku != null && SUBSCRIPTION_SKU_RE.test(v.sku);
}

/** Cross-sell products for this cart: walk anchor rows in priority order,
 * keep each row's offers in column order, drop anything whose product family
 * is already in the cart, collapse duplicates, cap at `max`. */
export function selectCrossSellTargets(lines, max = 3) {
  const inCart = new Set();
  for (const line of lines) {
    const id = line.merchandise ? numericProductId(line.merchandise) : null;
    const core = id != null ? FAMILY_CORE[id] : undefined;
    if (core != null) inCart.add(core);
  }

  const picked = [];
  const pickedProducts = new Set();
  for (const row of ROWS) {
    if (!inCart.has(row.core)) continue;
    const anchor = ANCHOR_NAMES[row.core] ?? String(row.core);
    for (const key of row.offers) {
      const target = TARGETS[key];
      if (inCart.has(FAMILY_CORE[target.productId])) continue;
      if (pickedProducts.has(target.productId)) continue;
      picked.push({key, target, anchor});
      pickedProducts.add(target.productId);
      if (picked.length === max) return picked;
    }
  }
  return picked;
}

/** Normalized size (S/M/L/XL/...) of the first cart line whose Size option
 * carries a recognizable label, or null. Preselects sized offers. */
export function cartSizeFromLines(lines) {
  for (const line of lines) {
    for (const o of line.merchandise?.selectedOptions ?? []) {
      if (!o.name || !/^size$/i.test(o.name) || !o.value) continue;
      const value = o.value.trim();
      for (const [re, size] of SIZE_PATTERNS) {
        if (re.test(value)) return size;
      }
    }
  }
  return null;
}

function optionValue(v, name) {
  const o = (v.selectedOptions ?? []).find((o) => o.name === name);
  return o?.value ?? null;
}

function priceCents(v) {
  const raw = v?.price?.amount;
  if (raw == null) return null;
  const n = typeof raw === 'number' ? raw : parseFloat(raw);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** One offer for a cross-sell product from its live variants: one-time
 * variants only (the switch-to-subscription card is the subscription on-ramp
 * after the add), pinned options enforced, one choice per `choiceOption`
 * value, the cart's size preselected where the product has an equivalent.
 * Null when no one-time variant exists. */
export function buildCrossSellOffer(target, variants, cartSize) {
  const candidates = variants.filter((v) => {
    if (v.availableForSale === false) return false;
    if (isSubscriptionVariant(v)) return false;
    return Object.entries(target.pinned ?? {}).every(
      ([name, value]) => optionValue(v, name) === value,
    );
  });
  if (candidates.length === 0) return null;

  const groups = new Map();
  for (const v of candidates) {
    const label = target.choiceOption ? optionValue(v, target.choiceOption) : null;
    const key = label ?? '';
    if (!groups.has(key)) groups.set(key, v);
  }

  const choices = [...groups.entries()].map(([label, v]) => ({
    label,
    merchandiseId: v.id,
    priceCents: priceCents(v),
  }));

  const findByPrefix = (prefix) => {
    if (!prefix) return -1;
    const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')}\\b`, 'i');
    return choices.findIndex((c) => re.test(c.label));
  };
  const sizePrefix = cartSize
    ? target.sizeAlias
      ? target.sizeAlias[cartSize.toLowerCase()]
      : cartSize
    : undefined;
  let defaultIndex = findByPrefix(sizePrefix);
  if (defaultIndex < 0) defaultIndex = findByPrefix(target.defaultChoice);
  if (defaultIndex < 0) defaultIndex = 0;

  return {choices, defaultIndex, directAdd: choices.length === 1};
}
