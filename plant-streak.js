/* ==========================================================================
   The plant, as the streak it is.

   The living plant grows with every five sweet notes the two of them write to
   each other: seven stages, from a seed in the soil to a bush in full bloom,
   at thirty notes.

   The dead branch is where the problems are kept. It is a separate shoot out
   of the same soil, drawn by hand like the plant, and it hangs over the pot's
   left edge only while a tender note is still unanswered. A problem counts as
   hanging until the other side answers it, which is what a reply on the note
   means. One problem is the short arc, two sag a little further, three hang
   as the long low one.

   The drawings are the couple's own: nine images, used as they are. Nothing
   here redraws them. What this file does is put them in layers, hold the pot
   at one size and on one line, and move the two layers when the counts move.

   This file only draws and only reads. It never writes to the couple's data,
   never adds a control, and never touches anything outside the plant, its own
   two hosts and the room's title.
   ========================================================================== */
(function () {
    'use strict';

    // seven stages, one for every five sweet notes
    var STAGE_AT = [0, 5, 10, 15, 20, 25, 30];
    var LEAF_MAX = 6;                 // six leaves, then the bush blooms
    var FLOWER_AT = STAGE_AT[6];
    var DEAD_MAX = 3;

    /* --- the drawings ---------------------------------------------------- */

    // Each image is measured once, in its own pixels: the width of the pot at
    // its rim, the rim's centre, the rim's top edge, and the row where the pot
    // meets its stand. Everything else is worked out from those four numbers,
    // so the pot is one size and stands on one line at every stage.
    //
    // soil is the row where the plant goes into the soil, which is where it
    // bends. The pot and its stand are furniture and never move; only what is
    // above this row does. The seed has no plant above the soil yet, so it has
    // no row to bend at.
    var ART = [
        { src: 'plant/1-seed.png',   w: 482, h: 621,  rim: 478, cx: 240.5, top: 148, base: 395, soil: 0,   eyeX: 240.5, eyeY: 330.9, span: 154.6 },
        { src: 'plant/2-sprout.png', w: 430, h: 635,  rim: 420, cx: 215.0, top: 150, base: 415, soil: 173, eyeX: 214.9, eyeY: 352.0, span: 135.0 },
        { src: 'plant/3-bud.png',    w: 546, h: 1037, rim: 524, cx: 262.0, top: 510, base: 770, soil: 507, eyeX: 262.4, eyeY: 726.3, span: 181.6 },
        { src: 'plant/4-buds.png',   w: 815, h: 1045, rim: 471, cx: 406.5, top: 552, base: 800, soil: 568, eyeX: 406.1, eyeY: 757.1, span: 162.6 },
        { src: 'plant/5-blooms.png', w: 531, h: 897,  rim: 373, cx: 262.5, top: 498, base: 735, soil: 511, eyeX: 262.3, eyeY: 617.7, span: 135.6 },
        { src: 'plant/6-fuller.png', w: 632, h: 987,  rim: 392, cx: 311.0, top: 593, base: 825, soil: 585, eyeX: 310.4, eyeY: 705.1, span: 150.3 },
        { src: 'plant/7-full.png',   w: 830, h: 956,  rim: 436, cx: 416.0, top: 510, base: 740, soil: 536, eyeX: 416.3, eyeY: 693.7, span: 149.0 }
    ];

    /* The face he drew, laid on the pot in the place of the face already in the
       drawing. Both are measured, not guessed: eyeX/eyeY/span on each stage are
       the centre of his pot's two eyes and the distance between them, and
       span/w/h/mid/eye below are the same three things on the sprite. The
       sprite is scaled until its eyes are as far apart as his, then moved until
       their centres coincide, so the eyes land on his dots and the cheeks on
       his cheeks. The baked face is taken out underneath (the -noface
       drawings), so one pot never wears two faces.

       span is the eye-to-eye distance in the drawing's own pixels, w and h its
       size, mid where the eyes' centre falls across its width and eye where
       their line falls down its height. */
    var FACES = {
        sleepy: 'plant/face-sleepy.png',
        anxious: 'plant/face-anxious.png'
    };

    var FACE_FIT = {
        sleepy: { w: 326, h: 171, span: 184.3, mid: 0.4996, eye: 0.5573 },
        anxious: { w: 310, h: 188, span: 156.3, mid: 0.4998, eye: 0.4960 }
    };

    // the dead branch: cut end first, in the image's own pixels
    var DEAD = [
        { src: 'plant/dead-1.png', w: 552, h: 451, cut: [551, 366.5] },
        { src: 'plant/dead-2.png', w: 651, h: 330, cut: [650, 193.0] }
    ];

    // The room gives the plant 200 by 220, the orb gives it the circle. The pot
    // is what is held equal across the seven: a pot that changes size between
    // stages reads as a fault, a pot a few pixels taller reads as hand-drawn.
    var BOXES = {
        room: { w: 200, h: 220, pot: 94, potH: 54, deadW: 1.00, cutIn: 50, cutDrop: 5 },
        orb:  { w: 58,  h: 58,  pot: 21, potH: 12 }
    };

    function layout(a, box) {
        var sx = box.pot / a.rim;
        // the same scale both ways, give or take the eight per cent his hand
        // varies from pot to pot, so no pot is stretched out of shape
        var sy = Math.min(sx * 1.08, Math.max(sx * 0.92, box.potH / (a.base - a.top)));
        return { sx: sx, sy: sy, w: a.w * sx, h: a.h * sy };
    }

    // the line every pot stands on: the deepest stand sets it
    function baseline(box) {
        var low = 0;
        ART.forEach(function (a) {
            var l = layout(a, box);
            low = Math.max(low, (a.h - a.base) * l.sy);
        });
        return box.h - low;
    }

    function px(n) { return n.toFixed(1) + 'px'; }

    // The room's box is only as tall as the stage it is holding. With one fixed
    // height the seed sat at the bottom of a tall empty card; here the box
    // grows with the plant while the pot keeps its width and its foot keeps its
    // place, so nothing about the pot changes between stages.
    var PAD_TOP = 6;

    function stageHeight(a, box) { return layout(a, box).h + PAD_TOP; }
    function stageBase(a, box) { return PAD_TOP + a.base * layout(a, box).sy; }

    // one image, placed so its pot's centre is the box's centre and its pot's
    // foot is on the line. Where the drawing has a plant above the soil, the
    // image goes in twice: once clipped to everything above the soil row and
    // once to everything below it. The halves are the same picture cut at one
    // line, and only the stem crosses that line, so they meet with no seam
    // while the top half bends and the pot stays level.
    function layer(a, box, cls) {
        var l = layout(a, box), base = box === BOXES.room ? stageBase(a, box) : baseline(box);
        var style = '--w:' + px(l.w) + ';--h:' + px(l.h) +
            ';--dx:' + px(box.w / 2 - a.cx * l.sx) + ';--dy:' + px(base - a.base * l.sy);
        // the pot without its face, when a face of his is going on top of it
        var potSrc = face && FACES[face] ? a.src.replace(/\.png$/, '-noface.png') : a.src;
        var img = '<img src="' + a.src + '" alt="" draggable="false">';
        var body = '<img src="' + potSrc + '" alt="" draggable="false">';
        if (a.soil) {
            style += ';--soil:' + (a.soil / a.h * 100).toFixed(2) + '%' +
                ';--stem:' + (a.cx / a.w * 100).toFixed(2) + '%';
            body = '<div class="zk-part zk-part-top">' + img + '</div>' +
                '<div class="zk-part zk-part-base"><img src="' + potSrc + '" alt="" draggable="false"></div>';
        }
        return '<div class="zk-layer ' + cls + '" style="' + style + '">' + body + '</div>';
    }

    // the dead branch, cut end planted in the soil at the pot's left, hanging
    // out over that edge
    // the face sits on the pot, placed from the same four numbers the pot is
    // placed from, so it stays on the pot at every stage
    function faceLayer(a, box) {
        var fit = face && FACES[face] ? FACE_FIT[face] : null;
        if (!fit) return '';
        var l = layout(a, box), base = box === BOXES.room ? stageBase(a, box) : baseline(box);
        var s = a.span * l.sx / fit.span;      // one sprite pixel, in the box's
        var fw = fit.w * s, fh = fit.h * s;
        var cx = box.w / 2 + (a.eyeX - a.w / 2) * l.sx;
        var eyeY = base - (a.base - a.eyeY) * l.sy;
        var fy = eyeY - fit.eye * fh;
        return '<img class="zk-face" src="' + FACES[face] + '" alt="" draggable="false" ' +
            'style="--fw:' + px(fw) + ';--fh:' + px(fh) + ';--fx:' + px(cx - fw * fit.mid) +
            ';--fy:' + px(fy) + '" onerror="this.parentNode.removeChild(this)">';
    }

    function deadLayer(a, box, level, cls) {
        var d = DEAD[level >= DEAD_MAX ? 1 : 0];
        var l = layout(a, box), base = box === BOXES.room ? stageBase(a, box) : baseline(box);
        var s = box.deadW * box.pot / d.w;
        var rimY = base - (a.base - a.top) * l.sy;
        var sag = level >= DEAD_MAX ? 4 : level === 2 ? 2.2 : 0;
        return '<div class="zk-layer zk-layer-dead' + (cls ? ' ' + cls : '') +
            '" style="--w:' + px(d.w * s) + ';--h:' + px(d.h * s) +
            ';--dx:' + px(box.w / 2 - box.cutIn - d.cut[0] * s) +
            ';--dy:' + px(rimY + box.cutDrop - d.cut[1] * s) +
            ';--ox:' + px(d.cut[0] * s) + ';--oy:' + px(d.cut[1] * s) +
            ';--sag:' + sag + 'deg">' +
            '<img src="' + d.src + '" alt="" draggable="false"></div>';
    }

    // The plant grows on the room's light: every memory, plan, daily ritual,
    // sweet note and daily light the two of them earn. Sweet notes used to be
    // the only thing it read, which made the five daily check-ins move a number
    // beside the plant and never the plant itself. One table now, and the light
    // is what it is measured in. The old table stays exported for anything that
    // still asks for the note count.
    var GROWTH_AT = [0, 6, 16, 30, 50, 75, 110];

    // null until the room hands over the couple's light; until then the plant
    // reads the sweet-note count, so a page without the companion still draws.
    var growth = null;

    function setGrowth(points) {
        var n = Number(points);
        var next = isFinite(n) ? Math.max(0, Math.round(n)) : null;
        if (next === growth) return;
        growth = next;
        paint(true);
    }

    function growthTable() { return growth == null ? STAGE_AT : GROWTH_AT; }

    function growthValue() {
        return growth == null ? Math.max(0, Math.round(getCounts().sunny || 0)) : growth;
    }

    // what the growth number means for the drawing
    function stageOf(points) {
        var t = growthTable();
        var i = 0;
        while (i < t.length - 1 && points >= t[i + 1]) i++;
        return i;
    }

    // the seven stages, named in plain English: his approved five, and two for
    // the stages his five did not reach
    var STAGE_NAMES = ['Seed', 'Sprout', 'Leafy', 'Budding', 'First roses', 'In bloom', 'Full bloom'];

    // The room's meter and the drawing are the same table read the same way, so
    // the label cannot say one thing while the plant shows another.
    function meterFor(points) {
        var t = growthTable();
        var n = Math.max(0, Math.round(points || 0));
        var i = stageOf(n);
        var nextAt = i < t.length - 1 ? t[i + 1] : null;
        var pct = 100;
        if (nextAt !== null) {
            var span = Math.max(1, nextAt - t[i]);
            pct = Math.max(14, Math.min(96, Math.round(((n - t[i]) / span) * 100)));
        }
        var hint;
        var unit = growth == null ? 'sweet note' : 'light';
        var unitPlural = growth == null ? 'sweet notes' : 'light';
        if (nextAt === null) {
            hint = 'Full bloom \u00b7 ' + t[t.length - 1] + ' ' + unit + '.';
        } else {
            var left = nextAt - n;
            hint = left + ' more ' + (left === 1 ? unit : unitPlural) + ' to ' + STAGE_NAMES[i + 1] + '.';
        }
        return {
            stage: i,
            level: i + 1,
            of: t.length,
            name: STAGE_NAMES[i],
            at: t[i],
            nextAt: nextAt,
            pct: pct,
            sunny: n,
            points: n,
            unit: unit,
            hint: hint
        };
    }

    // the label and the bar, written from the count the plant itself is drawn
    // from. The hint is left to the room, which knows when the plant is resting.
    var resting = false;
    var face = null;

    function setResting(v) { resting = !!v; }

    // The face is changed in place, not by drawing the plant again: redrawing
    // would put the bend back to level and it would snap instead of leaning.
    function setFace(name) {
        var next = FACES[name] ? name : null;
        if (next === face) return;
        face = next;
        var st = stateFor(getCounts());
        var a = ART[st.stage];
        var layers = document.querySelector('#zk-plant-svg-host .zk-plant-layers');
        if (!layers) return;
        var old = layers.querySelector('.zk-face');
        if (old && old.parentNode) old.parentNode.removeChild(old);
        var potImg = layers.querySelector('.zk-part-base img') ||
            layers.querySelector('.zk-layer-plant > img');
        if (potImg) potImg.src = face ? a.src.replace(/\.png$/, '-noface.png') : a.src;
        if (face) layers.insertAdjacentHTML('beforeend', faceLayer(a, BOXES.room));
    }

    function syncMeter() {
        var m = meterFor(growthValue());
        var label = document.getElementById('zk-pet-stage-label');
        if (label) label.textContent = 'Stage ' + m.level + ' of ' + m.of + ' \u00b7 ' + m.name;
        var fill = document.getElementById('zk-pet-growth-fill');
        if (fill) fill.style.width = m.pct + '%';
        var hint = document.getElementById('zk-pet-stage-hint');
        if (hint) hint.textContent = resting ? 'Resting softly \u2014 never loses growth.' : m.hint;
        return m;
    }

    function stateFor(opts) {
        var sunny = Math.max(0, Math.round(
            (opts && typeof opts.light === 'number') ? opts.light : (opts.sunny || 0)
        ));
        var hanging = Math.max(0, Math.round(opts.hanging || 0));
        var stage = stageOf(sunny);
        return {
            sunny: sunny,
            hanging: hanging,
            stage: stage,
            leaves: stage,
            flower: stage >= STAGE_AT.length - 1,
            dead: Math.min(DEAD_MAX, hanging),
            mode: opts.mode === 'room' ? 'room' : 'orb'
        };
    }

    function drawPlant(opts) {
        opts = opts || {};
        var st = stateFor(opts);
        var box = BOXES[st.mode];
        var deadLevel = opts.deadLevel == null ? st.dead : Math.min(DEAD_MAX, opts.deadLevel);

        var boxStyle = st.mode === 'room' ? ' style="--boxh:' + px(stageHeight(ART[st.stage], box)) + '"' : '';
        var s = '<div class="zk-plant-drawing" data-stage="' + st.stage + '" data-flower="' + (st.flower ? 1 : 0) +
            '" data-dead="' + st.dead + '" data-mode="' + st.mode + '"' + boxStyle + '>' +
            '<div class="zk-plant-layers"' + (st.mode === 'room' ? ' data-dead="' + deadLevel + '"' : '') + '>';
        s += layer(ART[st.stage], box, 'zk-layer-plant' + (opts.stageChanged ? ' is-new-stage' : ''));
        if (st.mode === 'room' && deadLevel) s += deadLayer(ART[st.stage], box, deadLevel, opts.deadCls || '');
        if (st.mode === 'room') s += faceLayer(ART[st.stage], box);
        s += '</div></div>';
        return s;
    }

    window.ZKPlant = {
        draw: drawPlant,
        LEAF_MAX: LEAF_MAX,
        STAGE_AT: STAGE_AT,
        FLOWER_AT: FLOWER_AT,
        STAGE_NAMES: STAGE_NAMES,
        meterFor: meterFor,
        syncMeter: syncMeter,
        setResting: setResting,
        setFace: setFace,
        FACES: FACES,
        counts: getCounts,
        stateFor: stateFor,
        setGrowth: setGrowth,
        growthValue: growthValue,
        GROWTH_AT: GROWTH_AT
    };


    /* --- the couple's two counts ----------------------------------------- */

    // sunny: every note on the living branch. hanging: a tender note that has
    // not been closed yet, and only the side that raised it can close it.
    var counts = null;
    var sources = { users: null, cards: null };
    var listening = false;

    function cardId() {
        try {
            if (window.SanctuaryEngine && typeof SanctuaryEngine.getActiveUID === 'function') {
                var u = SanctuaryEngine.getActiveUID();
                if (u && u !== 'undefined' && u !== 'null') return u;
            }
        } catch (e) { /* the engine is not up yet */ }
        if (window.currentUser && window.currentUser !== 'undefined' && window.currentUser !== 'null') {
            return window.currentUser;
        }
        return '';
    }

    function recount() {
        var byId = {};
        [sources.users, sources.cards].forEach(function (obj) {
            if (!obj || typeof obj !== 'object') return;
            Object.keys(obj).forEach(function (k) {
                var item = obj[k];
                if (!item || typeof item !== 'object' || !item.text) return;
                byId[item.id || k] = item;
            });
        });
        var sunny = 0, hanging = 0;
        Object.keys(byId).forEach(function (k) {
            var m = byId[k];
            if (m.tone === 'warmth') sunny++;
            else if (m.tone === 'tender' && !m.acceptedAt) hanging++;
        });
        counts = { sunny: sunny, hanging: hanging };
    }

    function listen() {
        if (listening || !window.firebaseData || !window.firebaseData.ref) return false;
        var id = cardId();
        if (!id) return false;
        listening = true;
        try {
            window.firebaseData.ref('users/' + id + '/moments_log').on('value', function (snap) {
                sources.users = snap.val() || {};
                recount();
                paint();
            }, function () { /* not signed in yet, or no access: the badge below still counts */ });
            window.firebaseData.ref('cards/' + id + '/moments_log').on('value', function (snap) {
                sources.cards = snap.val() || {};
                recount();
                paint();
            }, function () {});
        } catch (e) {
            listening = false;
        }
        return listening;
    }

    // before the couple's notes arrive, the room's own sunny count is the same
    // number, already computed by the page
    function getCounts() {
        if (counts) return counts;
        var sunny = 0;
        var el = document.getElementById('zk-branch-count-sunny');
        if (el) sunny = parseInt(String(el.textContent || '').replace(/[^0-9]/g, ''), 10) || 0;
        return { sunny: sunny, hanging: 0 };
    }

    /* --- putting it on the page ------------------------------------------ */

    var painting = false;
    var last = null;          // what the plant showed last time, so a change
                              // can be animated instead of just swapped in
    var lastKey = null;       // the counts the drawing was built for
    var retract = { level: 0, until: 0 };

    function paint(force) {
        if (painting) return;
        painting = true;
        try {
            var c = getCounts();
            var now = Date.now();
            var g = growthValue();
            var stateKey = g + '/' + c.hanging;

            // nothing has changed since the drawing went in: leave it alone,
            // so an animation that is still playing is not cut off
            if (!force && stateKey === lastKey) {
                // the page rewrites the plant's own host on its own schedule;
                // if the drawing has been wiped out, put it back
                var orbHost = document.getElementById('zk-floating-pet-emoji');
                var roomHost = document.getElementById('zk-plant-svg-host');
                var intact = (!orbHost || orbHost.querySelector('.zk-plant-drawing')) &&
                    (!roomHost || roomHost.querySelector('.zk-plant-drawing'));
                if (!intact) {
                    lastKey = null;
                } else if (retract.level && now >= retract.until) {
                    retract.level = 0;
                    lastKey = null;
                } else {
                    return;
                }
            }

            var drawDead = c.hanging ? Math.min(DEAD_MAX, c.hanging) : 0;
            var deadCls = '';
            if (last) {
                if (drawDead > last.dead) deadCls = 'is-droop';
                else if (drawDead < last.dead) {
                    if (drawDead === 0) {
                        retract.level = last.dead;
                        retract.until = now + 520;
                        deadCls = 'is-retract';
                    } else deadCls = 'is-lift';
                }
            }
            if (!drawDead && retract.level && now < retract.until) {
                drawDead = retract.level;
                deadCls = 'is-retract';
            }

            var leaves = stageOf(g);
            var newLeaf = last && leaves > last.leaves ? leaves - 1 : -1;
            var bloomNew = !!(last && leaves >= LEAF_MAX && !last.flower);

            var key = stateKey + '/' + (drawDead || 0) + '/' + (deadCls || '-') + '/' + newLeaf + '/' + (bloomNew ? 1 : 0);

            // the stage that was there a moment ago stays under the new one
            // while it fades, so a stage change never blinks
            function ensure(host, svg, mode, stageChanged) {
                if (!host) return;
                var cur = host.querySelector('.zk-plant-drawing');
                if (cur && cur.getAttribute('data-key') === key && cur.getAttribute('data-mode') === mode) return;
                var prev = stageChanged && cur ? cur.querySelector('.zk-layer-plant') : null;
                host.innerHTML = svg;
                var made = host.querySelector('.zk-plant-drawing');
                if (!made) return;
                made.setAttribute('data-key', key);
                if (prev) {
                    prev.classList.add('is-ghost');
                    var layers = made.querySelector('.zk-plant-layers');
                    if (layers) layers.insertBefore(prev, layers.firstChild);
                }
            }

            var stageChanged = !!(last && leaves !== last.leaves);

            ensure(document.getElementById('zk-floating-pet-emoji'),
                drawPlant({ sunny: g, mode: 'orb' }), 'orb');
            ensure(document.getElementById('zk-plant-svg-host'),
                drawPlant({
                    sunny: g,
                    hanging: c.hanging,
                    mode: 'room',
                    deadLevel: drawDead,
                    deadCls: deadCls,
                    stageChanged: stageChanged
                }), 'room', stageChanged);

            // the label and the bar follow the same count the drawing was made
            // from, so the room cannot show two different plants
            syncMeter();

            last = { sunny: g, leaves: leaves, flower: leaves >= LEAF_MAX, dead: Math.min(DEAD_MAX, c.hanging) };
            lastKey = stateKey;

            // and once more when a retraction has finished
            if (retract.level && now < retract.until) {
                setTimeout(function () { paint(true); }, (retract.until - now) + 40);
            }
        } finally {
            painting = false;
        }
    }

    function watch(el, opts) {
        if (!el || !window.MutationObserver) return;
        var mo = new MutationObserver(function () { paint(); });
        mo.observe(el, opts);
    }

    function start() {
        paint();

        var orb = document.getElementById('zk-floating-pet');
        if (orb) watch(orb, { childList: true, subtree: true, characterData: true });

        var host = document.getElementById('zk-plant-svg-host');
        if (host) watch(host, { childList: true, subtree: true });

        var modal = document.getElementById('zk-corner-modal');
        if (modal) watch(modal, { childList: true, subtree: true });

        // the page's own database and the couple's notes land after the first
        // paint, so this looks for them for a few seconds and then keeps the
        // cached count
        if (!listen()) {
            var tries = 0;
            var timer = setInterval(function () {
                tries++;
                if (listen() || tries > 40) clearInterval(timer);
            }, 250);
        }
        [400, 1200, 3000, 6000].forEach(function (ms) { setTimeout(paint, ms); });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
})();

/* ==========================================================================
   The branch cards react to the two counts, and then stop.
   A new sweet note opens the bud and warms the card. A new thing to talk
   about sags the twig. The last one answered lifts the twig and lets it rest.
   Nothing loops, nothing runs on a timer, and all of it is off when the
   reader asks for reduced motion.
   ========================================================================== */
(function () {
    'use strict';

    var SUN = document.getElementById('zk-branch-sunny');
    var TALK = document.getElementById('zk-branch-talk');
    var cSun = document.getElementById('zk-branch-count-sunny');
    var cTalk = document.getElementById('zk-branch-count-talk');
    if (!SUN || !TALK || !cSun || !cTalk) return;

    var reduce = false;
    try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

    function n(el) {
        return parseInt(String(el.textContent || '0').replace(/[^0-9]/g, ''), 10) || 0;
    }

    function fire(el, cls, ms) {
        if (reduce) return;
        el.classList.remove(cls);
        void el.offsetWidth;
        el.classList.add(cls);
        if (el.__zkBranchTimer) clearTimeout(el.__zkBranchTimer);
        el.__zkBranchTimer = setTimeout(function () { el.classList.remove(cls); }, ms);
    }

    function watch(el, up, down) {
        var last = n(el);
        var armed = false;
        var mo = new MutationObserver(function () {
            var now = n(el);
            if (now === last) return;
            var delta = now - last;
            last = now;
            if (!armed) return;                       // the first paint is not a change
            if (delta > 0) fire(up.el, up.cls, up.ms);
            else fire(down.el, down.cls, down.ms);
        });
        mo.observe(el, { childList: true, characterData: true, subtree: true });
        setTimeout(function () { armed = true; }, 1600);
    }

    watch(cSun,
        { el: SUN, cls: 'is-note-added', ms: 1000 },
        { el: SUN, cls: 'is-settling', ms: 700 });
    watch(cTalk,
        { el: TALK, cls: 'is-problem-added', ms: 1000 },
        { el: TALK, cls: 'is-problem-cleared', ms: 1150 });
})();

/* ==========================================================================
   The rose has a mood, and the mood is read, never set
   Nothing here is a switch someone has to remember to flip. The mood falls
   out of three things the page already knows: when someone last did something,
   whether a thing to talk about is still open, and which stage the plant is on.
   Nothing ever goes backwards: a stage cannot fall, and a quiet week makes the
   rose sleepy, never smaller and never dead.
   ========================================================================== */
(function () {
    'use strict';

    /* The one place to change what counts as an interaction. Opening the page
       is off on purpose: opening alone would make this a morning scroll. */
    var INTERACTION = {
        pageOpen: false,
        note: true,
        reply: true,
        light: true
    };

    var KEY = 'zk_mood_v1';
    var HOST = '#zk-plant-svg-host';

    function read() {
        try {
            var raw = localStorage.getItem(KEY);
            var o = raw ? JSON.parse(raw) : null;
            if (!o || typeof o !== 'object') o = {};
            if (!o.sides || typeof o.sides !== 'object') o.sides = {};
            return o;
        } catch (e) { return { sides: {} }; }
    }

    function write(o) {
        try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {}
    }

    function record(side) {
        var o = read();
        o.lastAt = Date.now();
        write(o);
    }

    function num(el) { return el ? (parseInt(String(el.textContent || '').replace(/[^0-9]/g, ''), 10) || 0) : 0; }

    function stageNow() {
        try {
            var c = window.ZKPlant && window.ZKPlant.counts ? window.ZKPlant.counts() : null;
            return window.ZKPlant.stateFor({ sunny: c ? c.sunny : 0, hanging: c ? c.hanging : 0 }).stage;
        } catch (e) { return 0; }
    }

    function hangingNow() {
        return num(document.getElementById('zk-branch-count-talk'));
    }

    // whether the other side has been in today is not ours to store: the page
    // keeps one record for the two of them, and this only reads it. Without
    // that module nothing moves and nothing breaks.
    function otherWasThere() {
        try {
            var p = window.ZekraPresence;
            if (!p || typeof p.otherWasThere !== 'function') return false;
            var id = cardId();
            if (!id) return false;
            return !!p.otherWasThere(id);
        } catch (e) { return false; }
    }

    function markSelf() {
        try {
            var p = window.ZekraPresence;
            if (!p || typeof p.markSelf !== 'function') return;
            var id = cardId();
            if (id) p.markSelf(id);
        } catch (e) { /* the record is his to deploy; until then this is quiet */ }
    }

    /* --- the mood itself ------------------------------------------------- */

    function mood() {
        var o = read();
        var hanging = hangingNow();
        var stage = stageNow();
        if (typeof o.lastStage === 'number' && stage > o.lastStage) return { name: 'celebrating', stage: stage };
        if (hanging > 0) return { name: 'anxious', stage: stage };
        var lastAt = o.lastAt || 0;
        var startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
        if (!lastAt || lastAt < startOfToday.getTime()) return { name: 'sleepy', stage: stage };
        return { name: 'happy', stage: stage };
    }

    var celebrated = false;

    function paintMood() {
        var host = document.querySelector(HOST);
        if (!host) return null;
        var m = mood();
        if (m.name === 'celebrating' && !celebrated) {
            celebrated = true;
            moment('is-celebrating', 2400);
            var o = read();
            o.lastStage = Math.max(typeof o.lastStage === 'number' ? o.lastStage : 0, m.stage);
            write(o);
            m = mood();
        }
        if (host.getAttribute('data-mood') !== m.name) host.setAttribute('data-mood', m.name);
        if (window.ZKPlant && window.ZKPlant.setFace) {
            window.ZKPlant.setFace(m.name === 'sleepy' || m.name === 'anxious' ? m.name : null);
        }
        return m;
    }

    /* --- a moment that passes -------------------------------------------- */

    function moment(cls, ms) {
        var host = document.querySelector(HOST);
        if (!host) return;
        var reduce = false;
        try { reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
        if (reduce) return;
        host.classList.remove(cls);
        void host.offsetWidth;
        host.classList.add(cls);
        if (host.__zkMoodTimer) clearTimeout(host.__zkMoodTimer);
        host.__zkMoodTimer = setTimeout(function () { host.classList.remove(cls); }, ms);
    }

    /* --- what wakes it ---------------------------------------------------- */

    function bindLight() {
        ['zk-btn-pocket-hug', 'zk-plant-svg-host'].forEach(function (id) {
            var el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('click', function () { if (INTERACTION.light) record(); });
            el.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') { if (INTERACTION.light) record(); }
            });
        });
    }

    function bindReplies() {
        document.addEventListener('submit', function (e) {
            var f = e.target;
            if (!f || !f.closest) return;
            if (f.closest('#zk-branch-feed, #zk-moments-feed, #zk-branch-form, #zk-moments-form')) {
                if (INTERACTION.reply) record();
            }
        }, true);
    }

    function watchCounts() {
        var pairs = [
            { el: document.getElementById('zk-branch-count-sunny'), kind: 'note' },
            { el: document.getElementById('zk-branch-count-talk'), kind: 'note' }
        ];
        pairs.forEach(function (p) {
            if (!p.el) return;
            var last = num(p.el);
            var armed = false;
            new MutationObserver(function () {
                var now = num(p.el);
                if (now === last) return;
                var up = now > last;
                last = now;
                if (!armed) { paintMood(); return; }
                if (p.kind === 'note' && up && INTERACTION.note) {
                    record();
                    moment('is-happy', 1300);
                }
                if (p.el.id === 'zk-branch-count-talk' && !up) {
                    record();                        // a note was closed: the branch lifts
                    moment('is-relieved', 1500);
                }
                paintMood();
            }).observe(p.el, { childList: true, characterData: true, subtree: true });
            setTimeout(function () { armed = true; }, 1600);
        });
    }

    /* --- start ------------------------------------------------------------ */

    function start() {
        var o = read();
        if (INTERACTION.pageOpen) record();
        var stage = stageNow();
        if (typeof o.lastStage === 'number' && stage > o.lastStage) {
            moment('is-celebrating', 2400);
        }
        o.lastStage = Math.max(typeof o.lastStage === 'number' ? o.lastStage : 0, stage);
        write(o);
        bindLight();
        bindReplies();
        watchCounts();
        paintMood();
        // both here today: one small turn, once, and only when the room is
        // already easy. It is never a notification.
        markSelf();
        if (otherWasThere()) setTimeout(function () {
            if (mood().name === 'happy') moment('is-both-here', 1800);
        }, 900);
        [600, 1400, 2600, 5000].forEach(function (ms) { setTimeout(paintMood, ms); });
        setInterval(paintMood, 60000);            // the mood can only change with the clock
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();

    window.ZKPlantMood = {
        INTERACTION: INTERACTION,
        mood: mood,
        record: record,
        repaint: paintMood
    };
})();
