/* ============================================================
   Zekra - studio flow controller
   Turns the design studio into a numbered flow: one decision
   per screen, a visible count, a sticky action, and a
   read-it-back receipt before checkout.

   It drives the studio's existing controls (same ids, same
   handlers) and adds the checkout view. No studio feature is
   removed; the brush, layers and frame tools live in step 8.
   ============================================================ */
(function () {
    'use strict';

    var SHOP = window.ZEKRA_SHOP || {};
    var CURRENCY = SHOP.currency || 'EGP';

    var STEPS = [
        { id: 'set', name: "Who it's for" },
        { id: 'photo', name: 'Their photo' },
        { id: 'name', name: 'The name' },
        { id: 'date', name: 'The date' },
        { id: 'place', name: 'The place' },
        { id: 'look', name: 'The look' },
        { id: 'back', name: 'The back' },
        { id: 'finish', name: 'Finishing touches' }
    ];

    var current = 0;
    var order = { number: null, payload: null };

    function $(id) { return document.getElementById(id); }

    function steps() {
        return Array.prototype.slice.call(document.querySelectorAll('#studio-overlay .zk-step'));
    }

    function money(n) {
        if (n === null || n === undefined) return '';
        return Number(n).toLocaleString('en-US') + ' ' + CURRENCY;
    }

    /* ---------------- pricing ---------------- */

    function isPairs() {
        try { return !!isTemplateMode; } catch (e) { return false; }
    }

    function itemEntry() {
        var items = SHOP.items || {};
        return isPairs() ? (items.pairs || { label: 'Zekra Pairs edition', price: 250 })
            : (items.custom || { label: 'Zekra card, custom design', price: 150 });
    }

    function deliveryFee() {
        var d = SHOP.delivery || {};
        return (typeof d.fee === 'number') ? d.fee : null;
    }

    function totalNow() {
        var fee = deliveryFee();
        return itemEntry().price + (fee === null ? 0 : fee);
    }

    /* ---------------- card preview ---------------- */

    function fitPreview() {
        var box = $('zk-cardbox');
        if (!box) return;
        var designW = 520;
        var avail = box.clientWidth || (window.innerWidth - 32);
        var target = (window.innerWidth < 900)
            ? Math.min(avail, (window.innerHeight < 700 ? 220 : 300))
            : avail;
        var s = Math.min(1, target / designW);
        box.style.setProperty('--zk-card-s', s.toFixed(4));
        box.style.setProperty('--zk-card-h', Math.round((designW / 1.5) * s) + 'px');
    }

    /* ---------------- the flow ---------------- */

    function render() {
        var nodes = steps();
        if (!nodes.length) return;

        nodes.forEach(function (n, i) {
            n.classList.toggle('is-active', i === current);
            n.setAttribute('aria-hidden', i === current ? 'false' : 'true');
        });

        var isReview = current >= STEPS.length;
        var step = isReview ? { name: 'Read it back' } : STEPS[current];

        var now = $('zk-step-now');
        var total = $('zk-step-total');
        var title = $('zk-bar-title');
        var fill = $('zk-track-fill');
        var back = $('zk-back');
        var next = $('zk-next');

        if (now) now.textContent = isReview ? 'Review' : ('0' + (current + 1)).slice(-2);
        if (total) total.textContent = isReview ? '' : '/ 08';
        if (title) title.textContent = step.name;
        if (fill) fill.style.width = (isReview ? 100 : ((current + 1) / STEPS.length) * 100) + '%';

        if (back) {
            back.style.display = current === 0 ? 'none' : '';
        }
        if (next) {
            next.textContent = isReview ? 'Continue to checkout'
                : (current === STEPS.length - 1 ? 'Read it back' : 'Continue');
            next.classList.toggle('zk-btn-accent', isReview);
            next.classList.toggle('zk-btn-primary', !isReview);
        }

        if (isReview) renderReview();
        if (STEPS[current] && STEPS[current].id === 'set') syncVersionUI();
        fitPreview();
    }

    function goTo(i) {
        var nodes = steps();
        current = Math.max(0, Math.min(nodes.length - 1, i));
        render();
        var overlay = $('studio-overlay');
        if (overlay) overlay.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function activeSide() {
        try { return (activeVersion === 'gf') ? 'gf' : 'bf'; } catch (e) { return 'bf'; }
    }

    function syncVersionUI() {
        var side = activeSide();
        var bf = $('btn-version-bf');
        var gf = $('btn-version-gf');
        if (bf) bf.setAttribute('aria-pressed', side === 'bf' ? 'true' : 'false');
        if (gf) gf.setAttribute('aria-pressed', side === 'gf' ? 'true' : 'false');
        var note = $('zk-set-note');
        if (note) {
            note.textContent = 'You are designing the ' + (side === 'gf' ? 'girlfriend' : 'boyfriend') + ' card.';
        }
    }

    /* ---------------- read it back ---------------- */

    function val(id) {
        var el = $(id);
        return el && el.value ? String(el.value).trim() : '';
    }

    function canvasBg() {
        var el = $('live-canvas');
        if (!el) return '';
        var c = getComputedStyle(el).backgroundColor;
        return (c === 'rgba(0, 0, 0, 0)' || c === 'transparent') ? '' : c;
    }

    function backItems() {
        var out = [];
        var map = [
            ['canvas-spotify-container', 'Spotify bar'],
            ['canvas-qr-container', 'QR code'],
            ['canvas-date-line', 'Date tag'],
            ['canvas-message-box', 'Message']
        ];
        map.forEach(function (m) {
            var el = $(m[0]);
            if (!el) return;
            var shown = el.style.display !== 'none' && getComputedStyle(el).display !== 'none';
            if (shown) out.push(m[1]);
        });
        return out;
    }

    function photoReady() {
        var img = $('canvas-img');
        return !!(img && img.src && img.getAttribute('src') !== '' && img.style.opacity !== '0');
    }

    function row(label, value, stepIndex, extra) {
        var wrap = document.createElement('div');
        wrap.className = 'zk-row';
        var k = document.createElement('span');
        k.className = 'zk-row-k';
        k.textContent = label;
        var v = document.createElement('span');
        v.className = 'zk-row-v';
        if (extra === 'swatch') {
            var sw = document.createElement('span');
            sw.className = 'zk-swatch';
            sw.style.background = value;
            v.appendChild(sw);
            v.appendChild(document.createTextNode('Card colour'));
        } else {
            v.textContent = value;
        }
        wrap.appendChild(k);
        wrap.appendChild(v);
        if (typeof stepIndex === 'number') {
            var b = document.createElement('button');
            b.type = 'button';
            b.className = 'zk-edit';
            b.textContent = 'Change';
            b.onclick = function () { goTo(stepIndex); };
            wrap.appendChild(b);
        }
        return wrap;
    }

    function renderReview() {
        var host = $('zk-review-rows');
        if (!host) return;
        host.innerHTML = '';

        var side = activeSide() === 'gf' ? 'Girlfriend card' : 'Boyfriend card';

        host.appendChild(row('Set', 'His & hers pair · 2 cards', 0));
        host.appendChild(row('Designing', side, 0));
        host.appendChild(row('Photo', photoReady() ? 'Added' : 'No photo yet', 1));
        host.appendChild(row('Name', val('studio-name') || 'Not set', 2));
        host.appendChild(row('Date', val('studio-date') || 'Not set', 3));
        host.appendChild(row('Place', val('studio-addr') || 'Not set', 4));

        var bg = canvasBg();
        host.appendChild(bg ? row('Look', bg, 5, 'swatch') : row('Look', 'Default white card', 5));

        var back = backItems();
        host.appendChild(row('Back of card', back.length ? back.join(' · ') : 'Nothing added yet', 6));

        var total = $('zk-review-total');
        if (total) total.textContent = money(itemEntry().price);

        var note = $('zk-review-note');
        if (note) {
            var fee = deliveryFee();
            note.textContent = (fee === null)
                ? 'Delivery is added at checkout and confirmed before dispatch (' + ((SHOP.delivery || {}).window || '2-3 days') + ').'
                : 'Delivery (' + money(fee) + ') is added at checkout. Arrives in ' + ((SHOP.delivery || {}).window || '2-3 days') + '.';
        }

        var warn = $('zk-review-warn');
        if (warn) {
            var missing = !photoReady() && !val('studio-name');
            warn.classList.toggle('is-on', missing);
            warn.textContent = missing ? 'Add a photo or a name so the card says who it is for.' : '';
        }
    }

    /* ---------------- checkout ---------------- */

    function paymentMethods() {
        var p = SHOP.payment || {};
        var out = [];
        if (p.vodafoneCash) {
            out.push({
                id: 'vodafone',
                label: 'Vodafone Cash',
                sub: 'Transfer to ' + p.vodafoneCash,
                detail: p.vodafoneCash
            });
        }
        if (p.fawryCode) {
            out.push({
                id: 'fawry',
                label: 'Fawry',
                sub: 'Pay with code ' + p.fawryCode,
                detail: p.fawryCode
            });
        }
        return out;
    }

    function buildCheckout() {
        var citySel = $('co-city');
        if (citySel && citySel.options.length <= 1) {
            (SHOP.cities || []).forEach(function (c) {
                var o = document.createElement('option');
                o.value = c;
                o.textContent = c;
                citySel.appendChild(o);
            });
        }

        var payHost = $('co-payments');
        if (payHost && !payHost.dataset.built) {
            payHost.dataset.built = '1';
            var methods = paymentMethods();
            methods.forEach(function (m, i) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'zk-choice';
                b.setAttribute('aria-pressed', i === 0 ? 'true' : 'false');
                b.dataset.pm = m.id;
                b.innerHTML = '<span class="zk-dot"><i class="ri-check-line"></i></span><span>' +
                    '<span>' + m.label + '</span><span class="zk-choice-sub">' + m.sub + '</span></span>';
                b.onclick = function () {
                    Array.prototype.forEach.call(payHost.querySelectorAll('.zk-choice'), function (x) {
                        x.setAttribute('aria-pressed', x === b ? 'true' : 'false');
                    });
                    renderPayNote();
                };
                payHost.appendChild(b);
            });
        }
        renderPayNote();
        renderCheckoutSummary();
    }

    function chosenMethod() {
        var on = document.querySelector('#co-payments .zk-choice[aria-pressed="true"]');
        return on ? on.dataset.pm : (paymentMethods()[0] || {}).id || null;
    }

    function renderPayNote() {
        var note = $('co-pay-note');
        if (!note) return;
        var m = chosenMethod();
        var p = SHOP.payment || {};
        if (m === 'fawry') {
            note.innerHTML = 'Use code <strong>' + p.fawryCode + '</strong> at any Fawry outlet, then send us the receipt.';
        } else {
            note.innerHTML = 'Transfer the total to <strong>' + (p.vodafoneCash || '') +
                '</strong>, then send us the transfer screenshot. Your card goes into production as soon as it lands.';
        }
    }

    function summaryRow(label, name, value) {
        var row = document.createElement('div');
        row.className = 'zk-sumrow';
        var left = document.createElement('div');
        var k = document.createElement('span');
        k.className = 'zk-row-k';
        k.textContent = label;
        left.appendChild(k);
        if (name) {
            var n = document.createElement('span');
            n.className = 'zk-sumname';
            n.textContent = name;
            left.appendChild(n);
        }
        var v = document.createElement('span');
        v.className = 'zk-sumval';
        v.textContent = value;
        row.appendChild(left);
        row.appendChild(v);
        return row;
    }

    function renderCheckoutSummary() {
        var host = $('co-summary-rows');
        if (!host) return;
        host.innerHTML = '';

        var item = itemEntry();
        var fee = deliveryFee();

        host.appendChild(summaryRow('Card', item.label, money(item.price)));
        host.appendChild(summaryRow('Delivery',
            (fee === null ? ((SHOP.delivery || {}).pendingNote || 'Cost confirmed before dispatch')
                : 'Arrives in ' + ((SHOP.delivery || {}).window || '2-3 days')),
            fee === null ? ((SHOP.delivery || {}).window || '2-3 days') : money(fee)));

        var total = $('co-total');
        if (total) total.textContent = money(totalNow());

        var submit = $('co-submit');
        if (submit) submit.textContent = 'Place order · ' + money(totalNow());

        var sum = $('co-actions-sum');
        if (sum) {
            sum.textContent = 'Total ' + money(totalNow()) +
                (fee === null ? ' + delivery' : ' incl. delivery');
        }

        var note = $('co-delivery-note');
        if (note) {
            note.textContent = (fee === null)
                ? 'We confirm the delivery cost with you before dispatch. Nothing is charged for delivery yet.'
                : 'Delivery is included above and arrives in ' + ((SHOP.delivery || {}).window || '2-3 days') + '.';
        }
    }

    function openCheckout() {
        buildCheckout();
        var studio = $('studio-overlay');
        var view = $('checkout-view');
        if (!view) return;

        view.classList.add('is-open');
        view.scrollTop = 0;
        document.body.style.overflow = 'hidden';
        if (studio) studio.style.display = 'none';

        var first = $('co-name');
        if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 120);
    }

    function closeCheckout() {
        var view = $('checkout-view');
        if (view) view.classList.remove('is-open');
        document.body.style.overflow = '';
        var studio = $('studio-overlay');
        if (studio) studio.style.display = 'flex';
        var overlay = $('studio-overlay');
        if (overlay) overlay.scrollTo({ top: 0 });
    }

    function backToStudio() {
        var done = $('co-done');
        if (done) done.classList.remove('is-on');
        var failed = $('co-failed');
        if (failed) failed.classList.remove('is-on');
        var view = $('checkout-view');
        if (view) { view.classList.remove('is-done'); view.classList.remove('is-failed'); }
        order.pending = null;
        closeCheckout();
    }

    function setError(id, msg) {
        var field = $(id);
        var err = $(id + '-err');
        if (field) field.setAttribute('aria-invalid', msg ? 'true' : 'false');
        if (err) {
            err.textContent = msg || '';
            err.classList.toggle('is-on', !!msg);
        }
        return !msg;
    }

    function normalisePhone(raw) {
        var digits = String(raw || '').replace(/[^\d]/g, '');
        if (digits.indexOf('0020') === 0) digits = digits.slice(4);
        else if (digits.indexOf('20') === 0 && digits.length > 10) digits = digits.slice(2);
        return digits;
    }

    function validate() {
        var ok = true;
        ok = setError('co-name', val('co-name').length < 2 ? 'Add the name the card is going to.' : '') && ok;

        var phone = normalisePhone(val('co-phone'));
        ok = setError('co-phone', /^01[0125]\d{8}$/.test(phone) ? '' : 'A mobile number like 01012345678.') && ok;

        ok = setError('co-city', val('co-city') ? '' : 'Choose the governorate.') && ok;
        ok = setError('co-area', val('co-area').length < 2 ? 'The area or district.' : '') && ok;
        ok = setError('co-address', val('co-address').length < 6 ? 'Street, building and floor so the courier finds you.' : '') && ok;

        return ok;
    }

    function buildOrderPayload() {
        var item = itemEntry();
        var fee = deliveryFee();
        var number = 'ZK-' + Date.now().toString(36).slice(-5).toUpperCase() + Math.floor(Math.random() * 90 + 10);
        var design = null;
        try {
            if (typeof captureState === 'function') {
                if (typeof versionStates === 'object' && versionStates) {
                    versionStates[typeof activeVersion === 'string' ? activeVersion : 'bf'] = captureState();
                    design = { active: activeVersion, versions: versionStates };
                } else {
                    design = captureState();
                }
            }
        } catch (e) { design = null; }

        return {
            id: number,
            orderNumber: number,
            customerName: val('co-name'),
            customerPhone: normalisePhone(val('co-phone')),
            customerCity: val('co-city'),
            customerArea: val('co-area'),
            customerAddress: val('co-address'),
            customerNotes: val('co-notes'),
            paymentMethod: chosenMethod(),
            itemName: item.label,
            itemPrice: item.price,
            deliveryFee: fee,
            total: totalNow(),
            currency: CURRENCY,
            channel: 'Zekra studio (web)',
            designConfig: design,
            createdAt: (typeof firebase !== 'undefined' && firebase.database) ? firebase.database.ServerValue.TIMESTAMP : Date.now(),
            status: 'pending',
            paymentStatus: 'awaiting_transfer'
        };
    }

    var WRITE_TIMEOUT_MS = 12000;

    function setView(state) {
        var view = $('checkout-view');
        if (!view) return;
        view.classList.toggle('is-done', state === 'confirmed');
        view.classList.toggle('is-failed', state === 'failed');
        var done = $('co-done');
        if (done) done.classList.toggle('is-on', state === 'confirmed');
        var failed = $('co-failed');
        if (failed) failed.classList.toggle('is-on', state === 'failed');
        view.scrollTop = 0;
    }

    function waLink(payload, forHelp) {
        var lines = [
            forHelp
                ? 'Hello Zekra. The site could not save my order (' + payload.orderNumber + '). Can you place it for me?'
                : 'Hello Zekra. Order ' + payload.orderNumber + '.',
            '',
            'Card: ' + payload.itemName,
            'Name on the card: ' + (val('studio-name') || '—'),
            'Total: ' + money(payload.total) + (deliveryFee() === null ? ' + delivery' : ''),
            'Name: ' + payload.customerName,
            'Phone: ' + payload.customerPhone,
            'Address: ' + payload.customerCity + ', ' + payload.customerArea + ', ' + payload.customerAddress
        ];
        if (payload.customerNotes) lines.push('Notes: ' + payload.customerNotes);
        if (forHelp) lines.push('', 'I will attach the picture of my design.');
        return 'https://wa.me/' + (SHOP.whatsapp || '') + '?text=' + encodeURIComponent(lines.join('\n'));
    }

    function showConfirmed(payload) {
        setView('confirmed');

        var num = $('co-done-number');
        if (num) num.textContent = payload.orderNumber;

        var total = $('co-done-total');
        if (total) total.textContent = money(payload.total) + (deliveryFee() === null ? ' + delivery' : '');

        var p = SHOP.payment || {};
        var detail = $('co-done-pay');
        if (detail) {
            detail.innerHTML = (payload.paymentMethod === 'fawry')
                ? 'Use Fawry code <strong>' + (p.fawryCode || '') + '</strong>.'
                : 'Transfer to Vodafone Cash <strong>' + (p.vodafoneCash || '') + '</strong>.';
        }

        var wa = $('co-done-wa');
        if (wa) wa.href = waLink(payload, false);
    }

    /* Nothing here may look like a placed order: no amount to send, no number
       to send it to, no instructions to pay. */
    function showFailed(payload, detail) {
        setView('failed');
        order.pending = payload;

        var wa = $('co-failed-wa');
        if (wa) wa.href = waLink(payload, true);

        var d = $('co-failed-detail');
        if (d) d.textContent = detail ? 'If you message us, mention this: ' + detail : '';

        // make sure the design really is kept for the next open
        try { if (typeof triggerAutoSave === 'function') triggerAutoSave(); } catch (e) { }
    }

    /* Resolves true only when the server confirmed the write. A timeout, a
       rejection, a missing SDK or any doubt counts as not placed. */
    function attemptWrite(payload) {
        return new Promise(function (resolve) {
            if (typeof firebase === 'undefined' || !firebase.database) {
                resolve({ ok: false, detail: 'offline' });
                return;
            }

            var settled = false;
            var timer = setTimeout(function () {
                if (settled) return;
                settled = true;
                resolve({ ok: false, detail: 'no answer from the server' });
            }, WRITE_TIMEOUT_MS);

            function settle(ok, detail) {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve({ ok: ok, detail: detail || '' });
            }

            var write = function () {
                try {
                    firebase.database().ref('orders_database').push(payload)
                        .then(function () { settle(true); })
                        .catch(function (e) {
                            console.warn('Order write failed', e && e.code ? e.code : e);
                            settle(false, (e && e.code) ? e.code : 'write refused');
                        });
                } catch (e) {
                    settle(false, 'write refused');
                }
            };

            try {
                if (firebase.auth && !firebase.auth().currentUser) {
                    firebase.auth().signInAnonymously().then(write).catch(write);
                } else {
                    write();
                }
            } catch (e) {
                write();
            }
        });
    }

    function busy(on) {
        var btn = $('co-submit');
        if (btn) {
            btn.disabled = !!on;
            btn.textContent = on ? 'Placing order…' : 'Place order · ' + money(totalNow());
        }
        var retry = $('co-retry');
        if (retry) {
            retry.disabled = !!on;
            retry.textContent = on ? 'Trying again…' : 'Try again';
        }
    }

    function placeOrder(payload) {
        var data = payload || buildOrderPayload();
        order.payload = data;
        order.number = data.orderNumber;

        busy(true);
        return attemptWrite(data).then(function (result) {
            busy(false);
            if (result.ok) {
                showConfirmed(data);
            } else {
                showFailed(data, result.detail);
            }
            return result.ok;
        });
    }

    function retryOrder() {
        if (!order.pending) return;
        var again = order.pending;
        // a fresh record key each attempt, so a retry can never be refused
        // for the order already existing
        placeOrder(again);
    }

    function saveDesign(payload) {
        var card = $('card-container');
        if (!card || typeof html2canvas !== 'function') {
            var hint = $('co-failed-hint');
            if (hint) hint.textContent = 'Saving the picture is not available in this browser. Take a screenshot of the card instead.';
            return;
        }
        var btn = $('co-save-design');
        if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }

        var prev = card.style.transform;
        card.style.transform = 'none';

        html2canvas(card, { scale: 2, useCORS: true, backgroundColor: null }).then(function (canvas) {
            card.style.transform = prev;
            var a = document.createElement('a');
            a.download = 'zekra-design-' + (payload && payload.orderNumber ? payload.orderNumber : 'card') + '.png';
            a.href = canvas.toDataURL('image/png');
            a.click();
            if (btn) { btn.disabled = false; btn.textContent = 'Save my design'; }
            var hint = $('co-failed-hint');
            if (hint) hint.textContent = 'Saved. Now send it to us and attach the picture.';
        }).catch(function (e) {
            card.style.transform = prev;
            console.warn('Design capture failed', e);
            if (btn) { btn.disabled = false; btn.textContent = 'Save my design'; }
            var hint = $('co-failed-hint');
            if (hint) hint.textContent = 'We could not save the picture. Take a screenshot of the card instead.';
        });
    }

    function copyText(text) {
        if (!text) return;
        var done = function () { };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done, done);
            return;
        }
        var t = document.createElement('textarea');
        t.value = text;
        document.body.appendChild(t);
        t.select();
        try { document.execCommand('copy'); } catch (e) { }
        document.body.removeChild(t);
    }

    /* ---------------- wiring ---------------- */

    function wire() {
        var back = $('zk-back');
        var next = $('zk-next');

        if (back) back.onclick = function () { goTo(current - 1); };
        if (next) next.onclick = function () {
            if (current >= STEPS.length) {
                if (!photoReady() && !val('studio-name')) {
                    var warn = $('zk-review-warn');
                    if (warn) {
                        warn.classList.add('is-on');
                        warn.textContent = 'Add a photo or a name before you check out.';
                    }
                    goTo(1);
                    return;
                }
                openCheckout();
                return;
            }
            goTo(current + 1);
        };

        ['btn-version-bf', 'btn-version-gf'].forEach(function (id) {
            var b = $(id);
            if (b) b.addEventListener('click', function () { setTimeout(syncVersionUI, 0); });
        });

        var thumb = $('zk-photo-thumb');
        var canvasImg = $('canvas-img');
        if (canvasImg && thumb) {
            var sync = function () {
                var src = canvasImg.getAttribute('src');
                if (src) {
                    thumb.style.backgroundImage = 'url("' + src + '")';
                    thumb.classList.add('has-photo');
                }
            };
            new MutationObserver(sync).observe(canvasImg, { attributes: true, attributeFilter: ['src', 'style'] });
            sync();
        }

        var openCo = $('zk-open-checkout');
        if (openCo) openCo.onclick = openCheckout;
        var coBack = $('co-back');
        if (coBack) coBack.onclick = backToStudio;
        var coClose = $('co-close');
        if (coClose) coClose.onclick = backToStudio;
        var submit = $('co-submit');
        if (submit) submit.onclick = function () {
            if (!validate()) {
                var bad = document.querySelector('#co-form [aria-invalid="true"]');
                if (bad) bad.focus({ preventScroll: false });
                return;
            }
            placeOrder();
        };

        var retry = $('co-retry');
        if (retry) retry.onclick = retryOrder;

        var save = $('co-save-design');
        if (save) save.onclick = function () { saveDesign(order.pending || order.payload); };

        var failedBack = $('co-failed-back');
        if (failedBack) failedBack.onclick = backToStudio;

        var doneBack = $('co-done-back');
        if (doneBack) doneBack.onclick = function () {
            closeCheckout();
            goTo(0);
        };

        var copyBtn = $('co-copy');
        if (copyBtn) copyBtn.onclick = function () {
            var p = SHOP.payment || {};
            copyText(chosenMethod() === 'fawry' ? p.fawryCode : p.vodafoneCash);
            copyBtn.textContent = 'Copied';
            setTimeout(function () { copyBtn.textContent = 'Copy'; }, 1600);
        };

        var clearErr = function (e) {
            if (e.target && e.target.id && $('#' + e.target.id)) {
                var err = $(e.target.id + '-err');
                if (err && err.classList.contains('is-on')) setError(e.target.id, '');
            }
        };
        var form = $('co-form');
        if (form) {
            form.addEventListener('input', clearErr);
            form.addEventListener('change', clearErr);
            form.addEventListener('submit', function (e) { e.preventDefault(); placeOrder(); });
        }
    }

    window.zkGoTo = goTo;
    window.zkStep = function (d) { goTo(current + d); };
    window.zkFlip = function () {
        if (typeof flipCard !== 'function') return;
        flipCard();
        var flipped = false;
        try { flipped = !!isFlipped; } catch (e) { flipped = false; }
        if (flipped && current < 6) goTo(6);
    };
    window.zkOpenCheckout = openCheckout;
    window.zkCloseCheckout = backToStudio;
    window.zkRenderReview = renderReview;

    /* the shop tiles are the whole tap target: on a phone the button inside
       them was only revealed on hover, which never happens on touch */
    function wireTiles() {
        Array.prototype.forEach.call(document.querySelectorAll('[data-open-studio]'), function (el) {
            /* the tap itself is handled by the inline onclick on the tile, so it
               still works if this file fails to load; this adds the keyboard */
            var open = function () {
                if (typeof toggleStudio === 'function') toggleStudio(true, el.getAttribute('data-open-studio'));
            };
            el.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
                    e.preventDefault();
                    open();
                }
            });
        });
    }

    function boot() {
        if (!document.querySelector('#studio-overlay .zk-step')) return;
        wire();
        wireTiles();
        goTo(0);
        fitPreview();
        window.addEventListener('resize', fitPreview);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }

    /* the studio opens fresh every time: put the flow back on step 1 */
    var overlay = $('studio-overlay');
    if (overlay) {
        new MutationObserver(function () {
            if (overlay.style.display === 'flex') {
                var co = $('checkout-view');
                if (co) { co.classList.remove('is-open'); co.classList.remove('is-done'); co.classList.remove('is-failed'); }
                var done = $('co-done');
                if (done) done.classList.remove('is-on');
                var failed = $('co-failed');
                if (failed) failed.classList.remove('is-on');
                current = 0;
                render();
            }
        }).observe(overlay, { attributes: true, attributeFilter: ['style'] });
    }
})();
