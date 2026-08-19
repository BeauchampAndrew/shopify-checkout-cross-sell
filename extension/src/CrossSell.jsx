import '@shopify/ui-extensions/preact';
import {render} from 'preact';
import {useEffect, useState} from 'preact/hooks';
import {selectCrossSellTargets, cartSizeFromLines, buildCrossSellOffer} from './crossSell';
import {crossSellAttributes, formatUsd} from './subscription';

export default async () => {
  render(<Extension />, document.body);
};

const PRODUCT_QUERY = `
  query CrossSellProduct($id: ID!) {
    product(id: $id) {
      featuredImage { url }
      variants(first: 250) {
        nodes {
          id
          availableForSale
          title
          sku
          price { amount }
          selectedOptions { name value }
        }
      }
    }
  }
`;

// One fetch per product for the session, shared by every card. Failures
// aren't cached, so a later render gets a fresh try.
const productCache = new Map();
function fetchProduct(productId) {
  const gid = `gid://shopify/Product/${productId}`;
  if (!productCache.has(gid)) {
    productCache.set(
      gid,
      shopify
        .query(PRODUCT_QUERY, {variables: {id: gid}})
        .then((res) => res?.data?.product ?? null)
        .catch(() => null)
        .then((product) => {
          if (product == null) productCache.delete(gid);
          return product;
        }),
    );
  }
  return productCache.get(gid);
}

// Merchant-placeable block (purchase.checkout.block.render). Adding an offer
// puts its product family in the cart, which removes its card on the next
// lines update — no bookkeeping needed. The heading renders only once at
// least one offer is fully loaded, so nothing shows while fetching.
function Extension() {
  const lines = shopify.lines.value;
  const canAdd = shopify.instructions.value.lines.canAddCartLine;
  const targets = canAdd ? selectCrossSellTargets(lines) : [];
  const cartSize = cartSizeFromLines(lines);
  const [products, setProducts] = useState({});

  useEffect(() => {
    let cancelled = false;
    for (const t of targets) {
      fetchProduct(t.target.productId).then((product) => {
        if (cancelled) return;
        setProducts((prev) =>
          prev[t.target.productId] === product
            ? prev
            : {...prev, [t.target.productId]: product},
        );
      });
    }
    return () => {
      cancelled = true;
    };
  }, [lines]);

  const offers = targets
    .map((t) => {
      const product = products[t.target.productId];
      if (!product) return null;
      const offer = buildCrossSellOffer(t.target, product.variants?.nodes ?? [], cartSize);
      return offer ? {...t, product, offer} : null;
    })
    .filter(Boolean);
  if (offers.length === 0) return null;

  return (
    <s-stack gap="small-300">
      <s-heading>You may also like</s-heading>
      {offers.map((offer, index) => (
        <OfferCard key={offer.key} {...offer} slot={index + 1} />
      ))}
    </s-stack>
  );
}

function OfferCard({target, anchor, product, offer, slot}) {
  const [expanded, setExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const selected =
    offer.choices.find((c) => c.merchandiseId === selectedId) ??
    offer.choices[offer.defaultIndex];

  const add = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const sizeBehavior = offer.directAdd
      ? 'direct'
      : selected.merchandiseId === offer.choices[offer.defaultIndex]?.merchandiseId
        ? 'preselected'
        : 'changed';
    const result = await shopify.applyCartLinesChange({
      type: 'addCartLine',
      merchandiseId: selected.merchandiseId,
      quantity: 1,
      attributes: crossSellAttributes('checkout', anchor, slot, sizeBehavior),
    });
    setBusy(false);
    if (result.type === 'error') setFailed(true);
  };

  const subline = [selected.label, 'One-Time Purchase'].filter(Boolean).join(' / ');

  return (
    <s-box border="base" borderRadius="base" padding="small-300">
      <s-stack gap="small-300">
        <s-grid gridTemplateColumns="auto 1fr auto" gap="small-300" alignItems="center">
          <s-product-thumbnail src={product.featuredImage?.url} alt={target.title} />
          <s-stack gap="small-500">
            <s-text emphasis="bold">{target.title}</s-text>
            <s-text type="small" color="subdued">{subline}</s-text>
            {selected.priceCents != null && (
              <s-text type="small">{formatUsd(selected.priceCents)}</s-text>
            )}
          </s-stack>
          {!expanded && (
            <s-button
              variant="secondary"
              loading={busy}
              disabled={busy}
              onClick={() => (offer.directAdd ? add() : setExpanded(true))}
            >
              {offer.directAdd ? 'Add' : 'Select'}
            </s-button>
          )}
        </s-grid>
        {expanded && (
          <s-grid gridTemplateColumns="1fr auto" gap="small-300" alignItems="end">
            <s-select
              label={target.choiceOption}
              value={selected.merchandiseId}
              onChange={(e) => setSelectedId(e.target.value)}
            >
              {offer.choices.map((c) => (
                <s-option key={c.merchandiseId} value={c.merchandiseId}>
                  {c.label}
                </s-option>
              ))}
            </s-select>
            <s-button variant="secondary" loading={busy} disabled={busy} onClick={add}>
              Add
            </s-button>
          </s-grid>
        )}
        {failed && (
          <s-text type="small" tone="critical">
            Couldn&apos;t add that just now. Please try again.
          </s-text>
        )}
      </s-stack>
    </s-box>
  );
}
