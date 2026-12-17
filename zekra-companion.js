/**
 * ZEKRA COMPANION, SHARED SPACE, DAILY RITUALS & MOMENTS LOG
 * Integrates seamlessly with SanctuaryEngine, cardId, and Firebase RTDB.
 */

(function () {
    'use strict';

    if (window.ZekraCompanion) return;

    const PET_OPTIONS = {
        touch: [
            { id: 'none', emoji: '', label: 'Simple' },
            { id: 'dew', emoji: '💧', label: 'Dewdrop' },
            { id: 'butterfly', emoji: '🦋', label: 'Butterfly' },
            { id: 'bow', emoji: '🎀', label: 'Ribbon' },
            { id: 'sparkle', emoji: '✨', label: 'Stardust' },
            { id: 'flower', emoji: '🌸', label: 'Petal' },
            { id: 'coffee', emoji: '☕', label: 'Warm Mug' }
        ],
        ring: [
            { id: 'blush', label: 'Blush', color: '#E89FB4', fill: '#FCEBF0', pot: '#F2C7D4', potShade: '#E2A7B9' },
            { id: 'cream', label: 'Linen', color: '#DFCDB8', fill: '#FFFDF7', pot: '#EFE3D1', potShade: '#DCC8AE' },
            { id: 'sage', label: 'Sage', color: '#A8C4AD', fill: '#EEF6EF', pot: '#C2DAC6', potShade: '#9FBEAA' },
            { id: 'honey', label: 'Terracotta', color: '#DFAF7A', fill: '#FDF4E7', pot: '#E8BE96', potShade: '#D39F6E' },
            { id: 'mist', label: 'Lavender', color: '#C2B3DA', fill: '#F3EFFA', pot: '#D6CBE8', potShade: '#B9AAD2' }
        ],
        mood: [
            { id: 'cozy', label: 'Calm', whisper: 'soaking in warm light' },
            { id: 'playful', label: 'Breezy', whisper: 'leaves swaying gently' },
            { id: 'sleepy', label: 'Sleepy', whisper: 'resting by the window' },
            { id: 'missing', label: 'Warm', whisper: 'keeping your corner bright' }
        ]
    };

    // Light's own scale, not the plant's stages. The plant's seven stages come
    // from the sweet notes and live in plant-streak.js, which draws them; this
    // table is only how light levels its score, and it never names the plant.
    // The plant's seven stages, measured in the room's light. The drawing
    // module reads the same seven thresholds, so the picture, the label and the
    // bar cannot disagree. Change a number here and change it in
    // plant-streak.js (GROWTH_AT) in the same breath.
    const PLANT_STAGES = [
        { level: 1, key: 'seed', short: 'Seed', title: 'Seed', min: 0, next: 6, emoji: '🌰' },
        { level: 2, key: 'sprout', short: 'Sprout', title: 'Sprout', min: 6, next: 16, emoji: '🌱' },
        { level: 3, key: 'heartleaf', short: 'Leafy', title: 'Leafy', min: 16, next: 30, emoji: '🌿' },
        { level: 4, key: 'blooming', short: 'Budding', title: 'Budding', min: 30, next: 50, emoji: '🌷' },
        { level: 5, key: 'roses', short: 'First roses', title: 'First roses', min: 50, next: 75, emoji: '🌹' },
        { level: 6, key: 'inbloom', short: 'In bloom', title: 'In bloom', min: 75, next: 110, emoji: '🌸' },
        { level: 7, key: 'fullbloom', short: 'Full bloom', title: 'Full bloom', min: 110, next: null, emoji: '🌺' }
    ];

    const TIME_MODES = [
        { id: 'morning', label: 'Morning', emoji: '🌤️', className: '' },
        { id: 'evening', label: 'Evening', emoji: '🌇', className: 'mode-evening' },
        { id: 'night', label: 'Night', emoji: '🌙', className: 'mode-night' }
    ];

    function getTodayKey() {
        const d = new Date();
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    function getCardId() {
        if (typeof SanctuaryEngine !== 'undefined' && SanctuaryEngine.getActiveUID) {
            const u = SanctuaryEngine.getActiveUID();
            if (u && u !== 'undefined' && u !== 'null') return u;
        }
        if (window.currentUser && window.currentUser !== 'undefined' && window.currentUser !== 'null') {
            return window.currentUser;
        }
        return 'yoyo&jojo';
    }

    function getActiveSide() {
        if (window.currentSide === 'A' || window.currentSide === 'B') return window.currentSide;
        try {
            const saved = localStorage.getItem('zekra_partner_side');
            if (saved === 'A' || saved === 'B') return saved;
        } catch (e) {}
        if (typeof SanctuaryEngine !== 'undefined' && SanctuaryEngine.getCurrentUser) {
            const u = SanctuaryEngine.getCurrentUser();
            if (u && (u.side === 'A' || u.side === 'B')) return u.side;
        }
        return 'A';
    }

    // Their names, which the page already knows. A couple never sees "Partner
    // A" on their own page, so a missing name falls back to a word a person
    // would say, not to a letter.
    function getPartnerNames() {
        const zk = window.__zkPartnerNames || {};
        const clean = (v) => {
            const s = String(v || '').trim();
            if (!s || s === 'A' || s === 'B' || s === 'Partner A' || s === 'Partner B') return '';
            return s;
        };
        return { A: clean(zk.a) || 'your person', B: clean(zk.b) || 'your person' };
    }

    function defaultPet(name) {
        return {
            name: name === 'Mochi' ? 'Our Rose' : (name === 'Biscuit' ? 'Our Blossom' : name),
            touch: 'none',
            ring: 'blush',
            mood: 'cozy',
            pats: 0,
            lastActiveDate: getTodayKey()
        };
    }

    const localState = {
        topicOpenId: null,          // which topic is open in the panel, if any
        topicComposerOpen: false,   // the add form stays folded until he asks for it
        companions: {
            A: defaultPet('Our Rose'),
            B: { ...defaultPet('Our Blossom'), ring: 'sage' },
            sharedName: 'Our Rose',
            timeIndex: 0,
            bestScore: 0,
            lightLedger: {},
            // the room's palette, per room and shared by the two of them;
            // pink is what the room has always been. The stamp is what keeps a
            // choice made in this tab from being overwritten by the value the
            // database still holds from before it.
            roomTheme: 'pink',
            roomThemeAt: 0,
            // when the plant was last reset: nothing before this moment counts
            lightResetAt: 0,
            lightPoints: 0
        },
        rituals: {
            photo: { A: null, B: null },
            note: { A: null, B: null },
            doodle: { A: null, B: null },
            voice: { A: null, B: null }
        },
        moments: [],
        momentSources: { users: {}, cards: {} },
        studioOpen: false,
        modalOpen: false,
        activeTab: 'space',
        branchPopoverTone: null,
        momentFilter: 'all',
        momentToneDraft: 'warmth',
        petDocked: false,
        petPos: null
    };

    const MOMENT_TONE_META = {
        warmth: {
            label: 'Sweet notes',
            badge: '',
            subtitle: 'The good things you noticed.',
            placeholder: 'Something you loved today...',
            hint: 'Only the two of you can see this.',
            emptyText: 'Nothing here yet. Write the first one above.'
        },
        tender: {
            label: 'To talk about',
            badge: '',
            subtitle: 'The things you want to say to each other.',
            placeholder: 'Something that did not sit right...',
            hint: 'Only the two of you can see this.',
            emptyText: 'Nothing waiting here right now.'
        }
    };

    /* The words that close a problem. Whoever raised it is the only one who
       can close it, and they do it by tapping one of these: the tap sends the
       sentence and lifts the branch in the same move. A reply from the other
       side only brings the note to this point, it never closes it.

       Two short lists, one per side, because the words address the other
       person. Change the strings here and they change everywhere; nothing
       else in the page spells them out. */
    const READY_ACCEPT = {
        ar: {
            A: ['أوكي ماشي يا حبيبتي', 'تمام خلاص', 'حاضر أنا آسف'],
            B: ['أوكي ماشي يا حبيبي', 'تمام خلاص', 'حاضر أنا آسفة']
        },
        en: {
            A: ['Okay, love, we are good', 'Alright, it is settled', 'I am sorry, love'],
            B: ['Okay, love, we are good', 'Alright, it is settled', 'I am sorry too']
        }
    };

    // the way out when none of the sentences fits: it still closes, it just
    // says nothing
    const READY_ACCEPT_PLAIN = { ar: 'خلاص', en: 'Close it' };

    // The page is English with Arabic runs inside it, so the sentences follow
    // the page: Arabic only when the page itself says it is Arabic, which is
    // the same switch the rest of the page uses for its Arabic. Nothing here
    // changes direction, it only picks which three words to show.
    function pageIsArabic() {
        try {
            var el = document.documentElement;
            var lang = String(el.getAttribute('lang') || '').toLowerCase();
            if (lang.indexOf('ar') === 0) return true;
            if (String(el.getAttribute('dir') || '').toLowerCase() === 'rtl') return true;
            var stored = String(localStorage.getItem('zk_lang') || '').toLowerCase();
            if (stored) return stored.indexOf('ar') === 0;
        } catch (e) { /* nothing stored, nothing declared: English */ }
        return false;
    }

    let listenersAttachedFor = null;
    let activeAudio = null;
    let activeAudioBtn = null;
    let mediaRecorder = null;
    let recordedChunks = [];
    let recordingInterval = null;
    let recordingSeconds = 0;
    let speechTimer = null;
    let modalWhisperTimer = null;
    let hasBoundEvents = false;

    function getCacheKey(cardId) {
        return `zekra_companion_v1_${cardId}`;
    }

    function getDevicePrefsKey() {
        return 'zekra_companion_ui_prefs_v1';
    }

    function loadLocalCaches(cardId) {
        try {
            const raw = localStorage.getItem(getCacheKey(cardId));
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed.companions) {
                    localState.companions.A = { ...defaultPet('Our Rose'), ...(parsed.companions.A || {}) };
                    localState.companions.B = { ...defaultPet('Our Blossom'), ring: 'sage', ...(parsed.companions.B || {}) };
                    if (typeof parsed.companions.sharedName === 'string' && parsed.companions.sharedName.trim()) {
                        localState.companions.sharedName = parsed.companions.sharedName.trim();
                    }
                    if (typeof parsed.companions.timeIndex === 'number') localState.companions.timeIndex = parsed.companions.timeIndex;
                    if (typeof parsed.companions.bestScore === 'number') localState.companions.bestScore = parsed.companions.bestScore;
                    if (parsed.companions.lightLedger && typeof parsed.companions.lightLedger === 'object') {
                        localState.companions.lightLedger = { ...parsed.companions.lightLedger };
                    }
                    if (parsed.companions.roomTheme === 'cream' || parsed.companions.roomTheme === 'pink') {
                        localState.companions.roomTheme = parsed.companions.roomTheme;
                    }
                    if (typeof parsed.companions.roomThemeAt === 'number') {
                        localState.companions.roomThemeAt = parsed.companions.roomThemeAt;
                    }
                }
                if (parsed.ritualsDate === getTodayKey() && parsed.rituals) {
                    localState.rituals = parsed.rituals;
                }
                if (Array.isArray(parsed.moments)) {
                    localState.moments = parsed.moments;
                }
            }
            const prefs = JSON.parse(localStorage.getItem(getDevicePrefsKey()) || '{}');
            if (typeof prefs.petDocked === 'boolean') localState.petDocked = prefs.petDocked;
            if (prefs.petPos && typeof prefs.petPos.x === 'number') localState.petPos = prefs.petPos;
        } catch (e) {}
    }

    function saveLocalCaches(cardId) {
        try {
            localStorage.setItem(getCacheKey(cardId), JSON.stringify({
                companions: localState.companions,
                ritualsDate: getTodayKey(),
                rituals: localState.rituals,
                moments: localState.moments.slice(0, 40)
            }));
        } catch (e) {}
    }

    function saveDevicePrefs() {
        try {
            localStorage.setItem(getDevicePrefsKey(), JSON.stringify({
                petDocked: localState.petDocked,
                petPos: localState.petPos
            }));
        } catch (e) {}
    }

    /* A save that does not land has to say so. Every write used to be fired at
       two paths and both results were thrown away, so a refused write looked
       exactly like a saved one: the room showed the note, and the note was gone
       at the next load. The users path is the one that counts; the cards path is
       a legacy copy the database no longer accepts, so its failure is not news. */
    let saveFailing = false;

    function noteSaveResult(ok) {
        if (ok) {
            if (saveFailing) {
                saveFailing = false;
                renderSaveNotice();
            }
            return;
        }
        if (saveFailing) return;
        saveFailing = true;
        renderSaveNotice();
        showPetSpeech('not saved - this tab may be signed out');
    }

    function renderSaveNotice() {
        const host = document.getElementById('zk-modal-body');
        if (!host) return;
        let bar = document.getElementById('zk-save-notice');
        if (!saveFailing) {
            if (bar) bar.remove();
            return;
        }
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'zk-save-notice';
            bar.className = 'zk-save-notice';
            bar.innerHTML = '<b>Not saved.</b> This tab is not signed in to the vault, so anything you add here will disappear when you come back. Sign in again and it will save.';
            host.insertBefore(bar, host.firstChild);
        }
    }

    async function writeNode(subPath, payload, method = 'set') {
        const cardId = getCardId();
        saveLocalCaches(cardId);
        if (!window.firebaseData) return null;
        if (method === 'push') {
            const key = (payload && payload.id) || window.firebaseData.ref(`users/${cardId}/${subPath}`).push().key || ('zk_' + Date.now());
            const item = { ...payload, id: key };
            const results = await Promise.allSettled([
                window.firebaseData.ref(`users/${cardId}/${subPath}/${key}`).set(item)
            ]);
            noteSaveResult(results[0] && results[0].status === 'fulfilled');
            return key;
        }
        const results = await Promise.allSettled([
            window.firebaseData.ref(`users/${cardId}/${subPath}`).set(payload)
        ]);
        noteSaveResult(results[0] && results[0].status === 'fulfilled');
        return null;
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatNowTime() {
        return new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }

    function getVaultCounts() {
        const memories = (window.vaultState && Array.isArray(window.vaultState.g)) ? window.vaultState.g.length : 0;
        const planItems = document.querySelectorAll('#plans-list-container > div').length;
        const hasEmptyPlaceholder = document.querySelector('#plans-list-container')?.textContent?.includes('No plans added yet');
        const plans = hasEmptyPlaceholder ? 0 : planItems;
        return { memories, plans };
    }

    // The level is not a label on the plant: it is counted from the three things
    // that actually happen. Days together, the rituals finished today, and the
    // notes written on the site. The stage is the floor, so the plant can never
    // look older than its level.
    function coupleLevel(stage) {
        const readNum = (id) => {
            const el = document.getElementById(id);
            return el ? (parseInt(String(el.textContent || '').replace(/[^0-9]/g, ''), 10) || 0) : 0;
        };
        const days = readNum('ui-day');
        const notes = readNum('zk-branch-count-sunny');
        const rituals = getCompletedRitualCount();
        const points = days + (rituals * 5) + (notes * 2);
        return Math.max(stage.level, 1 + Math.floor(points / 40));
    }

    // The five check-ins the Today tab shows. The question was the one that
    // never counted and never lit the plant; it does now, so "five" is true.
    function questionDoneToday() {
        try {
            if (window.ZKQuestionDone === true) return true;
            const state = document.getElementById('zk-dq-state');
            if (state && /answered|Both answers|Answer too|One side/i.test(state.textContent || '')) return true;
        } catch (e) { /* nothing to read yet */ }
        return false;
    }

    function getCompletedRitualCount() {
        let count = 0;
        if (localState.rituals.photo.A || localState.rituals.photo.B) count++;
        if (localState.rituals.note.A || localState.rituals.note.B) count++;
        if (localState.rituals.doodle.A || localState.rituals.doodle.B) count++;
        if (localState.rituals.voice.A || localState.rituals.voice.B) count++;
        if (questionDoneToday()) count++;
        return count;
    }

    function sanitizeLedgerKey(raw) {
        return String(raw || 'item').replace(/[.#$\[\]/\s]+/g, '_').slice(0, 64);
    }

    function getSharedPlantName() {
        const direct = (localState.companions.sharedName || '').trim();
        if (direct) return direct;
        const aName = (localState.companions.A && localState.companions.A.name || '').trim();
        if (aName && aName !== 'Mochi') return aName;
        return 'Our Rose';
    }

    function getLedgerTotal() {
        const ledger = localState.companions.lightLedger || {};
        return Object.keys(ledger).reduce((sum, k) => sum + (Number(ledger[k]) || 0), 0);
    }

    /* --- what light is, and what it is not ---------------------------------
       Light is the plant's size, and it is earned only by what he does:
       a task he ticks, a day he actually showed up, and opening the room on a
       day he had not opened it. Touching the plant moves nothing - it sways,
       it says a line, and the number stays where it is.

       It is also not a high-water mark any more. The old score was Math.max of
       everything ever counted, so it could only climb and a reset could never
       take it down. This one is the sum of what the data can prove right now,
       capped at the last stage. */

    const LIGHT = {
        task: 3,        // one task ticked inside a note
        day: 5,         // a day with at least one real thing done
        visit: 1,       // opening the room on a new day
        ceiling: 110    // full bloom: past this the plant is done growing
    };

    // what the database can prove, read once and kept for the session
    let provedDays = null;
    let provedTasks = null;

    function dayOfStamp(ts) {
        try {
            const d2 = new Date(Number(ts));
            if (!isFinite(d2.getTime())) return null;
            return d2.getFullYear() + '-' + String(d2.getMonth() + 1).padStart(2, '0') + '-' + String(d2.getDate()).padStart(2, '0');
        } catch (e) { return null; }
    }

    async function loadProvedActivity() {
        const cardId = getCardId();
        const days = new Set();
        const tasks = new Map();
        if (window.firebaseData && cardId) {
            try {
                const snap = await window.firebaseData.ref(`users/${cardId}/daily_rituals`).once('value');
                const val = snap && snap.val ? snap.val() : null;
                Object.keys(val || {}).forEach(day => {
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return;
                    const entry = val[day] || {};
                    const done = ['photo', 'note', 'doodle', 'voice'].some(k => entry[k] && (entry[k].A || entry[k].B));
                    if (done) days.add(day);
                });
            } catch (e) { /* nothing proved from here */ }
            try {
                const snap = await window.firebaseData.ref(`users/${cardId}/notes`).once('value');
                const val = snap && snap.val ? snap.val() : null;
                Object.keys(val || {}).forEach(key => {
                    const note = val[key] || {};
                    const day = dayOfStamp(note.timestamp) || (typeof note.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(note.date) ? note.date : null);
                    if (day) days.add(day);
                    (Array.isArray(note.items) ? note.items : []).forEach(item => {
                        if (item && item.done && item.id) {
                            tasks.set(`task_${sanitizeLedgerKey(key)}_${sanitizeLedgerKey(item.id)}`, Number(item.doneAt) || 0);
                        }
                    });
                });
            } catch (e) { /* nothing proved from here */ }
        }
        // the moments the room already holds carry their own stamps
        (localState.moments || []).forEach(m => {
            const day = dayOfStamp(m && (m.updatedAt || m.createdAt));
            if (day) days.add(day);
        });
        provedDays = days;
        provedTasks = tasks;
        return { days, tasks };
    }

    async function reconcileLightLedger(persistToFirebase = false) {
        const ledger = localState.companions.lightLedger || (localState.companions.lightLedger = {});
        const today = getTodayKey();

        if (!provedDays || !provedTasks) await loadProvedActivity();
        const days = provedDays || new Set();
        const tasks = provedTasks || new Set();

        // after a reset only what happened since then counts: a reset that let
        // the old activity walk straight back in would look like it did nothing
        const resetAt = Number(localState.companions.lightResetAt || 0);
        const resetDay = resetAt ? dayOfStamp(resetAt) : null;
        const eligible = {};
        tasks.forEach((doneAt, k) => {
            if (!resetAt || doneAt > resetAt) eligible[k] = LIGHT.task;
        });
        days.forEach(k => {
            if (!resetDay || k > resetDay) eligible[`day_${k}`] = LIGHT.day;
        });
        // a visit counts once, on the day he opens the room - unless he reset
        // the plant today, in which case today's visit went with the reset
        if (!resetDay || today > resetDay) eligible[`visit_${today}`] = LIGHT.visit;

        const updates = {};
        Object.keys(eligible).forEach(key => {
            if ((Number(ledger[key]) || 0) !== eligible[key]) {
                ledger[key] = eligible[key];
                updates[key] = eligible[key];
            }
        });
        // anything the old rules awarded (memories, plans, moments, check-ins,
        // taps) no longer counts, and neither does a score that only climbed
        Object.keys(ledger).forEach(key => {
            if (!(key in eligible)) delete ledger[key];
        });

        const total = Math.min(LIGHT.ceiling, getLedgerTotal());
        localState.companions.lightPoints = total;
        localState.companions.bestScore = total;

        const cardId = getCardId();
        saveLocalCaches(cardId);

        if (persistToFirebase && window.firebaseData && cardId) {
            await Promise.allSettled([
                window.firebaseData.ref(`users/${cardId}/companions/lightLedger`).set(ledger),
                window.firebaseData.ref(`users/${cardId}/companions/lightPoints`).set(total),
                window.firebaseData.ref(`users/${cardId}/companions/bestScore`).set(total)
            ]);
        }
        return total;
    }

    function getSharedGrowthPoints() {
        return Math.min(LIGHT.ceiling, getLedgerTotal());
    }

    function getPetStageInfo() {
        const pts = getSharedGrowthPoints();
        let stage = PLANT_STAGES[0];
        for (let i = PLANT_STAGES.length - 1; i >= 0; i--) {
            if (pts >= PLANT_STAGES[i].min) {
                stage = PLANT_STAGES[i];
                break;
            }
        }
        let pct = 100;
        if (stage.next !== null) {
            const span = Math.max(1, stage.next - stage.min);
            pct = Math.max(14, Math.min(96, Math.round(((pts - stage.min) / span) * 100)));
        }
        return { ...stage, pts, pct };
    }

    function isQuietRestingDay() {
        const today = getTodayKey();
        const aDate = localState.companions.A.lastActiveDate || today;
        const bDate = localState.companions.B.lastActiveDate || today;
        const anyDoneToday = getCompletedRitualCount() > 0;
        return !anyDoneToday && aDate !== today && bDate !== today;
    }

    function getTouchEmoji(touchId, stageLevel) {
        if (!touchId || touchId === 'none') {
            return stageLevel >= 5 ? '✨' : '';
        }
        const found = PET_OPTIONS.touch.find(t => t.id === touchId);
        return found ? found.emoji : '';
    }

    function getRingSpec(ringId) {
        return PET_OPTIONS.ring.find(r => r.id === ringId) || PET_OPTIONS.ring[0];
    }

    function buildMemoryPlantSVG(stageLevel, ring, memories, plans, compact) {
        const potColor = (ring && ring.pot) || '#F2C7D4';
        const potShade = (ring && ring.potShade) || '#E2A7B9';
        const isStage5 = stageLevel >= 5;
        const trimStroke = isStage5 ? '#D8A35D' : 'rgba(92,74,61,0.16)';

        // Soil & Pot (Stage 1 smaller rounded seed pot; Stage 5 special keepsake pot with star crest)
        const potY = stageLevel === 1 ? 106 : 102;
        const potSvg = stageLevel === 1
            ? `
                <ellipse cx="80" cy="144" rx="28" ry="4.5" fill="rgba(92,74,61,0.1)"/>
                <path d="M58 112 Q59 142 80 142 Q101 142 102 112 Z" fill="${potColor}" stroke="${trimStroke}" stroke-width="1.5"/>
                <rect x="54" y="106" width="52" height="10" rx="5" fill="${potShade}" stroke="${trimStroke}" stroke-width="1.2"/>
                <ellipse cx="80" cy="107" rx="21" ry="4.5" fill="#7D5A47"/>
            `
            : `
                <ellipse cx="80" cy="145" rx="33" ry="5" fill="rgba(92,74,61,0.11)"/>
                <path d="M52 ${potY + 8} L59 141 Q80 145 101 141 L108 ${potY + 8} Z" fill="${potColor}" stroke="${trimStroke}" stroke-width="${isStage5 ? '2' : '1.4'}"/>
                <rect x="48" y="${potY}" width="64" height="11" rx="5.5" fill="${potShade}" stroke="${trimStroke}" stroke-width="${isStage5 ? '1.8' : '1.2'}"/>
                <ellipse cx="80" cy="${potY + 2}" rx="26" ry="5" fill="#7D5A47"/>
                ${isStage5
                    ? `<path d="M80 119 C78 116 74 116.5 74 120 C74 123 80 127 80 127 C80 127 86 123 86 120 C86 116.5 82 116 80 119 Z" fill="#FFF7DF" opacity="0.9"/>
                       <circle cx="64" cy="126" r="1.6" fill="#FFF7DF" opacity="0.8"/>
                       <circle cx="96" cy="126" r="1.6" fill="#FFF7DF" opacity="0.8"/>`
                    : `<path d="M74 124 Q80 128 86 124" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1.6" stroke-linecap="round"/>`
                }
            `;

        const branchTwigsSvg = !compact
            ? `
                <g data-zk-branch="warmth" role="button" tabindex="0" aria-label="Open sweet notes">
                    <path d="M58 102 Q36 96 22 86" fill="none" stroke="#85B387" stroke-width="2.4" stroke-linecap="round"/>
                    <circle cx="20" cy="84" r="7.5" fill="#FFF3D4" stroke="#E2B36C" stroke-width="1.4"/>
                    <circle cx="20" cy="84" r="3.4" fill="#F2B95E"/>
                </g>
                <g data-zk-branch="tender" role="button" tabindex="0" aria-label="Open to talk about">
                    <path d="M102 102 Q124 96 138 86" fill="none" stroke="#85B387" stroke-width="2.4" stroke-linecap="round"/>
                    <circle cx="140" cy="84" r="7.5" fill="#F2EFF7" stroke="#A496B8" stroke-width="1.4"/>
                    <circle cx="140" cy="84" r="3.4" fill="#9A89B4"/>
                </g>
            `
            : '';

        if (stageLevel === 1) {
            return `
                <svg class="${compact ? 'w-11 h-11 md:w-12 md:h-12' : 'zk-plant-svg'}" viewBox="0 0 160 154" aria-hidden="true">
                    ${potSvg}
                    ${branchTwigsSvg}
                    <path d="M80 79 C69 79 65 92 67 104 Q80 110 93 104 C95 92 91 79 80 79 Z" fill="#D9B68C" stroke="#B68E64" stroke-width="1.4"/>
                    <path d="M79 79 Q82 72 86 73" fill="none" stroke="#8EB387" stroke-width="2" stroke-linecap="round"/>
                    <path d="M72 93 Q74.5 95 77 93 M83 93 Q85.5 95 88 93" fill="none" stroke="#5C4A3D" stroke-width="1.5" stroke-linecap="round"/>
                    <circle cx="71" cy="96" r="2" fill="#F29EB5" opacity="0.65"/>
                    <circle cx="89" cy="96" r="2" fill="#F29EB5" opacity="0.65"/>
                    <text x="97" y="75" font-size="10" fill="#A9968E" font-family="Quicksand, sans-serif" font-weight="700">z</text>
                    <text x="105" y="66" font-size="8" fill="#B9A69E" font-family="Quicksand, sans-serif" font-weight="700">z</text>
                </svg>
            `;
        }

        if (stageLevel === 2) {
            return `
                <svg class="${compact ? 'w-11 h-11 md:w-12 md:h-12' : 'zk-plant-svg'}" viewBox="0 0 160 154" aria-hidden="true">
                    ${potSvg}
                    ${branchTwigsSvg}
                    <path d="M80 103 Q79 84 80 70" fill="none" stroke="#6FA377" stroke-width="3.6" stroke-linecap="round"/>
                    <path d="M80 74 C67 66 56 71 58 80 C60 88 73 84 80 76 Z" fill="#92C598" stroke="#62936A" stroke-width="1.2"/>
                    <path d="M80 72 C93 62 104 68 102 77 C100 85 87 82 80 74 Z" fill="#82B989" stroke="#62936A" stroke-width="1.2"/>
                    <circle cx="72" cy="123" r="1.3" fill="#5C4A3D"/>
                    <circle cx="88" cy="123" r="1.3" fill="#5C4A3D"/>
                    <path d="M76 127 Q80 130.5 84 127" fill="none" stroke="#5C4A3D" stroke-width="1.5" stroke-linecap="round"/>
                </svg>
            `;
        }

        // Dynamic leaves driven by memories (up to 6 balanced leaves), heart-shaped from Stage 3+
        const totalLeaves = Math.min(6, Math.max(2, memories || (stageLevel >= 3 ? 2 : 0)));
        const leafAnchors = [
            { x: 64, y: 81, rot: -38, scale: 0.92 },
            { x: 96, y: 78, rot: 36, scale: 0.92 },
            { x: 58, y: 63, rot: -28, scale: 1.0 },
            { x: 102, y: 60, rot: 30, scale: 1.0 },
            { x: 69, y: 47, rot: -18, scale: 0.86 },
            { x: 92, y: 46, rot: 20, scale: 0.86 }
        ];
        const heartLeavesSvg = leafAnchors.slice(0, totalLeaves).map((lf, idx) => {
            const fill = idx % 2 === 0 ? '#85BD8D' : '#73AE7C';
            return `<g transform="translate(${lf.x}, ${lf.y}) rotate(${lf.rot}) scale(${lf.scale})">
                <path d="M0 10 C-10 4 -12 -6 -5 -9 C-1 -11 0 -5 0 -4 C0 -5 1 -11 5 -9 C12 -6 10 4 0 10 Z" fill="${fill}" stroke="#5A8E62" stroke-width="1.15"/>
            </g>`;
        }).join('');

        // Dynamic pastel blossoms driven by shared plans (visible at Stage 4+, or small bud in Stage 3 if plans exist)
        const totalFlowers = stageLevel >= 4 ? Math.min(5, Math.max(1, plans || 1)) : (plans > 0 ? 1 : 0);
        const flowerAnchors = [
            { x: 80, y: 31, petals: '#F4A3BA', center: '#FFE38E', scale: stageLevel >= 4 ? 1.0 : 0.65 },
            { x: 59, y: 47, petals: '#F8C6A8', center: '#FFF0AD', scale: 0.84 },
            { x: 102, y: 46, petals: '#D5C3ED', center: '#FFF0AD', scale: 0.84 },
            { x: 66, y: 67, petals: '#F6B8C9', center: '#FFE38E', scale: 0.74 },
            { x: 96, y: 66, petals: '#F6D69E', center: '#FFF5CC', scale: 0.74 }
        ];
        const flowersSvg = flowerAnchors.slice(0, totalFlowers).map(fl => {
            if (stageLevel < 4) {
                return `<g transform="translate(${fl.x}, ${fl.y + 8}) scale(0.8)">
                    <circle cx="0" cy="0" r="5" fill="#F6B8C9" stroke="#D98BA2" stroke-width="1"/>
                </g>`;
            }
            return `<g transform="translate(${fl.x}, ${fl.y}) scale(${fl.scale})">
                <circle cx="0" cy="-6" r="4.6" fill="${fl.petals}"/>
                <circle cx="5.7" cy="-1.8" r="4.6" fill="${fl.petals}"/>
                <circle cx="3.5" cy="4.8" r="4.6" fill="${fl.petals}"/>
                <circle cx="-3.5" cy="4.8" r="4.6" fill="${fl.petals}"/>
                <circle cx="-5.7" cy="-1.8" r="4.6" fill="${fl.petals}"/>
                <circle cx="0" cy="0" r="3.4" fill="${fl.center}"/>
            </g>`;
        }).join('');

        const starsSvg = isStage5
            ? `
                <g fill="#F4C76E" opacity="0.9">
                    <path d="M36 42 L38 47 L43 49 L38 51 L36 56 L34 51 L29 49 L34 47 Z"/>
                    <path d="M124 38 L125.6 42 L130 43.6 L125.6 45.2 L124 49.5 L122.4 45.2 L118 43.6 L122.4 42 Z"/>
                    <circle cx="48" cy="24" r="2.2" fill="#F9DB8E"/>
                    <circle cx="112" cy="24" r="2" fill="#F9DB8E"/>
                </g>
            `
            : '';

        return `
            <svg class="${compact ? 'w-11 h-11 md:w-12 md:h-12' : 'zk-plant-svg'}" viewBox="0 0 160 154" aria-hidden="true">
                ${starsSvg}
                ${potSvg}
                ${branchTwigsSvg}
                <path d="M80 104 Q77 72 80 39" fill="none" stroke="#5E9567" stroke-width="3.8" stroke-linecap="round"/>
                <path d="M80 84 Q68 74 64 79" fill="none" stroke="#6EA577" stroke-width="2.3" stroke-linecap="round"/>
                <path d="M79 80 Q91 71 96 76" fill="none" stroke="#6EA577" stroke-width="2.3" stroke-linecap="round"/>
                ${totalLeaves >= 3 ? `<path d="M79 66 Q65 56 59 61" fill="none" stroke="#6EA577" stroke-width="2.1" stroke-linecap="round"/>` : ''}
                ${totalLeaves >= 4 ? `<path d="M79 63 Q94 53 101 58" fill="none" stroke="#6EA577" stroke-width="2.1" stroke-linecap="round"/>` : ''}
                ${heartLeavesSvg}
                ${flowersSvg}
            </svg>
        `;
    }

    function getLatestEntry(pairObj) {
        if (!pairObj) return null;
        if (pairObj.A && pairObj.B) {
            return (pairObj.B.updatedAt || 0) >= (pairObj.A.updatedAt || 0) ? pairObj.B : pairObj.A;
        }
        return pairObj.A || pairObj.B || null;
    }

    function showPetSpeech(msg) {
        if (localState.modalOpen) {
            const whisperEl = document.getElementById('zk-modal-whisper');
            if (whisperEl) {
                whisperEl.textContent = msg;
                whisperEl.classList.remove('hidden');
                clearTimeout(modalWhisperTimer);
                modalWhisperTimer = setTimeout(() => whisperEl.classList.add('hidden'), 2400);
                return;
            }
        }
        const bubble = document.getElementById('zk-floating-pet-bubble');
        const textEl = document.getElementById('zk-floating-pet-speech');
        if (!bubble || !textEl) return;
        textEl.textContent = msg;
        bubble.classList.remove('hidden');
        clearTimeout(speechTimer);
        speechTimer = setTimeout(() => bubble.classList.add('hidden'), 2800);
    }

    function setActiveTab(tabName) {
        const nextTab = ['space', 'rituals', 'moments'].includes(tabName) ? tabName : 'space';
        localState.activeTab = nextTab;
        document.querySelectorAll('#zk-corner-modal .zk-tab-btn').forEach(btn => {
            const isMatch = btn.dataset.zkTab === nextTab;
            btn.classList.toggle('is-active', isMatch);
            btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
        });
        document.querySelectorAll('#zk-corner-modal .zk-tab-panel').forEach(panel => {
            panel.classList.toggle('is-active', panel.dataset.zkPanel === nextTab);
        });
    }

    /* The couple's wallpaper, where they actually are.

       The Design tab saves a background onto the page, but the room is a sheet
       with its own opaque fill, so a wallpaper set in the options never showed
       anywhere he was looking: the screen dimmed, the sheet stayed open, and
       the room looked exactly as before. The wallpaper now paints behind the
       room's cards too, under a soft scrim so the text keeps its contrast, and
       the page's own Dim setting decides how strong that scrim is. */
    function applyRoomWallpaper() {
        const sheet = document.querySelector('#zk-corner-modal .zk-corner-sheet');
        if (!sheet) return;
        const vs = window.vaultState || {};
        const bg = vs.bg ? String(vs.bg) : '';
        const isImage = bg && (bg.indexOf('http') === 0 || bg.indexOf('https') === 0 || bg.indexOf('base64') > -1 || bg.indexOf('/') > -1);
        if (!isImage) {
            sheet.style.backgroundImage = '';
            sheet.style.backgroundSize = '';
            sheet.style.backgroundPosition = '';
            sheet.style.backgroundRepeat = '';
            return;
        }
        const strong = !!vs.dim;
        const top = strong ? 'rgba(255,253,249,.90)' : 'rgba(255,253,249,.74)';
        const bot = strong ? 'rgba(253,247,250,.93)' : 'rgba(253,247,250,.82)';
        sheet.style.backgroundImage = 'linear-gradient(180deg, ' + top + ' 0%, ' + bot + ' 100%), url("' + bg + '")';
        sheet.style.backgroundSize = 'cover, cover';
        sheet.style.backgroundPosition = 'center, center';
        sheet.style.backgroundRepeat = 'no-repeat, no-repeat';
    }

    function openModal(tabName) {
        const modal = document.getElementById('zk-corner-modal');
        const petEl = document.getElementById('zk-floating-pet');
        if (!modal) return;
        if (tabName) setActiveTab(tabName);
        else setActiveTab(localState.activeTab);
        localState.modalOpen = true;
        modal.hidden = false;
        applyRoomWallpaper();
        requestAnimationFrame(() => modal.classList.add('is-open'));
        if (petEl) petEl.setAttribute('aria-expanded', 'true');
        document.body.style.overflow = 'hidden';
        renderAll();
    }

    function closeModal() {
        closeBranchPopover();
        const modal = document.getElementById('zk-corner-modal');
        const petEl = document.getElementById('zk-floating-pet');
        if (!modal) return;
        localState.modalOpen = false;
        modal.classList.remove('is-open');
        if (petEl) petEl.setAttribute('aria-expanded', 'false');
        document.body.style.overflow = '';
        setTimeout(() => {
            if (!localState.modalOpen) modal.hidden = true;
        }, 230);
    }

    function renderFloatingPet() {
        const side = getActiveSide();
        const otherSide = side === 'A' ? 'B' : 'A';
        const pet = localState.companions[side] || defaultPet('Our Rose');
        const stage = getPetStageInfo();
        const ring = getRingSpec(pet.ring);
        const touchEmoji = getTouchEmoji(pet.touch, stage.level);
        const { memories, plans } = getVaultCounts();
        const resting = isQuietRestingDay();

        const petWrap = document.getElementById('zk-floating-pet');
        const orb = document.getElementById('zk-floating-pet-orb');
        const emojiEl = document.getElementById('zk-floating-pet-emoji');
        const touchEl = document.getElementById('zk-floating-pet-touch');
        const sleepEl = document.getElementById('zk-floating-pet-sleep');
        const dotEl = document.getElementById('zk-pet-activity-dot');
        const tagEl = document.getElementById('zk-floating-pet-tag');
        const headOrb = document.getElementById('zk-modal-head-orb');
        const headEmoji = document.getElementById('zk-modal-head-emoji');
        const headTitle = document.getElementById('zk-modal-title');
        const tabPetIcon = document.getElementById('zk-tab-pet-icon');
        if (!petWrap || !orb) return;

        petWrap.classList.toggle('is-docked', Boolean(localState.petDocked));
        const dockLabel = document.getElementById('zk-pet-dock-label');
        if (dockLabel) dockLabel.textContent = localState.petDocked ? 'Float' : 'Tuck';

        if (localState.petPos && typeof localState.petPos.x === 'number' && typeof localState.petPos.y === 'number') {
            petWrap.style.left = `${localState.petPos.x}px`;
            petWrap.style.top = `${localState.petPos.y}px`;
            petWrap.style.right = 'auto';
            petWrap.style.bottom = 'auto';
        } else {
            petWrap.style.left = '';
            petWrap.style.top = '';
            petWrap.style.right = '';
            petWrap.style.bottom = '';
        }

        orb.style.borderColor = ring.color;
        orb.style.backgroundColor = ring.fill;
        if (headOrb) {
            headOrb.style.borderColor = ring.color;
            headOrb.style.backgroundColor = ring.fill;
        }
        const miniSvg = buildMemoryPlantSVG(stage.level, ring, memories, plans, true);
        if (emojiEl) emojiEl.innerHTML = miniSvg;
        if (headEmoji) headEmoji.textContent = stage.emoji;
        if (tabPetIcon) tabPetIcon.textContent = stage.emoji;
        // The header carries the room's own name now; the plant's name sits under it
        // in #zk-room-plant-name, so the two never repeat each other.
        if (touchEl) {
            if (touchEmoji) {
                touchEl.textContent = touchEmoji;
                touchEl.classList.remove('hidden');
            } else {
                touchEl.classList.add('hidden');
            }
        }
        if (sleepEl) sleepEl.classList.toggle('hidden', !resting);
        if (dotEl) {
            const hasUnreadMoment = localState.moments.some(m => m.toSide === side && !m.ackText);
            const partnerDidRitual = ['photo', 'note', 'doodle', 'voice'].some(k => localState.rituals[k][otherSide] && !localState.rituals[k][side]);
            dotEl.classList.toggle('hidden', !(hasUnreadMoment || partnerDidRitual));
        }
        if (tagEl) tagEl.textContent = `${getSharedPlantName()} · Lv.${coupleLevel(stage)}`;
    }

    function renderLightMotes(count) {
        const host = document.getElementById('zk-room-light-dots');
        if (!host) return;
        const moteCount = Math.min(8, Math.max(3, Math.floor(count / 3) + 2));
        let html = '';
        for (let i = 0; i < moteCount; i++) {
            const left = 24 + ((i * 13) % 52);
            const delay = (i * 0.55).toFixed(2);
            html += `<span class="zk-light-mote" style="left:${left}%;top:12%;animation-delay:${delay}s"></span>`;
        }
        host.innerHTML = html;
    }

    function renderSpaceBoard() {
        const names = getPartnerNames();
        const side = getActiveSide();
        const activePet = localState.companions[side] || defaultPet('Our Rose');
        const ring = getRingSpec(activePet.ring);
        const stage = getPetStageInfo();
        const { memories, plans } = getVaultCounts();
        const resting = isQuietRestingDay();
        const timeMode = TIME_MODES[(localState.companions.timeIndex || 0) % TIME_MODES.length];

        const board = document.getElementById('zk-space-board');
        if (board) board.className = `zk-room-stage ${timeMode.className}`.trim();
        const timeEmoji = document.getElementById('zk-space-time-emoji');
        const timeLabel = document.getElementById('zk-time-label');
        if (timeEmoji) timeEmoji.textContent = timeMode.emoji;
        if (timeLabel) timeLabel.textContent = timeMode.label;

        const duoLine = document.getElementById('zk-room-duo-line');
        const roomName = document.getElementById('zk-room-plant-name');
        if (duoLine) duoLine.textContent = `${names.A} & ${names.B}`;
        if (roomName) roomName.textContent = getSharedPlantName();

        const svgHost = document.getElementById('zk-plant-svg-host');
        if (svgHost) {
            svgHost.innerHTML = buildMemoryPlantSVG(stage.level, ring, memories, plans, false);
        }
        renderLightMotes(stage.pts);

        // The plant's stage comes from the sweet notes, which is what the art is
        // drawn from: the label, the bar and the hint are read off the same table
        // the drawing uses, so they cannot disagree with the picture. Light is a
        // separate score and keeps its own label beside it.
        const ptsEl = document.getElementById('zk-pet-points-label');
        if (ptsEl) ptsEl.textContent = `${stage.pts} light`;
        if (window.ZKPlant && window.ZKPlant.syncMeter) {
            window.ZKPlant.setResting(resting);
            // the plant grows on light, so the drawing has to know the light
            // before it draws; without this the picture read sweet notes only
            if (window.ZKPlant.setGrowth) window.ZKPlant.setGrowth(stage.pts);
            window.ZKPlant.syncMeter();
        }

        const plantLine = document.getElementById('zk-space-plant-line');
        const plansLine = document.getElementById('zk-space-plans-line');
        if (plantLine) plantLine.textContent = `${memories} ${memories === 1 ? 'leaf' : 'leaves'}`;
        if (plansLine) plansLine.textContent = `${plans} ${plans === 1 ? 'bloom' : 'blooms'}`;

        const sunnyCount = localState.moments.filter(m => m.tone === 'warmth').length;
        const talkCount = localState.moments.filter(m => m.tone === 'tender' && !m.acceptedAt).length;
        const sunnyBadge = document.getElementById('zk-branch-count-sunny');
        const talkBadge = document.getElementById('zk-branch-count-talk');
        if (sunnyBadge) sunnyBadge.textContent = String(sunnyCount);
        if (talkBadge) talkBadge.textContent = String(talkCount);
    }

    function renderPetStudio() {
        const side = getActiveSide();
        const names = getPartnerNames();
        const pet = localState.companions[side];
        const stage = getPetStageInfo();
        const ring = getRingSpec(pet.ring);
        const touchEmoji = getTouchEmoji(pet.touch, stage.level);

        const studioWrap = document.getElementById('zk-companion-studio');
        if (studioWrap) studioWrap.classList.toggle('hidden', !localState.studioOpen);

        const ownerLabel = document.getElementById('zk-studio-owner-name');
        if (ownerLabel) ownerLabel.textContent = names[side];

        const orb = document.getElementById('zk-studio-preview-orb');
        if (orb) {
            orb.style.borderColor = ring.color;
            orb.style.backgroundColor = ring.fill;
        }
        const emojiEl = document.getElementById('zk-studio-preview-emoji');
        if (emojiEl) emojiEl.textContent = stage.emoji;

        const touchBadge = document.getElementById('zk-studio-preview-touch');
        if (touchBadge) {
            if (touchEmoji) {
                touchBadge.textContent = touchEmoji;
                touchBadge.classList.remove('hidden');
            } else {
                touchBadge.classList.add('hidden');
            }
        }

        const nameInput = document.getElementById('zk-input-pet-name');
        if (nameInput && document.activeElement !== nameInput) {
            nameInput.value = getSharedPlantName();
        }

        const moodObj = PET_OPTIONS.mood.find(m => m.id === pet.mood) || PET_OPTIONS.mood[0];
        const caption = document.getElementById('zk-studio-caption');
        if (caption) {
            caption.textContent = isQuietRestingDay()
                ? 'Resting quietly by the window'
                : `${moodObj.label} · ${moodObj.whisper}`;
        }

        document.querySelectorAll('#zk-studio-controls .zk-chips-wrap').forEach(container => {
            const prop = container.dataset.prop;
            const list = PET_OPTIONS[prop] || [];
            container.innerHTML = list.map(item => {
                const active = pet[prop] === item.id ? 'active' : '';
                const swatch = item.color ? `<span class="zk-swatch-dot" style="background:${item.fill};border-color:${item.color}"></span>` : '';
                const icon = item.emoji ? `<span>${item.emoji}</span>` : '';
                return `<button type="button" class="zk-studio-chip ${active}" data-prop="${prop}" data-val="${item.id}">${swatch}${icon}<span>${item.label}</span></button>`;
            }).join('');
        });
    }

    function renderRitualStatuses() {
        const names = getPartnerNames();
        const doneCount = getCompletedRitualCount();
        const badge = document.getElementById('zk-ritual-progress-badge');
        if (badge) badge.textContent = `${doneCount}/5`;

        const statusHints = {
            photo:  { none: 'Open for a photo', one: 'Your turn for a snap', both: 'Both snapped' },
            note:   { none: 'Blank corkboard',  one: 'Add yours too',       both: 'Notes pinned' },
            doodle: { none: 'Fresh paper',      one: 'Room for one more',   both: 'Both drew today' },
            voice:  { none: 'Quiet so far',     one: 'Say hello back',      both: 'Voices shared' }
        };

        ['photo', 'note', 'doodle', 'voice'].forEach(key => {
            const row = document.getElementById(`zk-status-${key}`);
            if (!row) return;
            const aDone = Boolean(localState.rituals[key].A);
            const bDone = Boolean(localState.rituals[key].B);
            const hintMap = statusHints[key];
            const stateHint = (aDone && bDone) ? hintMap.both : ((aDone || bDone) ? hintMap.one : hintMap.none);
            row.innerHTML = `
                <span class="zk-check-pill ${aDone ? 'done' : 'is-pending'}">
                    <i class="${aDone ? 'ri-check-line' : 'ri-heart-3-line'}"></i>
                    ${escapeHtml(names.A)}
                </span>
                <span class="zk-check-pill ${bDone ? 'done' : 'is-pending'}">
                    <i class="${bDone ? 'ri-check-line' : 'ri-heart-3-line'}"></i>
                    ${escapeHtml(names.B)}
                </span>
                <span class="zk-ritual-soft-status">${stateHint}</span>
            `;
        });

        const photoGrid = document.getElementById('zk-photo-preview-grid');
        if (photoGrid) {
            photoGrid.innerHTML = ['A', 'B'].map(s => {
                const item = localState.rituals.photo[s];
                if (!item) return '';
                return `
                    <div class="zk-snap-card">
                        <img src="${item.dataUrl}" alt="${escapeHtml(names[s])}'s snapshot">
                        <div class="zk-snap-cap">
                            <span>${escapeHtml(names[s])}</span>
                            <span>${escapeHtml(item.time)}</span>
                        </div>
                    </div>
                `;
            }).join('');
        }

        const notesBox = document.getElementById('zk-pinned-notes-box');
        if (notesBox) {
            notesBox.innerHTML = ['A', 'B'].map(s => {
                const item = localState.rituals.note[s];
                if (!item) return '';
                return `
                    <div class="zk-pinned-note" data-side="${s}">
                        <span>${escapeHtml(names[s])} · ${escapeHtml(item.time)}</span>
                        <p>${escapeHtml(item.text)}</p>
                    </div>
                `;
            }).join('');
        }

        const doodleGal = document.getElementById('zk-doodle-saved-gallery');
        if (doodleGal) {
            doodleGal.innerHTML = ['A', 'B'].map(s => {
                const item = localState.rituals.doodle[s];
                if (!item) return '';
                return `
                    <div class="zk-doodle-mini" data-side="${s}">
                        <img src="${item.dataUrl}" alt="Doodle by ${escapeHtml(names[s])}">
                        <span>${escapeHtml(names[s])} · ${escapeHtml(item.time)}</span>
                    </div>
                `;
            }).join('');
        }

        const voiceList = document.getElementById('zk-voice-clips-list');
        if (voiceList) {
            voiceList.innerHTML = ['A', 'B'].map(s => {
                const item = localState.rituals.voice[s];
                if (!item) return '';
                return `
                    <div class="zk-voice-pill" data-voice-side="${s}">
                        <button type="button" class="zk-voice-play-btn" data-play-side="${s}" aria-label="Play voice postcard">
                            <i class="ri-play-fill"></i>
                        </button>
                        <div class="flex-1 min-w-0">
                            <strong class="block text-xs text-[#3A2D28]">${escapeHtml(names[s])}'s Voice Hello</strong>
                            <span class="text-[10.5px] text-[#7B6962]">${escapeHtml(item.durationLabel)} · Today only</span>
                        </div>
                    </div>
                `;
            }).join('');
        }
    }

    function renderMomentCardHtml(m, names, side) {
        const senderName = names[m.fromSide] || m.fromSide;
        const receiverName = names[m.toSide] || m.toSide;
        const isRecipient = side === m.toSide;
        const isAuthor = side === m.fromSide;
        const answered = !!m.replyText;
        const closed = !!m.acceptedAt;
        const meta = MOMENT_TONE_META[m.tone === 'tender' ? 'tender' : 'warmth'];
        const senderStage = getPetStageInfo();
        const senderEmoji = senderStage.emoji || '🌱';

        let responseHtml = '';
        if (m.ackText) {
            responseHtml += `<div class="zk-ack-status mb-1.5"><i class="ri-check-double-line"></i> ${escapeHtml(receiverName)}: "${escapeHtml(m.ackText)}" · ${escapeHtml(m.ackTime || '')}</div>`;
        } else if (!isRecipient) {
            responseHtml += '';
        }
        if (answered) {
            responseHtml += `<div class="zk-reply-bubble"><strong class="text-[#C45173]">${escapeHtml(receiverName)}:</strong> ${escapeHtml(m.replyText)}</div>`;
        }
        // his own words, when he closed it: the note ends with the sentence he
        // chose, not with the reply that brought it to him
        if (closed && m.acceptText) {
            responseHtml += `<div class="zk-reply-bubble zk-accept-bubble"><strong class="text-[#C45173]">${escapeHtml(senderName)}:</strong> ${escapeHtml(m.acceptText)}</div>`;
        }
        // she has replied and it is his to close: a few ready sentences, one
        // tap each, no blank composer
        if (isAuthor && answered && !closed) {
            const arabic = pageIsArabic();
            const sets = READY_ACCEPT[arabic ? 'ar' : 'en'];
            const words = sets[side] || sets.A;
            const arAttr = arabic ? ' class="zk-ready-btn ar" lang="ar" dir="rtl"' : ' class="zk-ready-btn"';
            const row = words.map(w => `<button type="button"${arAttr} data-accept-id="${escapeHtml(m.id)}" data-accept-msg="${escapeHtml(w)}">${escapeHtml(w)}</button>`).join('');
            const plain = READY_ACCEPT_PLAIN[arabic ? 'ar' : 'en'];
            responseHtml += `<div class="zk-ready-row"${arabic ? ' dir="rtl"' : ''}>${row}<button type="button" class="zk-ready-plain" data-accept-id="${escapeHtml(m.id)}" data-accept-msg="">${escapeHtml(plain)}</button></div>`;
        } else if (answered && !closed && !isAuthor) {
            // the other side's view: answered, and now waiting on him, quietly
            responseHtml += `<div class="zk-waiting-line">answered · waiting for ${escapeHtml(senderName)}</div>`;
        }
        if (isRecipient && !answered) {
            // A sweet note can be thanked with one tap; a problem cannot. On a
            // problem the only way to answer is the composer, because a chip
            // that looks like a reply and does not move the note is a lie.
            const ackButtons = (!m.ackText && m.tone !== 'tender')
                ? `<div class="flex flex-wrap gap-1.5 mb-2">
                       <button type="button" class="zk-ack-btn" data-ack-id="${m.id}" data-ack-msg="I hear you">I hear you</button>
                       <button type="button" class="zk-ack-btn" data-ack-id="${m.id}" data-ack-msg="Right here">Right here</button>
                       <button type="button" class="zk-ack-btn" data-ack-id="${m.id}" data-ack-msg="Thank you">Thank you</button>
                   </div>`
                : '';
            const replyInput = !m.replyText
                ? `<form class="zk-reply-form zk-inline-row mt-1.5" data-reply-id="${m.id}">
                       <input type="text" maxlength="180" placeholder="Write back softly...">
                       <button type="submit" class="zk-btn-rose">Reply</button>
                   </form>`
                : '';
            responseHtml += ackButtons + replyInput;
        }

        // Who wrote it, and nothing else: no badge repeating on every note, and
        // no arrow standing on its own when a name is missing.
        const whoHtml = senderName
            ? `<div class="zk-moment-head"><div class="zk-moment-who"><span>from ${escapeHtml(senderName)}</span></div>${meta.badge ? `<span class="zk-moment-badge ${m.tone}">${escapeHtml(meta.badge)}</span>` : ''}</div>`
            : '';

        return `
            <article class="zk-moment-card tone-${m.tone}" data-moment-id="${escapeHtml(m.id)}">
                ${whoHtml}
                <p class="text-[13px] font-semibold text-[#3A2D28] leading-relaxed f-qs">${escapeHtml(m.text)}</p>
                ${m.timestamp ? `<span class="block mt-1.5 text-[10.5px] text-[#9E8C85] f-qs">${escapeHtml(m.timestamp)}</span>` : ''}
                ${responseHtml ? `<div class="mt-2.5 pt-2.5 border-t border-dashed border-[#b68694]/25">${responseHtml}</div>` : ''}
            </article>
        `;
    }

    function renderMomentsLog() {
        const side = getActiveSide();
        const names = getPartnerNames();

        const filterMe = document.getElementById('zk-filter-forme-name');
        const countEl = document.getElementById('zk-moments-count-badge');
        if (filterMe) filterMe.textContent = names[side];
        // the letters filter speaks their names, never a placeholder
        const nfA = document.getElementById('nf-a'), nfB = document.getElementById('nf-b');
        if (nfA) nfA.title = `${names.A}'s letters`;
        if (nfB) nfB.title = `${names.B}'s letters`;
        if (countEl) countEl.textContent = String(localState.moments.length);

        const textarea = document.getElementById('zk-input-moment-text');
        const hint = document.getElementById('zk-moment-tone-hint');
        const draftMeta = MOMENT_TONE_META[localState.momentToneDraft === 'tender' ? 'tender' : 'warmth'];
        if (textarea && hint) {
            textarea.placeholder = draftMeta.placeholder;
            hint.textContent = draftMeta.hint;
        }

        const filtered = localState.moments.filter(m => {
            if (localState.momentFilter === 'warmth') return m.tone === 'warmth';
            if (localState.momentFilter === 'tender') return m.tone === 'tender';
            if (localState.momentFilter === 'for-me') return m.toSide === side;
            return true;
        });

        const feed = document.getElementById('zk-moments-feed');
        if (!feed) return;
        if (!filtered.length) {
            feed.innerHTML = `<div class="zk-moment-card"><p class="text-xs text-center text-[#9E8C85] f-qs">Nothing here yet — share a little moment above.</p></div>`;
            return;
        }

        feed.innerHTML = filtered.map(m => renderMomentCardHtml(m, names, side)).join('');
    }

    function openBranchPopover(tone) {
        const cleanTone = tone === 'tender' ? 'tender' : 'warmth';
        localState.branchPopoverTone = cleanTone;
        const pop = document.getElementById('zk-branch-popover');
        if (!pop) return;
        pop.hidden = false;
        // Something at boot pins display:none on this panel inline, so the open
        // class alone never makes it paint. Clear the value that is actually there.
        if (pop.style.display === 'none') pop.style.display = '';
        renderBranchPopover();
        requestAnimationFrame(() => pop.classList.add('is-open'));
    }

    function closeBranchPopover() {
        const pop = document.getElementById('zk-branch-popover');
        localState.branchPopoverTone = null;
        if (!pop) return;
        pop.classList.remove('is-open');
        setTimeout(() => {
            if (!localState.branchPopoverTone) pop.hidden = true;
        }, 200);
    }

    /* --- To talk about, as a panel of topics ----------------------------- */

    // A topic is a note with a title. Notes written before the panel existed
    // only have text, so the first line becomes the title and the rest the
    // details; nothing is lost and nothing has to be migrated.
    function topicTitle(m) {
        const t = String(m.title || '').trim();
        if (t) return t;
        const first = String(m.text || '').split('\n')[0].trim();
        return first || 'Untitled';
    }

    function topicDetails(m) {
        const d = String(m.details || '').trim();
        if (d) return d;
        const lines = String(m.text || '').split('\n');
        return lines.slice(1).join('\n').trim();
    }

    function topicReplies(m) {
        return (m.replyText ? 1 : 0) + (m.acceptText ? 1 : 0);
    }

    // The status is never set by hand: it is what the note already is.
    function topicStatus(m) {
        if (m.acceptedAt) return 'resolved';
        if (m.replyText) return 'discussing';
        return 'open';
    }

    // the line under the title. His to change: one string per language, here.
    const TOPIC_SUBTITLE = {
        en: 'For the things worth saying slowly',
        ar: 'كلام يستاهل يتقال على مهل'
    };

    function statusChip(state, arabic) {
        const words = arabic
            ? { open: 'مفتوح', discussing: 'تحت المناقشة', resolved: 'اتحل' }
            : { open: 'Open', discussing: 'Discussing', resolved: 'Resolved' };
        // three shapes, not three tints: a bare ring, a dot, a tick. Readable
        // without telling two warm browns apart.
        const mark = state === 'resolved'
            ? '<i class="ri-check-line"></i>'
            : (state === 'discussing' ? '<i class="zk-topic-dot"></i>' : '<i class="zk-topic-ring"></i>');
        return `<span class="zk-topic-status is-${state}"${arabic ? ' lang="ar"' : ''}>${mark}${words[state]}</span>`;
    }

    function replyCount(n, arabic) {
        if (arabic) return n === 0 ? 'من غير رد' : (n === 1 ? 'رد واحد' : n + ' ردود');
        return n === 0 ? 'No replies' : (n === 1 ? '1 reply' : n + ' replies');
    }

    function renderTopicCard(m, names, arabic) {
        const state = topicStatus(m);
        return `
            <button type="button" class="zk-topic-card is-${state}" data-topic-id="${escapeHtml(m.id)}">
                <span class="zk-topic-card-top">
                    <span class="zk-topic-who">${escapeHtml(names[m.fromSide] || '')}</span>
                    <i class="ri-arrow-right-s-line zk-topic-chev"></i>
                </span>
                <span class="zk-topic-card-title">${escapeHtml(topicTitle(m))}</span>
                <span class="zk-topic-card-foot">
                    ${statusChip(state, arabic)}
                    ${m.timestamp ? `<span class="zk-topic-when">${escapeHtml(m.timestamp)}</span>` : ''}
                    <span class="zk-topic-replies"><i class="ri-chat-1-line"></i>${replyCount(topicReplies(m), arabic)}</span>
                </span>
            </button>`;
    }

    function renderTopicOpen(m, names, side, arabic) {
        const state = topicStatus(m);
        const author = m.fromSide;
        const isAuthor = side === author;
        const details = topicDetails(m);
        const replies = [];
        if (m.replyText) {
            replies.push(`<li class="zk-topic-reply ${m.toSide === side ? 'is-mine' : 'is-theirs'}"><span class="zk-topic-reply-who">${escapeHtml(names[m.toSide] || '')}</span><p>${escapeHtml(m.replyText)}</p></li>`);
        }
        if (m.acceptText) {
            replies.push(`<li class="zk-topic-reply ${author === side ? 'is-mine' : 'is-theirs'} is-close"><span class="zk-topic-reply-who">${escapeHtml(names[author] || '')}</span><p>${escapeHtml(m.acceptText)}</p></li>`);
        }
        let controls = '';
        if (isAuthor && m.replyText && !m.acceptedAt) {
            const sets = READY_ACCEPT[arabic ? 'ar' : 'en'];
            const words = sets[side] || sets.A;
            const arAttr = arabic ? ' class="zk-ready-btn ar" lang="ar" dir="rtl"' : ' class="zk-ready-btn"';
            const row = words.map(w => `<button type="button"${arAttr} data-accept-id="${escapeHtml(m.id)}" data-accept-msg="${escapeHtml(w)}">${escapeHtml(w)}</button>`).join('');
            const plain = READY_ACCEPT_PLAIN[arabic ? 'ar' : 'en'];
            controls = `<div class="zk-ready-row"${arabic ? ' dir="rtl"' : ''}>${row}<button type="button" class="zk-ready-plain" data-accept-id="${escapeHtml(m.id)}" data-accept-msg="">${escapeHtml(plain)}</button></div>`;
        } else if (!isAuthor && !m.replyText) {
            controls = `<form class="zk-reply-form zk-topic-replyform" data-reply-id="${escapeHtml(m.id)}">
                    <textarea rows="2" maxlength="320" placeholder="${arabic ? 'اكتب ردك…' : 'Write back softly...'}"></textarea>
                    <button type="submit" class="zk-topic-send">${arabic ? 'رد' : 'Reply'}</button>
                </form>`;
        } else if (!isAuthor && m.replyText && !m.acceptedAt) {
            controls = `<p class="zk-topic-waiting">${arabic ? 'مستني ' + escapeHtml(names[author] || '') : 'Waiting for ' + escapeHtml(names[author] || '')}</p>`;
        }
        return `
            <div class="zk-topic-open" data-topic-id="${escapeHtml(m.id)}">
                <button type="button" class="zk-topic-back" data-topic-back="1"><i class="${arabic ? 'ri-arrow-right-s-line' : 'ri-arrow-left-s-line'}"></i>${arabic ? 'المواضيع' : 'Topics'}</button>
                <h4 class="zk-topic-open-title">${escapeHtml(topicTitle(m))}</h4>
                <div class="zk-topic-open-meta">${statusChip(state, arabic)}<span class="zk-topic-open-who">${escapeHtml(names[author] || '')}</span>${m.timestamp ? `<span class="zk-topic-open-when">${escapeHtml(m.timestamp)}</span>` : ''}</div>
                ${details ? `<div class="zk-topic-own"><p>${escapeHtml(details)}</p></div>` : ''}
                ${replies.length ? `<div class="zk-topic-replies-head">${arabic ? 'الردود' : 'Replies'}</div><ul class="zk-topic-replies-list">${replies.join('')}</ul>` : ''}
                ${controls}
            </div>`;
    }

    function renderTenderPanel(items, names, side, arabic) {
        const openId = localState.topicOpenId;
        const open = openId ? items.find(m => m.id === openId) : null;
        if (open) return renderTopicOpen(open, names, side, arabic);
        const list = items.length
            ? items.map(m => renderTopicCard(m, names, arabic)).join('')
            : `<p class="zk-topic-empty">${arabic
                ? 'مفيش حاجة مفتوحة بينكم. لو في حاجة أسهل تتكتب من إنها تتقال، سيبها هنا.'
                : 'Nothing open between you. When something is easier written than said, it goes here.'}</p>`;
        // folded by default: the panel opens on the topics, not on two empty boxes
        const composer = localState.topicComposerOpen
            ? `<form id="zk-topic-form" class="zk-topic-form">
                <input type="text" id="zk-topic-title" maxlength="80" autocomplete="off"
                    placeholder="${arabic ? 'الموضوع…' : 'Topic title...'}">
                <textarea id="zk-topic-details" rows="2" maxlength="600"
                    placeholder="${arabic ? 'قول أكتر (اختياري)…' : 'Say a little more (optional)...'}"></textarea>
                <div class="zk-topic-form-foot">
                    <button type="button" class="zk-topic-cancel" data-topic-cancel="1">${arabic ? 'إلغاء' : 'Cancel'}</button>
                    <button type="submit" class="zk-topic-add">${arabic ? 'أضف موضوع' : 'Add Topic'}</button>
                </div>
            </form>`
            : `<button type="button" class="zk-topic-addrow" data-topic-addrow="1"><i class="ri-add-line"></i>${arabic ? 'ضيف موضوع' : 'Add a topic'}</button>`;
        return `
            ${composer}
            <div class="zk-topic-list">${list}</div>`;
    }

    function renderBranchPopover() {
        const tone = localState.branchPopoverTone;
        if (!tone) return;
        const side = getActiveSide();
        const names = getPartnerNames();
        const meta = MOMENT_TONE_META[tone];
        const items = localState.moments.filter(m => m.tone === tone);

        const head = document.getElementById('zk-branch-pop-head');
        const titleEl = document.getElementById('zk-branch-pop-title');
        const subEl = document.getElementById('zk-branch-pop-sub');
        const countEl = document.getElementById('zk-branch-pop-count');
        const inp = document.getElementById('zk-branch-input');
        const feed = document.getElementById('zk-branch-feed');

        const arabic = pageIsArabic();
        const isTopics = tone === 'tender';
        const form = document.getElementById('zk-branch-form');
        const foot = document.querySelector('#zk-branch-popover .zk-branch-pop-foot');
        const card = document.querySelector('#zk-branch-popover .zk-branch-card');

        // The letter that comes out when she starts writing is part of the render,
        // read from the vault's own state, so a redraw cannot take it away.
        const oldLetter = card && card.querySelector('.zk-ow-reveal');
        if (oldLetter) oldLetter.remove();
        const shownLetter = (isTopics && window.ZKLettersTake) ? window.ZKLettersTake() : null;
        if (card) card.classList.toggle('is-letter-lit', !!shownLetter);
        if (shownLetter && card) {
            const wrap = document.createElement('div');
            wrap.className = 'zk-ow-reveal';
            const t = document.createElement('b');
            t.textContent = shownLetter.situation || 'For this moment';
            const b = document.createElement('p');
            b.textContent = shownLetter.text || '';
            const x = document.createElement('button');
            x.type = 'button';
            x.className = 'zk-ow-reveal-x';
            x.textContent = 'Put it away';
            x.addEventListener('click', () => {
                if (window.ZKLettersDismiss) window.ZKLettersDismiss();
                renderBranchPopover();
            });
            wrap.appendChild(t); wrap.appendChild(b); wrap.appendChild(x);
            const body = card.querySelector('.zk-branch-pop-body');
            card.insertBefore(wrap, body || card.children[1] || null);
        }

        if (head) head.className = `zk-branch-pop-head tone-${tone}`;
        if (card) card.classList.toggle('is-topics', isTopics);
        const popoverEl = document.getElementById('zk-branch-popover');
        if (popoverEl) popoverEl.classList.toggle('is-topics', isTopics);
        if (titleEl) titleEl.textContent = isTopics && arabic ? 'نتكلم فيه' : meta.label;
        if (subEl) subEl.textContent = isTopics
            ? TOPIC_SUBTITLE[arabic ? 'ar' : 'en']
            : meta.subtitle;
        // the topics panel brings its own composer, so the shared one steps aside
        if (form) form.hidden = isTopics;
        if (foot) foot.hidden = isTopics;
        if (countEl) countEl.textContent = `${items.length} ${items.length === 1 ? 'note' : 'notes'}`;
        if (inp) inp.placeholder = meta.placeholder;

        if (feed) {
            // the topics panel speaks the language it is written in, so the whole
            // block flows right to left: chips first, chevron on the other side
            if (isTopics && arabic) feed.setAttribute('dir', 'rtl');
            else feed.removeAttribute('dir');
            feed.innerHTML = isTopics
                ? renderTenderPanel(items, names, side, arabic)
                : (items.length
                    ? items.map(m => renderMomentCardHtml(m, names, side)).join('')
                    : `<div class="zk-moment-card"><p class="text-xs text-center text-[#9E8C85] f-qs">${meta.emptyText}</p></div>`);
        }
    }

    async function submitMomentEntry(tone, rawText) {
        const text = String(rawText || '').trim();
        if (!text) return false;
        const fromSide = getActiveSide();
        const toSide = fromSide === 'A' ? 'B' : 'A';
        const entry = {
            id: 'm_' + Date.now(),
            fromSide,
            toSide,
            tone: tone === 'tender' ? 'tender' : 'warmth',
            text,
            timestamp: `Today · ${formatNowTime()}`,
            createdAt: Date.now(),
            ackText: '',
            ackTime: '',
            replyText: '',
            acceptText: '',
            acceptTime: '',
            acceptedAt: 0
        };
        localState.moments = [entry, ...localState.moments];
        renderAll();
        renderBranchPopover();
        showPetSpeech(entry.tone === 'tender' ? 'held gently between you' : 'added to sweet notes');
        const key = await writeNode('moments_log', entry, 'push');
        if (key) entry.id = key;
        await reconcileLightLedger(true);
        return true;
    }

    function bindMomentFeedElement(feedEl) {
        if (!feedEl) return;
        feedEl.addEventListener('click', async (e) => {
            const addRow = e.target.closest('[data-topic-addrow]');
            if (addRow) {
                localState.topicComposerOpen = true;
                renderBranchPopover();
                const field = document.getElementById('zk-topic-title');
                if (field) setTimeout(() => field.focus(), 60);
                return;
            }
            const cancel = e.target.closest('[data-topic-cancel]');
            if (cancel) {
                localState.topicComposerOpen = false;
                renderBranchPopover();
                return;
            }
            const back = e.target.closest('[data-topic-back]');
            if (back) {
                localState.topicOpenId = null;
                renderBranchPopover();
                return;
            }
            const cardBtn = e.target.closest('.zk-topic-card');
            if (cardBtn) {
                localState.topicOpenId = cardBtn.dataset.topicId;
                renderBranchPopover();
                return;
            }
            // one tap closes it: the sentence is sent as his own words and the
            // note stops counting, so the branch lifts on the same beat
            const acceptBtn = e.target.closest('.zk-ready-btn, .zk-ready-plain');
            if (acceptBtn) {
                const entry = localState.moments.find(m => m.id === acceptBtn.dataset.acceptId);
                if (!entry || entry.acceptedAt) return;
                const msg = acceptBtn.dataset.acceptMsg || '';
                if (msg) {
                    entry.acceptText = msg;
                    entry.acceptTime = `Today · ${formatNowTime()}`;
                }
                entry.acceptedAt = Date.now();
                renderMomentsLog();
                renderBranchPopover();
                renderSpaceBoard();          // the count on the card drops with it
                showPetSpeech('closed, and the branch rests');
                await writeNode(`moments_log/${entry.id}`, entry);
                return;
            }
            const ackBtn = e.target.closest('.zk-ack-btn');
            if (!ackBtn) return;
            const entry = localState.moments.find(m => m.id === ackBtn.dataset.ackId);
            if (!entry) return;
            entry.ackText = ackBtn.dataset.ackMsg;
            entry.ackTime = `Today · ${formatNowTime()}`;
            renderMomentsLog();
            renderBranchPopover();
            await writeNode(`moments_log/${entry.id}`, entry);
        });

        feedEl.addEventListener('submit', async (e) => {
            const topicForm = e.target.closest('#zk-topic-form');
            if (topicForm) {
                e.preventDefault();
                const titleEl = topicForm.querySelector('#zk-topic-title');
                const detailsEl = topicForm.querySelector('#zk-topic-details');
                const details = detailsEl ? detailsEl.value.trim() : '';
                // a title left empty takes the first line of what they wrote:
                // a form is the last thing someone upset wants to fill in
                let title = titleEl ? titleEl.value.trim() : '';
                if (!title && details) title = details.split('\n')[0].trim().slice(0, 80);
                if (!title) return;
                const fromSide = getActiveSide();
                const entry = {
                    id: 'm_' + Date.now(),
                    fromSide,
                    toSide: fromSide === 'A' ? 'B' : 'A',
                    tone: 'tender',
                    title,
                    details,
                    text: details ? title + '\n' + details : title,
                    timestamp: `Today · ${formatNowTime()}`,
                    createdAt: Date.now(),
                    ackText: '', ackTime: '', replyText: '',
                    acceptText: '', acceptTime: '', acceptedAt: 0
                };
                localState.moments = [entry, ...localState.moments];
                localState.topicOpenId = null;
                localState.topicComposerOpen = false;
                renderBranchPopover();
                renderSpaceBoard();
                showPetSpeech('held gently between you');
                const key = await writeNode('moments_log', entry, 'push');
                if (key) entry.id = key;
                await reconcileLightLedger(true);
                return;
            }
            const form = e.target.closest('.zk-reply-form');
            if (!form) return;
            e.preventDefault();
            const inp = form.querySelector('textarea, input');
            const reply = inp ? inp.value.trim() : '';
            if (!reply) return;
            const entry = localState.moments.find(m => m.id === form.dataset.replyId);
            if (!entry) return;
            entry.replyText = reply;
            // a reply is not an ack: the note now waits on whoever wrote it
            renderMomentsLog();
            renderBranchPopover();
            await writeNode(`moments_log/${entry.id}`, entry);
        });
    }

    /* --- deleting one thing ------------------------------------------------
       The room's own deletes, kept here so the hold sheet has one call per
       kind and nothing has to reach into the page. Each one clears the local
       copy first so the card goes at once, then clears both database paths;
       the listeners then agree with what is left. */

    async function deleteRitual(kind, side) {
        if (['photo', 'note', 'doodle', 'voice'].indexOf(kind) < 0) return false;
        if (!localState.rituals[kind]) return false;
        var s = side === 'B' ? 'B' : 'A';
        if (!localState.rituals[kind][s]) return false;
        localState.rituals[kind][s] = null;
        saveLocalCaches(getCardId());
        renderAll();
        if (window.firebaseData) {
            var cardId = getCardId(), today = getTodayKey();
            await Promise.allSettled([
                window.firebaseData.ref(`users/${cardId}/daily_rituals/${today}/${kind}/${s}`).remove()
            ]);
        }
        return true;
    }

    async function deleteMoment(id) {
        if (!id) return false;
        localState.moments = (localState.moments || []).filter(function (m) { return m && m.id !== id; });
        var src = localState.momentSources || { users: {}, cards: {} };
        if (src.users) delete src.users[id];
        if (src.cards) delete src.cards[id];
        saveLocalCaches(getCardId());
        renderAll();
        if (window.firebaseData) {
            var cardId = getCardId();
            await Promise.allSettled([
                window.firebaseData.ref(`users/${cardId}/moments_log/${id}`).remove()
            ]);
        }
        return true;
    }

    /* --- the days that came before -----------------------------------------
       Every check-in is written under its own date (daily_rituals/<day>), and
       nothing in the room ever read yesterday: the light survived, the entries
       did not. This reads the days behind today and shows what was done, so
       yesterday is not lost the moment the clock passes midnight. It reads
       only; nothing here writes. */

    // The days behind today are read the way the rest of the room is written.
    // Latin digits: they are the dates he already reads everywhere else.
    const PAST_DAYS_WORDS = { open: 'Earlier days', close: 'Hide earlier days', photo: 'added a photo', drew: 'drew',
                              hello: 'said hello', reading: 'Reading the days behind today...',
                              none: 'No earlier days yet. Today is the first.', offline: 'Earlier days need the cloud to be connected.' };
    function pastWords() {
        return PAST_DAYS_WORDS;
    }

    function pastDayLabel(key) {
        try {
            const d = new Date(key + 'T12:00:00');
            return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
        } catch (e) { return key; }
    }

    function pastDayHtml(key, day) {
        const names = getPartnerNames();
        const w = pastWords();
        const lines = [];
        const who = (side) => escapeHtml(names[side === 'B' ? 'B' : 'A']);
        ['photo', 'note', 'doodle', 'voice'].forEach(kind => {
            const a = day && day[kind] && day[kind].A;
            const b = day && day[kind] && day[kind].B;
            [['A', a], ['B', b]].forEach(([side, item]) => {
                if (!item) return;
                if (kind === 'photo' && item.dataUrl) {
                    lines.push('<p class="zk-past-line"><b>' + who(side) + '</b> ' + escapeHtml(w.photo) + ' <img class="zk-past-thumb" src="' + item.dataUrl + '" alt=""></p>');
                } else if (kind === 'doodle' && item.dataUrl) {
                    lines.push('<p class="zk-past-line"><b>' + who(side) + '</b> ' + escapeHtml(w.drew) + ' <img class="zk-past-thumb" src="' + item.dataUrl + '" alt=""></p>');
                } else if (kind === 'note' && item.text) {
                    lines.push('<p class="zk-past-line"><b>' + who(side) + '</b> · ' + escapeHtml(item.time || '') + ' — ' + escapeHtml(item.text) + '</p>');
                } else if (kind === 'voice') {
                    lines.push('<p class="zk-past-line"><b>' + who(side) + '</b> ' + escapeHtml(w.hello) + (item.durationLabel ? ' · ' + escapeHtml(item.durationLabel) : '') + '</p>');
                }
            });
        });
        if (!lines.length) return '';
        return '<div class="zk-past-day"><span class="zk-past-date">' + escapeHtml(pastDayLabel(key)) + '</span>' + lines.join('') + '</div>';
    }

    async function loadPastDays() {
        const list = document.getElementById('zk-past-days-list');
        if (!list) return;
        const today = getTodayKey();
        if (!window.firebaseData) {
            list.innerHTML = '<p class="zk-past-empty">' + escapeHtml(pastWords().offline) + '</p>';
            return;
        }
        const cardId = getCardId();
        let val = null;
        try {
            const snap = await window.firebaseData.ref(`users/${cardId}/daily_rituals`).once('value');
            val = snap && snap.val ? snap.val() : null;
        } catch (e) { val = null; }
        if (!val) {
            try {
                const snap2 = await window.firebaseData.ref(`cards/${cardId}/daily_rituals`).once('value');
                val = snap2 && snap2.val ? snap2.val() : null;
            } catch (e) { val = null; }
        }
        const days = Object.keys(val || {})
            .filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k) && k < today)
            .sort()
            .reverse()
            .slice(0, 14);
        const html = days.map(k => pastDayHtml(k, val[k])).filter(Boolean).join('');
        list.innerHTML = html || '<p class="zk-past-empty">' + escapeHtml(pastWords().none) + '</p>';
    }

    function bindPastDays() {
        const btn = document.getElementById('zk-past-days-toggle');
        const list = document.getElementById('zk-past-days-list');
        if (!btn || !list || btn.dataset.wired === '1') return;
        btn.dataset.wired = '1';
        const label = document.getElementById('zk-past-days-label');
        btn.addEventListener('click', async () => {
            const willOpen = list.classList.contains('hidden');
            list.classList.toggle('hidden', !willOpen);
            if (label) label.textContent = pastWords()[willOpen ? 'close' : 'open'];
            if (willOpen) {
                list.innerHTML = '<p class="zk-past-empty">' + escapeHtml(pastWords().reading) + '</p>';
                await loadPastDays();
            }
        });
    }

    /* --- the room's palette ------------------------------------------------
       Pink is the room as it is: the attribute is only set when the couple has
       picked Cream, so a room that never touched the setting is untouched.
       The choice lives with the room, not with the browser, so both of them
       open the same room. */
    const ROOM_THEMES = ['pink', 'cream'];

    function roomThemeNow() {
        const t = localState.companions.roomTheme;
        return ROOM_THEMES.indexOf(t) === -1 ? 'pink' : t;
    }

    function applyRoomTheme() {
        const theme = roomThemeNow();
        [document.getElementById('zk-corner-modal'), document.getElementById('zk-branch-popover')]
            .forEach(el => {
                if (!el) return;
                if (theme === 'pink') el.removeAttribute('data-zk-room-theme');
                else el.setAttribute('data-zk-room-theme', theme);
            });
        const pick = document.getElementById('zk-room-theme-pick');
        if (pick) {
            pick.querySelectorAll('button[data-room-theme]').forEach(b => {
                b.classList.toggle('on', (b.getAttribute('data-room-theme') || 'pink') === theme);
            });
        }
    }

    async function setRoomTheme(theme) {
        const next = ROOM_THEMES.indexOf(theme) === -1 ? 'pink' : theme;
        localState.companions.roomTheme = next;
        localState.companions.roomThemeAt = Date.now();
        const cardId = getCardId();
        saveLocalCaches(cardId);
        applyRoomTheme();
        if (window.firebaseData && cardId) {
            try {
                const results = await Promise.allSettled([
                    window.firebaseData.ref(`users/${cardId}/companions/roomTheme`).set(next),
                    window.firebaseData.ref(`users/${cardId}/companions/roomThemeAt`).set(localState.companions.roomThemeAt)
                ]);
                noteSaveResult(results[0] && results[0].status === 'fulfilled');
            } catch (e) {
                noteSaveResult(false);
            }
        }
        return next;
    }

    function bindRoomThemeAdmin() {
        const pick = document.getElementById('zk-room-theme-pick');
        if (!pick || pick.dataset.wired === '1') return;
        pick.dataset.wired = '1';
        pick.addEventListener('click', (e) => {
            const b = e.target.closest('button[data-room-theme]');
            if (!b) return;
            setRoomTheme(b.getAttribute('data-room-theme') || 'pink');
        });
        applyRoomTheme();
    }

    /* The plant's own reset, separate from the note wipe on purpose: it clears
       the light and nothing else, so reaching for it cannot cost him a note. */
    async function resetPlantLight(label) {
        const target = label || getCardId();
        if (!target) return false;
        const db = window.firebaseData;
        if (db) {
            await Promise.allSettled([
                db.ref(`users/${target}/companions/lightLedger`).remove(),
                db.ref(`users/${target}/companions/lightPoints`).set(0),
                db.ref(`users/${target}/companions/bestScore`).set(0),
                db.ref(`users/${target}/companions/lightResetAt`).set(Date.now())
            ]);
        }
        if (target === getCardId()) {
            localState.companions.lightLedger = {};
            localState.companions.lightPoints = 0;
            localState.companions.bestScore = 0;
            localState.companions.lightResetAt = Date.now();
            provedDays = null;
            provedTasks = null;
            saveLocalCaches(target);
            await reconcileLightLedger(true);
            renderAll();
        }
        return true;
    }

    /* A task ticked while the room is open used to be invisible until the next
       reload, because what the database can prove was read once and kept. The
       page says when a note changed; the plant reads the notes again. */
    let noteChangeBound = false;
    function bindNoteChanges() {
        if (noteChangeBound) return;
        noteChangeBound = true;
        document.addEventListener('zk:note-changed', async () => {
            provedDays = null;
            provedTasks = null;
            await reconcileLightLedger(true);
            renderAll();
        });
    }

    function renderAll() {
        applyRoomWallpaper();
        reconcileLightLedger(Boolean(window.firebaseData && listenersAttachedFor));
        renderFloatingPet();
        renderSpaceBoard();
        renderPetStudio();
        renderRitualStatuses();
        renderMomentsLog();
        renderBranchPopover();
        applyRoomTheme();
        renderSaveNotice();
    }

    function resizePhotoToDataUrl(file, callback) {
        const reader = new FileReader();
        reader.onload = function (ev) {
            const img = new Image();
            img.onload = function () {
                const maxSide = 420;
                const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
                const cvs = document.createElement('canvas');
                cvs.width = Math.round(img.width * scale);
                cvs.height = Math.round(img.height * scale);
                cvs.getContext('2d').drawImage(img, 0, 0, cvs.width, cvs.height);
                callback(cvs.toDataURL('image/jpeg', 0.72));
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    }

    function createWarmSampleVoiceWav() {
        const sampleRate = 16000;
        const duration = 2.0;
        const length = Math.floor(sampleRate * duration);
        const buffer = new ArrayBuffer(44 + length * 2);
        const view = new DataView(buffer);
        const writeStr = (offset, str) => {
            for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
        };
        writeStr(0, 'RIFF');
        view.setUint32(4, 36 + length * 2, true);
        writeStr(8, 'WAVE');
        writeStr(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, sampleRate, true);
        view.setUint32(28, sampleRate * 2, true);
        view.setUint16(32, 2, true);
        view.setUint16(34, 16, true);
        writeStr(36, 'data');
        view.setUint32(40, length * 2, true);
        const notes = [523.25, 659.25, 783.99, 659.25];
        for (let i = 0; i < length; i++) {
            const t = i / sampleRate;
            const idx = Math.min(notes.length - 1, Math.floor(t / 0.48));
            const localT = t - idx * 0.48;
            const env = Math.exp(-localT * 4.5) * Math.min(1, localT * 35);
            const sample = Math.sin(2 * Math.PI * notes[idx] * t) * 0.24 * env;
            view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true);
        }
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
        return 'data:audio/wav;base64,' + btoa(binary);
    }

    function playVoiceSide(side) {
        const clip = localState.rituals.voice[side];
        if (!clip || !clip.dataUrl) return;
        if (activeAudio) {
            activeAudio.pause();
            activeAudio = null;
            if (activeAudioBtn) activeAudioBtn.innerHTML = '<i class="ri-play-fill"></i>';
        }
        const btn = document.querySelector(`.zk-voice-play-btn[data-play-side="${side}"]`);
        const audio = new Audio(clip.dataUrl);
        activeAudio = audio;
        activeAudioBtn = btn;
        if (btn) btn.innerHTML = '<i class="ri-pause-fill"></i>';
        audio.onended = () => {
            if (btn) btn.innerHTML = '<i class="ri-play-fill"></i>';
            activeAudio = null;
        };
        audio.play().catch(() => {});
    }

    async function startMicRecording() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
            showPetSpeech('try "Try Hello" if mic is unavailable');
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            recordedChunks = [];
            try {
                mediaRecorder = new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
            } catch (e) {
                mediaRecorder = new MediaRecorder(stream);
            }
            mediaRecorder.ondataavailable = (e) => {
                if (e.data && e.data.size > 0) recordedChunks.push(e.data);
            };
            mediaRecorder.onstop = () => {
                stream.getTracks().forEach(t => t.stop());
                const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
                const reader = new FileReader();
                reader.onloadend = async () => {
                    const side = getActiveSide();
                    const sec = Math.max(1, recordingSeconds);
                    const payload = {
                        side,
                        dataUrl: reader.result,
                        durationLabel: `0:${String(sec).padStart(2, '0')}`,
                        updatedAt: Date.now()
                    };
                    localState.rituals.voice[side] = payload;
                    localState.companions[side].lastActiveDate = getTodayKey();
                    renderAll();
                    showPetSpeech('listening to your voice 🌷');
                    await writeNode(`daily_rituals/${getTodayKey()}/voice/${side}`, payload);
                    await writeNode(`companions/${side}`, localState.companions[side]);
                };
                reader.readAsDataURL(blob);
            };
            mediaRecorder.start();
            recordingSeconds = 0;
            const liveEl = document.getElementById('zk-rec-live');
            const timerEl = document.getElementById('zk-rec-timer');
            if (liveEl) liveEl.classList.remove('hidden');
            if (timerEl) timerEl.textContent = 'Recording 0:00';
            clearInterval(recordingInterval);
            recordingInterval = setInterval(() => {
                recordingSeconds++;
                if (timerEl) timerEl.textContent = `Recording 0:${String(recordingSeconds).padStart(2, '0')}`;
                if (recordingSeconds >= 15) stopMicRecording();
            }, 1000);
        } catch (err) {
            showPetSpeech('mic permission needed — or try Sample Hello');
        }
    }

    function stopMicRecording() {
        clearInterval(recordingInterval);
        const liveEl = document.getElementById('zk-rec-live');
        if (liveEl) liveEl.classList.add('hidden');
        if (mediaRecorder && mediaRecorder.state === 'recording') mediaRecorder.stop();
    }

    function setupDoodleCanvas() {
        const canvas = document.getElementById('zk-doodle-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 3.2;

        let drawing = false;
        let currentColor = '#5C4A3D';
        let hasStrokes = false;

        function getPos(e) {
            const rect = canvas.getBoundingClientRect();
            return {
                x: (e.clientX - rect.left) * (canvas.width / rect.width),
                y: (e.clientY - rect.top) * (canvas.height / rect.height)
            };
        }

        canvas.addEventListener('pointerdown', (e) => {
            drawing = true;
            hasStrokes = true;
            canvas.setPointerCapture(e.pointerId);
            const p = getPos(e);
            ctx.strokeStyle = currentColor;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
        });
        canvas.addEventListener('pointermove', (e) => {
            if (!drawing) return;
            const p = getPos(e);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
        });
        const stop = () => { drawing = false; };
        canvas.addEventListener('pointerup', stop);
        canvas.addEventListener('pointercancel', stop);

        const colorsWrap = document.getElementById('zk-doodle-colors');
        if (colorsWrap) {
            colorsWrap.addEventListener('click', (e) => {
                const dot = e.target.closest('.zk-ink-dot');
                if (!dot) return;
                colorsWrap.querySelectorAll('.zk-ink-dot').forEach(d => d.classList.remove('active'));
                dot.classList.add('active');
                currentColor = dot.dataset.color || '#5C4A3D';
            });
        }

        const clearBtn = document.getElementById('zk-btn-clear-doodle');
        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                hasStrokes = false;
            });
        }

        const saveBtn = document.getElementById('zk-btn-save-doodle');
        if (saveBtn) {
            saveBtn.addEventListener('click', async () => {
                if (!hasStrokes) return;
                const side = getActiveSide();
                const payload = {
                    side,
                    dataUrl: canvas.toDataURL('image/png'),
                    time: formatNowTime(),
                    updatedAt: Date.now()
                };
                localState.rituals.doodle[side] = payload;
                localState.companions[side].lastActiveDate = getTodayKey();
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                hasStrokes = false;
                renderAll();
                showPetSpeech('new doodle added ✨');
                await writeNode(`daily_rituals/${getTodayKey()}/doodle/${side}`, payload);
                await writeNode(`companions/${side}`, localState.companions[side]);
            });
        }
    }

    function setupFloatingPetBehavior() {
        const petEl = document.getElementById('zk-floating-pet');
        if (!petEl) return;

        let isDragging = false;
        let moved = false;
        let startX = 0;
        let startY = 0;
        let originLeft = 0;
        let originTop = 0;

        petEl.addEventListener('pointerdown', (e) => {
            isDragging = true;
            moved = false;
            startX = e.clientX;
            startY = e.clientY;
            const rect = petEl.getBoundingClientRect();
            originLeft = rect.left;
            originTop = rect.top;
            petEl.classList.add('is-dragging');
            // a pointer the browser does not know cannot be captured, and an
            // error here would stop the drag before it starts
            try { petEl.setPointerCapture(e.pointerId); } catch (err) { /* no capture */ }
        });

        petEl.addEventListener('pointermove', (e) => {
            if (!isDragging) return;
            const dx = e.clientX - startX;
            const dy = e.clientY - startY;
            if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
            if (!moved) return;

            const maxLeft = window.innerWidth - petEl.offsetWidth - 8;
            const maxTop = window.innerHeight - petEl.offsetHeight - 8;
            const nextX = Math.max(8, Math.min(maxLeft, originLeft + dx));
            const nextY = Math.max(48, Math.min(maxTop, originTop + dy));

            petEl.style.left = `${nextX}px`;
            petEl.style.top = `${nextY}px`;
            petEl.style.right = 'auto';
            petEl.style.bottom = 'auto';
            localState.petPos = { x: nextX, y: nextY };
        });

        const endDrag = () => {
            if (!isDragging) return;
            isDragging = false;
            petEl.classList.remove('is-dragging');
            if (moved) {
                saveDevicePrefs();
            } else {
                const orb = document.getElementById('zk-floating-pet-orb');
                if (orb) {
                    orb.classList.remove('just-patted');
                    void orb.offsetWidth;
                    orb.classList.add('just-patted');
                }
                if (localState.modalOpen) closeModal();
                else openModal();
            }
        };

        petEl.addEventListener('pointerup', endDrag);
        petEl.addEventListener('pointercancel', endDrag);
        petEl.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (localState.modalOpen) closeModal();
                else openModal();
            }
        });

        let scrollTimer = null;
        window.addEventListener('scroll', () => {
            petEl.classList.add('is-scrolling');
            clearTimeout(scrollTimer);
            scrollTimer = setTimeout(() => petEl.classList.remove('is-scrolling'), 360);
        }, { passive: true });
    }

    async function patPet(targetOther = false) {
        const side = getActiveSide();
        const names = getPartnerNames();
        const targetSide = targetOther ? (side === 'A' ? 'B' : 'A') : side;
        const todayKey = getTodayKey();
        const orb = document.getElementById('zk-floating-pet-orb');
        if (orb) {
            orb.classList.remove('just-patted');
            void orb.offsetWidth;
            orb.classList.add('just-patted');
        }
        const plantHost = document.getElementById('zk-plant-svg-host');
        if (plantHost) {
            plantHost.classList.remove('just-nurtured');
            void plantHost.offsetWidth;
            plantHost.classList.add('just-nurtured');
        }
        const targetPet = localState.companions[targetSide];
        targetPet.pats = (targetPet.pats || 0) + 1;
        targetPet.lastActiveDate = todayKey;

        // touching the plant is a hello, not a payment: it sways, it says a
        // line, and the number does not move
        renderAll();
        showPetSpeech(targetOther
            ? `${names[targetSide]} feels that 🌱`
            : 'it sways, happy you are here 🌱');
        await writeNode(`companions/${targetSide}`, targetPet);
    }

    function bindEvents() {
        if (hasBoundEvents) return;
        hasBoundEvents = true;

        const timeBtn = document.getElementById('zk-btn-time-cycle');
        if (timeBtn) {
            timeBtn.addEventListener('click', async () => {
                localState.companions.timeIndex = ((localState.companions.timeIndex || 0) + 1) % TIME_MODES.length;
                renderSpaceBoard();
                await writeNode('companions/timeIndex', localState.companions.timeIndex);
            });
        }

        const dockBtn = document.getElementById('zk-btn-pet-dock');
        if (dockBtn) {
            dockBtn.addEventListener('click', () => {
                localState.petDocked = !localState.petDocked;
                if (!localState.petDocked) localState.petPos = null;
                saveDevicePrefs();
                renderFloatingPet();
            });
        }

        const toggleStudioBtn = document.getElementById('zk-btn-toggle-studio');
        const closeStudioBtn = document.getElementById('zk-btn-close-studio');
        if (toggleStudioBtn) {
            toggleStudioBtn.addEventListener('click', () => {
                localState.studioOpen = !localState.studioOpen;
                renderPetStudio();
            });
        }
        if (closeStudioBtn) {
            closeStudioBtn.addEventListener('click', () => {
                localState.studioOpen = false;
                renderPetStudio();
            });
        }

        const hugBtn = document.getElementById('zk-btn-pocket-hug');
        if (hugBtn) {
            hugBtn.addEventListener('click', () => patPet(true));
        }

        const editNameBtn = document.getElementById('zk-btn-edit-plant-name');
        if (editNameBtn) {
            editNameBtn.addEventListener('click', () => {
                localState.studioOpen = true;
                renderPetStudio();
                const inp = document.getElementById('zk-input-pet-name');
                if (inp) {
                    setTimeout(() => { inp.focus(); inp.select(); }, 60);
                }
            });
        }

        const nameInp = document.getElementById('zk-input-pet-name');
        let nameSaveTimer = null;
        if (nameInp) {
            nameInp.addEventListener('input', (e) => {
                const side = getActiveSide();
                const val = e.target.value;
                localState.companions.sharedName = val;
                localState.companions[side].name = val;
                localState.companions[side].lastActiveDate = getTodayKey();
                renderFloatingPet();
                renderSpaceBoard();
                clearTimeout(nameSaveTimer);
                nameSaveTimer = setTimeout(async () => {
                    const cleanName = val.trim() || 'Our Rose';
                    localState.companions.sharedName = cleanName;
                    localState.companions.A.name = cleanName;
                    await writeNode('companions/sharedName', cleanName);
                    await writeNode(`companions/${side}/name`, cleanName);
                }, 420);
            });
        }

        const studioControls = document.getElementById('zk-studio-controls');
        if (studioControls) {
            studioControls.addEventListener('click', async (e) => {
                const chip = e.target.closest('.zk-studio-chip');
                if (!chip) return;
                const side = getActiveSide();
                const { prop, val } = chip.dataset;
                localState.companions[side][prop] = val;
                localState.companions[side].lastActiveDate = getTodayKey();
                renderAll();
                if (prop === 'mood') {
                    const m = PET_OPTIONS.mood.find(x => x.id === val);
                    if (m) showPetSpeech(m.whisper);
                }
                await writeNode(`companions/${side}`, localState.companions[side]);
            });
        }

        document.querySelectorAll('#zk-corner-modal .zk-tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                setActiveTab(btn.dataset.zkTab);
            });
        });

        const modal = document.getElementById('zk-corner-modal');
        const closeModalBtn = document.getElementById('zk-btn-close-modal');
        if (closeModalBtn) closeModalBtn.addEventListener('click', closeModal);
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeModal();
            });
        }
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (localState.branchPopoverTone) closeBranchPopover();
                else if (localState.modalOpen) closeModal();
            }
        });

        const plantHost = document.getElementById('zk-plant-svg-host');
        if (plantHost) {
            plantHost.addEventListener('click', (e) => {
                const branchEl = e.target.closest('[data-zk-branch]');
                if (branchEl) {
                    e.stopPropagation();
                    openBranchPopover(branchEl.dataset.zkBranch);
                    return;
                }
                patPet(false);
            });
            plantHost.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    const branchEl = e.target.closest('[data-zk-branch]');
                    e.preventDefault();
                    if (branchEl) openBranchPopover(branchEl.dataset.zkBranch);
                    else patPet(false);
                }
            });
        }

        document.querySelectorAll('.zk-plant-branches-row [data-zk-branch]').forEach(btn => {
            btn.addEventListener('click', () => openBranchPopover(btn.dataset.zkBranch));
        });

        const branchPop = document.getElementById('zk-branch-popover');
        const closeBranchBtn = document.getElementById('zk-btn-close-branch');
        if (closeBranchBtn) closeBranchBtn.addEventListener('click', closeBranchPopover);
        if (branchPop) {
            branchPop.addEventListener('click', (e) => {
                if (e.target === branchPop) closeBranchPopover();
            });
        }

        const viewAllBtn = document.getElementById('zk-btn-branch-view-all');
        if (viewAllBtn) {
            viewAllBtn.addEventListener('click', () => {
                const tone = localState.branchPopoverTone || 'warmth';
                closeBranchPopover();
                localState.momentFilter = tone;
                document.querySelectorAll('#sec-moments-log .zk-filter-chip').forEach(c => {
                    c.classList.toggle('active', c.dataset.filter === tone);
                });
                setActiveTab('moments');
                renderMomentsLog();
            });
        }

        const branchForm = document.getElementById('zk-branch-form');
        if (branchForm) {
            branchForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const inp = document.getElementById('zk-branch-input');
                const ok = await submitMomentEntry(localState.branchPopoverTone || 'warmth', inp ? inp.value : '');
                if (ok && inp) inp.value = '';
            });
        }

        document.querySelectorAll('[data-zk-jump]').forEach(btn => {
            btn.addEventListener('click', () => {
                const targetId = btn.dataset.zkJump;
                closeModal();
                setTimeout(() => {
                    const el = document.getElementById(targetId);
                    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 250);
            });
        });

        document.querySelectorAll('[data-zk-scroll]').forEach(tile => {
            tile.addEventListener('click', () => {
                setActiveTab('rituals');
                requestAnimationFrame(() => {
                    const target = document.getElementById(tile.dataset.zkScroll);
                    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
                });
            });
        });

        const spaceVoice = document.getElementById('zk-space-voice-pill');
        if (spaceVoice) {
            spaceVoice.addEventListener('click', (e) => {
                const s = e.currentTarget.dataset.voiceSide;
                if (s) playVoiceSide(s);
            });
        }

        const photoInput = document.getElementById('zk-input-ritual-photo');
        if (photoInput) {
            photoInput.addEventListener('change', (e) => {
                const file = e.target.files && e.target.files[0];
                if (!file) return;
                resizePhotoToDataUrl(file, async (dataUrl) => {
                    const side = getActiveSide();
                    const payload = { side, dataUrl, time: formatNowTime(), updatedAt: Date.now() };
                    localState.rituals.photo[side] = payload;
                    localState.companions[side].lastActiveDate = getTodayKey();
                    renderAll();
                    showPetSpeech('snapshot saved 🌱');
                    await writeNode(`daily_rituals/${getTodayKey()}/photo/${side}`, payload);
                    await writeNode(`companions/${side}`, localState.companions[side]);
                });
                e.target.value = '';
            });
        }

        const noteInp = document.getElementById('zk-input-daily-note');
        const noteBtn = document.getElementById('zk-btn-save-daily-note');
        const submitDailyNote = async () => {
            if (!noteInp) return;
            const text = noteInp.value.trim();
            if (!text) return;
            const side = getActiveSide();
            const payload = { side, text, time: formatNowTime(), updatedAt: Date.now() };
            localState.rituals.note[side] = payload;
            localState.companions[side].lastActiveDate = getTodayKey();
            noteInp.value = '';
            renderAll();
            showPetSpeech('sweet note pinned! 📌');
            await writeNode(`daily_rituals/${getTodayKey()}/note/${side}`, payload);
            await writeNode(`companions/${side}`, localState.companions[side]);
        };
        if (noteBtn) noteBtn.addEventListener('click', submitDailyNote);
        if (noteInp) {
            noteInp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    submitDailyNote();
                }
            });
        }

        const recBtn = document.getElementById('zk-btn-record-voice');
        const stopBtn = document.getElementById('zk-btn-stop-voice');
        const sampleVoiceBtn = document.getElementById('zk-btn-sample-voice');
        const voiceList = document.getElementById('zk-voice-clips-list');
        if (recBtn) recBtn.addEventListener('click', startMicRecording);
        if (stopBtn) stopBtn.addEventListener('click', stopMicRecording);
        if (sampleVoiceBtn) {
            sampleVoiceBtn.addEventListener('click', async () => {
                const side = getActiveSide();
                const payload = {
                    side,
                    dataUrl: createWarmSampleVoiceWav(),
                    durationLabel: '0:02 · Sample',
                    updatedAt: Date.now()
                };
                localState.rituals.voice[side] = payload;
                localState.companions[side].lastActiveDate = getTodayKey();
                renderAll();
                showPetSpeech('morning voice hello saved! 🎧');
                await writeNode(`daily_rituals/${getTodayKey()}/voice/${side}`, payload);
                await writeNode(`companions/${side}`, localState.companions[side]);
            });
        }
        if (voiceList) {
            voiceList.addEventListener('click', (e) => {
                const btn = e.target.closest('.zk-voice-play-btn');
                if (btn) playVoiceSide(btn.dataset.playSide);
            });
        }

        // Moments Log
        document.querySelectorAll('#sec-moments-log .zk-tone-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('#sec-moments-log .zk-tone-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                localState.momentToneDraft = btn.dataset.tone;
                renderMomentsLog();
            });
        });

        document.querySelectorAll('#sec-moments-log .zk-filter-chip').forEach(btn => {
            btn.addEventListener('click', () => {
                document.querySelectorAll('#sec-moments-log .zk-filter-chip').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                localState.momentFilter = btn.dataset.filter;
                renderMomentsLog();
            });
        });

        const momentsForm = document.getElementById('zk-moments-form');
        if (momentsForm) {
            momentsForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const textarea = document.getElementById('zk-input-moment-text');
                const ok = await submitMomentEntry(localState.momentToneDraft, textarea ? textarea.value : '');
                if (ok && textarea) textarea.value = '';
            });
        }

        bindMomentFeedElement(document.getElementById('zk-moments-feed'));
        bindMomentFeedElement(document.getElementById('zk-branch-feed'));

        setupDoodleCanvas();
        setupFloatingPetBehavior();
    }

    function attachFirebaseListeners() {
        const cardId = getCardId();
        if (!window.firebaseData || listenersAttachedFor === cardId) return;
        listenersAttachedFor = cardId;

        const todayKey = getTodayKey();
        const mergeCompanion = (val) => {
            if (!val || typeof val !== 'object') return;
            if (val.A) localState.companions.A = { ...localState.companions.A, ...val.A };
            if (val.B) localState.companions.B = { ...localState.companions.B, ...val.B };
            if (typeof val.sharedName === 'string' && val.sharedName.trim()) {
                localState.companions.sharedName = val.sharedName.trim();
            } else if (!localState.companions.sharedName && val.A && typeof val.A.name === 'string' && val.A.name.trim()) {
                localState.companions.sharedName = val.A.name.trim();
            }
            if (val.lightLedger && typeof val.lightLedger === 'object') {
                const merged = localState.companions.lightLedger || (localState.companions.lightLedger = {});
                Object.keys(val.lightLedger).forEach(k => {
                    merged[k] = Math.max(Number(merged[k]) || 0, Number(val.lightLedger[k]) || 0);
                });
            }
            // only a choice newer than the one this tab holds is allowed to win:
            // a refused write used to let the old value come back and undo the
            // tap he had just made
            if ((val.roomTheme === 'cream' || val.roomTheme === 'pink') &&
                Number(val.roomThemeAt || 0) > Number(localState.companions.roomThemeAt || 0)) {
                localState.companions.roomTheme = val.roomTheme;
                localState.companions.roomThemeAt = Number(val.roomThemeAt || 0);
            }
            if (typeof val.timeIndex === 'number') localState.companions.timeIndex = val.timeIndex;
            // the old score only ever climbed; it is not a floor any more, or a
            // reset could never take the plant back down
            if (typeof val.lightPoints === 'number') localState.companions.lightPoints = val.lightPoints;
            if (typeof val.lightResetAt === 'number') localState.companions.lightResetAt = val.lightResetAt;
            saveLocalCaches(cardId);
            renderAll();
        };

        window.firebaseData.ref(`users/${cardId}/companions`).on('value', s => mergeCompanion(s.val()), () => {});
        window.firebaseData.ref(`cards/${cardId}/companions`).on('value', s => {
            if (s.val()) mergeCompanion(s.val());
        }, () => {});

        const mergeRituals = (val) => {
            if (!val || typeof val !== 'object') return;
            ['photo', 'note', 'doodle', 'voice'].forEach(k => {
                if (val[k]) {
                    if (val[k].A) localState.rituals[k].A = val[k].A;
                    if (val[k].B) localState.rituals[k].B = val[k].B;
                }
            });
            saveLocalCaches(cardId);
            renderAll();
        };

        window.firebaseData.ref(`users/${cardId}/daily_rituals/${todayKey}`).on('value', s => mergeRituals(s.val()), () => {});
        window.firebaseData.ref(`cards/${cardId}/daily_rituals/${todayKey}`).on('value', s => {
            if (s.val()) mergeRituals(s.val());
        }, () => {});

        const momentSources = localState.momentSources;
        const mergeMoments = () => {
            const byId = new Map();
            const collect = (obj) => {
                if (!obj || typeof obj !== 'object') return;
                Object.keys(obj).forEach(k => {
                    const item = obj[k];
                    if (item && typeof item === 'object' && item.text) {
                        const id = item.id || k;
                        byId.set(id, { ...item, id });
                    }
                });
            };
            collect(momentSources.users);
            collect(momentSources.cards);
            localState.moments = Array.from(byId.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
            saveLocalCaches(cardId);
            reconcileLightLedger(false);
            renderFloatingPet();
            renderSpaceBoard();
            renderMomentsLog();
            renderBranchPopover();
        };

        window.firebaseData.ref(`users/${cardId}/moments_log`).on('value', s => {
            momentSources.users = s.val() || {};
            mergeMoments();
        }, () => {});
        window.firebaseData.ref(`cards/${cardId}/moments_log`).on('value', s => {
            momentSources.cards = s.val() || {};
            mergeMoments();
        }, () => {});
    }

    function init() {
        const cardId = getCardId();
        loadLocalCaches(cardId);
        bindEvents();
        bindPastDays();
        bindRoomThemeAdmin();
        bindNoteChanges();
        renderAll();

        const tryConnect = () => {
            if (window.firebaseData) {
                if (typeof SanctuaryEngine !== 'undefined' && SanctuaryEngine.ensureAuth) {
                    SanctuaryEngine.ensureAuth(cardId).finally(attachFirebaseListeners);
                } else {
                    attachFirebaseListeners();
                }
                return true;
            }
            return false;
        };

        if (!tryConnect()) {
            let tries = 0;
            const timer = setInterval(() => {
                tries++;
                if (tryConnect() || tries > 30) clearInterval(timer);
            }, 250);
        }
    }

    window.ZekraCompanion = {
        init,
        refresh: renderAll,
        open: openModal,
        close: closeModal,
        deleteRitual,
        deleteMoment,
        questionDoneToday,
        applyRoomWallpaper,
        loadPastDays,
        setRoomTheme,
        applyRoomTheme,
        roomTheme: roomThemeNow,
        resetPlant: resetPlantLight,
        lightTable: () => ({ ...LIGHT })
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
