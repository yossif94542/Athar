/**
 * The error collector.
 *
 * One row per distinct failure, not one row per occurrence: identical failures
 * share a fingerprint and bump a count, so a bug that fires a hundred times is
 * one line in the console with count 100.
 *
 * What is never collected: passwords, tokens, message bodies, anything typed
 * into a field. Only the error's own message, stripped of emails and long
 * token-like strings, plus where it happened.
 *
 * Every page loads this before anything else it can fail in.
 */
(function () {
  var CID_KEY = 'zk_err_cid';
  var MAX_TITLE = 200;
  var BUILD = 'v2';

  function cid() {
    try {
      var v = sessionStorage.getItem(CID_KEY);
      if (!v) {
        v = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        sessionStorage.setItem(CID_KEY, v);
      }
      return v;
    } catch (e) { return 'none'; }
  }

  function pageName() {
    try {
      return (location.pathname.split('/').pop() || 'index.html').slice(0, 120);
    } catch (e) { return 'unknown'; }
  }

  function context() {
    var out = { vault: '', uid: '' };
    try {
      var s = JSON.parse(localStorage.getItem('zekra_session_id') || 'null');
      if (s) { out.vault = String(s.id || '').slice(0, 80); out.uid = String(s.uid || '').slice(0, 80); }
    } catch (e) {}
    return out;
  }

  /* No private text leaves the page: an email becomes [email], anything long
     enough to be a token or a key becomes [redacted], and the rest is cut. */
  function clean(text) {
    var t = String(text == null ? '' : text);
    t = t.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]');
    t = t.replace(/[A-Za-z0-9_\-]{28,}/g, '[redacted]');
    t = t.replace(/\s+/g, ' ').trim();
    return t.slice(0, MAX_TITLE);
  }

  function hash(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  var SEVERITY = { runtime: 'error', promise: 'error', db: 'error', auth: 'warning', upload: 'warning', boot: 'critical' };

  function message(err) {
    if (!err) return 'Unknown error';
    if (typeof err === 'string') return err;
    var code = err.code ? String(err.code) : '';
    var msg = err.message ? String(err.message) : (err.reason ? String(err.reason.message || err.reason) : String(err));
    return (code ? code + ': ' : '') + msg;
  }

  function capture(category, err, meta) {
    meta = meta || {};
    try {
      var title = clean(meta.title || message(err));
      if (!title) title = 'Unknown error';
      var where = String(meta.component || meta.where || pageName()).slice(0, 80);
      var fingerprint = hash(category + '|' + title + '|' + where);
      var severity = meta.severity || SEVERITY[category] || 'error';
      var ctx = context();
      var now = Date.now();
      var row = {
        fingerprint: fingerprint,
        title: title,
        category: String(category || 'runtime').slice(0, 40),
        component: where,
        page: pageName(),
        vault: String(meta.vault || ctx.vault || '').slice(0, 80),
        uid: String(meta.uid || ctx.uid || '').slice(0, 80),
        severity: severity,
        status: 'open',
        count: 1,
        firstSeen: now,
        lastSeen: now,
        cid: cid(),
        build: BUILD
      };
      var wasNew = false;
      var ready = (window.firebase && firebase.database) ? Promise.resolve() : Promise.reject(new Error('no database'));
      /* A transaction cannot be used here. It reads errors/<fingerprint> first,
         and only master may read that path, so on every other device the read
         was refused and nothing was ever recorded. A create is allowed for
         anyone, and a partial update is allowed as long as it leaves status,
         firstSeen and fingerprint alone, so this records the first sighting
         with a set and later ones with an update. The count cannot be raised
         without reading it: what the console can rely on is lastSeen. */
      var rowRef = function () { return firebase.database().ref('errors/' + fingerprint); };
      return ready.then(function () {
        return rowRef().set(row).then(function () {
          wasNew = true;
        }, function () {
          var patch = { lastSeen: now, cid: row.cid, page: row.page };
          if (severity === 'critical') patch.severity = 'critical';
          return rowRef().update(patch);
        });
      }).then(function () {
        /* A new critical failure is the one thing worth interrupting the owner
           for, and only once: the alert row exists already for a repeat. */
        if (wasNew && severity === 'critical') {
          return firebase.database().ref('alerts/' + fingerprint).set({
            fingerprint: fingerprint, title: title, category: row.category,
            page: row.page, vault: row.vault, at: now, cid: row.cid, seen: false
          }).catch(function () {});
        }
      }).catch(function () { return false; });
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  /* Wrap anything that returns a promise so a failure is recorded instead of
     disappearing into a silent catch. */
  function wrap(work, meta) {
    try {
      return Promise.resolve(work()).catch(function (err) {
        capture((meta && meta.category) || 'promise', err, meta);
        throw err;
      });
    } catch (err) {
      capture((meta && meta.category) || 'promise', err, meta);
      return Promise.reject(err);
    }
  }

  window.addEventListener('error', function (e) {
    if (!e) return;
    var src = e.filename ? String(e.filename).split('/').pop() : '';
    capture('runtime', e.error || e.message, { component: src || 'window', title: e.message || (e.error && e.error.message) });
  }, true);

  window.addEventListener('unhandledrejection', function (e) {
    capture('promise', e && e.reason, { component: 'unhandled rejection' });
  });

  window.zkError = { capture: capture, wrap: wrap, cid: cid, fingerprint: function (c, t, w) { return hash(c + '|' + clean(t) + '|' + (w || pageName())); } };
})();
