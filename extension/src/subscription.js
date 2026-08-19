// Switch-to-subscription: find the subscription variant matching a one-time
// line, compute real savings from live prices, and build the attribute set
// that preserves existing stamps. Pure logic, unit-testable.

import {FREQUENCY_OPTION_RE, STAMP_PREFIX} from './config.js';
import {isSubscriptionVariant} from './crossSell.js';

const CADENCE_WORDS = {one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8};

/** Pulls "Three Weeks" / "Every 4 weeks" / "every 28 days" out of the
 * variant's frequency option values (falling back to the variant title). */
export function parseCadence(v) {
  const sources = [];
  for (const o of v.selectedOptions ?? []) {
    if (o.name && FREQUENCY_OPTION_RE.test(o.name) && o.value) sources.push(o.value);
  }
  if (v.title) sources.push(v.title);

  for (const s of sources) {
    const m = /(?:every\s+)?(\d+|one|two|three|four|five|six|seven|eight)\s*(week|day)s?/i.exec(s);
    if (!m) continue;
    const n = /^\d+$/.test(m[1]) ? Number(m[1]) : CADENCE_WORDS[m[1].toLowerCase()];
    if (n) return {n, unit: m[2].toLowerCase()};
  }
  return null;
}

function priceCents(v) {
  const raw = v?.price?.amount;
  if (raw == null) return null;
  const n = typeof raw === 'number' ? raw : parseFloat(raw);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** For a ONE-TIME cart line, pick the subscription variant to switch to:
 * same non-frequency options (Size, Color, ...), available, preferring
 * `preferredCadence` ({n, unit}) when given. Returns
 * {merchandiseId, savingsCents, cadence} or null. */
export function buildSwitchOffer(line, variants, preferredCadence = null) {
  const m = line.merchandise;
  if (!m || isSubscriptionVariant(m)) return null;

  const keepOptions = (m.selectedOptions ?? []).filter(
    (o) => o.name != null && !FREQUENCY_OPTION_RE.test(o.name) && o.value != null,
  );

  const candidates = variants.filter((v) => {
    if (v.availableForSale === false) return false;
    if (!isSubscriptionVariant(v)) return false;
    return keepOptions.every((keep) =>
      (v.selectedOptions ?? []).some((o) => o.name === keep.name && o.value === keep.value),
    );
  });
  if (candidates.length === 0) return null;

  const target =
    (preferredCadence &&
      candidates.find((v) => {
        const c = parseCadence(v);
        return c?.n === preferredCadence.n && c?.unit === preferredCadence.unit;
      })) ??
    candidates.find((v) => parseCadence(v) != null) ??
    candidates[0];

  const oneTimeCents = priceCents(variants.find((v) => v.id === m.id));
  const subCents = priceCents(target);
  const savingsCents =
    oneTimeCents != null && subCents != null ? Math.max(0, oneTimeCents - subCents) : 0;

  return {merchandiseId: target.id, savingsCents, cadence: parseCadence(target)};
}

/** Attributes for the updateCartLine that performs the switch. updateCartLine
 * REPLACES the line's whole attribute set when `attributes` is provided, so
 * the existing attributes (notably the cross-sell stamps) must be carried
 * through, with the switch stamp appended. `surface` names where the switch
 * happened ("checkout" here; a cart-drawer implementation stamps "cart"). */
export function switchAttributes(existing, surface = 'checkout') {
  const key = `${STAMP_PREFIX}_sub_switch`;
  return [
    ...(existing ?? []).filter((a) => a.key !== key),
    {key, value: surface},
  ];
}

/** Attributes stamped by a cross-sell add. `slot` is 1-based position in the
 * offer list; `sizeBehavior` is "direct" | "preselected" | "changed". */
export function crossSellAttributes(surface, anchor, slot, sizeBehavior) {
  return [
    {key: STAMP_PREFIX, value: surface},
    {key: `${STAMP_PREFIX}_anchor`, value: anchor},
    {key: `${STAMP_PREFIX}_slot`, value: String(slot)},
    {key: `${STAMP_PREFIX}_size`, value: sizeBehavior},
  ];
}

export function formatUsd(cents) {
  return '$' + (cents / 100).toFixed(2);
}
