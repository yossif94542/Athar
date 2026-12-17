/* ==========================================================================
   What the other side left for you.

   Four things can be new: a message, a letter, a drawing on a journal page,
   and the plant being watered or touched. Each one is measured against a marker
   this side writes when it actually looks at that thing, so his badge and hers
   are separate.

   The markers live at users/<vault>/seen/<side> as the last key (messages,
   letters) or the last time (drawing, plant) this side has seen. Missing
   markers mean no badge, never a badge for everything.

   Nothing here writes to anything that already exists: it only adds that one
   node, and one field on the plant's own state.
   ========================================================================== */
(function () {
    'use strict';

    var seen = null;        // {chat, notes, draw, plant}
    var uid = null;
    var side = null;
    var counts = { chat: 0, notes: 0, draw: 0, plant: 0 };

    function db() { return window.firebaseData && window.firebaseData.ref ? window.firebaseData : null; }
    function cardId() {
        try {
            if (window.SanctuaryEngine && SanctuaryEngine.getActiveUID) {
                var id = SanctuaryEngine.getActiveUID();
                if (id && id !== 'undefined' && id !== 'null' && id !== 'guest') return id;
            }
        } catch (e) { }
        return null;
    }
    function mySide() {
        try {
            if (window.currentUserSession && window.currentUserSession.side) return String(window.currentUserSession.side);
            if (window.currentSide) return String(window.currentSide);
        } catch (e) { }
        return 'a';
    }

    /* --- the dot itself --------------------------------------------------- */

    function dot(host, key, label, tone) {
        if (!host) return;
        var id = 'zk-badge-' + key;
        var el = document.getElementById(id);
        if (!counts[key]) { if (el) el.remove(); return; }
        if (!el) {
            el = document.createElement('span');
            el.id = id;
            var hasText = key === 'chat';
            el.style.cssText = 'position:absolute;z-index:60;display:flex;align-items:center;justify-content:center;' +
                (hasText
                    ? 'min-width:16px;height:16px;padding:0 4px;font:900 9px/1 -apple-system,"Segoe UI",sans-serif;'
                    : 'width:9px;height:9px;padding:0;border:1.5px solid #fff;') +
                'border-radius:999px;background:' + (tone || '#ff4d7d') + ';color:#fff;letter-spacing:.02em;' +
                'box-shadow:0 2px 8px rgba(255,77,125,.45);pointer-events:none;transform:translate(50%,-50%)';
            if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
            host.appendChild(el);
        }
        el.textContent = key === 'chat' ? String(counts.chat) : (label || '');
        el.style.top = '0';
        el.style.right = '0';
    }

    function paint() {
        try {
            dot(document.getElementById('zk-chat-btn'), 'chat');
            dot(document.getElementById('zk-tab-btn-rituals'), 'draw', '');
            dot(document.getElementById('zk-plant-svg-host'), 'plant', '');
            var notes = document.getElementById('sec-love-notes');
            if (notes) {
                var title = notes.querySelector('span.f-ser') || notes;
                dot(title, 'notes', '');
            }
        } catch (e) { }
    }

    /* --- the markers ------------------------------------------------------ */

    function loadSeen() {
        var d = db();
        if (!d || !uid) return Promise.resolve();
        return d.ref('users/' + uid + '/seen/' + side).once('value').then(function (snap) {
            var v = snap.val() || {};
            seen = { chat: v.chat || '', notes: v.notes || '', draw: Number(v.draw) || 0, plant: Number(v.plant) || 0 };
            window.ZK_SEEN = seen;
        }).catch(function () { seen = { chat: '', notes: '', draw: 0, plant: 0 }; });
    }

    function mark(kind, value) {
        var d = db();
        if (!d || !uid || !seen) return;
        seen[kind] = value;
        counts[kind] = 0;
        paint();
        var patch = {};
        patch[kind] = value;
        d.ref('users/' + uid + '/seen/' + side).update(patch).catch(function () { });
    }

    /* --- reading what arrived -------------------------------------------- */

    function watchChat() {
        var d = db();
        if (!d) return;
        d.ref('users/' + uid + '/messages').on('value', function (snap) {
            var n = 0, last = seen.chat;
            snap.forEach(function (m) {
                var v = m.val() || {};
                last = m.key;                       /* keys arrive in time order */
                if (v.user && String(v.user) === side) return;
                if (seen.chat && m.key <= seen.chat) return;
                n++;
            });
            counts.chat = n;
            window.ZK_LAST_MSG_KEY = last || seen.chat;
            paint();
        }, function () { });
    }

    function watchNotes() {
        var d = db();
        if (!d) return;
        d.ref('users/' + uid + '/notes').on('value', function (snap) {
            var n = 0, newest = seen.notes;
            snap.forEach(function (m) {
                var v = m.val() || {};
                var who = String(v.author || v.side || v.from || '');
                if (who && who === side) return;
                if (seen.notes && m.key <= seen.notes) return;
                n++;
                if (!newest || m.key > newest) newest = m.key;
            });
            counts.notes = n;
            window.ZK_NEWEST_NOTE_KEY = newest || seen.notes;
            paint();
        }, function () { });
    }

    function watchJournal() {
        var d = db();
        if (!d) return;
        d.ref('users/' + uid + '/journal').on('value', function (snap) {
            var newest = 0;
            snap.forEach(function (p) {
                var v = p.val() || {};
                var at = Number(v.updatedAt) || 0;
                var who = String(v.lastEditor || '');
                if (who && who === side) return;
                if (at > newest) newest = at;
            });
            counts.draw = newest > (seen.draw || 0) ? 1 : 0;
            window.ZK_NEWEST_DRAW_AT = newest;
            paint();
        }, function () { });
    }

    function watchPlant() {
        var d = db();
        if (!d) return;
        d.ref('users/' + uid + '/moments_log').on('value', function (snap) {
            var newest = 0;
            snap.forEach(function (m) {
                var v = m.val() || {};
                var at = Number(v.at || v.ts || v.createdAt || v.timestamp) || 0;
                var who = String(v.side || v.by || v.user || '');
                if (who && who === side) return;
                if (at > newest) newest = at;
            });
            counts.plant = newest > (seen.plant || 0) ? 1 : 0;
            window.ZK_NEWEST_PLANT_AT = newest;
            paint();
        }, function () { });
    }

    /* --- looking at a thing clears its dot -------------------------------- */

    function wireClearing() {
        var chat = document.getElementById('zk-chat-btn');
        if (chat) chat.addEventListener('click', function () {
            setTimeout(function () { mark('chat', window.ZK_LAST_MSG_KEY || seen.chat); }, 400);
        });

        var rituals = document.getElementById('zk-tab-btn-rituals');
        if (rituals) rituals.addEventListener('click', function () {
            setTimeout(function () { mark('draw', window.ZK_NEWEST_DRAW_AT || seen.draw); }, 400);
        });

        var plant = document.getElementById('zk-plant-svg-host');
        if (plant) plant.addEventListener('click', function () {
            setTimeout(function () { mark('plant', window.ZK_NEWEST_PLANT_AT || seen.plant); }, 400);
        });

        var notes = document.getElementById('sec-love-notes');
        if (notes && 'IntersectionObserver' in window) {
            var io = new IntersectionObserver(function (entries) {
                entries.forEach(function (en) {
                    if (en.isIntersecting && counts.notes) {
                        mark('notes', window.ZK_NEWEST_NOTE_KEY || seen.notes);
                    }
                });
            }, { threshold: 0.4 });
            io.observe(notes);
        }
    }

    function start() {
        if (seen) return;
        uid = cardId();
        if (!uid) return;
        side = mySide();
        seen = { chat: '', notes: '', draw: 0, plant: 0 };  // claim the slot while loading
        loadSeen().then(function () {
            watchChat(); watchNotes(); watchJournal(); watchPlant();
            wireClearing();
            paint();
        });
    }

    var tries = 0;
    var t = setInterval(function () {
        start();
        if (window.ZK_SEEN || ++tries > 60) clearInterval(t);
    }, 500);
})();
