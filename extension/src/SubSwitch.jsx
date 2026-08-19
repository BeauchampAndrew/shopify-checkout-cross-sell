import '@shopify/ui-extensions/preact';
import {render} from 'preact';
import {useEffect, useState} from 'preact/hooks';
import {numericProductId} from './crossSell';
import {buildSwitchOffer, switchAttributes, formatUsd} from './subscription';

export default async () => {
  render(<Extension />, document.body);
};

const VARIANTS_QUERY = `
  query SwitchVariants($id: ID!) {
    product(id: $id) {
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

const variantsCache = new Map();
function fetchVariants(gid) {
  if (!variantsCache.has(gid)) {
    variantsCache.set(
      gid,
      shopify
        .query(VARIANTS_QUERY, {variables: {id: gid}})
        .then((res) => res?.data?.product?.variants?.nodes ?? null)
        .catch(() => null)
        .then((nodes) => {
          if (nodes == null) variantsCache.delete(gid);
          return nodes;
        }),
    );
  }
  return variantsCache.get(gid);
}

// Per-line card (purchase.checkout.cart-line-item.render-after): on one-time
// lines that have a matching subscription variant, offer a one-tap in-place
// switch with the real savings. Renders nothing when the checkout forbids
// line updates — a button that errors on tap is worse than no button.
function Extension() {
  const line = shopify.target.value;
  const canUpdate = shopify.instructions.value.lines.canUpdateCartLine;
  const [variants, setVariants] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const productGid = line?.merchandise?.product?.id ?? null;
  const productId = line?.merchandise ? numericProductId(line.merchandise) : null;

  useEffect(() => {
    if (!canUpdate || !productGid || productId == null) return;
    let cancelled = false;
    fetchVariants(productGid).then((nodes) => {
      if (!cancelled) setVariants(nodes);
    });
    return () => {
      cancelled = true;
    };
  }, [productGid, canUpdate]);

  if (!canUpdate || !line || !variants) return null;
  const offer = buildSwitchOffer(line, variants);
  if (!offer || offer.savingsCents <= 0) return null;

  const doSwitch = async () => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const result = await shopify.applyCartLinesChange({
      type: 'updateCartLine',
      id: line.id,
      merchandiseId: offer.merchandiseId,
      attributes: switchAttributes(line.attributes, 'checkout'),
    });
    setBusy(false);
    if (result.type === 'error') setFailed(true);
  };

  return (
    <s-stack gap="small-500">
      <s-button variant="secondary" loading={busy} disabled={busy} onClick={doSwitch}>
        Switch to Subscription &amp; Save {formatUsd(offer.savingsCents)} on every order
      </s-button>
      {failed && (
        <s-text type="small" tone="critical">
          Couldn&apos;t switch that just now. Please try again.
        </s-text>
      )}
    </s-stack>
  );
}
