/**
 * A short feedback prompt for customers.
 *
 * One card, bottom right, never a wall: it does not cover the page and it does
 * not take the scroll. It waits until someone has actually looked around, shows
 * once per session, and once it has been closed it does not come back.
 *
 * Nothing about the visitor is collected beyond the note they type, the page
 * they were on and the time.
 */
(function () {
  var SHOWN = 'zk_feedback_shown';
  var DISMISSED = 'zk_feedback_dismissed';
  var DWELL_MS = 40000;

  /* The copy follows the page: the Arabic landing gets Arabic, the app English. */
  var COPY = {
    en: {
      dir: 'ltr', label: 'Feedback',
      title: 'Tell us what you think',
      line: 'We hear you, and we act on what you say.',
      placeholder: 'Type here...', send: 'Send', sending: 'Sending...', no: 'Not now',
      thanks: 'Thank you. We read every one.',
      failed: 'That did not go through. Try once more?', close: 'Close'
    },
    ar: {
      dir: 'rtl', label: 'رأيك',
      title: 'قول لنا رأيك',
      line: 'إحنا سامعينك، وبنعمل باللي تقوله.',
      placeholder: 'اكتب هنا...', send: 'ابعت', sending: 'بيبعت...', no: 'مش دلوقتي',
      thanks: 'شكرًا. إحنا بنقرا كل حاجة.',
      failed: 'مبعتش. تحاول تاني؟', close: 'إغلاق'
    }
  };
  var script = document.currentScript;
  var LANG = (script && script.getAttribute('data-lang')) === 'ar' ? 'ar' : 'en';
  var T = COPY[LANG];

  function store(kind, key) {
    try { return (kind === 's' ? sessionStorage : localStorage).getItem(key); } catch (e) { return null; }
  }
  function set(kind, key, value) {
    try { (kind === 's' ? sessionStorage : localStorage).setItem(key, value); } catch (e) {}
  }
  function already() { return store('s', SHOWN) === '1' || store('l', DISMISSED) === '1'; }
  function canSend() {
    try { return !!(window.firebase && firebase.database); } catch (e) { return false; }
  }

  var built = null;
  function build() {
    if (built) return built;
    var box = document.createElement('div');
    box.id = 'zk-feedback';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', T.label);
    box.setAttribute('dir', T.dir);
    box.innerHTML =
      '<style>' +
      '#zk-feedback{position:fixed;left:10px;right:10px;bottom:10px;margin:0 auto;max-width:540px;z-index:2147483000;' +
      'display:flex;flex-wrap:wrap;align-items:center;gap:8px;background:#fff;color:#2A211C;border:1px solid #E9ECF1;' +
      'border-radius:14px;box-shadow:0 10px 30px rgba(16,24,40,.16);padding:10px 12px;' +
      'font-family:system-ui,-apple-system,"Segoe UI",sans-serif;font-size:12px;line-height:1.45;text-align:start;' +
      'opacity:0;transform:translateY(8px);transition:opacity .2s ease,transform .2s ease}' +
      '#zk-feedback.on{opacity:1;transform:translateY(0)}' +
      '#zk-feedback .line{flex:1 1 100%;min-width:0}' +
      '#zk-feedback .line b{font-weight:700}' +
      '#zk-feedback .line span{color:#6B625C}' +
      '#zk-feedback input{flex:1 1 130px;min-width:0;border:1px solid #E3E7EE;border-radius:10px;padding:7px 9px;' +
      'font:inherit;color:inherit;background:#FBFAF7;outline:none}' +
      '#zk-feedback input:focus{border-color:#B4552D}' +
      '#zk-feedback button{font:inherit;font-weight:700;border-radius:10px;padding:7px 12px;cursor:pointer;border:1px solid transparent;white-space:nowrap}' +
      '#zk-feedback .send{background:#B4552D;color:#fff}' +
      '#zk-feedback .send:disabled{background:#EFEDEA;color:#A9A29C;border-color:#E4E0DB;cursor:not-allowed}' +
      '#zk-feedback .no{background:transparent;color:#8A8179;border-color:#E9ECF1}' +
      '#zk-feedback .x{background:transparent;border:0;color:#B3AAA3;padding:4px 2px;font-size:14px}' +
      '#zk-feedback .ok{flex:1 1 100%;font-size:12px;color:#2E7D5B;font-weight:700}' +
      '</style>' +
      '<span class="line"><b>' + T.title + '.</b> <span>' + T.line + '</span></span>' +
      '<input id="zk-feedback-text" maxlength="1200" placeholder="' + T.placeholder + '">' +
      '<button class="send" id="zk-feedback-send" disabled>' + T.send + '</button>' +
      '<button class="no" id="zk-feedback-no">' + T.no + '</button>' +
      '<button class="x" aria-label="' + T.close + '">x</button>';
    document.body.appendChild(box);
    return box;
  }

  function close(remember) {
    var box = built;
    if (remember) set('l', DISMISSED, '1');
    if (!box) return;
    box.classList.remove('on');
    setTimeout(function () { if (box && box.parentNode) box.parentNode.removeChild(box); }, 240);
    built = null;
  }

  function show() {
    if (already() || built || !canSend()) return;
    set('s', SHOWN, '1');
    var box = build();
    var text = box.querySelector('#zk-feedback-text');
    var send = box.querySelector('#zk-feedback-send');
    var ready = function () { send.disabled = text.value.trim().length === 0; };
    text.addEventListener('input', ready);
    text.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); send.click(); } });
    box.querySelector('#zk-feedback-no').addEventListener('click', function () { close(true); });
    box.querySelector('.x').addEventListener('click', function () { close(true); });
    send.addEventListener('click', function () {
      var note = text.value.trim();
      if (!note) return;
      send.disabled = true;
      send.textContent = T.sending;
      firebase.database().ref('feedback').push({
        t: note.slice(0, 1200),
        at: Date.now(),
        page: (location.pathname.split('/').pop() || 'index.html').slice(0, 120)
      }).then(function () {
        box.innerHTML = '<span class="ok">' + T.thanks + '</span>';
        text.value = '';
        setTimeout(function () { close(false); }, 2600);
      }).catch(function () {
        send.disabled = false;
        send.textContent = T.send;
        box.querySelector('.line span').textContent = T.failed;
      });
    });
    requestAnimationFrame(function () { box.classList.add('on'); });
  }

  /* Someone in the middle of a card or a sign-up is not a person to interrupt:
     a focused field or an open sheet means wait. */
  function busy() {
    if (window.zkFeedbackBlock) return true;
    var el = document.activeElement;
    if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true;
    var blockers = document.querySelectorAll('[aria-modal="true"], .sheet, .modal, .m-sheet, [data-sheet]');
    for (var i = 0; i < blockers.length; i++) {
      var r = blockers[i].getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(blockers[i]).display !== 'none') return true;
    }
    return false;
  }

  function arm() {
    if (already()) return;
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && !already() && !busy()) show();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arm);
  else arm();
})();
