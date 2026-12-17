/* ==========================================================================
   Holding a note to delete it.

   Every note in the room - the love letter, a moment on either branch, the
   sticky note, the doodle, the voice hello, a sealed letter, a sketchbook
   page - answers to one gesture: press and hold. Nothing else on the card
   moves, so a stray tap can never delete anything, and the sheet that opens
   asks once, in Arabic and in English, before anything goes.

   Either of the two can delete the other's note, which is how the room
   already worked; the hold and the question are what make it deliberate.

   This file only reads the page and calls the room's own delete functions.
   It never writes to the couple's data itself.
   ========================================================================== */
(function () {
    'use strict';

    var HOLD_MS = 620;      // a press, not a tap
    var MOVE_PX = 12;       // a finger that travels is a scroll, not a hold

    var T = {
        ask: 'أمسح النوتة دي؟',
        askEn: 'Delete this note?',
        body: 'هتتمسح عندكم الاتنين، ومش هترجع تاني.',
        bodyEn: 'It goes for both of you, and it cannot be brought back.',
        del: 'امسح',
        delEn: 'Delete',
        keep: 'سيبها',
        keepEn: 'Keep',
        kinds: {
            letter: 'رسالة',
            moment: 'لحظة',
            sticky: 'نوتة',
            doodle: 'رسمة',
            voice: 'تسجيل',
            sealed: 'رسالة مختومة',
            journal: 'صفحة الكراسة'
        },
        kindsEn: {
            letter: 'Love letter',
            moment: 'Moment',
            sticky: 'Sticky note',
            doodle: 'Doodle',
            voice: 'Voice hello',
            sealed: 'Sealed letter',
            journal: 'Sketchbook page'
        }
    };

    /* --- the sheet ------------------------------------------------------- */

    var sheet = null, sheetKind = null, sheetRun = null;

    function buildSheet() {
        if (sheet) return sheet;
        sheet = document.createElement('div');
        sheet.id = 'zk-hold-sheet';
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-modal', 'true');
        sheet.style.cssText = [
            'position:fixed', 'inset:0', 'z-index:100070', 'display:none',
            'align-items:center', 'justify-content:center', 'padding:22px',
            'background:rgba(46,32,38,.42)', 'backdrop-filter:blur(3px)'
        ].join(';');
        sheet.innerHTML = ''
            + '<div id="zk-hold-card" style="width:100%;max-width:340px;background:#FFFCF6;'
            + 'border:1px solid #F1DCD2;border-radius:26px;padding:22px 20px 18px;'
            + 'box-shadow:0 24px 60px rgba(74,52,60,.28);font-family:inherit">'
            + '  <p id="zk-hold-kind" style="margin:0 0 2px;font-size:10px;letter-spacing:.16em;'
            + 'text-transform:uppercase;color:#B98F84;font-weight:800"></p>'
            + '  <p style="margin:0 0 4px;font-size:19px;font-weight:800;color:#3A2D28;direction:rtl">' + T.ask + '</p>'
            + '  <p style="margin:0 0 10px;font-size:15px;font-weight:700;color:#6B5A54">' + T.askEn + '</p>'
            + '  <p style="margin:0 0 4px;font-size:12.5px;line-height:1.6;color:#8A7570;direction:rtl">' + T.body + '</p>'
            + '  <p style="margin:0 0 16px;font-size:12px;line-height:1.6;color:#A08B85">' + T.bodyEn + '</p>'
            + '  <div style="display:flex;gap:9px">'
            + '    <button type="button" id="zk-hold-keep" style="flex:1;padding:13px 10px;border-radius:16px;'
            + 'border:1px solid #E7D3C8;background:#fff;color:#6B5A54;font-weight:800;font-size:13px">'
            + T.keep + ' · ' + T.keepEn + '</button>'
            + '    <button type="button" id="zk-hold-del" style="flex:1;padding:13px 10px;border-radius:16px;'
            + 'border:1px solid #E7A9A0;background:#C4515A;color:#fff;font-weight:800;font-size:13px">'
            + T.del + ' · ' + T.delEn + '</button>'
            + '  </div>'
            + '</div>';
        document.body.appendChild(sheet);

        sheet.addEventListener('click', function (e) {
            if (e.target === sheet) closeSheet();
        });
        sheet.querySelector('#zk-hold-keep').addEventListener('click', closeSheet);
        sheet.querySelector('#zk-hold-del').addEventListener('click', function () {
            var run = sheetRun;
            closeSheet();
            if (typeof run === 'function') {
                try { run(); } catch (err) { /* the room reports its own failures */ }
            }
        });
        document.addEventListener('keydown', function (e) {
            if (e.key === 'Escape' && sheet && sheet.style.display !== 'none') closeSheet();
        });
        return sheet;
    }

    function openSheet(kind, run) {
        buildSheet();
        sheetKind = kind;
        sheetRun = run;
        var kindEl = sheet.querySelector('#zk-hold-kind');
        if (kindEl) kindEl.textContent = (T.kinds[kind] || '') + ' · ' + (T.kindsEn[kind] || '');
        sheet.style.display = 'flex';
        if (navigator.vibrate) { try { navigator.vibrate(18); } catch (e) { /* no motor, no problem */ } }
    }

    function closeSheet() {
        if (!sheet) return;
        sheet.style.display = 'none';
        sheetKind = null;
        sheetRun = null;
        fired = false;
        heldEl = null;
    }

    /* --- what can be held ------------------------------------------------ */

    function cardId() {
        try {
            if (window.SanctuaryEngine && SanctuaryEngine.getActiveUID) {
                var u = SanctuaryEngine.getActiveUID();
                if (u && u !== 'undefined' && u !== 'null') return u;
            }
        } catch (e) { /* the engine is not up */ }
        return window.currentUser || '';
    }

    // A hold that starts on a button or a field is that control's press, not
    // the card's: reply boxes, the pin field and the play button keep working.
    function onControl(el) {
        return !!(el && el.closest && el.closest(
            'button, a, input, textarea, select, label, .zk-reply-form, .zk-ready-row, .zk-ack-btn'
        ));
    }

    function targetFor(el) {
        if (!el || !el.closest) return null;
        var t;

        // the love letter on the main page
        t = el.closest('#sec-love-notes .g-card');
        if (t) {
            return {
                kind: 'letter',
                el: t,
                run: function () {
                    if (typeof window.deleteCurrentNote === 'function') window.deleteCurrentNote();
                }
            };
        }

        // a moment, on either branch
        t = el.closest('.zk-moment-card[data-moment-id]');
        if (t) {
            return {
                kind: 'moment',
                el: t,
                run: function () {
                    var id = t.getAttribute('data-moment-id');
                    if (window.ZekraCompanion && window.ZekraCompanion.deleteMoment) {
                        window.ZekraCompanion.deleteMoment(id);
                    }
                }
            };
        }

        // the sticky note, the doodle and the voice hello of today
        t = el.closest('.zk-pinned-note[data-side]');
        if (t) return ritualTarget('sticky', 'note', t);

        t = el.closest('.zk-doodle-mini[data-side]');
        if (t) return ritualTarget('doodle', 'doodle', t);

        t = el.closest('.zk-voice-pill[data-voice-side]');
        if (t) return ritualTarget('voice', 'voice', t, t.getAttribute('data-voice-side'));

        // a sealed letter
        t = el.closest('.zk-ow-item[data-ow-id]');
        if (t) {
            return {
                kind: 'sealed',
                el: t,
                run: function () {
                    var id = t.getAttribute('data-ow-id');
                    var all = window.vaultState && Array.isArray(window.vaultState.ow) ? window.vaultState.ow : null;
                    if (!all) return;
                    var at = -1;
                    for (var i = 0; i < all.length; i++) { if (all[i] && all[i].id === id) { at = i; break; } }
                    if (at < 0) return;
                    all.splice(at, 1);
                    try { if (typeof window.svDB === 'function') window.svDB(); } catch (e) { /* saved on the next pass */ }
                    var open = document.getElementById('zk-ow-btn');
                    if (open) open.click();   // redraws the shelf through the room's own pass
                }
            };
        }

        // a sketchbook page: the page number is the handle, so drawing on the
        // paper never fights the hold
        t = el.closest('#journal-page-num');
        if (t) {
            return {
                kind: 'journal',
                el: t,
                run: function () {
                    var cvs = document.getElementById('d-cvs');
                    if (cvs) {
                        var cx = cvs.getContext('2d');
                        if (cx) { cx.setTransform(1, 0, 0, 1, 0, 0); cx.clearRect(0, 0, cvs.width, cvs.height); }
                    }
                    var ta = document.getElementById('journal-typearea');
                    if (ta) ta.value = '';
                    var save = document.getElementById('b-ssk');
                    if (save) save.click();   // the room's own save writes the empty page
                }
            };
        }

        return null;
    }

    function ritualTarget(kind, ritual, el, side) {
        return {
            kind: kind,
            el: el,
            run: function () {
                var s = side || el.getAttribute('data-side') || (window.currentSide === 'B' ? 'B' : 'A');
                if (window.ZekraCompanion && window.ZekraCompanion.deleteRitual) {
                    window.ZekraCompanion.deleteRitual(ritual, s);
                }
            }
        };
    }

    /* --- the gesture ----------------------------------------------------- */

    var timer = null, startEl = null, startX = 0, startY = 0, fired = false;

    function clearHold() {
        if (timer) { clearTimeout(timer); timer = null; }
        startEl = null;
    }

    function onDown(e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        var el = e.target;
        if (onControl(el)) return;
        var target = targetFor(el);
        if (!target) return;

        clearHold();
        fired = false;
        startEl = target;
        startX = e.clientX;
        startY = e.clientY;

        timer = setTimeout(function () {
            timer = null;
            if (!startEl) return;
            fired = true;
            var t = startEl;
            heldEl = t.el || null;
            startEl = null;
            openSheet(t.kind, t.run);
        }, HOLD_MS);
    }

    function onMove(e) {
        if (!startEl) return;
        if (Math.abs(e.clientX - startX) > MOVE_PX || Math.abs(e.clientY - startY) > MOVE_PX) clearHold();
    }

    function onUp() {
        clearHold();
    }

    // After a hold, the release must not also act as a tap on the card that was
    // held. Only that card: the sheet's own buttons are ordinary buttons, and
    // nothing else on the page loses a click because of the gesture.
    var heldEl = null;

    function swallowClick(e) {
        if (!fired) return;
        if (sheet && sheet.contains(e.target)) return;   // the sheet is not the card
        fired = false;
        if (heldEl && heldEl.contains(e.target)) {
            e.preventDefault();
            e.stopPropagation();
        }
    }

    function init() {
        document.addEventListener('pointerdown', onDown, { passive: true });
        document.addEventListener('pointermove', onMove, { passive: true });
        document.addEventListener('pointerup', onUp, { passive: true });
        document.addEventListener('pointercancel', onUp, { passive: true });
        document.addEventListener('scroll', onUp, { passive: true, capture: true });
        document.addEventListener('click', swallowClick, true);
        document.addEventListener('contextmenu', function (e) {
            // the long press is the gesture here, not the browser menu
            if (targetFor(e.target)) e.preventDefault();
        });
    }

    window.ZKNotes = {
        init: init,
        open: openSheet,
        close: closeSheet,
        kindOf: function (el) { var t = targetFor(el); return t ? t.kind : null; }
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
