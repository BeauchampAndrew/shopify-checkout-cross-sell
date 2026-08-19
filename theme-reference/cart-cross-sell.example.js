// Cart-drawer cross-sell: reference implementation for a jQuery-based theme
// whose drawer refreshes by re-fetching its own section HTML. This is NOT a
// drop-in — every theme's drawer differs — but the moving parts transfer:
//   1. offer selection/building (same tables as the checkout extension)
//   2. adds via /cart/add.js with the attribution properties
//   3. re-render driven by a native MutationObserver (see README for why
//      jQuery events are the wrong tool on a real storefront)
//   4. a self-contained drawer refresh via native fetch
//
// EXAMPLE CONFIG throughout — replace the widget products with your catalog,
// and keep these tables in sync with the checkout extension's config.js.
$(document).ready(function () {
    var STAMP = '_xsell';
    var SUBSCRIPTION_RE = /subscription/i;
    var ONE_TIME_RE = /one[\s-]*time/i;

    var TARGETS = {
        'widget-classic': {productId: 1111111111111, handle: 'widget-classic', title: 'Widget Classic', choiceOption: 'Size'},
        'widget-pro': {productId: 2222222222222, handle: 'widget-pro', title: 'Widget Pro', choiceOption: 'Size', sizeAlias: {s: 'Small/Medium', m: 'Small/Medium', l: 'Large', xl: 'Extra Large', xxl: 'Extra Large'}},
        'widget-refills': {productId: 3333333333333, handle: 'widget-refills', title: 'Widget Refills', choiceOption: 'Amount'},
        'accessory-kit': {productId: 4444444444444, handle: 'accessory-kit', title: 'Accessory Kit'}
    };

    var FAMILY_CORE = {};
    function family(core, members) {
        FAMILY_CORE[core] = core;
        for (var i = 0; i < members.length; i++) FAMILY_CORE[members[i]] = core;
    }
    family(1111111111111, [5555555555555, 6666666666666]);
    family(2222222222222, []);
    family(3333333333333, []);
    family(4444444444444, []);

    var ANCHOR_NAMES = {
        1111111111111: 'widget-classic',
        2222222222222: 'widget-pro',
        3333333333333: 'widget-refills',
        4444444444444: 'accessory-kit'
    };

    var ROWS = [
        {core: 1111111111111, offers: ['widget-refills', 'widget-pro', 'accessory-kit']},
        {core: 2222222222222, offers: ['widget-refills', 'widget-classic', 'accessory-kit']},
        {core: 3333333333333, offers: ['widget-classic', 'widget-pro', 'accessory-kit']}
    ];

    var SIZE_PATTERNS = [
        [/^XXXL\b/i, 'XXXL'], [/^XXL\b/i, 'XXL'], [/^XL\b/i, 'XL'],
        [/^Extra Large\b/i, 'XL'], [/^Small\/Medium\b/i, 'M'], [/^Large\b/i, 'L'],
        [/^Medium\b/i, 'M'], [/^Small\b/i, 'S'],
        [/^L\b/i, 'L'], [/^M\b/i, 'M'], [/^S\b/i, 'S']
    ];

    function isSubscriptionVariant(variant) {
        var texts = [variant.title || ''].concat(variant.options || []);
        for (var i = 0; i < texts.length; i++) if (ONE_TIME_RE.test(texts[i])) return false;
        for (var j = 0; j < texts.length; j++) if (SUBSCRIPTION_RE.test(texts[j])) return true;
        return !!variant.sku && /-AS$/i.test(variant.sku);
    }

    // /products/{handle}.js exposes product.options (names) and each
    // variant's options array in matching order.
    function optionValue(product, variant, name) {
        for (var i = 0; i < product.options.length; i++) {
            var optName = typeof product.options[i] === 'string' ? product.options[i] : product.options[i].name;
            if (optName === name) return variant.options[i] || null;
        }
        return null;
    }

    function selectTargets(cartItems) {
        var inCart = {};
        for (var i = 0; i < cartItems.length; i++) {
            var core = FAMILY_CORE[cartItems[i].product_id];
            if (core) inCart[core] = true;
        }
        var picked = [];
        var pickedProducts = {};
        for (var r = 0; r < ROWS.length; r++) {
            var row = ROWS[r];
            if (!inCart[row.core]) continue;
            for (var o = 0; o < row.offers.length; o++) {
                var target = TARGETS[row.offers[o]];
                if (inCart[FAMILY_CORE[target.productId]]) continue;
                if (pickedProducts[target.productId]) continue;
                picked.push({key: row.offers[o], target: target, anchor: ANCHOR_NAMES[row.core]});
                pickedProducts[target.productId] = true;
                if (picked.length === 3) return picked;
            }
        }
        return picked;
    }

    function cartSize(cartItems) {
        for (var i = 0; i < cartItems.length; i++) {
            var opts = cartItems[i].options_with_values || [];
            for (var o = 0; o < opts.length; o++) {
                if (!opts[o].name || !/^size$/i.test(opts[o].name) || !opts[o].value) continue;
                var value = String(opts[o].value).trim();
                for (var p = 0; p < SIZE_PATTERNS.length; p++) {
                    if (SIZE_PATTERNS[p][0].test(value)) return SIZE_PATTERNS[p][1];
                }
            }
        }
        return null;
    }

    function escapeRe(s) {
        return s.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
    }

    function buildOffer(target, product, size) {
        var seen = {};
        var choices = [];
        for (var i = 0; i < product.variants.length; i++) {
            var v = product.variants[i];
            if (v.available === false) continue;
            if (isSubscriptionVariant(v)) continue;
            var pinnedOk = true;
            if (target.pinned) {
                for (var name in target.pinned) {
                    if (optionValue(product, v, name) !== target.pinned[name]) pinnedOk = false;
                }
            }
            if (!pinnedOk) continue;
            var label = target.choiceOption ? (optionValue(product, v, target.choiceOption) || '') : '';
            if (seen[label]) continue;
            seen[label] = true;
            choices.push({label: label, variantId: v.id, price: v.price});
        }
        if (choices.length === 0) return null;

        function findByPrefix(prefix) {
            if (!prefix) return -1;
            var re = new RegExp('^' + escapeRe(prefix) + '\\b', 'i');
            for (var c = 0; c < choices.length; c++) if (re.test(choices[c].label)) return c;
            return -1;
        }
        var sizePrefix = size ? (target.sizeAlias ? target.sizeAlias[size.toLowerCase()] : size) : null;
        var defaultIndex = findByPrefix(sizePrefix);
        if (defaultIndex < 0) defaultIndex = findByPrefix(target.defaultChoice);
        if (defaultIndex < 0) defaultIndex = 0;
        return {choices: choices, defaultIndex: defaultIndex, directAdd: choices.length === 1};
    }

    // One product-JSON fetch per handle for the page; failures aren't cached
    // so a later render retries. Resolved through our own single-value
    // Deferred: $.when hands multi-value ajax resolutions to the join
    // callback as [data, status, xhr] arrays, single-value ones as the value.
    var productCache = {};
    function fetchProduct(handle) {
        if (!productCache[handle]) {
            var resolved = $.Deferred();
            $.getJSON('/products/' + handle + '.js')
                .done(function (data) { resolved.resolve(data); })
                .fail(function () {
                    delete productCache[handle];
                    resolved.resolve(null);
                });
            productCache[handle] = resolved.promise();
        }
        return productCache[handle];
    }

    function money(cents) {
        return '$' + (cents / 100).toFixed(2);
    }

    function escapeHtml(s) {
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function productImage(product) {
        var src = (product.featured_image || (product.images && product.images[0]) || '');
        if (!src) return '';
        if (src.indexOf('//') === 0) src = 'https:' + src;
        return src + (src.indexOf('?') === -1 ? '?' : '&') + 'width=180';
    }

    var currentOffers = [];

    function cardHtml(offer, slot) {
        var choice = offer.offer.choices[offer.offer.defaultIndex];
        var img = productImage(offer.product);
        var sub = choice.label ? escapeHtml(choice.label) + ' / One-Time Purchase' : 'One-Time Purchase';
        return '<div class="cart-cross-sell-card" data-cross-sell-slot="' + slot + '">' +
            (img ? '<img class="cart-cross-sell-img" src="' + escapeHtml(img) + '" alt="' + escapeHtml(offer.target.title) + '" loading="lazy">' : '') +
            '<div class="cart-cross-sell-info">' +
                '<div class="cart-cross-sell-title">' + escapeHtml(offer.target.title) + '</div>' +
                '<div class="cart-cross-sell-sub js-cross-sell-sub">' + sub + '</div>' +
                '<div class="cart-cross-sell-price js-cross-sell-price">' + money(choice.price) + '</div>' +
                '<div class="cart-cross-sell-picker js-cross-sell-picker" hidden>' +
                    '<select class="cart-cross-sell-select js-cross-sell-select" aria-label="' + escapeHtml(offer.target.choiceOption || 'Option') + '">' +
                        $.map(offer.offer.choices, function (c, i) {
                            return '<option value="' + i + '"' + (i === offer.offer.defaultIndex ? ' selected' : '') + '>' + escapeHtml(c.label) + '</option>';
                        }).join('') +
                    '</select>' +
                '</div>' +
            '</div>' +
            '<button type="button" class="cart-cross-sell-btn js-cross-sell-btn">' + (offer.offer.directAdd ? 'Add' : 'Select') + '</button>' +
        '</div>';
    }

    function render() {
        var $box = $('.js-cart-cross-sell');
        if ($box.length === 0) return;
        var renderPass = ($box.data('cross-sell-pass') || 0) + 1;
        $box.data('cross-sell-pass', renderPass);

        $.getJSON('/cart.js', function (cart) {
            if ($box.data('cross-sell-pass') !== renderPass) return;
            var targets = selectTargets(cart.items);
            if (targets.length === 0) {
                $box.empty();
                return;
            }
            var size = cartSize(cart.items);
            $.when.apply($, $.map(targets, function (t) { return fetchProduct(t.target.handle); }))
                .then(function () {
                    if ($box.data('cross-sell-pass') !== renderPass) return;
                    var products = arguments;
                    var offers = [];
                    for (var i = 0; i < targets.length; i++) {
                        var product = products[i];
                        if (!product) continue;
                        var offer = buildOffer(targets[i].target, product, size);
                        if (offer) offers.push({target: targets[i].target, anchor: targets[i].anchor, product: product, offer: offer});
                    }
                    currentOffers = offers;
                    if (offers.length === 0) {
                        $box.empty();
                        return;
                    }
                    var html = '<div class="cart-cross-sell-heading">You may also like</div>';
                    for (var o = 0; o < offers.length; o++) html += cardHtml(offers[o], o);
                    $box.html(html);
                });
        });
    }

    $(document).on('click', '.js-cross-sell-btn', function () {
        var $btn = $(this);
        var $card = $btn.closest('.cart-cross-sell-card');
        var offer = currentOffers[$card.data('cross-sell-slot')];
        if (!offer) return;

        if (!offer.offer.directAdd && !$card.hasClass('is-expanded')) {
            $card.addClass('is-expanded');
            $card.find('.js-cross-sell-picker').prop('hidden', false);
            $btn.text('Add');
            return;
        }

        var index = offer.offer.directAdd ? 0 : parseInt($card.find('.js-cross-sell-select').val(), 10) || 0;
        var choice = offer.offer.choices[index];
        var sizeBehavior = offer.offer.directAdd ? 'direct'
            : (index === offer.offer.defaultIndex ? 'preselected' : 'changed');
        var slot = $card.data('cross-sell-slot') + 1;

        var properties = {};
        properties[STAMP] = 'cart';
        properties[STAMP + '_anchor'] = offer.anchor;
        properties[STAMP + '_slot'] = String(slot);
        properties[STAMP + '_size'] = sizeBehavior;

        $btn.prop('disabled', true).addClass('loading');
        $.ajax({
            url: '/cart/add.js',
            type: 'POST',
            dataType: 'json',
            contentType: 'application/json',
            data: JSON.stringify({
                id: choice.variantId,
                quantity: 1,
                properties: properties
            }),
            success: function () {
                refreshDrawerSection();
            },
            error: function () {
                $btn.prop('disabled', false).removeClass('loading');
            }
        });
    });

    $(document).on('change', '.js-cross-sell-select', function () {
        var $card = $(this).closest('.cart-cross-sell-card');
        var offer = currentOffers[$card.data('cross-sell-slot')];
        if (!offer) return;
        var choice = offer.offer.choices[parseInt($(this).val(), 10) || 0];
        if (!choice) return;
        $card.find('.js-cross-sell-price').text(money(choice.price));
        $card.find('.js-cross-sell-sub').text(choice.label ? choice.label + ' / One-Time Purchase' : 'One-Time Purchase');
    });

    // Native-fetch drawer refresh. Adjust the section handle and selectors to
    // your theme. Done natively on purpose: if your theme's own cart JS uses
    // jQuery interceptors, they may be bound to a DIFFERENT jQuery instance
    // than this file's (see README) and never see our add.
    function refreshDrawerSection() {
        fetch('/?section_id=YOUR-CART-DRAWER-SECTION')
            .then(function (r) { return r.text(); })
            .then(function (html) {
                var section = document.querySelector('.js-cart-drawer-section');
                var fresh = new DOMParser().parseFromString(html, 'text/html')
                    .querySelector('.js-cart-drawer-section');
                if (section && fresh) section.innerHTML = fresh.innerHTML;
            })
            .catch(function () {});
    }

    // Re-render whenever the drawer section HTML is replaced (by any script,
    // any jQuery instance, or our own refresh above), and once on load.
    // childList only: our own painting into the (deeper) container can't
    // re-trigger the observer.
    var sectionEl = document.querySelector('.js-cart-drawer-section');
    if (sectionEl) {
        new MutationObserver(function () { render(); })
            .observe(sectionEl, {childList: true});
    }
    render();
});
