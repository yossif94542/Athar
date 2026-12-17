/* ==========================================================================
   Theme switcher.

   The couple's own page plus the themes the picker offers. Nothing is applied
   until a couple chooses one, and choosing "Our page" removes the attribute,
   so the default is byte-identical to the page they already have.

   Night and Clay are still in theme-lab.css and still named here, but they are
   not offered in the picker for now: a theme nobody can switch back from is
   worse than no theme at all, so a stored choice that the picker does not show
   falls back to the couple's own page.
   ========================================================================== */
(function () {
    var KEY = 'zk_theme_choice';
    var NAMES = {
        '': 'Our page',
        paper: 'Paper & Ink',
        night: 'Night',
        clay: 'Clay & Olive'
    };
    var OFFERED = ['', 'paper', 'clay'];

    function stored() {
        try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; }
    }

    function read() {
        var v = stored();
        if (!NAMES.hasOwnProperty(v)) return '';
        return OFFERED.indexOf(v) === -1 ? '' : v;
    }

    function apply(id) {
        if (id) {
            document.documentElement.setAttribute('data-zk-theme', id);
        } else {
            document.documentElement.removeAttribute('data-zk-theme');
        }
    }

    function mark() {
        var current = read();
        document.querySelectorAll('.zk-theme-pick button').forEach(function (b) {
            b.classList.toggle('on', (b.getAttribute('data-theme-id') || '') === current);
        });
    }

    function choose(id) {
        if (OFFERED.indexOf(id) === -1) return;
        try { localStorage.setItem(KEY, id); } catch (e) { }
        apply(id);
        mark();
    }

    window.zkChooseTheme = choose;

    // apply before the page paints, so there is no flash of the wrong ground
    apply(read());

    document.addEventListener('DOMContentLoaded', function () {
        var host = document.getElementById('zk-theme-pick');
        if (host) {
            host.addEventListener('click', function (e) {
                var b = e.target.closest('button[data-theme-id]');
                if (!b || b.hasAttribute('hidden')) return;
                choose(b.getAttribute('data-theme-id') || '');
            });
        }
        mark();
    });
})();
