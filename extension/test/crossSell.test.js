import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selectCrossSellTargets,
  cartSizeFromLines,
  buildCrossSellOffer,
  isSubscriptionVariant,
} from '../src/crossSell.js';
import {buildSwitchOffer, switchAttributes, crossSellAttributes} from '../src/subscription.js';

// Fixtures use the example config's product IDs (see src/config.js).
const line = (productId, options = []) => ({
  merchandise: {
    id: `gid://shopify/ProductVariant/1`,
    product: {id: `gid://shopify/Product/${productId}`},
    selectedOptions: options,
  },
});

const variant = (id, title, options, {price = '20.00', available = true, sku = ''} = {}) => ({
  id: `gid://shopify/ProductVariant/${id}`,
  title,
  sku,
  availableForSale: available,
  price: {amount: price},
  selectedOptions: options,
});

test('anchor in cart yields its offers in column order', () => {
  const picked = selectCrossSellTargets([line(1111111111111)]);
  assert.deepEqual(
    picked.map((p) => p.key),
    ['widget-refills', 'widget-pro', 'accessory-kit'],
  );
  assert.equal(picked[0].anchor, 'widget-classic');
});

test('family members anchor their core and are never offered back', () => {
  // 5555555555555 is a member of widget-classic's family
  const picked = selectCrossSellTargets([line(5555555555555)]);
  assert.ok(picked.length > 0);
  assert.ok(!picked.some((p) => p.target.productId === 1111111111111));
});

test('products already in cart are excluded, later rows fill the gap', () => {
  const picked = selectCrossSellTargets([line(1111111111111), line(3333333333333)]);
  assert.ok(!picked.some((p) => p.target.productId === 3333333333333));
});

test('unconfigured cart yields no offers', () => {
  assert.deepEqual(selectCrossSellTargets([line(9999999999999)]), []);
});

test('cart size normalizes label variants', () => {
  const sized = (value) => [line(1111111111111, [{name: 'Size', value}])];
  assert.equal(cartSizeFromLines(sized('M (QTY: 50)')), 'M');
  assert.equal(cartSizeFromLines(sized('Extra Large (14/pack)')), 'XL');
  assert.equal(cartSizeFromLines(sized('Small/Medium (20/pack)')), 'M');
  assert.equal(cartSizeFromLines(sized('Maximum - Medium Length')), null);
});

test('offer excludes subscription and unavailable variants, preselects cart size', () => {
  const variants = [
    variant(1, 'S / One Time', [{name: 'Size', value: 'S'}]),
    variant(2, 'M / One Time', [{name: 'Size', value: 'M'}]),
    variant(3, 'M / Subscription', [{name: 'Size', value: 'M'}, {name: 'Plan', value: 'Subscription'}]),
    variant(4, 'L / One Time', [{name: 'Size', value: 'L'}], {available: false}),
  ];
  const offer = buildCrossSellOffer({choiceOption: 'Size'}, variants, 'M');
  assert.deepEqual(offer.choices.map((c) => c.label), ['S', 'M']);
  assert.equal(offer.defaultIndex, 1);
  assert.equal(offer.directAdd, false);
});

test('single choice is a direct add', () => {
  const offer = buildCrossSellOffer({}, [variant(1, 'Default', [])], null);
  assert.equal(offer.directAdd, true);
});

test('SKU suffix marks subscriptions; one-time wording wins', () => {
  assert.equal(isSubscriptionVariant(variant(1, 'M', [], {sku: 'WGT-AS'})), true);
  assert.equal(
    isSubscriptionVariant(variant(1, 'M / One Time', [], {sku: 'WGT-AS'})),
    false,
  );
});

test('switch offer keeps non-frequency options and computes savings', () => {
  const oneTime = variant(10, 'M / One Time Purchase', [
    {name: 'Size', value: 'M'},
    {name: 'Purchase Frequency', value: 'One Time Purchase'},
  ], {price: '90.00'});
  const sub3wk = variant(11, 'M / Subscription / Three Weeks', [
    {name: 'Size', value: 'M'},
    {name: 'Purchase Frequency', value: 'Subscription'},
    {name: 'Subscription Frequency', value: 'Three Weeks'},
  ], {price: '65.00'});
  const subWrongSize = variant(12, 'L / Subscription / Three Weeks', [
    {name: 'Size', value: 'L'},
    {name: 'Purchase Frequency', value: 'Subscription'},
  ], {price: '65.00'});

  const cartLine = {
    merchandise: {
      id: oneTime.id,
      product: {id: 'gid://shopify/Product/1111111111111'},
      selectedOptions: oneTime.selectedOptions,
    },
  };
  const offer = buildSwitchOffer(cartLine, [oneTime, sub3wk, subWrongSize]);
  assert.equal(offer.merchandiseId, sub3wk.id);
  assert.equal(offer.savingsCents, 2500);
  assert.deepEqual(offer.cadence, {n: 3, unit: 'week'});
});

test('switch attributes preserve existing stamps and never duplicate', () => {
  const existing = crossSellAttributes('checkout', 'widget-classic', 2, 'preselected');
  const once = switchAttributes(existing, 'checkout');
  const twice = switchAttributes(once, 'checkout');
  assert.equal(twice.length, existing.length + 1);
  assert.deepEqual(twice.slice(0, existing.length), existing);
  assert.deepEqual(twice.at(-1), {key: '_xsell_sub_switch', value: 'checkout'});
});
