/* ==========================================================================
   Arabic that is not the page's language.

   The site is English with Arabic inside it: a name, a note, a story, an alert
   line. Every one of those runs used to be laid out by rules written for Latin
   text, and Latin rules break Arabic:

     letter-spacing   pulls the joined letters apart, so a word stops being a word
     word-spacing     pushes the words apart until a sentence is a list
     text-transform   asks for capitals Arabic does not have
     no isolation     lets a number or a lock emoji jump to the wrong end of the
                      run, so "🔒 كلمة السر غلط" reads backwards

   So: anything that contains Arabic is marked, and marked things are told to lay
   themselves out as Arabic. When the Arabic outweighs the Latin, the element also
   takes an Arabic-first face, because a display face chosen for English has no
   Arabic of its own.

   This works whatever the page direction is. It is not a translation and it
   changes no words: it only stops the layout from fighting the script.
   ========================================================================== */
(function () {
    'use strict';

    var AR = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
    var AR_G = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
    var LAT_G = /[A-Za-z]/g;

    var CSS = [
        /* the script cannot be spaced, capitalised or re-flowed like Latin */
        '[data-zk-ar] {',
        '  letter-spacing: normal !important;',
        '  word-spacing: normal !important;',
        '  text-transform: none !important;',
        '  font-variant: normal !important;',
        '  unicode-bidi: plaintext;',
        '}',
        /* a run that is mostly Arabic gets a face that actually shapes it */
        '[data-zk-ar-major] {',
        '  font-family: "IBM Plex Sans Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, "Geeza Pro", sans-serif !important;',
        '  line-height: 1.85 !important;',
        '}',
        /* numbers and dates are read digit by digit: never spaced out */
        '[data-zk-num] { letter-spacing: normal !important; }'
    ].join('\n');

    function ensureStyle() {
        if (document.getElementById('zk-ar-runs-style')) return;
        var st = document.createElement('style');
        st.id = 'zk-ar-runs-style';
        st.textContent = CSS;
        (document.head || document.documentElement).appendChild(st);
    }

    function count(s, re) {
        var m = s.match(re);
        return m ? m.length : 0;
    }

    /* a date or a bare number: no display spacing, ever */
    function looksNumeric(s) {
        var t = String(s).trim();
        if (!t) return false;
        return /^[\d\u0660-\u0669][\d\s:\/\-.,\u0660-\u0669]*$/.test(t) && /\d/.test(t);
    }

    function markElement(el) {
        if (!el || el.nodeType !== 1) return;
        var t = el.textContent || '';
        if (!t.trim()) return;
        if (AR.test(t)) {
            if (!el.hasAttribute('data-zk-ar')) el.setAttribute('data-zk-ar', '');
            var ar = count(t, AR_G), lat = count(t, LAT_G);
            if (ar > lat) {
                if (!el.hasAttribute('data-zk-ar-major')) el.setAttribute('data-zk-ar-major', '');
            } else if (el.hasAttribute('data-zk-ar-major')) {
                el.removeAttribute('data-zk-ar-major');
            }
            return;
        }
        if (looksNumeric(t) && !el.hasAttribute('data-zk-num')) el.setAttribute('data-zk-num', '');
    }

    /* Only the elements that hold text are worth looking at, and the text itself
       says whether it is Arabic. Walking text nodes is the cheap way round: on the
       room's page a full pass costs a few milliseconds instead of fifty. */
    function scan(root) {
        if (!root) return;
        var seen = new Set();
        var once = function (el) {
            if (!el || el.nodeType !== 1 || seen.has(el)) return;
            seen.add(el);
            markElement(el);
        };
        if (root.nodeType === 3) { once(root.parentElement); return; }
        if (root.nodeType !== 1 && root.nodeType !== 9) return;
        if (root.nodeType === 1) once(root);
        var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
        var n;
        while ((n = walker.nextNode())) once(n.parentElement);
    }

    var pending = null, queued = [];
    function schedule(nodes) {
        for (var i = 0; i < nodes.length; i++) queued.push(nodes[i]);
        if (pending) return;
        pending = (window.requestAnimationFrame || function (f) { return setTimeout(f, 16); })(function () {
            pending = null;
            var list = queued; queued = [];
            for (var j = 0; j < list.length; j++) {
                try { scan(list[j]); } catch (e) { }
            }
        });
    }

    function start() {
        ensureStyle();
        scan(document.body || document.documentElement);
        if (typeof MutationObserver === 'undefined') return;
        var mo = new MutationObserver(function (records) {
            var add = [];
            for (var i = 0; i < records.length; i++) {
                var r = records[i];
                if (r.type === 'childList') {
                    for (var j = 0; j < r.addedNodes.length; j++) {
                        var a = r.addedNodes[j];
                        if (a.nodeType === 1 || a.nodeType === 3) add.push(a);
                    }
                } else if (r.type === 'characterData' && r.target) {
                    add.push(r.target);
                }
            }
            if (add.length) schedule(add);
        });
        mo.observe(document.body || document.documentElement, { childList: true, subtree: true, characterData: true });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();

    window.ZK_ARABIC_RUNS = { scan: scan, refresh: function () { scan(document.body); } };
})();
