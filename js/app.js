/* Veleeza ADHD Budget Planner — user interface. Plain JavaScript, no external libraries, no network calls. */
(function () {
  'use strict';
  var E = window.VEngine, S = window.VStore, SAMPLE = window.VSample;
  var APP_VERSION = '1.0.3';
  var state = null, today = E.todayISO(), demo = /[?&]demo(=1|&|$)/.test(location.search);
  var saveTimer = null, saveError = null, lastSavedAt = null, installEvt = null, swState = 'checking', swReg = null, updateReady = false;
  var ui = { month: E.ym(today), year: +today.slice(0, 4), calMonth: E.ym(today), calDay: today, savingsTab: 'goal', routineTab: 'checkin', txFilter: { q: '', type: '', cat: '', month: '', sort: 'date-desc', limit: 100 } };
  var channel = null;
  try { channel = new BroadcastChannel('veleeza-budget'); } catch (e) { channel = null; }

  /* ---------- helpers ---------- */
  function $(sel, el) { return (el || document).querySelector(sel); }
  function $$(sel, el) { return Array.prototype.slice.call((el || document).querySelectorAll(sel)); }
  function esc(v) { return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function num(v) { var n = parseFloat(String(v).replace(/,/g, '')); return isFinite(n) ? n : NaN; }
  var fmtCache = {};
  function money(c, opts) {
    opts = opts || {};
    var cur = (state && state.settings.currency) || 'USD', loc = (state && state.settings.locale) || 'en-US', key = cur + loc;
    if (!fmtCache[key]) { try { fmtCache[key] = new Intl.NumberFormat(loc, { style: 'currency', currency: cur }); } catch (e) { fmtCache[key] = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }); } }
    var v = fmtCache[key].format(Math.abs(c) / 100);
    if (c < 0) return '−' + v;
    if (opts.sign && c > 0) return '+' + v;
    return v;
  }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function fdate(iso, withDow) {
    if (!iso || !E.isISODate(iso)) return '—';
    var y = iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10), f = state ? state.settings.dateFormat : 'MDY', s;
    if (f === 'DMY') s = d + ' ' + MON[m - 1] + ' ' + y; else if (f === 'YMD') s = iso; else s = MON[m - 1] + ' ' + d + ', ' + y;
    if (withDow) s = DOW[new Date(iso + 'T00:00:00Z').getUTCDay()] + ', ' + s;
    return s;
  }
  function fshort(iso) { if (!iso) return '—'; var m = +iso.slice(5, 7), d = +iso.slice(8, 10); return state && state.settings.dateFormat === 'DMY' ? d + ' ' + MON[m - 1] : MON[m - 1] + ' ' + d; }
  function monthName(ymv) { return MONTHS[+ymv.slice(5, 7) - 1] + ' ' + ymv.slice(0, 4); }
  function relDays(iso) { var d = E.diffDays(today, iso); if (d === 0) return 'today'; if (d === 1) return 'tomorrow'; if (d === -1) return 'yesterday'; return d > 0 ? 'in ' + d + ' days' : Math.abs(d) + ' days ago'; }
  function cat(id) { return E.byId(state.categories, id); }
  function catName(id) { var c = cat(id); return c ? c.name : 'No category'; }
  function pct(a, b) { return b > 0 ? Math.max(0, Math.min(100, Math.round(a / b * 100))) : 0; }

  /* ---------- icons ---------- */
  var IC = {
    today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    safe: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
    pay: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>',
    budget: '<path d="M21 12a9 9 0 1 1-9-9v9z"/><path d="M14 3.3A9 9 0 0 1 20.7 10H14z"/>',
    env: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    bills: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
    spend: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    debt: '<path d="M3 17l6-6 4 4 8-8"/><path d="M14 7h7v7"/>',
    save: '<path d="M19 9a7 7 0 0 0-13.4-2.5A4 4 0 0 0 4 14c0 2 1 3 2 4v3h3v-2h4v2h3v-3c1.5-1 3-3 3-5V9z"/><path d="M16 11h.01"/>',
    cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    year: '<path d="M3 3v18h18"/><path d="M7 15v3M12 10v8M17 6v12"/>',
    routine: '<path d="M12 21s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 5.6-7 10-7 10z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    help: '<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', check: '<path d="M20 6L9 17l-5-5"/>', x: '<path d="M18 6L6 18M6 6l12 12"/>',
    down: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>', up: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    left: '<path d="M15 18l-6-6 6-6"/>', right: '<path d="M9 18l6-6-6-6"/>', wifi: '<path d="M5 12.6a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01M2 9a15 15 0 0 1 20 0"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.5 19 2c1 2 2 4.2 2 8 0 5.5-4.8 10-10 10z"/><path d="M2 21c0-3 1.9-5.4 5.1-6"/>'
  };
  function ic(n, cls) { return '<svg class="' + (cls || 'ico') + '" viewBox="0 0 24 24" aria-hidden="true">' + (IC[n] || '') + '</svg>'; }

  var PAGES = [
    ['today', 'Today', 'today', 'Daily'], ['safe', 'Safe to Spend', 'safe', 'Daily'], ['spend', 'Transactions', 'spend', 'Daily'], ['bills', 'Bills', 'bills', 'Daily'],
    ['pay', 'Paychecks', 'pay', 'Plan'], ['budget', 'Monthly Budget', 'budget', 'Plan'], ['envelopes', 'Envelopes', 'env', 'Plan'], ['savings', 'Savings & Funds', 'save', 'Plan'], ['debt', 'Debt Payoff', 'debt', 'Plan'],
    ['calendar', 'Calendar', 'cal', 'Review'], ['year', 'Yearly Overview', 'year', 'Review'], ['routine', 'Money Routine', 'routine', 'Review'],
    ['settings', 'Settings & Backup', 'settings', 'App'], ['help', 'Help & Install', 'help', 'App']
  ];
  function route() { var r = (location.hash || '').replace(/^#\/?/, '').split('?')[0]; return PAGES.some(function (p) { return p[0] === r; }) ? r : 'today'; }

  /* ---------- persistence ---------- */
  function commit(msg, opts) {
    opts = opts || {};
    if (opts.now) flushSave(); else scheduleSave();
    if (!opts.noRender) render();
    if (msg) toast(msg, opts.undo);
  }
  function scheduleSave() {
    if (demo) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 150);
  }
  function flushSave() {
    clearTimeout(saveTimer); saveTimer = null;
    if (demo || !state) return Promise.resolve();
    return S.save(state).then(function () {
      var hadErr = !!saveError; saveError = null; lastSavedAt = new Date().toISOString();
      if (channel) try { channel.postMessage({ type: 'saved', at: lastSavedAt }); } catch (e) { }
      if (hadErr) render();
      if (!state.settings.persistAsked) { state.settings.persistAsked = true; S.requestPersist(); }
    }).catch(function (e) {
      saveError = S.isQuotaError(e) ? 'Your device storage is full, so the latest change could not be saved. Please download a backup now and free up some space.' : 'Your latest change could not be saved (' + (e && e.message ? e.message : 'unknown error') + '). Please download a backup now.';
      render();
    });
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && saveTimer) flushSave(); if (document.visibilityState === 'visible') { var t = E.todayISO(); if (t !== today) { today = t; render(); } } });
  window.addEventListener('pagehide', function () { if (saveTimer) flushSave(); });
  if (channel) channel.onmessage = function (ev) {
    if (!ev.data || ev.data.type !== 'saved' || demo) return;
    if ($('.overlay')) return; /* don't disturb an open form */
    S.load().then(function (d) { if (d) { var v = E.validateBackup(E.makeBackup(d, '')); if (v.ok) { state = v.data; render(); toast('Updated with changes from another window.'); } } });
  };

  /* ---------- toasts / modals ---------- */
  function toast(msg, undo) {
    var box = $('#toasts'); if (!box) return;
    var el = document.createElement('div'); el.className = 'toast fade'; el.setAttribute('role', 'status');
    el.innerHTML = '<span>' + esc(msg) + '</span>' + (undo ? '<button type="button">Undo</button>' : '');
    if (undo) el.querySelector('button').onclick = function () { undo(); el.remove(); };
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, undo ? 7000 : 3800);
  }
  var lastFocus = null;
  function modal(title, body, opts) {
    opts = opts || {};
    closeModal();
    lastFocus = document.activeElement;
    var ov = document.createElement('div'); ov.className = 'overlay'; ov.id = 'overlay';
    ov.innerHTML = '<div class="modal fade" role="dialog" aria-modal="true" aria-labelledby="mtitle"><h2 id="mtitle">' + esc(title) + '</h2>' + body + '</div>';
    document.body.appendChild(ov);
    ov.addEventListener('mousedown', function (e) { if (e.target === ov && !opts.sticky) closeModal(); });
    var f = ov.querySelector('[autofocus]') || ov.querySelector('input,select,textarea,button');
    if (f) setTimeout(function () { f.focus(); }, 30);
    var form = ov.querySelector('form');
    if (form && opts.onSubmit) form.addEventListener('submit', function (e) { e.preventDefault(); var r = opts.onSubmit(new FormData(form), form); if (r !== false) closeModal(); });
    if (opts.onOpen) opts.onOpen(ov);
    return ov;
  }
  function closeModal() { var o = $('#overlay'); if (o) { o.remove(); if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (e) { } } }
  function confirmBox(title, text, okLabel, onOk, opts) {
    opts = opts || {};
    modal(title, '<p>' + text + '</p>' + (opts.typeWord ? '<label class="field"><span>Type ' + esc(opts.typeWord) + ' to confirm</span><input type="text" id="cfword" autocomplete="off"></label>' : '') +
      '<div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button type="button" class="btn ' + (opts.danger ? 'danger' : '') + '" id="cfok">' + esc(okLabel) + '</button></div>', {
        onOpen: function (ov) {
          ov.querySelector('#cfok').onclick = function () {
            if (opts.typeWord && ov.querySelector('#cfword').value.trim().toUpperCase() !== opts.typeWord) { toast('Please type ' + opts.typeWord + ' exactly.'); return; }
            closeModal(); onOk();
          };
        }
      });
  }
  document.addEventListener('keydown', function (e) {
    var ov = $('#overlay');
    if (e.key === 'Escape' && ov) { closeModal(); return; }
    if (e.key === 'Tab' && ov) { /* focus trap */
      var f = $$('a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])', ov).filter(function (x) { return x.offsetParent !== null; });
      if (!f.length) return; var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    if (!ov && (e.key === 'n' || e.key === 'N') && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || '') && state && state.settings.onboarded && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); openAddTx({}); }
  });

  /* ---------- shared UI bits ---------- */
  function bar(value, total, over) { var p = total > 0 ? Math.min(100, Math.max(0, value / total * 100)) : (value > 0 ? 100 : 0); return '<div class="bar' + (over ? ' over' : '') + '" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(p) + '"><span style="width:' + p.toFixed(1) + '%"></span></div>'; }
  function empty(icon, text, btn) { return '<div class="empty">' + ic(icon) + '<p>' + text + '</p>' + (btn || '') + '</div>'; }
  function opts(list, sel) { return list.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(sel) ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join(''); }
  function catOptions(sel, withNone) {
    var groups = { fixed: 'Fixed costs', variable: 'Everyday spending', savings: 'Savings', debt: 'Debt' }, out = withNone ? '<option value="">No category</option>' : '';
    Object.keys(groups).forEach(function (g) {
      var cs = state.categories.filter(function (c) { return c.group === g && !c.archived; }); if (!cs.length) return;
      out += '<optgroup label="' + groups[g] + '">' + cs.map(function (c) { return '<option value="' + esc(c.id) + '"' + (c.id === sel ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('') + '</optgroup>';
    });
    return out;
  }
  function monthNav(key, label) {
    return '<div class="btn-row" role="group" aria-label="Choose month"><button class="btn small ghost" type="button" data-act="month" data-key="' + key + '" data-dir="-1" aria-label="Previous month">' + ic('left') + '</button><b style="min-width:140px;text-align:center">' + esc(label) + '</b><button class="btn small ghost" type="button" data-act="month" data-key="' + key + '" data-dir="1" aria-label="Next month">' + ic('right') + '</button></div>';
  }
  function txTypeLabel(t) { return { expense: 'Expense', income: 'Income', refund: 'Refund', transfer: 'Moved to savings', fund_withdraw: 'Taken from savings', debtpay: 'Debt payment' }[t] || t; }
  function txIcon(t) { return { expense: 'spend', income: 'pay', refund: 'up', transfer: 'save', fund_withdraw: 'save', debtpay: 'debt' }[t] || 'spend'; }
  var KIND = ['You showed up for your money today. That counts.', 'Small steps add up. Nice work.', 'No judgement here — just numbers you can work with.', 'Done is better than perfect.', 'Checking in is the hardest part, and you did it.'];
  function kind() { return KIND[(+today.slice(8, 10)) % KIND.length]; }

  /* ---------- shell ---------- */
  function render() {
    applyPrefs();
    var root = $('#app');
    if (!state) { root.innerHTML = '<div class="onb"><div class="card"><p>Loading your planner…</p></div></div>'; return; }
    if (!state.settings.onboarded) { root.innerHTML = renderOnboarding(); return; }
    var r = route(), page = PAGES.filter(function (p) { return p[0] === r; })[0];
    var nav = '', grp = '';
    PAGES.forEach(function (p) {
      if (p[3] !== grp) { grp = p[3]; nav += '<div class="nav-group" aria-hidden="true">' + grp + '</div>'; }
      nav += '<a href="#/' + p[0] + '"' + (p[0] === r ? ' aria-current="page"' : '') + '>' + ic(p[2]) + '<span>' + p[1] + '</span></a>';
    });
    var tabs = [['today', 'Today', 'today'], ['spend', 'Spending', 'spend'], ['bills', 'Bills', 'bills']];
    var tabA = function (t) { return '<a class="tab" href="#/' + t[0] + '"' + (t[0] === r ? ' aria-current="page"' : '') + '>' + ic(t[2]) + '<span>' + t[1] + '</span></a>'; };
    var tabbar = tabA(tabs[0]) + tabA(tabs[1]) + '<button class="tab tab-add" type="button" data-act="add-tx">' + ic('plus') + '<span>Add</span></button>' + tabA(tabs[2]) +
      '<button class="tab" type="button" data-act="more-menu"' + (tabs.some(function (t) { return t[0] === r; }) ? '' : ' aria-current="page"') + '>' + ic('more') + '<span>More</span></button>';
    root.innerHTML =
      (demo ? '<div class="demo-flag" role="note">Free demo with sample data — changes are not saved and disappear when you close this page.</div>' : '') +
      '<a class="skip" href="#main">Skip to content</a>' +
      '<div class="app">' +
      '<aside class="side" aria-label="Main menu">' + brand() + '<button class="btn" type="button" data-act="add-tx" style="margin:0 6px 8px">' + ic('plus') + ' Add expense</button><nav class="nav">' + nav + '</nav><div class="side-foot">' + statusPills() + '</div></aside>' +
      '<div><header class="mobile-head">' + brand() + '<div class="chips">' + statusPills(true) + '</div></header>' +
      '<main class="main fade" id="main" tabindex="-1">' + banners(r) + VIEWS[r]() + '</main></div></div>' +
      '<nav class="tabbar" aria-label="Quick menu">' + tabbar + '</nav>' +
      '<div class="toasts" id="toasts" aria-live="polite"></div>';
    document.title = page[1] + ' · Veleeza Budget';
    var y = window.__scrollKeep; if (y !== undefined) { window.scrollTo(0, y); window.__scrollKeep = undefined; }
  }
  function brand() { return '<div class="brand"><div class="brand-logo" aria-hidden="true"><img src="icons/icon-192.png" alt=""></div><div><div class="brand-name">Veleeza</div><div class="brand-sub">ADHD Budget Planner</div></div></div>'; }
  function statusPills(compact) {
    var p = '';
    if (!navigator.onLine) p += '<span class="pill dark" title="You are offline. Everything still works.">' + ic('wifi') + (compact ? '' : ' Offline — all good') + '</span>';
    if (swState === 'ready') p += '<span class="pill ok" title="This app works without internet on this device.">' + ic('check') + (compact ? '<span class="sr-only">Offline ready</span>' : ' Offline ready') + '</span>';
    else if (swState === 'installing') p += '<span class="pill">' + (compact ? '…' : 'Preparing offline use…') + '</span>';
    else if (swState === 'unsupported' && !compact) p += '<span class="pill warn" title="Open the app from its https link to install it for offline use.">Offline install unavailable here</span>';
    if (updateReady) p += '<button class="btn small" type="button" data-act="apply-update">Update ready — restart</button>';
    if (installEvt && !compact) p += '<button class="btn small secondary" type="button" data-act="install">' + ic('down') + ' Install app</button>';
    if (!compact) p += '<span class="small">Version ' + esc(APP_VERSION) + (demo ? ' · Demo' : '') + '</span>';
    return p;
  }
  function banners(r) {
    var b = '';
    if (saveError) b += '<div class="banner" role="alert"><span>' + esc(saveError) + '</span><button class="btn small" type="button" data-act="backup">' + ic('down') + ' Download backup</button></div>';
    if (S.mode() === 'localstorage' && !demo) b += '<div class="banner"><span>This browser blocked the main database, so your data is kept in simpler browser storage. Please download backups often.</span></div>';
    if (S.mode() === 'memory' && !demo) b += '<div class="banner" role="alert"><span>This browser is not allowing the app to save anything. Your entries will be lost when you close the page. Try another browser, or open the app from its https link.</span></div>';
    if (state.settings.sampleLoaded && !demo && r === 'today') b += '<div class="banner"><span>You are looking at <b>sample data</b> so you can explore. Remove it when you are ready to add your own.</span><button class="btn small" type="button" data-act="strip-sample">Remove sample data</button></div>';
    var need = !demo && state.transactions.length >= 5 && !state.settings.sampleLoaded;
    var last = state.settings.lastBackup, snooze = state.settings.backupSnooze;
    if (need && r === 'today' && (!last || E.diffDays(last.slice(0, 10), today) > 30) && (!snooze || snooze < today)) b += '<div class="banner"><span>' + (last ? 'Your last backup was ' + relDays(last.slice(0, 10)) + '.' : 'You have not saved a backup yet.') + ' A backup file keeps your records safe if this browser\'s data is ever cleared.</span><span class="btn-row"><button class="btn small" type="button" data-act="backup">' + ic('down') + ' Back up now</button><button class="btn small ghost" type="button" data-act="snooze-backup">Remind me next week</button></span></div>';
    return b;
  }
  function head(title, sub, actions) { return '<div class="topbar"><div><h1>' + esc(title) + '</h1>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '</div>' + (actions ? '<div class="top-actions">' + actions + '</div>' : '') + '</div>'; }

  /* ---------- onboarding ---------- */
  var onb = { step: 0, data: {} };
  function renderOnboarding() {
    var s = onb.step, body;
    var steps = '<div class="steps" aria-hidden="true">' + [0, 1, 2, 3].map(function (i) { return '<i class="' + (i <= s ? 'on' : '') + '"></i>'; }).join('') + '</div>';
    if (s === 0) {
      body = '<svg class="sprig" viewBox="0 0 64 38" aria-hidden="true"><path d="M4 34C20 30 34 20 44 6" stroke="#B88B7D" stroke-width="2" fill="none"/><path d="M18 27c-4-6-1-11 4-12 1 6-1 10-4 12zM30 19c-2-7 2-11 7-11 0 6-3 9-7 11zM26 24c6-3 11-1 12 4-6 1-10-1-12-4z" fill="#D7ACAB"/></svg>' +
        '<h1>Welcome to your calm money space</h1><p>This planner helps you see what you can safely spend, keep track of bills, and make steady progress — one small step at a time.</p>' +
        '<p class="small">Your information stays on this device. There is no account, no bank connection and nothing is sent anywhere.</p>' +
        '<div class="choice"><button type="button" data-act="onb-sample"><b>Explore with sample data first</b><span>See a filled-in example. Remove it with one tap later.</span></button>' +
        '<button type="button" data-act="onb-next"><b>Start with my own numbers</b><span>Three quick questions, about one minute.</span></button>' +
        '<button type="button" data-act="onb-restore"><b>Restore from a backup file</b><span>Moving from another device? Load your .json backup.</span></button></div>';
    } else if (s === 1) {
      body = '<h1>Step 1 · Your money basics</h1><form class="form" data-form="onb1">' +
        '<label class="field"><span>Your first name (optional)</span><input type="text" name="name" value="' + esc(onb.data.name || '') + '" autocomplete="given-name"></label>' +
        '<div class="fgrid"><label class="field"><span>Currency</span><select name="currency">' + opts(CURRENCIES, onb.data.currency || 'USD') + '</select><small>This only changes the symbol. No conversion.</small></label>' +
        '<label class="field"><span>Date style</span><select name="dateFormat">' + opts([['MDY', 'Mar 15, 2027'], ['DMY', '15 Mar 2027'], ['YMD', '2027-03-15']], onb.data.dateFormat || 'MDY') + '</select></label></div>' +
        '<div class="btn-row"><button type="button" class="btn ghost" data-act="onb-back">Back</button><button class="btn">Next</button></div></form>';
    } else if (s === 2) {
      body = '<h1>Step 2 · How much is in your account?</h1><p>Look at your main spending account (checking / current account) and type what it shows right now.</p><form class="form" data-form="onb2">' +
        '<div class="fgrid"><label class="field"><span>Current balance</span><input type="number" step="0.01" inputmode="decimal" name="amount" required value="' + esc(onb.data.amount || '') + '" autofocus></label>' +
        '<label class="field"><span>As of</span><input type="date" name="asOf" required value="' + esc(onb.data.asOf || today) + '"></label></div>' +
        '<p class="note">From now on, add what you spend in the app. Everything before this moment is already inside this number — so nothing gets counted twice.</p>' +
        '<div class="btn-row"><button type="button" class="btn ghost" data-act="onb-back">Back</button><button class="btn">Next</button></div></form>';
    } else {
      body = '<h1>Step 3 · When do you get paid?</h1><p>This lets the app work out how long your money has to last. You can add more income later.</p><form class="form" data-form="onb3">' +
        '<div class="fgrid"><label class="field"><span>How often</span><select name="frequency" data-change="onb-freq">' + opts(FREQ_INCOME, onb.data.frequency || 'biweekly') + '</select></label>' +
        '<label class="field"><span>Usual amount (after tax)</span><input type="number" step="0.01" inputmode="decimal" name="amount" value="' + esc(onb.data.payAmount || '') + '"></label></div>' +
        '<label class="field"><span>A recent or upcoming payday</span><input type="date" name="anchor" value="' + esc(onb.data.anchor || today) + '"></label>' +
        '<div class="fgrid semi" ' + ((onb.data.frequency || 'biweekly') === 'semimonthly' ? '' : 'hidden') + '><label class="field"><span>First payday of month</span><input type="number" min="1" max="31" name="day1" value="1"></label><label class="field"><span>Second payday of month</span><input type="number" min="1" max="31" name="day2" value="15"></label></div>' +
        '<div class="btn-row"><button type="button" class="btn ghost" data-act="onb-back">Back</button><button type="button" class="btn ghost" data-act="onb-skip">Skip for now</button><button class="btn">Finish</button></div></form>';
    }
    return '<div class="onb"><div class="card fade">' + steps + body + '</div></div><div class="toasts" id="toasts" aria-live="polite"></div>';
  }
  var CURRENCIES = [['USD', 'US Dollar ($)'], ['CAD', 'Canadian Dollar ($)'], ['GBP', 'British Pound (£)'], ['EUR', 'Euro (€)'], ['AUD', 'Australian Dollar ($)'], ['NZD', 'New Zealand Dollar ($)'], ['INR', 'Indian Rupee (₹)'], ['PKR', 'Pakistani Rupee (Rs)'], ['AED', 'UAE Dirham'], ['ZAR', 'South African Rand (R)'], ['SGD', 'Singapore Dollar ($)'], ['CHF', 'Swiss Franc'], ['SEK', 'Swedish Krona'], ['NOK', 'Norwegian Krone'], ['DKK', 'Danish Krone'], ['MXN', 'Mexican Peso ($)'], ['PHP', 'Philippine Peso (₱)'], ['JPY', 'Japanese Yen (¥)']];
  var LOCALE = { USD: 'en-US', CAD: 'en-CA', GBP: 'en-GB', EUR: 'en-IE', AUD: 'en-AU', NZD: 'en-NZ', INR: 'en-IN', PKR: 'en-PK', AED: 'en-AE', ZAR: 'en-ZA', SGD: 'en-SG', CHF: 'en-CH', SEK: 'en-SE', NOK: 'en-NO', DKK: 'en-DK', MXN: 'es-MX', PHP: 'en-PH', JPY: 'ja-JP' };
  var FREQ_INCOME = [['weekly', 'Every week'], ['biweekly', 'Every 2 weeks (biweekly)'], ['semimonthly', 'Twice a month (e.g. 1st & 15th)'], ['monthly', 'Once a month'], ['irregular', 'It changes (irregular)']];
  var FREQ_BILL = [['monthly', 'Every month'], ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['quarterly', 'Every 3 months'], ['yearly', 'Once a year'], ['once', 'Just once']];

  function setCurrency(c) { state.settings.currency = c; state.settings.locale = LOCALE[c] || 'en-US'; fmtCache = {}; }

  /* ---------- views ---------- */
  var VIEWS = {};

  VIEWS.today = function () {
    var sts = E.safeToSpend(state, today), simple = state.settings.simpleDash;
    var greet = state.settings.name ? 'Hi ' + esc(state.settings.name) + ' — ' : '';
    var h = head('Today', greet + fdate(today, true), '<button class="btn secondary small" type="button" data-act="toggle-simple">' + (simple ? 'Show full dashboard' : 'Simplify this screen') + '</button>');
    var hero = '<section class="card hero" aria-labelledby="sts-l"><div class="label" id="sts-l">Safe to spend · estimate</div>' +
      (sts.known ? '<div class="big">' + money(sts.safeCents) + '</div><p>' + (sts.mode === 'payday' && sts.nextPayday ? 'until payday on ' + fshort(sts.nextPayday) : 'until the end of ' + MONTHS[+sts.periodEnd.slice(5, 7) - 1])  + (sts.safeCents > 0 ? ' · about <b>' + money(sts.perDayCents) + ' a day</b> for ' + sts.daysLeft + ' day' + (sts.daysLeft === 1 ? '' : 's') : '') + '</p>' +
        (sts.safeCents < 0 ? '<p class="warnbox">Money already promised is more than your balance right now. Open the breakdown to see what is coming up — you can move a date or a savings amount.</p>' : '')
        : '<div class="mid" style="margin:10px 0">Add your balance to begin</div><p>Type what your bank account shows today. That is all the app needs to start.</p>') +
      sts.warnings.filter(function (w) { return w.code !== 'no-balance'; }).map(function (w) { return '<div class="warnbox">' + esc(w.text) + '</div>'; }).join('') +
      '<div class="btn-row" style="margin-top:12px"><button class="btn" type="button" data-act="add-tx">' + ic('plus') + ' Add expense</button>' +
      (sts.known ? '<a class="btn secondary" href="#/safe">How is this worked out?</a>' : '') + '<button class="btn ghost" type="button" data-act="edit-balance">Update balance</button></div></section>';
    var upcoming = E.billOccurrences(state, lookbackStart(), E.addDays(today, 6), today).filter(function (o) { return !o.paid; });
    var billsCard = '<section class="card"><div class="card-head"><h2>Bills in the next 7 days</h2><a class="small" href="#/bills">All bills</a></div>' +
      (upcoming.length ? '<ul class="list">' + upcoming.slice(0, 6).map(billRow).join('') + '</ul>' + (upcoming.length > 6 ? '<p class="small">+' + (upcoming.length - 6) + ' more on the Bills page</p>' : '') : empty('check', 'Nothing due this week. Enjoy the quiet.')) + '</section>';
    if (simple) return h + '<div class="grid"><div class="c7">' + hero + '</div><div class="c5">' + billsCard + '</div></div>';

    var bal = E.currentBalance(state, today);
    var balCard = '<section class="card"><div class="label">Account balance · estimate</div>' + (bal.known ? '<div class="mid">' + money(bal.cents) + '</div><p class="small">Bank balance on ' + fdate(bal.asOf) + (bal.applied ? ', plus ' + bal.applied + ' entr' + (bal.applied === 1 ? 'y' : 'ies') + ' you added since' : '') + '.</p>' : '<p>No balance yet.</p>') +
      '<button class="btn small secondary" type="button" data-act="edit-balance">Update balance</button></section>';
    var pp = E.payPeriods(state, today, 1)[0], payCard;
    if (pp && pp.start <= today) {
      var len = E.diffDays(pp.start, pp.end) + 1, day = E.diffDays(pp.start, today) + 1;
      payCard = '<section class="card"><div class="card-head"><h2>This pay period</h2><a class="small" href="#/pay">Paychecks</a></div><p>' + fshort(pp.start) + ' – ' + fshort(pp.end) + ' · day ' + day + ' of ' + len + '</p>' + bar(day, len) + '<p class="small" style="margin-top:8px">Next payday: <b>' + fdate(E.nextPayday(state, today)) + '</b> (' + relDays(E.nextPayday(state, today)) + ')</p></section>';
    } else payCard = '<section class="card"><h2>Pay period</h2>' + empty('pay', 'Add a regular paycheck to see your pay period.', '<a class="btn small" href="#/pay">Add income</a>') + '</section>';
    var ms = E.monthSummary(state, E.ym(today)), spendCats = ms.categories.filter(function (c) { return c.group === 'variable' || c.group === 'fixed'; });
    var watch = spendCats.filter(function (c) { return c.over || (c.group === 'variable' && c.plannedCents > 0 && c.actualCents / c.plannedCents >= 0.8); }).sort(function (a, b) { return b.actualCents / b.plannedCents - a.actualCents / a.plannedCents; }).slice(0, 3);
    var monthCard = '<section class="card"><div class="card-head"><h2>' + MONTHS[+today.slice(5, 7) - 1] + ' spending</h2><a class="small" href="#/budget">Budget</a></div>' +
      '<div class="progress-row"><div class="top"><span>Spent <b>' + money(ms.spendingCents) + '</b></span><span>Plan ' + money(ms.plannedSpendCents) + '</span></div>' + bar(ms.spendingCents, ms.plannedSpendCents, ms.spendingCents > ms.plannedSpendCents) + '</div>' +
      (watch.length ? '<p class="small" style="margin:10px 0 4px"><b>Worth a look:</b></p>' + watch.map(function (c) { return '<div class="progress-row"><div class="top"><span>' + esc(c.name) + '</span><span>' + (c.over ? 'Over by ' + money(c.actualCents - c.plannedCents) : money(c.remainingCents) + ' left') + '</span></div>' + bar(c.actualCents, c.plannedCents, c.over) + '</div>'; }).join('') : (ms.plannedSpendCents ? '' : '<p class="small">Set monthly amounts on the Budget page to see progress.</p>')) +
      (ms.uncategorizedCents > 0 ? '<p class="small" style="margin-top:8px"><b>' + money(ms.uncategorizedCents) + '</b> of spending this month has no category, so it is not in any plan. <a href="#/spend">Give it a category</a>.</p>' : (!watch.length && ms.plannedSpendCents ? '<p class="small">Every category is comfortably inside its plan.</p>' : '')) + '</section>';
    var funds = state.funds.map(function (f) { return { f: f, s: E.fundStatus(state, f, today) }; });
    var saved = funds.reduce(function (t, x) { return t + x.s.savedCents; }, 0), target = funds.reduce(function (t, x) { return t + x.s.targetCents; }, 0);
    var saveCard = '<section class="card"><div class="card-head"><h2>Savings</h2><a class="small" href="#/savings">All funds</a></div>' +
      (funds.length ? '<div class="progress-row"><div class="top"><span>Saved <b>' + money(saved) + '</b></span><span>of ' + money(target) + '</span></div>' + bar(saved, target) + '</div>' +
        funds.slice(0, 3).map(function (x) { return '<div class="progress-row"><div class="top"><span>' + esc(x.f.name) + '</span><span>' + x.s.pct + '%</span></div>' + bar(x.s.savedCents, x.s.targetCents) + '</div>'; }).join('')
        : empty('save', 'No savings goals yet.', '<a class="btn small" href="#/savings">Add a goal</a>')) + '</section>';
    var top = state.routine.tasks.filter(function (t) { return t.top && !t.done; }).slice(0, 3);
    var taskCard = '<section class="card"><div class="card-head"><h2>Top 3 money tasks</h2><a class="small" href="#/routine">Routine</a></div>' +
      (top.length ? '<ul class="list">' + top.map(taskRow).join('') + '</ul>' : empty('leaf', 'No top tasks. Pick up to three small ones on the Routine page.', '')) +
      '<div class="btn-row" style="margin-top:12px"><button class="btn small secondary" type="button" data-act="checkin">Start 2-minute check-in</button></div></section>';
    return h + '<div class="grid"><div class="c7">' + hero + '</div><div class="c5">' + balCard + '<div style="height:18px"></div>' + payCard + '</div>' +
      '<div class="c6">' + billsCard + '</div><div class="c6">' + monthCard + '</div><div class="c6">' + saveCard + '</div><div class="c6">' + taskCard + '</div></div>';
  };
  function lookbackStart() { var ts = E.trackingStart(state) || today, lb = E.addDays(today, -45); return lb < ts ? ts : lb; }
  function billRow(o) {
    var lbl = { paid: 'Paid', overdue: 'Overdue', soon: 'Due soon', upcoming: 'Upcoming' }[o.status];
    return '<li class="item"><div class="grow"><div class="t">' + esc(o.name) + '</div><div class="s">' + fdate(o.due) + ' · ' + relDays(o.due) + (o.paidOn ? ' · paid ' + fshort(o.paidOn) : '') + '</div></div><span class="badge ' + o.status + '">' + lbl + '</span><span class="amt">' + money(o.cents) + '</span>' +
      '<span class="acts">' + (o.paid ? '<button class="btn small ghost" type="button" data-act="unpay-bill" data-id="' + esc(o.billId) + '" data-due="' + o.due + '">Undo</button>' : '<button class="btn small" type="button" data-act="pay-bill" data-id="' + esc(o.billId) + '" data-due="' + o.due + '">' + ic('check') + ' Mark paid</button>') + '</span></li>';
  }
  function taskRow(t) { return '<li class="item task' + (t.done ? ' done' : '') + '"><label class="check" style="flex:1;min-width:0"><input type="checkbox" data-change="task-done" data-id="' + esc(t.id) + '"' + (t.done ? ' checked' : '') + '><span class="grow">' + esc(t.text) + '</span></label><button class="star" type="button" data-act="task-star" data-id="' + esc(t.id) + '" aria-pressed="' + (t.top ? 'true' : 'false') + '" aria-label="Top task">★</button><button class="btn small ghost" type="button" data-act="task-del" data-id="' + esc(t.id) + '" aria-label="Delete task">' + ic('trash') + '</button></li>'; }

  VIEWS.safe = function () {
    var mode = state.settings.periodMode || 'payday', r = E.safeToSpend(state, today, mode), bal = E.currentBalance(state, today);
    var seg = '<div class="seg" role="group" aria-label="Period"><button type="button" data-act="period" data-v="payday" aria-pressed="' + (mode === 'payday') + '">Until next payday</button><button type="button" data-act="period" data-v="month" aria-pressed="' + (mode === 'month') + '">Until end of month</button></div>';
    var h = head('Safe to Spend', 'An estimate of what you can spend without touching money that is already promised.', seg);
    var PFX = { bill: 'Bill', debt: 'Minimum payment', savings: 'Savings plan (rest of this month)', setaside: 'Set-aside' };
    var groups = { bill: 'Unpaid bills', debt: 'Debt minimum payments', savings: 'Planned savings not moved yet', setaside: 'Your set-asides', buffer: 'Safety buffer' };
    var since = 0; state.transactions.forEach(function (t) { if (bal.known && E.countsAfterBalance(t, state.settings.balance) && t.date <= today) since += E.accountEffect(t); });
    var rows = '<div class="breakdown">' +
      '<div class="r"><span>Bank balance on ' + fdate(bal.asOf) + '</span><span>' + (bal.known ? money(E.cents(state.settings.balance.amount)) : '—') + '</span></div>' +
      '<div class="r"><span>Entries added since then (' + bal.applied + ')</span><span>' + money(since, { sign: true }) + '</span></div>' +
      '<div class="r total"><span>Current balance estimate</span><span>' + money(r.balanceCents) + '</span></div>';
    Object.keys(groups).forEach(function (k) {
      var its = r.items.filter(function (i) { return i.kind === k; }); if (!its.length) return;
      its.forEach(function (i) { rows += '<div class="r"><span>' + (k === 'buffer' ? '' : esc(PFX[k]) + ': ') + esc(i.label) + (i.due ? ' · ' + fshort(i.due) : '') + (i.overdue ? ' <span class="badge overdue">Overdue</span>' : '') + '</span><span>' + money(-i.cents) + '</span></div>'; });
    });
    rows += '<div class="r total"><span>Safe to spend ' + esc(r.periodLabel) + '</span><span>' + money(r.safeCents) + '</span></div></div>';
    var main = '<section class="card hero"><div class="label">Estimate · ' + fdate(r.periodStart) + ' to ' + fdate(r.periodEnd) + '</div><div class="big">' + (r.known ? money(r.safeCents) : '—') + '</div>' +
      (r.known && r.safeCents > 0 ? '<p>About <b>' + money(r.perDayCents) + '</b> a day for ' + r.daysLeft + ' days.</p>' : '') +
      r.warnings.map(function (w) { return '<div class="warnbox">' + esc(w.text) + '</div>'; }).join('') + '<p class="small">This is an estimate, not a guarantee of what is in your bank. Pending card payments, fees and anything you have not added yet are not included.</p></section>';
    var setAsides = (state.settings.setAsides || []).map(function (a, i) { return '<li class="item"><div class="grow"><div class="t">' + esc(a.name) + '</div></div><span class="amt">' + money(E.cents(a.amount)) + '</span><span class="acts"><button class="btn small ghost" type="button" data-act="del-setaside" data-i="' + i + '" aria-label="Remove ' + esc(a.name) + '">' + ic('trash') + '</button></span></li>'; }).join('');
    var side = '<section class="card"><h2>Adjust the estimate</h2><form class="form" data-form="safe-settings"><div class="fgrid"><label class="field"><span>Bank balance</span><input type="number" step="0.01" inputmode="decimal" name="amount" value="' + (state.settings.balance ? esc(state.settings.balance.amount) : '') + '" required></label><label class="field"><span>As of</span><input type="date" name="asOf" value="' + esc(state.settings.balance ? state.settings.balance.asOf : today) + '" required></label></div>' +
      '<label class="field"><span>Safety buffer</span><input type="number" step="0.01" min="0" inputmode="decimal" name="buffer" value="' + esc(state.settings.buffer || 0) + '"><small>A cushion that is never counted as spendable.</small></label><button class="btn">Save</button></form><hr class="hr">' +
      '<h3>Set-asides</h3><p class="small">Money you want to keep aside that is not a bill or a savings goal (for example, a cash gift you owe).</p>' + (setAsides ? '<ul class="list">' + setAsides + '</ul>' : '') +
      '<form class="fgrid" data-form="add-setaside" style="margin-top:10px;align-items:end"><label class="field"><span>Name</span><input type="text" name="name" required></label><label class="field"><span>Amount</span><input type="number" step="0.01" min="0.01" inputmode="decimal" name="amount" required></label><button class="btn secondary">Add</button></form></section>';
    var explain = '<details class="card soft"><summary>What exactly is included?</summary><div style="margin-top:10px"><p><b>Your balance</b> is the bank balance you typed, plus everything you added after that date (income and refunds in, spending, savings moves and debt payments out). Entries from before you typed the balance are already inside the bank number, so they are not counted again.</p><p><b>Kept aside:</b> bills that are due before the period ends and not marked paid (including overdue ones), debt minimum payments due in that time that you have not paid this month, the rest of this month\'s planned savings, your set-asides and your safety buffer.</p><p><b>Not counted:</b> paychecks that have not arrived yet. When your pay lands, add it as income and the number goes up.</p></div></details>';
    return h + '<div class="grid"><div class="c7">' + main + '<div style="height:18px"></div><section class="card"><h2>The breakdown</h2>' + (r.known ? rows : '<p>Add your bank balance to see the breakdown.</p>') + '</section><div style="height:18px"></div>' + explain + '</div><div class="c5">' + side + '</div></div>';
  };

  VIEWS.pay = function () {
    var h = head('Paychecks', 'Plan each paycheck so bills and savings are covered first.', '<button class="btn" type="button" data-act="add-income">' + ic('plus') + ' Add income</button>');
    var np = E.nextPayday(state, today);
    var src = state.income.length ? '<ul class="list">' + state.income.map(function (i) {
      return '<li class="item"><div class="grow"><div class="t">' + esc(i.name) + (i.primary ? ' <span class="badge paid">Main</span>' : '') + '</div><div class="s">' + esc((FREQ_INCOME.filter(function (f) { return f[0] === i.frequency; })[0] || [0, ''])[1]) + (i.frequency !== 'irregular' ? ' · next ' + fshort(E.occurrences(i, today, E.addDays(today, 400))[0]) : '') + '</div></div><span class="amt">' + (i.frequency === 'irregular' ? 'varies' : money(E.cents(i.amount))) + '</span>' +
        '<span class="acts"><button class="btn small secondary" type="button" data-act="record-pay" data-id="' + esc(i.id) + '">Record pay</button><button class="btn small ghost" type="button" data-act="edit-income" data-id="' + esc(i.id) + '" aria-label="Edit ' + esc(i.name) + '">' + ic('edit') + '</button><button class="btn small ghost" type="button" data-act="del-income" data-id="' + esc(i.id) + '" aria-label="Delete ' + esc(i.name) + '">' + ic('trash') + '</button></span></li>';
    }).join('') + '</ul>' : empty('pay', 'Add your paycheck so the app knows how long money has to last.', '<button class="btn small" type="button" data-act="add-income">Add income</button>');
    var periods = E.payPeriods(state, today, 4), plannedSave = state.funds.reduce(function (t, f) { return t + E.cents(f.monthly); }, 0);
    var ptable = periods.length ? '<div class="table-wrap"><table><thead><tr><th>Pay period</th><th class="num">Expected pay</th><th class="num">Bills due</th><th class="num">Debt minimums</th><th class="num">Savings share</th><th class="num">Left to use</th></tr></thead><tbody>' +
      periods.map(function (p) {
        var inc = E.paydays(state, p.start, p.end).reduce(function (t, x) { return t + x.cents; }, 0);
        var bills = E.billOccurrences(state, p.start, p.end, today).reduce(function (t, o) { return t + o.cents; }, 0);
        var debt = 0; state.debts.forEach(function (d) { if (E.debtBalance(state, d, today) > 0) debt += E.debtDueDates(d, p.start, p.end).length * E.cents(d.minPayment); });
        var perMonth = E.paydays(state, E.monthStart(p.start), E.monthEnd(p.start), true).length || 1, sv = Math.round(plannedSave / perMonth);
        var left = inc - bills - debt - sv;
        return '<tr><td>' + fshort(p.start) + ' – ' + fshort(p.end) + (p.start <= today && today <= p.end ? ' <span class="badge soon">Now</span>' : '') + '</td><td class="num">' + money(inc) + '</td><td class="num">' + money(bills) + '</td><td class="num">' + money(debt) + '</td><td class="num">' + money(sv) + '</td><td class="num"><b>' + money(left) + '</b></td></tr>';
      }).join('') + '</tbody></table></div><p class="small" style="margin-top:8px">"Savings share" splits each month\'s planned savings across that month\'s paychecks. "Left to use" is for everyday spending.</p>' : '<p>Add a regular paycheck to see your pay periods.</p>';
    var extra = ''; state.income.forEach(function (i) { if (i.frequency === 'biweekly' || i.frequency === 'weekly') { var m = E.extraPaycheckMonths(i, ui.year); if (m.length) extra += '<li class="item"><div class="grow"><div class="t">' + esc(i.name) + '</div><div class="s">' + m.map(function (x) { return monthName(x.month) + ' (' + x.count + ' paydays)'; }).join(', ') + '</div></div></li>'; } });
    var hist = state.transactions.filter(function (t) { return t.type === 'income'; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 12);
    return h + '<div class="grid"><div class="c7"><section class="card"><div class="card-head"><h2>Income sources</h2>' + (np ? '<span class="pill">Next payday ' + fdate(np) + '</span>' : '') + '</div>' + src + '</section></div>' +
      '<div class="c5"><section class="card"><h2>Extra-paycheck months in ' + ui.year + '</h2>' + (extra ? '<p class="small">Some months have one more payday than usual — a nice chance to catch up or save.</p><ul class="list">' + extra + '</ul>' : '<p class="small">None for your current pay schedule.</p>') + '</section></div>' +
      '<div class="c12"><section class="card"><h2>Paycheck plan</h2>' + ptable + '</section></div>' +
      '<div class="c12"><section class="card"><div class="card-head"><h2>Paycheck history</h2><a class="small" href="#/spend">All transactions</a></div>' + (hist.length ? '<ul class="list">' + hist.map(txRow).join('') + '</ul>' : '<p class="small">Recorded income will show here.</p>') + '</section></div></div>';
  };

  VIEWS.budget = function () {
    var m = ui.month, s = E.monthSummary(state, m);
    var h = head('Monthly Budget', 'Plan vs. real life for ' + monthName(m) + '. Change any plan amount just for this month.', monthNav('month', monthName(m)));
    var stats = '<div class="stats"><div class="card"><div class="label">Expected income</div><div class="v mid">' + money(s.plannedIncomeCents) + '</div></div><div class="card"><div class="label">Income received</div><div class="v mid">' + money(s.actualIncomeCents) + '</div></div><div class="card"><div class="label">Planned spending</div><div class="v mid">' + money(s.plannedSpendCents) + '</div></div><div class="card"><div class="label">Spent so far</div><div class="v mid">' + money(s.spendingCents) + '</div></div><div class="card"><div class="label">Left to plan</div><div class="v mid">' + money(s.leftToBudgetCents) + '</div><div class="small">' + (s.leftToBudgetCents < 0 ? 'Plans are higher than expected income.' : 'Expected income not yet given a job.') + '</div></div></div>';
    var grp = function (g, title) {
      var cs = s.categories.filter(function (c) { return c.group === g; }); if (!cs.length) return '';
      var tp = cs.reduce(function (t, c) { return t + c.plannedCents; }, 0), ta = cs.reduce(function (t, c) { return t + c.actualCents; }, 0);
      return '<section class="card"><h2>' + title + '</h2><div class="table-wrap"><table><thead><tr><th>Category</th><th class="num">Plan</th><th class="num">Spent</th><th class="num">Left</th><th style="width:28%">Progress</th></tr></thead><tbody>' +
        cs.map(function (c) { return '<tr><td>' + esc(c.name) + '</td><td class="num"><label class="sr-only" for="pl_' + c.id + '">Plan for ' + esc(c.name) + '</label><input id="pl_' + c.id + '" type="number" step="0.01" min="0" inputmode="decimal" value="' + (c.plannedCents / 100) + '" data-change="plan" data-id="' + esc(c.id) + '"></td><td class="num">' + money(c.actualCents) + '</td><td class="num">' + (c.over ? '<b>Over ' + money(c.actualCents - c.plannedCents) + '</b>' : money(c.remainingCents)) + '</td><td>' + bar(c.actualCents, c.plannedCents, c.over) + '</td></tr>'; }).join('') +
        '</tbody><tfoot><tr><td>Total</td><td class="num">' + money(tp) + '</td><td class="num">' + money(ta) + '</td><td class="num">' + money(tp - ta) + '</td><td></td></tr></tfoot></table></div></section>';
    };
    var other = '<section class="card"><h2>Savings & debt this month</h2><div class="progress-row"><div class="top"><span>Moved to savings <b>' + money(s.savingsCents) + '</b></span><span>Plan ' + money(s.plannedSavingsCents) + '</span></div>' + bar(s.savingsCents, s.plannedSavingsCents) + '</div>' +
      '<div class="progress-row"><div class="top"><span>Debt payments <b>' + money(s.debtPaidCents) + '</b></span><span>Plan ' + money(s.plannedDebtCents) + '</span></div>' + bar(s.debtPaidCents, s.plannedDebtCents) + '</div>' +
      (s.uncategorizedCents ? '<p class="warnbox">' + money(s.uncategorizedCents) + ' of spending has no category. <a href="#/spend">Add categories</a> so it shows in your plan.</p>' : '') + '</section>';
    var notes = '<section class="card"><h2>Notes for ' + MONTHS[+m.slice(5, 7) - 1] + '</h2><label class="sr-only" for="mnotes">Budget notes</label><textarea id="mnotes" data-change="month-note" placeholder="Anything to remember this month — birthdays, trips, one-off costs.">' + esc(state.monthNotes[m] || '') + '</textarea></section>';
    return h + stats + '<div style="height:18px"></div><div class="grid"><div class="c7">' + grp('fixed', 'Fixed costs') + '<div style="height:18px"></div>' + grp('variable', 'Everyday spending') + '</div><div class="c5">' + other + '<div style="height:18px"></div>' + notes + '<div style="height:18px"></div><p class="note">To change the plan for every month, or add categories, go to <a href="#/settings">Settings → Categories</a>.</p></div></div>';
  };

  VIEWS.envelopes = function () {
    var m = ui.month, envs = state.categories.filter(function (c) { return c.envelope && !c.archived; });
    var h = head('Envelopes', 'Give everyday spending a set amount, like cash in envelopes. Spending you add is taken from the matching envelope automatically.', monthNav('month', monthName(m)));
    var cards = envs.map(function (c) {
      var e = E.envelopeStatus(state, c, m);
      return '<div class="c4"><section class="card"><div class="card-head"><h3>' + esc(c.name) + '</h3>' + (e.over ? '<span class="badge overdue">Over</span>' : '') + '</div><div class="mid">' + money(e.remainingCents) + '</div><p class="small">' + (e.over ? 'over the amount available' : 'left of ' + money(e.availableCents)) + '</p>' + bar(e.spentCents, e.availableCents, e.over) +
        '<div class="breakdown" style="margin-top:12px"><div class="r"><span>This month</span><span>' + money(e.allocCents) + '</span></div>' + (c.rollover ? '<div class="r"><span>Carried over</span><span>' + money(e.rolloverCents, { sign: true }) + '</span></div>' : '') + '<div class="r"><span>Spent</span><span>' + money(-e.spentCents) + '</span></div></div>' +
        '<label class="check"><input type="checkbox" data-change="rollover" data-id="' + esc(c.id) + '"' + (c.rollover ? ' checked' : '') + '><span>Carry leftover (or overspending) into next month</span></label>' +
        '<div class="btn-row"><button class="btn small" type="button" data-act="add-tx" data-cat="' + esc(c.id) + '">' + ic('plus') + ' Spend</button><button class="btn small ghost" type="button" data-act="edit-env" data-id="' + esc(c.id) + '">Change amount</button></div></section></div>';
    }).join('');
    var others = state.categories.filter(function (c) { return !c.envelope && !c.archived && c.group === 'variable'; });
    return h + (envs.length ? '<div class="grid">' + cards + '</div>' : empty('env', 'No envelopes yet. Turn a category into an envelope below.')) +
      (others.length ? '<div style="height:18px"></div><section class="card soft"><h2>Other everyday categories</h2><div class="chips">' + others.map(function (c) { return '<button class="btn small secondary" type="button" data-act="make-env" data-id="' + esc(c.id) + '">' + ic('plus') + ' ' + esc(c.name) + '</button>'; }).join('') + '</div></section>' : '');
  };

  VIEWS.bills = function () {
    var ms = E.monthStart(today), me = E.monthEnd(today), month = E.billOccurrences(state, ms, me, today);
    var total = month.reduce(function (t, o) { return t + o.cents; }, 0), paid = month.filter(function (o) { return o.paid; }).reduce(function (t, o) { return t + o.cents; }, 0);
    var list = E.billOccurrences(state, lookbackStart(), E.addDays(today, 30), today).filter(function (o) { return !o.paid || o.due >= E.addDays(today, -7); });
    var overdue = list.filter(function (o) { return o.status === 'overdue'; });
    var h = head('Bills', 'Everything that has to be paid, and when.', '<button class="btn" type="button" data-act="add-bill">' + ic('plus') + ' Add bill</button><a class="btn secondary" href="#/calendar">Bill calendar</a>');
    var stats = '<div class="stats"><div class="card"><div class="label">' + MONTHS[+today.slice(5, 7) - 1] + ' bills</div><div class="mid">' + money(total) + '</div></div><div class="card"><div class="label">Paid</div><div class="mid">' + money(paid) + '</div></div><div class="card"><div class="label">Still to pay</div><div class="mid">' + money(total - paid) + '</div></div><div class="card"><div class="label">Overdue</div><div class="mid">' + overdue.length + '</div></div></div>';
    var all = state.bills.length ? '<div class="table-wrap"><table><thead><tr><th>Bill</th><th>How often</th><th class="num">Amount</th><th>Next due</th><th></th></tr></thead><tbody>' + state.bills.map(function (b) {
      var nx = E.occurrences(b, today, E.addDays(today, 400)).filter(function (d) { return !E.billPaidRecord(state, b.id, d); })[0];
      return '<tr><td>' + esc(b.name) + (b.autopay ? ' <span class="badge upcoming">Autopay</span>' : '') + '<div class="small">' + esc(catName(b.categoryId)) + '</div></td><td>' + esc((FREQ_BILL.filter(function (f) { return f[0] === b.frequency; })[0] || [0, ''])[1]) + '</td><td class="num">' + money(E.cents(b.amount)) + '</td><td>' + (nx ? fdate(nx) : '—') + '</td><td class="num"><button class="btn small ghost" type="button" data-act="edit-bill" data-id="' + esc(b.id) + '" aria-label="Edit ' + esc(b.name) + '">' + ic('edit') + '</button> <button class="btn small ghost" type="button" data-act="del-bill" data-id="' + esc(b.id) + '" aria-label="Delete ' + esc(b.name) + '">' + ic('trash') + '</button></td></tr>';
    }).join('') + '</tbody></table></div>' : empty('bills', 'No bills yet. Add rent, phone, subscriptions — anything that repeats.', '<button class="btn small" type="button" data-act="add-bill">Add your first bill</button>');
    return h + stats + '<div style="height:18px"></div><div class="grid"><div class="c6"><section class="card"><h2>Next 30 days</h2>' + (list.length ? '<ul class="list">' + list.map(billRow).join('') + '</ul>' : empty('check', 'No bills in the next 30 days.')) + '</section></div><div class="c6"><section class="card"><h2>All bills</h2>' + all + '</section></div></div>';
  };

  function txRow(t) {
    var neg = E.accountEffect(t) < 0 || (t.type === 'expense'), sub = [];
    sub.push(fdate(t.date)); if (t.categoryId) sub.push(esc(catName(t.categoryId))); if (t.method) sub.push(esc(t.method));
    if (t.fundId) { var f = E.byId(state.funds, t.fundId); sub.push((t.type === 'expense' ? 'from ' : '') + (f ? esc(f.name) : 'fund')); }
    if (t.recurring) sub.push('repeats');
    var title = t.payee || (t.debtId && E.byId(state.debts, t.debtId) ? E.byId(state.debts, t.debtId).name : txTypeLabel(t.type));
    return '<li class="item"><span class="tx-type" aria-hidden="true">' + ic(txIcon(t.type)) + '</span><div class="grow"><div class="t">' + esc(title) + '</div><div class="s">' + txTypeLabel(t.type) + ' · ' + sub.join(' · ') + (t.notes ? ' · ' + esc(t.notes) : '') + '</div></div><span class="amt">' + (neg ? money(-E.cents(t.amount)) : money(E.cents(t.amount), { sign: true })) + '</span>' +
      '<span class="acts"><button class="btn small ghost" type="button" data-act="edit-tx" data-id="' + esc(t.id) + '" aria-label="Edit entry">' + ic('edit') + '</button><button class="btn small ghost" type="button" data-act="del-tx" data-id="' + esc(t.id) + '" aria-label="Delete entry">' + ic('trash') + '</button></span></li>';
  }
  VIEWS.spend = function () {
    var f = ui.txFilter;
    var months = {}; state.transactions.forEach(function (t) { months[E.ym(t.date)] = 1; });
    var ml = Object.keys(months).sort().reverse();
    var list = state.transactions.filter(function (t) {
      if (f.type && t.type !== f.type) return false;
      if (f.cat && t.categoryId !== f.cat) return false;
      if (f.month && E.ym(t.date) !== f.month) return false;
      if (f.q) { var q = f.q.toLowerCase(); if ([t.payee, t.notes, t.method, catName(t.categoryId)].join(' ').toLowerCase().indexOf(q) < 0) return false; }
      return true;
    });
    var sorters = { 'date-desc': function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; }, 'date-asc': function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }, 'amt-desc': function (a, b) { return b.amount - a.amount; }, 'amt-asc': function (a, b) { return a.amount - b.amount; } };
    list.sort(sorters[f.sort] || sorters['date-desc']);
    var inC = 0, outC = 0; list.forEach(function (t) { var e = E.accountEffect(t); if (e > 0) inC += e; else outC -= e; if (t.type === 'expense' && t.fundId) outC += E.cents(t.amount); });
    var h = head('Transactions', 'Every entry in one place. Search, filter, fix or remove anything.', '<button class="btn" type="button" data-act="add-tx">' + ic('plus') + ' Add</button><button class="btn secondary" type="button" data-act="export-csv">' + ic('down') + ' Export CSV</button><button class="btn secondary" type="button" data-act="import-csv">' + ic('up') + ' Import CSV</button>');
    var tb = '<div class="toolbar" role="search"><label class="field"><span>Search</span><input type="search" value="' + esc(f.q) + '" data-change="f-q" placeholder="Shop, note, category"></label>' +
      '<label class="field"><span>Type</span><select data-change="f-type"><option value="">All types</option>' + opts(E.TYPES.map(function (t) { return [t, txTypeLabel(t)]; }), f.type) + '</select></label>' +
      '<label class="field"><span>Category</span><select data-change="f-cat"><option value="">All categories</option>' + catOptions(f.cat, false) + '</select></label>' +
      '<label class="field"><span>Month</span><select data-change="f-month"><option value="">All months</option>' + opts(ml.map(function (x) { return [x, monthName(x)]; }), f.month) + '</select></label>' +
      '<label class="field"><span>Sort</span><select data-change="f-sort">' + opts([['date-desc', 'Newest first'], ['date-asc', 'Oldest first'], ['amt-desc', 'Largest first'], ['amt-asc', 'Smallest first']], f.sort) + '</select></label></div>';
    var shown = list.slice(0, f.limit);
    return h + '<section class="card">' + tb + '<p class="small">' + list.length + ' entr' + (list.length === 1 ? 'y' : 'ies') + ' · money in ' + money(inC) + ' · money out ' + money(outC) + '</p>' +
      (shown.length ? '<ul class="list">' + shown.map(txRow).join('') + '</ul>' + (list.length > shown.length ? '<div class="btn-row" style="margin-top:12px"><button class="btn secondary" type="button" data-act="tx-more">Show more</button></div>' : '') : empty('spend', state.transactions.length ? 'Nothing matches these filters.' : 'No entries yet. Add your first expense — it takes 5 seconds.', '<button class="btn small" type="button" data-act="add-tx">Add expense</button>')) + '</section>';
  };

  VIEWS.debt = function () {
    var ds = state.debts.map(function (d) { return { d: d, bal: E.debtBalance(state, d, today) }; });
    var sim = function (st) { return E.simulateDebts(ds.map(function (x) { return { id: x.d.id, name: x.d.name, cents: x.bal, apr: x.d.apr, minPayment: x.d.minPayment }; }), st, state.debtSettings.extra); };
    var strat = state.debtSettings.strategy, r = sim(strat), other = sim(strat === 'avalanche' ? 'snowball' : 'avalanche');
    var total = ds.reduce(function (t, x) { return t + x.bal; }, 0);
    var monthLbl = function (n) { if (!n) return 'Not paid off'; var d = E.addMonthsClamp(E.monthStart(today), n - 1, 1); return MON[+d.slice(5, 7) - 1] + ' ' + d.slice(0, 4); };
    var seg = '<div class="seg" role="group" aria-label="Payoff method"><button type="button" data-act="strategy" data-v="avalanche" aria-pressed="' + (strat === 'avalanche') + '">Avalanche · highest interest first</button><button type="button" data-act="strategy" data-v="snowball" aria-pressed="' + (strat === 'snowball') + '">Snowball · smallest balance first</button></div>';
    var h = head('Debt Payoff', 'See a realistic debt-free date and the order to pay things off.', '<button class="btn" type="button" data-act="add-debt">' + ic('plus') + ' Add debt</button>');
    if (!ds.length) return h + '<section class="card">' + empty('debt', 'No debts added. If you have none — wonderful!', '<button class="btn small" type="button" data-act="add-debt">Add a debt</button>') + '</section>';
    var warns = [];
    if (r.stalled) warns.push('With these payments the total debt is not going down. Try a bigger extra payment, or check the minimum payments.');
    if (r.capped) warns.push('At this pace it takes more than 50 years. Try adding an extra payment.');
    r.order.forEach(function (o) { o.warnings.forEach(function (w) { warns.push(o.name + ': ' + w); }); });
    var summary = '<div class="stats"><div class="card"><div class="label">Total owed now</div><div class="mid">' + money(total) + '</div></div><div class="card"><div class="label">Paying each month</div><div class="mid">' + money(r.budgetCents) + '</div></div><div class="card"><div class="label">Debt-free estimate</div><div class="mid">' + (r.months ? monthLbl(r.months) : '—') + '</div><div class="small">' + (r.months ? r.months + ' months' : '') + '</div></div><div class="card"><div class="label">Interest to pay</div><div class="mid">' + money(r.totalInterestCents) + '</div></div></div>';
    var cmp = (r.months && other.months) ? '<p class="note">' + (strat === 'avalanche' ? 'Snowball' : 'Avalanche') + ' would take ' + other.months + ' months with ' + money(other.totalInterestCents) + ' interest' + (other.totalInterestCents > r.totalInterestCents ? ' (' + money(other.totalInterestCents - r.totalInterestCents) + ' more).' : other.totalInterestCents < r.totalInterestCents ? ' (' + money(r.totalInterestCents - other.totalInterestCents) + ' less).' : ' (the same).') + ' Snowball gives quicker small wins; avalanche usually costs less.</p>' : '';
    var plan = '<section class="card"><div class="card-head"><h2>Payoff plan</h2>' + seg + '</div><form class="fgrid" data-form="debt-extra" style="align-items:end;margin-bottom:12px"><label class="field"><span>Extra each month (on top of minimums)</span><input type="number" step="0.01" min="0" inputmode="decimal" name="extra" value="' + esc(state.debtSettings.extra || 0) + '"></label><button class="btn secondary">Update plan</button></form>' +
      warns.map(function (w) { return '<div class="warnbox">' + esc(w) + '</div>'; }).join('') +
      '<div class="table-wrap"><table><thead><tr><th>#</th><th>Debt</th><th class="num">Balance</th><th class="num">APR</th><th class="num">Paid off</th><th class="num">Interest</th></tr></thead><tbody>' +
      r.order.map(function (o, i) { return '<tr><td>' + (i + 1) + '</td><td>' + esc(o.name) + '</td><td class="num">' + money(o.startCents) + '</td><td class="num">' + o.aprPct + '%</td><td class="num">' + monthLbl(o.payoffMonth) + '</td><td class="num">' + money(o.interestCents) + '</td></tr>'; }).join('') + '</tbody></table></div>' + cmp + '</section>';
    var list = '<section class="card"><h2>Your debts</h2><ul class="list">' + ds.map(function (x) {
      var d = x.d, start = E.cents(d.balance), paidOff = Math.max(0, start - x.bal);
      return '<li class="item" style="display:block"><div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><div class="grow"><div class="t">' + esc(d.name) + '</div><div class="s">' + (d.apr === '' || d.apr === null || d.apr === undefined ? 'APR not set' : esc(d.apr) + '% APR') + ' · minimum ' + money(E.cents(d.minPayment)) + (d.dueDay ? ' · due day ' + esc(d.dueDay) : '') + '</div></div><span class="amt">' + money(x.bal) + '</span></div>' +
        '<div class="progress-row"><div class="top small"><span>Paid since ' + fshort(d.balanceDate) + ': ' + money(paidOff) + '</span><span>' + pct(paidOff, start) + '%</span></div>' + bar(paidOff, start) + '</div>' +
        '<div class="btn-row"><button class="btn small" type="button" data-act="pay-debt" data-id="' + esc(d.id) + '">Record payment</button><button class="btn small ghost" type="button" data-act="edit-debt" data-id="' + esc(d.id) + '">' + ic('edit') + ' Edit</button><button class="btn small ghost" type="button" data-act="del-debt" data-id="' + esc(d.id) + '" aria-label="Delete ' + esc(d.name) + '">' + ic('trash') + '</button></div></li>';
    }).join('') + '</ul></section>';
    var assume = '<details class="card soft"><summary>How the estimate works</summary><div style="margin-top:10px" class="small"><p>Each month, interest is added (balance × APR ÷ 12), then every minimum is paid, then the extra amount goes to the first debt in the order above. When a debt is paid off, its minimum rolls on to the next one.</p><p>It assumes interest rates and payments stay the same, no new charges, and one payment per month. If you pay every two weeks, enter the monthly total. Real statements will differ a little. This is a planning tool, not financial advice.</p><p><b>APR</b> = the yearly interest rate on the debt. <b>Minimum payment</b> = the smallest amount the lender asks for each month.</p></div></details>';
    return h + summary + '<div style="height:18px"></div><div class="grid"><div class="c7">' + plan + '<div style="height:18px"></div>' + assume + '</div><div class="c5">' + list + '</div></div>';
  };

  VIEWS.savings = function () {
    var tab = ui.savingsTab, items = state.funds.filter(function (f) { return (f.kind || 'goal') === tab; });
    var seg = '<div class="seg" role="group" aria-label="Fund type"><button type="button" data-act="sav-tab" data-v="goal" aria-pressed="' + (tab === 'goal') + '">Savings goals</button><button type="button" data-act="sav-tab" data-v="sinking" aria-pressed="' + (tab === 'sinking') + '">Sinking funds</button></div>';
    var h = head('Savings & Funds', tab === 'goal' ? 'Goals you are building towards.' : 'Sinking funds: small amounts set aside for costs you know will come (gifts, car repairs, yearly fees).', seg + '<button class="btn" type="button" data-act="add-fund" data-kind="' + tab + '">' + ic('plus') + ' Add ' + (tab === 'goal' ? 'goal' : 'fund') + '</button>');
    var cards = items.map(function (f) {
      var s = E.fundStatus(state, f, today);
      return '<div class="c4"><section class="card"><div class="card-head"><h3>' + esc(f.name) + '</h3>' + (s.complete ? '<span class="badge paid">Reached</span>' : s.overdue ? '<span class="badge soon">Date passed</span>' : '') + '</div><div class="mid">' + money(s.savedCents) + '</div><p class="small">of ' + money(s.targetCents) + ' · ' + s.pct + '%</p>' + bar(s.savedCents, s.targetCents) +
        '<div class="breakdown" style="margin-top:12px"><div class="r"><span>Still to save</span><span>' + money(s.remainingCents) + '</span></div>' + (f.targetDate ? '<div class="r"><span>Target date</span><span>' + fdate(f.targetDate) + '</span></div>' : '') + (s.suggestedCents ? '<div class="r"><span>Suggested per month</span><span>' + money(s.suggestedCents) + '</span></div>' : '') + '<div class="r"><span>Planned per month</span><span>' + money(s.plannedCents) + '</span></div><div class="r"><span>Moved this month</span><span>' + money(s.thisMonthCents) + '</span></div></div>' +
        '<div class="btn-row" style="margin-top:12px"><button class="btn small" type="button" data-act="fund-add" data-id="' + esc(f.id) + '">' + ic('plus') + ' Add money</button><button class="btn small secondary" type="button" data-act="fund-out" data-id="' + esc(f.id) + '">Use money</button><button class="btn small ghost" type="button" data-act="fund-hist" data-id="' + esc(f.id) + '">History</button><button class="btn small ghost" type="button" data-act="edit-fund" data-id="' + esc(f.id) + '" aria-label="Edit ' + esc(f.name) + '">' + ic('edit') + '</button><button class="btn small ghost" type="button" data-act="del-fund" data-id="' + esc(f.id) + '" aria-label="Delete ' + esc(f.name) + '">' + ic('trash') + '</button></div></section></div>';
    }).join('');
    var presets = tab === 'sinking' ? '<section class="card soft" style="margin-top:18px"><h2>Quick add a sinking fund</h2><div class="chips">' + ['Holidays', 'Car repairs', 'Emergency fund', 'Annual subscriptions', 'Gifts', 'Medical expenses', 'Pet care', 'Home repairs'].map(function (n) { return '<button class="btn small secondary" type="button" data-act="add-fund" data-kind="sinking" data-name="' + n + '">' + ic('plus') + ' ' + n + '</button>'; }).join('') + '</div></section>' : '';
    return h + (items.length ? '<div class="grid">' + cards + '</div>' : '<section class="card">' + empty('save', tab === 'goal' ? 'No goals yet. What would feel good to save for?' : 'No sinking funds yet. Pick one below to start.') + '</section>') + presets +
      '<p class="note" style="margin-top:18px">Money you move into a fund leaves your spending account in this app, so Safe to Spend never counts it as available. When you spend from a fund, choose "Use money" so it comes out of the fund, not your account.</p>';
  };

  VIEWS.calendar = function () {
    var m = ui.calMonth, first = m + '-01', last = E.monthEnd(first), mondayStart = state.settings.weekStartsMonday;
    var dow0 = new Date(first + 'T00:00:00Z').getUTCDay(), offset = mondayStart ? (dow0 + 6) % 7 : dow0;
    var gridStart = E.addDays(first, -offset), cells = Math.ceil((offset + E.diffDays(first, last) + 1) / 7) * 7, gridEnd = E.addDays(gridStart, cells - 1);
    var ev = calEvents(gridStart, gridEnd);
    var names = mondayStart ? DOW.slice(1).concat(DOW[0]) : DOW;
    var h = head('Calendar', 'Paydays, bills, debt payments and goal dates in one view.', monthNav('cal', monthName(m)) + '<button class="btn small secondary" type="button" data-act="cal-today">Today</button>');
    var g = '<div class="cal" role="grid" aria-label="' + monthName(m) + '">' + names.map(function (d) { return '<div class="dow" role="columnheader">' + d + '</div>'; }).join('');
    for (var i = 0; i < cells; i++) {
      var d = E.addDays(gridStart, i), es = ev[d] || [], shown = es.slice(0, 3);
      g += '<button type="button" class="day' + (E.ym(d) !== m ? ' other' : '') + (d === today ? ' today' : '') + '" data-act="cal-day" data-d="' + d + '" aria-pressed="' + (d === ui.calDay) + '" aria-label="' + fdate(d, true) + (es.length ? ', ' + es.length + ' item' + (es.length > 1 ? 's' : '') : '') + '"><span class="num">' + (+d.slice(8)) + '</span><span class="evs">' +
        shown.map(function (e) { return '<span class="ev ' + e.k + '">' + esc(e.short) + '</span>'; }).join('') + (es.length > 3 ? '<span class="ev more">+' + (es.length - 3) + ' more</span>' : '') + '</span></button>';
    }
    g += '</div>';
    var legend = '<div class="legend"><span><i style="background:var(--champ)"></i>Payday</span><span><i style="background:var(--rose)"></i>Bill</span><span><i style="background:var(--choc)"></i>Debt payment</span><span><i style="background:var(--blush);border:1px solid var(--rose)"></i>Goal date</span></div>';
    var sel = ev[ui.calDay] || [], txs = state.transactions.filter(function (t) { return t.date === ui.calDay; });
    var detail = '<section class="card"><h2>' + fdate(ui.calDay, true) + '</h2>' + (sel.length ? '<ul class="list">' + sel.map(function (e) { return '<li class="item"><span class="ev ' + e.k + '" style="font-size:.75rem;width:auto;height:auto;padding:3px 8px;border-radius:8px">' + e.kl + '</span><div class="grow"><div class="t">' + esc(e.title) + '</div>' + (e.sub ? '<div class="s">' + esc(e.sub) + '</div>' : '') + '</div>' + (e.cents !== undefined ? '<span class="amt">' + money(e.cents) + '</span>' : '') + '</li>'; }).join('') + '</ul>' : '<p class="small">Nothing scheduled.</p>') +
      (txs.length ? '<h3 style="margin-top:16px">Entries on this day</h3><ul class="list">' + txs.map(txRow).join('') + '</ul>' : '') + '</section>';
    return h + '<div class="grid"><div class="c8"><section class="card">' + legend + g + '</section></div><div class="c4">' + detail + '</div></div>';
  };
  function calEvents(from, to) {
    var ev = {}, push = function (d, e) { (ev[d] = ev[d] || []).push(e); };
    E.paydays(state, from, to).forEach(function (p) { push(p.date, { k: 'pay', kl: 'Payday', short: 'Pay', title: p.name, cents: p.cents }); });
    E.billOccurrences(state, from, to, today).forEach(function (o) { push(o.due, { k: 'bill', kl: 'Bill', short: (o.paid ? '✓ ' : '') + o.name, title: o.name, sub: o.paid ? 'Paid' : o.status === 'overdue' ? 'Overdue' : 'Not paid yet', cents: o.cents }); });
    state.debts.forEach(function (d) { if (E.debtBalance(state, d, today) <= 0) return; E.debtDueDates(d, from, to).forEach(function (x) { push(x, { k: 'debt', kl: 'Debt', short: d.name, title: d.name + ' — minimum payment', cents: E.cents(d.minPayment) }); }); });
    state.funds.forEach(function (f) { if (f.targetDate && f.targetDate >= from && f.targetDate <= to) push(f.targetDate, { k: 'goal', kl: 'Goal', short: f.name, title: f.name + ' — target date' }); });
    return ev;
  }

  VIEWS.year = function () {
    var y = E.yearSummary(state, ui.year);
    var nav = '<div class="btn-row" role="group" aria-label="Choose year"><button class="btn small ghost" type="button" data-act="year" data-dir="-1" aria-label="Previous year">' + ic('left') + '</button><b style="min-width:60px;text-align:center">' + ui.year + '</b><button class="btn small ghost" type="button" data-act="year" data-dir="1" aria-label="Next year">' + ic('right') + '</button></div>';
    var h = head('Yearly Overview', 'Your whole year at a glance — built only from what you have entered.', nav);
    var stats = '<div class="stats"><div class="card"><div class="label">Income</div><div class="mid">' + money(y.totals.income) + '</div></div><div class="card"><div class="label">Spending</div><div class="mid">' + money(y.totals.spending) + '</div></div><div class="card"><div class="label">Saved</div><div class="mid">' + money(y.totals.savings) + '</div></div><div class="card"><div class="label">Debt paid</div><div class="mid">' + money(y.totals.debt) + '</div></div></div>';
    var hasData = y.months.some(function (m) { return m.incomeCents || m.spendingCents || m.savingsCents || m.debtCents; });
    var table = '<div class="table-wrap"><table><thead><tr><th>Month</th><th class="num">Income</th><th class="num">Spending</th><th class="num">Saved</th><th class="num">Debt paid</th><th class="num">Left over</th><th class="num">Of plan</th></tr></thead><tbody>' +
      y.months.map(function (m) { return '<tr><td>' + MONTHS[+m.month.slice(5) - 1] + '</td><td class="num">' + money(m.incomeCents) + '</td><td class="num">' + money(m.spendingCents) + '</td><td class="num">' + money(m.savingsCents) + '</td><td class="num">' + money(m.debtCents) + '</td><td class="num">' + money(m.netCents) + '</td><td class="num">' + (m.adherencePct === null || !m.spendingCents ? '—' : m.adherencePct + '%') + '</td></tr>'; }).join('') +
      '</tbody><tfoot><tr><td>Total</td><td class="num">' + money(y.totals.income) + '</td><td class="num">' + money(y.totals.spending) + '</td><td class="num">' + money(y.totals.savings) + '</td><td class="num">' + money(y.totals.debt) + '</td><td class="num">' + money(y.totals.net) + '</td><td></td></tr></tfoot></table></div>';
    var maxc = Math.max.apply(null, y.categories.map(function (c) { return c.cents; }).concat([1]));
    var cats = y.categories.slice(0, 8).map(function (c) { return '<div class="progress-row"><div class="top"><span>' + esc(c.name) + '</span><b>' + money(c.cents) + '</b></div>' + bar(c.cents, maxc) + '</div>'; }).join('');
    return h + stats + '<div style="height:18px"></div><div class="grid"><div class="c8"><section class="card"><h2>Income vs. spending</h2>' + (hasData ? yearChart(y) : empty('year', 'No entries for ' + ui.year + ' yet.')) + '</section></div><div class="c4"><section class="card"><h2>Top categories</h2>' + (cats || '<p class="small">No spending yet.</p>') + '</section></div><div class="c12"><section class="card"><h2>Month by month</h2>' + table + '</section></div></div>';
  };
  function niceMax(v) { if (v <= 0) return 100; var st = v / 4, p = Math.pow(10, Math.floor(Math.log10(st))), n = st / p; var m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10; return m * p * 4; }
  function yearChart(y) {
    var W = 720, H = 310, L = 72, R = 12, T = 16, B = 40, cw = (W - L - R) / 12, maxv = niceMax(Math.max.apply(null, y.months.map(function (m) { return Math.max(m.incomeCents, m.spendingCents); }).concat([1])) / 100);
    var sy = function (v) { return T + (H - T - B) * (1 - v / maxv); };
    var cur = (state.settings.currency || 'USD');
    var s = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Bar chart of income and spending for each month of ' + y.year + '. The table below has the exact numbers.">';
    for (var k = 0; k <= 4; k++) { var v = maxv * k / 4, yy = sy(v); s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--line)" stroke-width="1"/><text x="' + (L - 8) + '" y="' + (yy + 4) + '" font-size="13" text-anchor="end">' + esc(shortMoney(v, cur)) + '</text>'; }
    y.months.forEach(function (m, i) {
      var x = L + i * cw, bw = Math.min(18, (cw - 10) / 2), inc = m.incomeCents / 100, sp = Math.max(0, m.spendingCents / 100);
      s += '<rect x="' + (x + cw / 2 - bw - 1) + '" y="' + sy(inc) + '" width="' + bw + '" height="' + Math.max(0, sy(0) - sy(inc)) + '" rx="3" fill="var(--champ)"><title>' + MONTHS[i] + ' income: ' + money(m.incomeCents) + '</title></rect>';
      s += '<rect x="' + (x + cw / 2 + 1) + '" y="' + sy(sp) + '" width="' + bw + '" height="' + Math.max(0, sy(0) - sy(sp)) + '" rx="3" fill="var(--rosegold)"><title>' + MONTHS[i] + ' spending: ' + money(m.spendingCents) + '</title></rect>';
      s += '<text x="' + (x + cw / 2) + '" y="' + (H - B + 18) + '" font-size="13" text-anchor="middle">' + MON[i] + '</text>';
    });
    s += '<rect x="' + L + '" y="' + (H - 13) + '" width="12" height="12" rx="3" fill="var(--champ)"/><text x="' + (L + 18) + '" y="' + (H - 3) + '" font-size="13">Income</text><rect x="' + (L + 90) + '" y="' + (H - 13) + '" width="12" height="12" rx="3" fill="var(--rosegold)"/><text x="' + (L + 108) + '" y="' + (H - 3) + '" font-size="13">Spending</text></svg>';
    return s;
  }
  function shortMoney(v, cur) { var sym = money(0).replace(/[\d.,\s ]/g, '') || ''; if (v >= 1000000) return sym + (v / 1000000).toFixed(1).replace(/\.0$/, '') + 'M'; if (v >= 1000) return sym + (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k'; return sym + Math.round(v); }

  var CHECKS = {
    checkin: { title: 'Two-minute check-in', key: function () { return 'd:' + today; }, items: ['Look at your Safe-to-Spend number', 'Add anything you spent since last time', 'Glance at bills due this week', 'Mark any bill you already paid', 'Take one slow breath — you are on top of it'] },
    weekly: { title: 'Weekly money reset', key: function () { var d = new Date(today + 'T00:00:00Z'), day = (d.getUTCDay() + 6) % 7; return 'w:' + E.addDays(today, -day); }, items: ['Update your bank balance', 'Add receipts and missed spending', 'Check next week\'s bills and paydays', 'Move money to one savings fund (any amount)', 'Look at your envelopes — any that need a top-up?', 'Pick up to 3 top money tasks', 'Back up your data (Settings)'] },
    monthly: { title: 'Monthly money reset', key: function () { return 'm:' + E.ym(today); }, items: ['Look at last month on the Budget page', 'Adjust next month\'s plan amounts', 'Check subscriptions you no longer use', 'Update debt balances from statements', 'Review savings goals and target dates', 'Check yearly bills coming soon', 'Write one win from last month in your notes', 'Download a backup file'] }
  };
  VIEWS.routine = function () {
    var tab = ui.routineTab;
    var seg = '<div class="seg" role="group" aria-label="Routine">' + [['checkin', '2-minute'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['tasks', 'Tasks & brain dump']].map(function (t) { return '<button type="button" data-act="rt-tab" data-v="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div>';
    var h = head('Money Routine', kind(), seg);
    if (tab === 'tasks') {
      var tasks = state.routine.tasks, dump = state.routine.brainDump;
      return h + '<div class="grid"><div class="c6"><section class="card"><h2>Money tasks</h2><p class="small">Star up to three as your top tasks — they show on Today.</p><form class="fgrid" data-form="add-task" style="align-items:end;margin-bottom:12px"><label class="field"><span>New task</span><input type="text" name="text" required maxlength="140" placeholder="e.g. Call about the phone bill"></label><button class="btn">Add</button></form>' +
        (tasks.length ? '<ul class="list">' + tasks.map(taskRow).join('') + '</ul>' : empty('leaf', 'No tasks yet.')) + (tasks.some(function (t) { return t.done; }) ? '<div class="btn-row" style="margin-top:10px"><button class="btn small ghost" type="button" data-act="clear-done">Clear finished tasks</button></div>' : '') + '</section></div>' +
        '<div class="c6"><section class="card"><h2>Brain dump</h2><p class="small">Get money worries out of your head. Sort them later — or never.</p><form class="form" data-form="add-dump"><label class="field"><span class="sr-only">Thought</span><textarea name="text" required maxlength="600" placeholder="Whatever is on your mind…"></textarea></label><button class="btn secondary">Save thought</button></form>' +
        (dump.length ? '<ul class="list" style="margin-top:12px">' + dump.slice().reverse().map(function (d) { return '<li class="item"><div class="grow"><div class="t">' + esc(d.text) + '</div><div class="s">' + fdate(d.date) + '</div></div><span class="acts"><button class="btn small secondary" type="button" data-act="dump-task" data-id="' + esc(d.id) + '">Make task</button><button class="btn small ghost" type="button" data-act="dump-del" data-id="' + esc(d.id) + '" aria-label="Delete thought">' + ic('trash') + '</button></span></li>'; }).join('') + '</ul>' : '') + '</section></div></div>';
    }
    var c = CHECKS[tab], key = c.key(), done = state.routine.checks[key] || [];
    var n = done.length, total = c.items.length;
    return h + '<div class="grid"><div class="c7"><section class="card"><div class="card-head"><h2>' + c.title + '</h2><span class="pill">' + n + ' of ' + total + ' done</span></div>' + bar(n, total) +
      '<div style="margin-top:12px">' + c.items.map(function (it, i) { return '<label class="check"><input type="checkbox" data-change="rt-check" data-key="' + esc(key) + '" data-i="' + i + '"' + (done.indexOf(i) >= 0 ? ' checked' : '') + '><span>' + esc(it) + '</span></label>'; }).join('') + '</div>' +
      (n === total ? '<p class="warnbox" style="border-left-color:var(--champ)">All done. ' + kind() + '</p>' : '') + '</section></div>' +
      '<div class="c5"><section class="card soft"><h2>Gentle reminders</h2><p>There is no "behind" here. If it has been a while, start with the two-minute check-in — that is enough for today.</p><p class="small">Spending pause prompts are ' + (state.settings.pausePrompts ? 'on' : 'off') + '. When on, the app asks you to pause for a breath before adding a purchase of ' + money(E.cents(state.settings.pauseThreshold)) + ' or more. Change this in Settings.</p></section></div></div>';
  };

  VIEWS.settings = function () {
    var s = state.settings;
    var h = head('Settings & Backup', 'Make the planner yours, and keep your data safe.');
    var cats = '<div class="table-wrap"><table class="cats"><thead><tr><th>Category</th><th>Type</th><th class="num">Monthly plan</th><th>Envelope</th><th></th></tr></thead><tbody>' + state.categories.filter(function (c) { return !c.archived; }).map(function (c) {
      return '<tr><td><label class="sr-only" for="cn_' + c.id + '">Name</label><input id="cn_' + c.id + '" type="text" value="' + esc(c.name) + '" data-change="cat-name" data-id="' + esc(c.id) + '"></td><td><label class="sr-only" for="cg_' + c.id + '">Type</label><select id="cg_' + c.id + '" data-change="cat-group" data-id="' + esc(c.id) + '">' + opts([['fixed', 'Fixed'], ['variable', 'Everyday']], c.group) + '</select></td><td class="num"><label class="sr-only" for="cb_' + c.id + '">Plan</label><input id="cb_' + c.id + '" type="number" step="0.01" min="0" value="' + esc(c.budget || 0) + '" data-change="cat-budget" data-id="' + esc(c.id) + '"></td><td><label class="check" style="min-height:0;padding:0"><input type="checkbox" data-change="cat-env" data-id="' + esc(c.id) + '"' + (c.envelope ? ' checked' : '') + '><span class="sr-only">Envelope</span></label></td><td class="num"><button class="btn small ghost" type="button" data-act="del-cat" data-id="' + esc(c.id) + '" aria-label="Remove ' + esc(c.name) + '">' + ic('trash') + '</button></td></tr>';
    }).join('') + '</tbody></table></div><form class="fgrid" data-form="add-cat" style="margin-top:12px;align-items:end"><label class="field"><span>New category</span><input type="text" name="name" required maxlength="40"></label><label class="field"><span>Type</span><select name="group">' + opts([['variable', 'Everyday'], ['fixed', 'Fixed']], 'variable') + '</select></label><button class="btn secondary">Add category</button></form>';
    var general = '<form class="form" data-form="settings-general"><div class="fgrid"><label class="field"><span>Your name</span><input type="text" name="name" value="' + esc(s.name) + '"></label><label class="field"><span>Currency</span><select name="currency">' + opts(CURRENCIES, s.currency) + '</select><small>Changes the symbol only. No exchange rates.</small></label><label class="field"><span>Date style</span><select name="dateFormat">' + opts([['MDY', 'Mar 15, 2027'], ['DMY', '15 Mar 2027'], ['YMD', '2027-03-15']], s.dateFormat) + '</select></label><label class="field"><span>Week starts on</span><select name="weekStart">' + opts([['0', 'Sunday'], ['1', 'Monday']], s.weekStartsMonday ? '1' : '0') + '</select></label><label class="field"><span>Safe-to-Spend period</span><select name="periodMode">' + opts([['payday', 'Until next payday'], ['month', 'Until end of month']], s.periodMode) + '</select></label><label class="field"><span>Safety buffer</span><input type="number" step="0.01" min="0" name="buffer" value="' + esc(s.buffer || 0) + '"></label></div><button class="btn">Save settings</button></form>';
    var look = '<div class="form"><label class="field"><span>Theme</span><select data-change="theme">' + opts([['light', 'Light'], ['dark', 'Dark'], ['auto', 'Match my device']], s.theme) + '</select></label>' +
      '<label class="check"><input type="checkbox" data-change="pref" data-k="largeText"' + (s.largeText ? ' checked' : '') + '><span>Larger text</span></label>' +
      '<label class="check"><input type="checkbox" data-change="pref" data-k="reduceMotion"' + (s.reduceMotion ? ' checked' : '') + '><span>Reduce motion</span></label>' +
      '<label class="check"><input type="checkbox" data-change="pref" data-k="simpleDash"' + (s.simpleDash ? ' checked' : '') + '><span>Simple Today screen (only Safe to Spend and bills)</span></label>' +
      '<label class="check"><input type="checkbox" data-change="pref" data-k="pausePrompts"' + (s.pausePrompts ? ' checked' : '') + '><span>Spending pause prompts</span></label>' +
      '<label class="field"><span>Ask me to pause for purchases of at least</span><input type="number" step="1" min="1" value="' + esc(s.pauseThreshold) + '" data-change="pause-th"></label></div>';
    var data = '<div id="storage-info" class="note">Checking storage…</div><div class="btn-row" style="margin-top:12px"><button class="btn" type="button" data-act="backup">' + ic('down') + ' Download backup (.json)</button><button class="btn secondary" type="button" data-act="restore">' + ic('up') + ' Restore from backup</button><button class="btn secondary" type="button" data-act="export-csv">' + ic('down') + ' Export transactions (CSV)</button></div>' +
      '<p class="small" style="margin-top:10px">Last backup: <b>' + (s.lastBackup ? fdate(s.lastBackup.slice(0, 10)) : 'never') + '</b>. Keep backup files somewhere safe, like your cloud drive or email to yourself. To move to another device, download a backup here and restore it there.</p>' +
      '<div class="hr"></div><div class="btn-row">' + (s.sampleLoaded ? '<button class="btn secondary" type="button" data-act="strip-sample">Remove sample data</button>' : '<button class="btn secondary" type="button" data-act="load-sample">Load sample data</button>') + '<button class="btn danger" type="button" data-act="erase">' + ic('trash') + ' Erase everything</button></div>';
    var app = '<p>Version <b>' + esc(APP_VERSION) + '</b>' + (demo ? ' (demo)' : '') + '. ' + (swState === 'ready' ? 'This app is saved on this device and works offline.' : swState === 'unsupported' ? 'Offline install is only available when the app is opened from its https link.' : 'Getting ready for offline use…') + '</p><div class="btn-row">' + (swReg ? '<button class="btn small secondary" type="button" data-act="check-update">Check for updates</button>' : '') + (installEvt ? '<button class="btn small" type="button" data-act="install">' + ic('down') + ' Install app</button>' : '') + '<a class="btn small ghost" href="#/help">Install help</a></div>';
    var priv = '<p class="small">Your entries are stored only in this browser on this device. The app has no account, no analytics, no tracking and never sends your financial information anywhere. Clearing this browser\'s site data, or uninstalling the app, can delete your records — so please download backups.</p>';
    setTimeout(fillStorageInfo, 0);
    return h + '<div class="grid"><div class="c7"><section class="card"><h2>General</h2>' + general + '</section><div style="height:18px"></div><section class="card"><h2>Categories</h2><p class="small">The monthly plan is used for every month unless you change a single month on the Budget page. Envelope = shows on the Envelopes page.</p>' + cats + '</section></div>' +
      '<div class="c5"><section class="card"><h2>Your data & backup</h2>' + data + '</section><div style="height:18px"></div><section class="card"><h2>Look & feel</h2>' + look + '</section><div style="height:18px"></div><section class="card"><h2>App</h2>' + app + '</section><div style="height:18px"></div><section class="card soft"><h2>Privacy</h2>' + priv + '</section></div></div>';
  };
  function fillStorageInfo() {
    var el = $('#storage-info'); if (!el) return;
    Promise.all([S.estimate(), S.persisted()]).then(function (r) {
      var est = r[0], per = r[1], el2 = $('#storage-info'); if (!el2) return;
      var where = demo ? 'Demo mode — nothing is saved.' : S.mode() === 'indexeddb' ? 'Saved on this device (IndexedDB).' : S.mode() === 'localstorage' ? 'Saved on this device (basic browser storage).' : 'Not saving — this browser blocks storage.';
      el2.innerHTML = '<b>' + where + '</b><br>' + (per === true ? 'Protected storage: on (the browser should not clear it automatically).' : per === false ? 'Protected storage: not granted by this browser. Backups are extra important.' : 'Protected storage: unknown in this browser.') + (est && est.usage !== undefined ? '<br>Space used by the app: ' + (est.usage / 1024 / 1024).toFixed(1) + ' MB' : '') + '<br>' + state.transactions.length + ' entries · ' + state.bills.length + ' bills · ' + state.funds.length + ' funds · ' + state.debts.length + ' debts';
    });
  }

  VIEWS.help = function () {
    var h = head('Help & Install', 'Install the planner, use it offline, and keep your data safe.');
    var dev = [
      ['Windows or Mac — Chrome or Edge', 'Open your app link. Click the install icon at the right end of the address bar (a screen with a down arrow), or open the browser menu and choose "Install Veleeza Budget". It then opens like a normal app.'],
      ['Mac — Safari (macOS Sonoma or newer)', 'Open your app link in Safari. Choose File → Add to Dock. Open it from the Dock.'],
      ['iPhone or iPad — Safari', 'Open your app link in Safari. Tap the Share button, then "Add to Home Screen", then "Add". Always open the planner from the new Home Screen icon, so your data stays in one place.'],
      ['Android — Chrome', 'Open your app link in Chrome. Tap "Install app" when it appears, or open the ⋮ menu and choose "Install app" / "Add to Home screen".']
    ].map(function (d) { return '<details class="card soft"><summary>' + d[0] + '</summary><p style="margin-top:10px">' + d[1] + '</p></details>'; }).join('<div style="height:10px"></div>');
    var gl = [['Safe to Spend', 'Your balance minus money already promised (bills, minimums, planned savings, buffer) until your next payday or month end. An estimate.'], ['APR', 'Annual Percentage Rate — the yearly interest rate on a debt.'], ['Sinking fund', 'Money set aside a little at a time for a cost you know is coming.'], ['Envelope', 'A spending limit for one category each month, like cash in an envelope.'], ['Rollover', 'Carrying leftover (or overspent) envelope money into next month.'], ['Biweekly', 'Every two weeks — 26 paydays a year, so two months a year have three.'], ['Semimonthly', 'Twice a month on set dates — 24 paydays a year.'], ['Avalanche / Snowball', 'Two ways to order debt payoff: highest interest first, or smallest balance first.']];
    return h + '<div class="grid"><div class="c7"><section class="card"><h2>Install on your device</h2>' + dev + '</section><div style="height:18px"></div><section class="card"><h2>Using it offline</h2><p>After the app has opened once from its link and shows <b>Offline ready</b>, it works without internet: adding entries, every calculation, backups and restores.</p><p>Your data lives only on the device and browser where you entered it. A phone and a laptop each keep their own copy — use backup and restore to move data between them. There is no automatic sync.</p></section><div style="height:18px"></div><section class="card"><h2>Keep your data safe</h2><ul><li>Download a backup at least once a month (Settings → Download backup).</li><li>Clearing browser history/site data, "offloading" or deleting the app, or a browser reset can erase your records.</li><li>On iPhone and iPad, always use the Home Screen icon.</li><li>Keyboard: press <span class="kbd">N</span> anywhere to add an expense, <span class="kbd">Esc</span> closes a window.</li></ul></section></div>' +
      '<div class="c5"><section class="card"><h2>Words, made simple</h2>' + gl.map(function (g) { return '<p><b>' + g[0] + ':</b> ' + g[1] + '</p>'; }).join('') + '</section><div style="height:18px"></div><section class="card soft"><h2>Good to know</h2><p class="small">This planner is a personal organizing tool. It is not financial, tax, legal or medical advice, and it does not treat ADHD. All numbers are estimates based on what you enter.</p></section></div></div>';
  };

  /* ---------- forms ---------- */
  function openAddTx(pre) {
    pre = pre || {};
    var t = pre.id ? E.byId(state.transactions, pre.id) : null, v = t || { type: pre.type || 'expense', date: today, amount: '', categoryId: pre.cat || '', payee: '', method: '', notes: '', recurring: false };
    var types = [['expense', 'Expense'], ['income', 'Income'], ['refund', 'Refund']];
    if (t && ['transfer', 'fund_withdraw', 'debtpay'].indexOf(t.type) >= 0) types.push([t.type, txTypeLabel(t.type)]);
    var fundsOpt = '<option value="">My account (normal)</option>' + state.funds.map(function (f) { return '<option value="' + esc(f.id) + '"' + (v.fundId === f.id ? ' selected' : '') + '>Savings fund: ' + esc(f.name) + '</option>'; }).join('');
    modal(t ? 'Edit entry' : 'Add an entry', '<form class="form" novalidate>' +
      '<div class="seg" role="group" aria-label="Type">' + types.map(function (x) { return '<button type="button" data-tt="' + x[0] + '" aria-pressed="' + (v.type === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div><input type="hidden" name="type" value="' + esc(v.type) + '">' +
      '<div class="fgrid"><label class="field"><span>Amount</span><input type="number" name="amount" step="0.01" min="0.01" inputmode="decimal" required value="' + esc(v.amount) + '" autofocus></label><label class="field"><span>Date</span><input type="date" name="date" required value="' + esc(v.date) + '"></label></div>' +
      '<label class="field cat-field"><span>Category</span><select name="categoryId">' + catOptions(v.categoryId, true) + '</select></label>' +
      '<label class="field"><span>Where / who (optional)</span><input type="text" name="payee" maxlength="80" value="' + esc(v.payee) + '"></label>' +
      '<details><summary>More options</summary><div class="form" style="margin-top:10px"><label class="field"><span>Payment method</span><input type="text" name="method" maxlength="40" list="methods" value="' + esc(v.method) + '"><datalist id="methods"><option value="Debit card"><option value="Credit card"><option value="Cash"><option value="Bank transfer"><option value="Direct deposit"></datalist></label>' +
      (v.type === 'expense' && state.funds.length ? '<label class="field"><span>Paid from</span><select name="fundId">' + fundsOpt + '</select></label>' : '') +
      '<label class="field"><span>Notes</span><input type="text" name="notes" maxlength="200" value="' + esc(v.notes) + '"></label><label class="check"><input type="checkbox" name="recurring"' + (v.recurring ? ' checked' : '') + '><span>This repeats (for your records)</span></label></div></details>' +
      '<p class="small err" role="alert" style="min-height:1.2em"></p><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">' + (t ? 'Save changes' : 'Add') + '</button></div></form>', {
        onOpen: function (ov) {
          $$('[data-tt]', ov).forEach(function (b) { b.onclick = function () { $$('[data-tt]', ov).forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); ov.querySelector('[name=type]').value = b.dataset.tt; ov.querySelector('.cat-field').hidden = b.dataset.tt === 'income'; }; });
          ov.querySelector('.cat-field').hidden = v.type === 'income' || v.type === 'transfer' || v.type === 'fund_withdraw' || v.type === 'debtpay';
        },
        onSubmit: function (fd, form) {
          var amt = num(fd.get('amount')), date = fd.get('date'), err = form.querySelector('.err');
          if (!(amt > 0)) { err.textContent = 'Please enter an amount above zero.'; form.amount.focus(); return false; }
          if (!E.isISODate(date)) { err.textContent = 'Please choose a date.'; return false; }
          var rec = { date: date, type: fd.get('type'), amount: E.round2(amt), categoryId: fd.get('type') === 'income' ? null : (fd.get('categoryId') || null), payee: String(fd.get('payee') || '').trim(), method: String(fd.get('method') || '').trim(), notes: String(fd.get('notes') || '').trim(), recurring: !!fd.get('recurring') };
          if (fd.get('fundId') !== null) rec.fundId = fd.get('fundId') || null;
          var save = function () {
            if (t) { Object.assign(t, rec); commit('Entry updated.'); }
            else {
              rec.id = uid(); rec.createdAt = new Date().toISOString(); state.transactions.push(rec);
              commit('Added.', { undo: function () { state.transactions = state.transactions.filter(function (x) { return x.id !== rec.id; }); commit('Removed.'); } });
              if (rec.type === 'expense' && rec.categoryId) { var c = cat(rec.categoryId); if (c && c.envelope) { var e = E.envelopeStatus(state, c, E.ym(rec.date)); if (e.over) toast(c.name + ' is now ' + money(e.spentCents - e.availableCents) + ' over. That is okay — you can adjust it on the Envelopes page.'); } }
            }
          };
          if (!t && rec.type === 'expense' && !rec.fundId && state.settings.pausePrompts && amt >= Number(state.settings.pauseThreshold || 0) && E.isISODate(date) && date <= today) {
            var after = E.safeToSpend(state, today).safeCents - E.cents(amt);
            setTimeout(function () {
              modal('Quick pause', '<p>This is <b>' + money(E.cents(amt)) + '</b>.' + (E.currentBalance(state, today).known ? ' After it, your Safe-to-Spend would be about <b>' + money(after) + '</b>.' : '') + '</p><p>Take one breath. If it still feels right, go ahead — it is your call.</p><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Not now</button><button type="button" class="btn" id="pauseok">Yes, add it</button></div>', { onOpen: function (ov) { ov.querySelector('#pauseok').onclick = function () { closeModal(); save(); }; } });
            }, 0);
            return;
          }
          save();
        }
      });
  }
  /* A balance dated today means "right now": remember the moment so later same-day entries are counted. */
  function mkBalance(a, asOf) { var b = { amount: E.round2(a), asOf: asOf }; if (asOf === E.todayISO()) b.setAt = new Date().toISOString(); return b; }
  function editBalance() {
    var b = state.settings.balance || { amount: '', asOf: today };
    modal('Update your balance', '<form class="form"><p>Type what your main spending account shows. Choose the date it is correct for.</p><div class="fgrid"><label class="field"><span>Balance</span><input type="number" step="0.01" inputmode="decimal" name="amount" required value="' + esc(b.asOf === today || !b.asOf ? b.amount : '') + '" autofocus></label><label class="field"><span>As of</span><input type="date" name="asOf" required value="' + today + '"></label></div><p class="note">If the date is today, entries you add from now on are counted. For an earlier date, entries dated after it are counted.</p><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">Save balance</button></div></form>', {
      onSubmit: function (fd) { var a = num(fd.get('amount')); if (!isFinite(a) || !E.isISODate(fd.get('asOf'))) { toast('Please enter a number and a date.'); return false; } state.settings.balance = mkBalance(a, fd.get('asOf')); if (!state.settings.trackingStart) state.settings.trackingStart = fd.get('asOf'); commit('Balance updated.'); }
    });
  }
  function incomeForm(i) {
    i = i || { name: '', amount: '', frequency: 'biweekly', anchor: today, day1: 1, day2: 15, primary: !state.income.some(function (x) { return x.primary; }) };
    modal(i.id ? 'Edit income' : 'Add income', '<form class="form"><label class="field"><span>Name</span><input type="text" name="name" required maxlength="60" value="' + esc(i.name) + '" placeholder="e.g. Paycheck" autofocus></label><div class="fgrid"><label class="field"><span>How often</span><select name="frequency">' + opts(FREQ_INCOME, i.frequency) + '</select></label><label class="field"><span>Usual amount (after tax)</span><input type="number" step="0.01" min="0" inputmode="decimal" name="amount" value="' + esc(i.amount) + '"></label></div>' +
      '<label class="field anchor"><span>A recent or upcoming payday</span><input type="date" name="anchor" value="' + esc(i.anchor) + '"></label><div class="fgrid semi"><label class="field"><span>First payday of month</span><input type="number" min="1" max="31" name="day1" value="' + esc(i.day1 || 1) + '"></label><label class="field"><span>Second payday of month</span><input type="number" min="1" max="31" name="day2" value="' + esc(i.day2 || 15) + '"></label></div>' +
      '<label class="check"><input type="checkbox" name="primary"' + (i.primary ? ' checked' : '') + '><span>This is my main paycheck (used for pay periods and Safe to Spend)</span></label><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">Save</button></div></form>', {
        onOpen: function (ov) { var f = ov.querySelector('[name=frequency]'), upd = function () { ov.querySelector('.semi').hidden = f.value !== 'semimonthly'; ov.querySelector('.anchor').hidden = f.value === 'irregular'; }; f.onchange = upd; upd(); },
        onSubmit: function (fd) {
          var rec = { name: String(fd.get('name')).trim() || 'Income', amount: E.round2(num(fd.get('amount')) || 0), frequency: fd.get('frequency'), anchor: E.isISODate(fd.get('anchor')) ? fd.get('anchor') : today, day1: Math.min(31, Math.max(1, +fd.get('day1') || 1)), day2: Math.min(31, Math.max(1, +fd.get('day2') || 15)), primary: !!fd.get('primary') };
          if (rec.frequency === 'semimonthly' && rec.day1 === rec.day2) { toast('Please choose two different days.'); return false; }
          if (rec.primary) state.income.forEach(function (x) { x.primary = false; });
          if (i.id) Object.assign(E.byId(state.income, i.id), rec); else { rec.id = uid(); state.income.push(rec); }
          commit('Income saved.');
        }
      });
  }
  function billForm(b) {
    b = b || { name: '', amount: '', frequency: 'monthly', anchor: today, categoryId: '', autopay: false, notes: '' };
    modal(b.id ? 'Edit bill' : 'Add a bill', '<form class="form"><label class="field"><span>Bill name</span><input type="text" name="name" required maxlength="60" value="' + esc(b.name) + '" autofocus></label><div class="fgrid"><label class="field"><span>Amount</span><input type="number" step="0.01" min="0" inputmode="decimal" name="amount" required value="' + esc(b.amount) + '"></label><label class="field"><span>How often</span><select name="frequency">' + opts(FREQ_BILL, b.frequency) + '</select></label></div>' +
      '<label class="field"><span>' + (b.id ? 'First due date' : 'Next due date') + '</span><input type="date" name="anchor" required value="' + esc(b.anchor) + '"><small>Repeats from this date. For monthly bills on the 29th–31st, short months use their last day.</small></label><label class="field"><span>Category</span><select name="categoryId">' + catOptions(b.categoryId, true) + '</select></label>' +
      '<label class="check"><input type="checkbox" name="autopay"' + (b.autopay ? ' checked' : '') + '><span>Paid automatically (autopay) — still mark it paid so your balance stays right</span></label><label class="field"><span>Notes</span><input type="text" name="notes" maxlength="200" value="' + esc(b.notes || '') + '"></label><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">Save bill</button></div></form>', {
        onSubmit: function (fd) {
          var a = num(fd.get('amount')); if (!(a >= 0) || !E.isISODate(fd.get('anchor'))) { toast('Please check the amount and date.'); return false; }
          var rec = { name: String(fd.get('name')).trim(), amount: E.round2(a), frequency: fd.get('frequency'), anchor: fd.get('anchor'), categoryId: fd.get('categoryId') || null, autopay: !!fd.get('autopay'), notes: String(fd.get('notes') || '').trim() };
          if (b.id) Object.assign(E.byId(state.bills, b.id), rec); else { rec.id = uid(); state.bills.push(rec); }
          commit('Bill saved.');
        }
      });
  }
  function payBill(billId, due) {
    var b = E.byId(state.bills, billId); if (!b) return;
    modal('Mark "' + b.name + '" paid', '<form class="form"><div class="fgrid"><label class="field"><span>Amount paid</span><input type="number" step="0.01" min="0" inputmode="decimal" name="amount" value="' + esc(b.amount) + '" required autofocus></label><label class="field"><span>Paid on</span><input type="date" name="paidOn" value="' + (due < today ? today : today) + '" required></label></div><p class="note">Due ' + fdate(due) + '. This adds an expense entry so your balance and budget stay correct.</p><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">' + ic('check') + ' Mark paid</button></div></form>', {
      onSubmit: function (fd) {
        var a = num(fd.get('amount')), d = fd.get('paidOn'); if (!(a >= 0) || !E.isISODate(d)) { toast('Please check the amount and date.'); return false; }
        var tx = null;
        if (a > 0) { tx = { id: uid(), createdAt: new Date().toISOString(), date: d, type: 'expense', amount: E.round2(a), categoryId: b.categoryId || null, payee: b.name, method: b.autopay ? 'Autopay' : '', notes: 'Bill due ' + due, recurring: true, billId: b.id }; state.transactions.push(tx); }
        state.billPayments.push({ billId: b.id, due: due, paidOn: d, amount: E.round2(a), txId: tx ? tx.id : null });
        commit(b.name + ' marked paid.');
      }
    });
  }
  function unpayBill(billId, due) {
    var p = E.billPaidRecord(state, billId, due); if (!p) return;
    confirmBox('Undo payment?', 'This marks the bill unpaid again and removes the expense entry that was added for it.', 'Undo payment', function () {
      state.billPayments = state.billPayments.filter(function (x) { return x !== p; });
      if (p.txId) state.transactions = state.transactions.filter(function (t) { return t.id !== p.txId; });
      commit('Payment undone.');
    });
  }
  function debtForm(d) {
    d = d || { name: '', balance: '', apr: '', minPayment: '', dueDay: '', balanceDate: today };
    modal(d.id ? 'Edit debt' : 'Add a debt', '<form class="form"><label class="field"><span>Name</span><input type="text" name="name" required maxlength="60" value="' + esc(d.name) + '" autofocus></label><div class="fgrid"><label class="field"><span>Balance owed</span><input type="number" step="0.01" min="0" inputmode="decimal" name="balance" required value="' + esc(d.balance) + '"></label><label class="field"><span>Balance date</span><input type="date" name="balanceDate" required value="' + esc(d.balanceDate || today) + '"></label></div>' +
      '<div class="fgrid"><label class="field"><span>APR % (yearly interest)</span><input type="number" step="0.01" min="0" max="100" inputmode="decimal" name="apr" value="' + esc(d.apr) + '"><small>Leave empty if you do not know — it will be treated as 0%.</small></label><label class="field"><span>Minimum payment (monthly)</span><input type="number" step="0.01" min="0" inputmode="decimal" name="minPayment" required value="' + esc(d.minPayment) + '"></label><label class="field"><span>Due day of month</span><input type="number" min="1" max="31" name="dueDay" value="' + esc(d.dueDay) + '"></label></div>' +
      '<p class="note">Tip: when you get a new statement, edit the debt and update the balance and date. Payments you record after that date are taken off automatically.</p><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">Save debt</button></div></form>', {
        onSubmit: function (fd) {
          var bal = num(fd.get('balance')), mp = num(fd.get('minPayment')), aprRaw = String(fd.get('apr')).trim();
          if (!(bal >= 0) || !(mp >= 0) || !E.isISODate(fd.get('balanceDate'))) { toast('Please check the numbers and date.'); return false; }
          var rec = { name: String(fd.get('name')).trim(), balance: E.round2(bal), apr: aprRaw === '' ? '' : Math.max(0, num(aprRaw) || 0), minPayment: E.round2(mp), dueDay: fd.get('dueDay') ? Math.min(31, Math.max(1, +fd.get('dueDay'))) : '', balanceDate: fd.get('balanceDate') };
          if (!d.id || E.round2(num(d.balance)) !== rec.balance || d.balanceDate !== rec.balanceDate) rec.setAt = new Date().toISOString();
          if (d.id) Object.assign(E.byId(state.debts, d.id), rec); else { rec.id = uid(); state.debts.push(rec); }
          commit('Debt saved.');
        }
      });
  }
  function fundForm(f, kindDefault, nameDefault) {
    f = f || { name: nameDefault || '', kind: kindDefault || 'goal', target: '', startSaved: 0, targetDate: '', monthly: '' };
    modal(f.id ? 'Edit ' + f.name : 'Add a ' + (f.kind === 'sinking' ? 'sinking fund' : 'savings goal'), '<form class="form"><label class="field"><span>Name</span><input type="text" name="name" required maxlength="60" value="' + esc(f.name) + '" autofocus></label><div class="fgrid"><label class="field"><span>Type</span><select name="kind">' + opts([['goal', 'Savings goal'], ['sinking', 'Sinking fund']], f.kind) + '</select></label><label class="field"><span>Target amount</span><input type="number" step="0.01" min="0" inputmode="decimal" name="target" required value="' + esc(f.target) + '"></label></div>' +
      '<div class="fgrid"><label class="field"><span>Already saved</span><input type="number" step="0.01" min="0" inputmode="decimal" name="startSaved" value="' + esc(f.startSaved) + '"></label><label class="field"><span>Planned per month</span><input type="number" step="0.01" min="0" inputmode="decimal" name="monthly" value="' + esc(f.monthly) + '"><small>Kept aside in Safe to Spend until you move it.</small></label><label class="field"><span>Target date (optional)</span><input type="date" name="targetDate" value="' + esc(f.targetDate) + '"></label></div>' +
      '<div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">Save</button></div></form>', {
        onSubmit: function (fd) {
          var rec = { name: String(fd.get('name')).trim(), kind: fd.get('kind'), target: E.round2(num(fd.get('target')) || 0), startSaved: E.round2(num(fd.get('startSaved')) || 0), monthly: E.round2(num(fd.get('monthly')) || 0), targetDate: E.isISODate(fd.get('targetDate')) ? fd.get('targetDate') : '' };
          if (f.id) Object.assign(E.byId(state.funds, f.id), rec); else { rec.id = uid(); state.funds.push(rec); }
          ui.savingsTab = rec.kind; commit('Saved.');
        }
      });
  }
  function fundMove(id, out) {
    var f = E.byId(state.funds, id); if (!f) return;
    var st = E.fundStatus(state, f, today);
    modal((out ? 'Use money from ' : 'Add money to ') + f.name, '<form class="form"><div class="fgrid"><label class="field"><span>Amount</span><input type="number" step="0.01" min="0.01" inputmode="decimal" name="amount" required autofocus value="' + (out ? '' : (st.plannedCents > st.thisMonthCents ? (st.plannedCents - st.thisMonthCents) / 100 : '')) + '"></label><label class="field"><span>Date</span><input type="date" name="date" required value="' + today + '"></label></div>' +
      (out ? '<label class="field"><span>What happened?</span><select name="how"><option value="spent">I spent it (e.g. paid the repair)</option><option value="back">I moved it back to my account</option></select></label><label class="field"><span>Category (if spent)</span><select name="categoryId">' + catOptions('', true) + '</select></label><p class="small">In this fund: ' + money(st.savedCents) + '</p>' : '<p class="note">This moves money out of your spending account into this fund.</p>') +
      '<div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">Save</button></div></form>', {
        onSubmit: function (fd) {
          var a = num(fd.get('amount')); if (!(a > 0) || !E.isISODate(fd.get('date'))) { toast('Please enter an amount and date.'); return false; }
          var t = { id: uid(), createdAt: new Date().toISOString(), date: fd.get('date'), amount: E.round2(a), fundId: f.id, payee: f.name, method: 'Transfer', notes: '', recurring: false };
          if (!out) t.type = 'transfer'; else if (fd.get('how') === 'back') t.type = 'fund_withdraw'; else { t.type = 'expense'; t.categoryId = fd.get('categoryId') || null; t.method = 'Savings fund'; }
          if (out && E.cents(a) > st.savedCents) toast('That is more than the fund holds — it will show a negative fund balance.');
          state.transactions.push(t); commit(out ? 'Recorded.' : 'Moved to ' + f.name + '.');
        }
      });
  }
  function payDebt(id) {
    var d = E.byId(state.debts, id); if (!d) return;
    modal('Record a payment — ' + d.name, '<form class="form"><div class="fgrid"><label class="field"><span>Amount</span><input type="number" step="0.01" min="0.01" inputmode="decimal" name="amount" required autofocus value="' + esc(d.minPayment) + '"></label><label class="field"><span>Date</span><input type="date" name="date" required value="' + today + '"></label></div><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">Save payment</button></div></form>', {
      onSubmit: function (fd) { var a = num(fd.get('amount')); if (!(a > 0) || !E.isISODate(fd.get('date'))) { toast('Please enter an amount and date.'); return false; } state.transactions.push({ id: uid(), createdAt: new Date().toISOString(), date: fd.get('date'), type: 'debtpay', amount: E.round2(a), debtId: d.id, payee: d.name, method: 'Bank transfer', notes: '', recurring: false }); commit('Payment recorded.'); }
    });
  }

  /* ---------- backup / restore / csv ---------- */
  function download(name, text, type) {
    var blob = new Blob([text], { type: type }), url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function backup() {
    var b = E.makeBackup(state, new Date().toISOString());
    download('veleeza-budget-backup-' + today + '.json', JSON.stringify(b, null, 1), 'application/json');
    if (!demo) { state.settings.lastBackup = new Date().toISOString(); commit('Backup downloaded. Keep the file somewhere safe.'); }
    else toast('Demo backup downloaded.');
  }
  function pickFile(accept, cb) {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; inp.style.display = 'none';
    inp.onchange = function () { var f = inp.files && inp.files[0]; inp.remove(); if (!f) return; if (f.size > 25 * 1024 * 1024) { toast('That file is too large.'); return; } var r = new FileReader(); r.onload = function () { cb(String(r.result), f.name); }; r.onerror = function () { toast('Could not read that file.'); }; r.readAsText(f); };
    document.body.appendChild(inp); inp.click();
  }
  function restore(fromOnboarding) {
    pickFile('.json,application/json', function (text) {
      var obj; try { obj = JSON.parse(text); } catch (e) { modal('This file can\'t be used', '<p>The file is not a valid backup (it could not be read as JSON). Nothing was changed.</p><div class="btn-row"><button class="btn" type="button" data-act="close">OK</button></div>'); return; }
      var v = E.validateBackup(obj);
      if (!v.ok) { modal('This backup can\'t be used', '<p>Nothing was changed. Reason:</p><ul>' + v.errors.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul><div class="btn-row"><button class="btn" type="button" data-act="close">OK</button></div>'); return; }
      var d = v.data, summary = (d.transactions || []).length + ' entries, ' + (d.bills || []).length + ' bills, ' + (d.funds || []).length + ' funds, ' + (d.debts || []).length + ' debts';
      var go = function () { d.settings.onboarded = true; state = d; setCurrency(state.settings.currency || 'USD'); commit('Backup restored (' + summary + ').', { now: true }); location.hash = '#/today'; };
      if (fromOnboarding || !state.transactions.length) go();
      else confirmBox('Replace your current data?', 'The backup has ' + esc(summary) + '. Restoring <b>replaces</b> everything currently in the app on this device. Tip: download a backup of the current data first.', 'Replace with backup', go, { danger: true });
    });
  }
  function importCsv() {
    pickFile('.csv,text/csv', function (text) {
      var r = E.importCSV(state, text, uid);
      var body = '<p><b>' + r.transactions.length + '</b> new entr' + (r.transactions.length === 1 ? 'y' : 'ies') + ' ready to add. ' + (r.skippedDuplicates ? r.skippedDuplicates + ' duplicate' + (r.skippedDuplicates > 1 ? 's were' : ' was') + ' skipped. ' : '') + (r.newCategories.length ? r.newCategories.length + ' new categor' + (r.newCategories.length > 1 ? 'ies' : 'y') + ' will be created.' : '') + '</p>' +
        (r.errors.length ? '<div class="warnbox"><b>' + r.errors.length + ' row' + (r.errors.length > 1 ? 's' : '') + ' could not be read:</b><ul>' + r.errors.slice(0, 8).map(function (e) { return '<li>Line ' + e.line + ': ' + esc(e.msg) + '</li>'; }).join('') + '</ul></div>' : '') +
        '<p class="small">Columns: date (YYYY-MM-DD), type (expense, income, refund…), amount, category, payee, method, notes.</p><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button>' + (r.transactions.length ? '<button type="button" class="btn" id="impok">Add ' + r.transactions.length + '</button>' : '') + '</div>';
      modal('Import transactions', body, { onOpen: function (ov) { var b = ov.querySelector('#impok'); if (b) b.onclick = function () { r.newCategories.forEach(function (c) { state.categories.push({ id: c.id, name: c.name, group: 'variable', budget: 0, envelope: false, rollover: false }); }); state.transactions = state.transactions.concat(r.transactions); closeModal(); commit('Imported ' + r.transactions.length + ' entries.', { now: true }); }; } });
    });
  }

  /* ---------- actions ---------- */
  var ACT = {
    close: closeModal,
    'add-tx': function (el) { openAddTx({ cat: el.dataset.cat }); },
    'edit-tx': function (el) { openAddTx({ id: el.dataset.id }); },
    'del-tx': function (el) {
      var t = E.byId(state.transactions, el.dataset.id); if (!t) return;
      var idx = state.transactions.indexOf(t), linked = state.billPayments.filter(function (p) { return p.txId === t.id; });
      state.transactions.splice(idx, 1); state.billPayments = state.billPayments.filter(function (p) { return p.txId !== t.id; });
      commit('Entry deleted' + (linked.length ? ' (bill marked unpaid again)' : '') + '.', { undo: function () { state.transactions.splice(idx, 0, t); state.billPayments = state.billPayments.concat(linked); commit('Restored.'); } });
    },
    'tx-more': function () { ui.txFilter.limit += 100; render(); },
    'edit-balance': editBalance,
    'toggle-simple': function () { state.settings.simpleDash = !state.settings.simpleDash; commit(); },
    period: function (el) { state.settings.periodMode = el.dataset.v; commit(); },
    'del-setaside': function (el) { state.settings.setAsides.splice(+el.dataset.i, 1); commit('Removed.'); },
    month: function (el) { var k = el.dataset.key === 'cal' ? 'calMonth' : 'month'; ui[k] = E.ym(E.addMonthsClamp(ui[k] + '-01', +el.dataset.dir, 1)); if (k === 'calMonth') ui.calDay = ui.calMonth === E.ym(today) ? today : ui.calMonth + '-01'; render(); },
    year: function (el) { ui.year += +el.dataset.dir; render(); },
    'cal-day': function (el) { ui.calDay = el.dataset.d; window.__scrollKeep = window.scrollY; render(); },
    'cal-today': function () { ui.calMonth = E.ym(today); ui.calDay = today; render(); },
    'add-income': function () { incomeForm(); }, 'edit-income': function (el) { incomeForm(JSON.parse(JSON.stringify(E.byId(state.income, el.dataset.id)))); },
    'del-income': function (el) { var i = E.byId(state.income, el.dataset.id); confirmBox('Delete "' + esc(i.name) + '"?', 'Income you already recorded stays in your transactions.', 'Delete', function () { state.income = state.income.filter(function (x) { return x !== i; }); if (!state.income.some(function (x) { return x.primary; }) && state.income[0]) state.income[0].primary = true; commit('Deleted.'); }); },
    'record-pay': function (el) { var i = E.byId(state.income, el.dataset.id); openAddTx({ type: 'income' }); var f = $('#overlay form'); if (f) { f.amount.value = i.amount || ''; f.payee.value = i.name; } },
    'add-bill': function () { billForm(); }, 'edit-bill': function (el) { billForm(JSON.parse(JSON.stringify(E.byId(state.bills, el.dataset.id)))); },
    'del-bill': function (el) { var b = E.byId(state.bills, el.dataset.id); confirmBox('Delete "' + esc(b.name) + '"?', 'Past payments stay in your transactions. Future reminders for this bill stop.', 'Delete bill', function () { state.bills = state.bills.filter(function (x) { return x !== b; }); state.billPayments = state.billPayments.filter(function (p) { return p.billId !== b.id; }); commit('Bill deleted.'); }); },
    'pay-bill': function (el) { payBill(el.dataset.id, el.dataset.due); }, 'unpay-bill': function (el) { unpayBill(el.dataset.id, el.dataset.due); },
    'add-debt': function () { debtForm(); }, 'edit-debt': function (el) { debtForm(JSON.parse(JSON.stringify(E.byId(state.debts, el.dataset.id)))); },
    'del-debt': function (el) { var d = E.byId(state.debts, el.dataset.id); confirmBox('Delete "' + esc(d.name) + '"?', 'Payments you recorded stay in your transactions.', 'Delete', function () { state.debts = state.debts.filter(function (x) { return x !== d; }); commit('Deleted.'); }); },
    'pay-debt': function (el) { payDebt(el.dataset.id); }, strategy: function (el) { state.debtSettings.strategy = el.dataset.v; commit(); },
    'sav-tab': function (el) { ui.savingsTab = el.dataset.v; render(); },
    'add-fund': function (el) { fundForm(null, el.dataset.kind, el.dataset.name); }, 'edit-fund': function (el) { fundForm(JSON.parse(JSON.stringify(E.byId(state.funds, el.dataset.id)))); },
    'del-fund': function (el) { var f = E.byId(state.funds, el.dataset.id); confirmBox('Delete "' + esc(f.name) + '"?', 'Its history stays in your transactions.', 'Delete', function () { state.funds = state.funds.filter(function (x) { return x !== f; }); commit('Deleted.'); }); },
    'fund-add': function (el) { fundMove(el.dataset.id, false); }, 'fund-out': function (el) { fundMove(el.dataset.id, true); },
    'fund-hist': function (el) { var f = E.byId(state.funds, el.dataset.id), tx = state.transactions.filter(function (t) { return t.fundId === f.id; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }); modal(f.name + ' — history', '<p class="small">Started with ' + money(E.cents(f.startSaved)) + '.</p>' + (tx.length ? '<ul class="list">' + tx.map(function (t) { return '<li class="item"><div class="grow"><div class="t">' + txTypeLabel(t.type) + '</div><div class="s">' + fdate(t.date) + (t.notes ? ' · ' + esc(t.notes) : '') + '</div></div><span class="amt">' + (t.type === 'transfer' ? money(E.cents(t.amount), { sign: true }) : money(-E.cents(t.amount))) + '</span></li>'; }).join('') + '</ul>' : '<p>No contributions yet.</p>') + '<div class="btn-row"><button class="btn" type="button" data-act="close">Close</button></div>'); },
    'make-env': function (el) { var c = cat(el.dataset.id); c.envelope = true; commit(c.name + ' is now an envelope.'); },
    'edit-env': function (el) { var c = cat(el.dataset.id); modal('Monthly amount for ' + c.name, '<form class="form"><label class="field"><span>Amount every month</span><input type="number" step="0.01" min="0" inputmode="decimal" name="v" value="' + esc(c.budget || 0) + '" autofocus></label><div class="btn-row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn">Save</button></div></form>', { onSubmit: function (fd) { c.budget = E.round2(num(fd.get('v')) || 0); commit('Saved.'); } }); },
    'rt-tab': function (el) { ui.routineTab = el.dataset.v; render(); },
    checkin: function () { ui.routineTab = 'checkin'; location.hash = '#/routine'; },
    'task-star': function (el) { var t = E.byId(state.routine.tasks, el.dataset.id); if (!t.top && state.routine.tasks.filter(function (x) { return x.top && !x.done; }).length >= 3) { toast('You already have 3 top tasks. Unstar one first — three is plenty.'); return; } t.top = !t.top; commit(); },
    'task-del': function (el) { state.routine.tasks = state.routine.tasks.filter(function (t) { return t.id !== el.dataset.id; }); commit('Task removed.'); },
    'clear-done': function () { state.routine.tasks = state.routine.tasks.filter(function (t) { return !t.done; }); commit('Cleared.'); },
    'dump-del': function (el) { state.routine.brainDump = state.routine.brainDump.filter(function (t) { return t.id !== el.dataset.id; }); commit('Removed.'); },
    'dump-task': function (el) { var d = E.byId(state.routine.brainDump, el.dataset.id); state.routine.tasks.push({ id: uid(), text: d.text.slice(0, 140), done: false, top: false }); state.routine.brainDump = state.routine.brainDump.filter(function (x) { return x !== d; }); commit('Moved to tasks.'); },
    'del-cat': function (el) { var c = cat(el.dataset.id), used = state.transactions.some(function (t) { return t.categoryId === c.id; }) || state.bills.some(function (b) { return b.categoryId === c.id; }); confirmBox('Remove "' + esc(c.name) + '"?', used ? 'It is used by some entries, so it will be hidden (not deleted) to keep your history correct.' : 'This category is not used anywhere.', 'Remove', function () { if (used) c.archived = true; else state.categories = state.categories.filter(function (x) { return x !== c; }); commit('Category removed.'); }); },
    backup: backup, restore: function () { if (demo) { toast('Restoring is turned off in the demo.'); return; } restore(false); },
    'export-csv': function () { download('veleeza-transactions-' + today + '.csv', '﻿' + E.toCSV(state), 'text/csv'); toast('CSV downloaded.'); },
    'import-csv': importCsv,
    'snooze-backup': function () { state.settings.backupSnooze = E.addDays(today, 7); commit(); },
    'load-sample': function () { confirmBox('Load sample data?', 'Sample entries are added next to your own and marked as samples, so you can remove them later in one tap.', 'Load sample', function () { var s = SAMPLE.build(E, today, uid); ['income', 'bills', 'debts', 'funds', 'transactions', 'billPayments'].forEach(function (k) { state[k] = state[k].concat(s[k]); }); state.routine.tasks = state.routine.tasks.concat(s.routine.tasks); state.settings.sampleLoaded = true; if (!state.settings.balance) { state.settings.balance = s.settings.balance; } commit('Sample data loaded.'); }); },
    'strip-sample': function () { confirmBox('Remove sample data?', 'All sample entries, bills, debts and funds are removed. Anything you added yourself stays.', 'Remove samples', function () { SAMPLE.strip(state); state.settings.trackingStart = today; commit('Sample data removed. Add your balance to begin.'); if (!state.settings.balance) setTimeout(editBalance, 300); }); },
    erase: function () { confirmBox('Erase everything?', 'This deletes all your data from this device and cannot be undone. Download a backup first if you might need it.', 'Erase everything', function () { S.clear().then(function () { state = E.emptyState(today); onb = { step: 0, data: {} }; location.hash = '#/today'; render(); toast('Everything was erased.'); }); }, { danger: true, typeWord: 'ERASE' }); },
    install: function () { if (!installEvt) return; installEvt.prompt(); installEvt.userChoice.finally(function () { installEvt = null; render(); }); },
    'check-update': function () { if (swReg) swReg.update().then(function () { toast(updateReady ? 'An update is ready.' : 'You have the latest version.'); }).catch(function () { toast('Could not check right now (are you offline?).'); }); },
    'apply-update': function () { flushSave().then(function () { if (swReg && swReg.waiting) swReg.waiting.postMessage({ type: 'SKIP_WAITING' }); else location.reload(); }); },
    'more-menu': function () { modal('All pages', '<nav class="nav">' + PAGES.map(function (p) { return '<a href="#/' + p[0] + '" data-act="close">' + ic(p[2]) + '<span>' + p[1] + '</span></a>'; }).join('') + '</nav><div class="btn-row"><button class="btn ghost" type="button" data-act="close">Close</button></div>'); },
    'onb-next': function () { onb.step++; render(); }, 'onb-back': function () { onb.step = Math.max(0, onb.step - 1); render(); },
    'onb-skip': function () { finishOnb(); }, 'onb-restore': function () { restore(true); },
    'onb-sample': function () { state = SAMPLE.build(E, today, uid); setCurrency('USD'); commit('Sample data loaded — explore freely.', { now: true }); }
  };
  function finishOnb() { state.settings.onboarded = true; commit('All set. Welcome!', { now: true }); location.hash = '#/today'; }
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]'); if (!el) return;
    var a = el.dataset.act; if (!ACT[a]) return;
    if (el.tagName === 'A' && a === 'close') { closeModal(); return; }
    e.preventDefault(); ACT[a](el, e);
  });
  document.addEventListener('submit', function (e) {
    var f = e.target.closest('[data-form]'); if (!f) return;
    e.preventDefault(); var fd = new FormData(f), k = f.dataset.form;
    FORMS[k] && FORMS[k](fd, f);
  });
  var FORMS = {
    onb1: function (fd) { onb.data.name = String(fd.get('name')).trim(); onb.data.currency = fd.get('currency'); onb.data.dateFormat = fd.get('dateFormat'); state.settings.name = onb.data.name; setCurrency(onb.data.currency); state.settings.dateFormat = onb.data.dateFormat; onb.step = 2; render(); },
    onb2: function (fd) { var a = num(fd.get('amount')); if (!isFinite(a) || !E.isISODate(fd.get('asOf'))) { toast('Please enter your balance and a date.'); return; } onb.data.amount = a; onb.data.asOf = fd.get('asOf'); state.settings.balance = mkBalance(a, fd.get('asOf')); state.settings.trackingStart = fd.get('asOf') < today ? fd.get('asOf') : today; onb.step = 3; render(); },
    onb3: function (fd) {
      var fr = fd.get('frequency'), a = num(fd.get('amount'));
      if (fr !== 'irregular' && !E.isISODate(fd.get('anchor'))) { toast('Please pick a payday date.'); return; }
      state.income = [{ id: uid(), name: 'Paycheck', amount: isFinite(a) ? E.round2(a) : 0, frequency: fr, anchor: E.isISODate(fd.get('anchor')) ? fd.get('anchor') : today, day1: +fd.get('day1') || 1, day2: +fd.get('day2') || 15, primary: true }];
      finishOnb();
    },
    'safe-settings': function (fd) { var a = num(fd.get('amount')); if (!isFinite(a) || !E.isISODate(fd.get('asOf'))) { toast('Please check the balance and date.'); return; } state.settings.balance = mkBalance(a, fd.get('asOf')); state.settings.buffer = Math.max(0, E.round2(num(fd.get('buffer')) || 0)); commit('Saved.'); },
    'add-setaside': function (fd) { var a = num(fd.get('amount')); if (!(a > 0)) return; state.settings.setAsides.push({ name: String(fd.get('name')).trim(), amount: E.round2(a) }); commit('Set-aside added.'); },
    'debt-extra': function (fd) { state.debtSettings.extra = Math.max(0, E.round2(num(fd.get('extra')) || 0)); commit('Plan updated.'); },
    'add-task': function (fd) { var t = String(fd.get('text')).trim(); if (!t) return; state.routine.tasks.push({ id: uid(), text: t, done: false, top: state.routine.tasks.filter(function (x) { return x.top && !x.done; }).length < 3 }); commit('Task added.'); },
    'add-dump': function (fd) { var t = String(fd.get('text')).trim(); if (!t) return; state.routine.brainDump.push({ id: uid(), text: t, date: today }); commit('Saved. One less thing to hold in your head.'); },
    'add-cat': function (fd) { var n = String(fd.get('name')).trim(); if (!n) return; state.categories.push({ id: 'cat_' + uid(), name: n, group: fd.get('group'), budget: 0, envelope: fd.get('group') === 'variable', rollover: false }); commit('Category added.'); },
    'settings-general': function (fd) { var s = state.settings; s.name = String(fd.get('name')).trim(); setCurrency(fd.get('currency')); s.dateFormat = fd.get('dateFormat'); s.weekStartsMonday = fd.get('weekStart') === '1'; s.periodMode = fd.get('periodMode'); s.buffer = Math.max(0, E.round2(num(fd.get('buffer')) || 0)); commit('Settings saved.'); }
  };
  document.addEventListener('change', onChange); document.addEventListener('input', onInput);
  var qTimer = null;
  function onInput(e) { var el = e.target; if (el.dataset && el.dataset.change === 'f-q') { clearTimeout(qTimer); qTimer = setTimeout(function () { ui.txFilter.q = el.value; ui.txFilter.limit = 100; render(); var s = $('[data-change="f-q"]'); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } }, 250); } }
  function onChange(e) {
    var el = e.target, k = el.dataset && el.dataset.change; if (!k) return;
    var id = el.dataset.id, c;
    switch (k) {
      case 'onb-freq': var semi = $('.semi'); if (semi) semi.hidden = el.value !== 'semimonthly'; onb.data.frequency = el.value; return;
      case 'plan': var v = num(el.value); state.budgets[ui.month] = state.budgets[ui.month] || {}; state.budgets[ui.month][id] = isFinite(v) ? Math.max(0, E.round2(v)) : 0; window.__scrollKeep = window.scrollY; commit(); return;
      case 'month-note': state.monthNotes[ui.month] = el.value; commit('Note saved.', { noRender: true }); return;
      case 'rollover': cat(id).rollover = el.checked; commit(); return;
      case 'task-done': var t = E.byId(state.routine.tasks, id); t.done = el.checked; commit(el.checked ? kind() : null); return;
      case 'rt-check': var arr = state.routine.checks[el.dataset.key] = state.routine.checks[el.dataset.key] || [], i = +el.dataset.i; if (el.checked && arr.indexOf(i) < 0) arr.push(i); if (!el.checked) state.routine.checks[el.dataset.key] = arr.filter(function (x) { return x !== i; }); window.__scrollKeep = window.scrollY; commit(); return;
      case 'f-type': ui.txFilter.type = el.value; render(); return; case 'f-cat': ui.txFilter.cat = el.value; render(); return;
      case 'f-month': ui.txFilter.month = el.value; render(); return; case 'f-sort': ui.txFilter.sort = el.value; render(); return;
      case 'cat-name': c = cat(id); c.name = el.value.trim() || c.name; commit('Saved.', { noRender: true }); return;
      case 'cat-group': cat(id).group = el.value; commit('Saved.', { noRender: true }); return;
      case 'cat-budget': cat(id).budget = Math.max(0, E.round2(num(el.value) || 0)); commit('Saved.', { noRender: true }); return;
      case 'cat-env': cat(id).envelope = el.checked; commit('Saved.', { noRender: true }); return;
      case 'theme': state.settings.theme = el.value; commit(); return;
      case 'pref': state.settings[el.dataset.k] = el.checked; window.__scrollKeep = window.scrollY; commit(); return;
      case 'pause-th': state.settings.pauseThreshold = Math.max(1, num(el.value) || 50); commit('Saved.', { noRender: true }); return;
    }
  }
  function applyPrefs() {
    var s = state && state.settings, r = document.documentElement;
    var theme = s ? s.theme : 'light';
    if (theme === 'auto') theme = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    r.setAttribute('data-theme', theme); r.setAttribute('data-large', s && s.largeText ? '1' : '0'); r.setAttribute('data-motion', s && s.reduceMotion ? 'reduce' : 'auto');
    var m = $('meta[name="theme-color"]'); if (m) m.setAttribute('content', theme === 'dark' ? '#42312D' : '#FAF6F0');
  }
  window.addEventListener('hashchange', function () { closeModal(); render(); var m = $('#main'); if (m) { window.scrollTo(0, 0); m.focus({ preventScroll: true }); } });
  window.addEventListener('online', render); window.addEventListener('offline', render);
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; render(); });
  window.addEventListener('appinstalled', function () { installEvt = null; toast('Installed. Open Veleeza from your apps or Home Screen.'); render(); });

  /* ---------- service worker ---------- */
  function setupSW() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol) || (location.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))) { swState = 'unsupported'; return; }
    swState = 'installing';
    navigator.serviceWorker.register('sw.js', { scope: './' }).then(function (reg) {
      swReg = reg;
      if (reg.waiting && navigator.serviceWorker.controller) { updateReady = true; render(); }
      reg.addEventListener('updatefound', function () {
        var nw = reg.installing; if (!nw) return;
        nw.addEventListener('statechange', function () { if (nw.state === 'installed') { if (navigator.serviceWorker.controller) { updateReady = true; render(); } } });
      });
      return navigator.serviceWorker.ready;
    }).then(function () { return checkCached(); }).catch(function () { swState = 'unsupported'; render(); });
    var reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (reloading) return; if (updateReady) { reloading = true; location.reload(); } else checkCached(); });
    navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.type === 'CACHED') checkCached(); });
  }
  function checkCached() {
    if (!window.caches) return;
    return caches.keys().then(function (keys) {
      var k = keys.filter(function (x) { return x.indexOf('veleeza-budget-') === 0; }).pop(); if (!k) return false;
      return caches.open(k).then(function (c) { return c.keys(); }).then(function (reqs) { return reqs.length >= 10; });
    }).then(function (ok) { var prev = swState; swState = ok && navigator.serviceWorker.controller ? 'ready' : 'installing'; if (prev !== swState) render(); if (swState !== 'ready') setTimeout(checkCached, 1500); });
  }

  /* ---------- start ---------- */
  function start() {
    applyPrefs();
    S.init({ demo: demo }).then(function () {
      if (demo) return null;
      return S.load().catch(function (e) { saveError = 'Your saved data could not be opened (' + e.message + ').'; return null; });
    }).then(function (d) {
      if (demo) { state = SAMPLE.build(E, today, uid); }
      else if (d) {
        var v = E.validateBackup(E.makeBackup(d, ''));
        if (v.ok) state = v.data;
        else return S.loadPrevious().then(function (p) { var v2 = p ? E.validateBackup(E.makeBackup(p, '')) : { ok: false }; if (v2.ok) { state = v2.data; toast('Your last change could not be read, so the previous save was loaded.'); } else { state = E.emptyState(today); saveError = 'Saved data looked damaged and could not be loaded. Restore a backup in Settings.'; } });
        if (v.ok && v.migrated) scheduleSave();
      } else state = E.emptyState(today);
    }).then(function () {
      setCurrency(state.settings.currency || 'USD');
      render(); setupSW();
      window.__veleeza = { ready: true, state: function () { return state; }, flush: flushSave, mode: function () { return S.mode(); }, sw: function () { return swState; } };
    });
  }
  start();
})();
