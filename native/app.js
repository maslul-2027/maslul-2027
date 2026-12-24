'use strict';
/* MASLUL 2027 — native mobile app shell (PR #10 design tokens) over ONE data/logic layer: window.appClient.api(method,args).
   No iframe, no second store, no legacy DOM. Every number on screen comes from appClient. */
(function () {
  var C = window.appClient, $ = function (s, r) { return (r || document).querySelector(s); };
  var S = { course: null, courses: [], org: null, who: null, route: 'home', filter: 'all', q: '', seg: 'tasks' };
  function h(tag, props, kids) {
    var e = document.createElement(tag); props = props || {};
    Object.keys(props).forEach(function (k) {
      var v = props[k]; if (v === null || v === undefined || v === false) return;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v);
    });
    [].concat(kids || []).forEach(function (c) { if (c === null || c === undefined || c === false) return; e.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return e;
  }
  // One line-icon family for the workspaces; text labels always remain visible.
  var V6_PATHS = {
    home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
    people:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
    entry:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M12 7v10M7 12h10',
    insight:'M4 20V12m8 8V4m8 16v-11',
    nav:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm4-14-2 6-6 2 2-6z',
    fitness:'M4 12h3l3-7 4 14 3-7h3',
    exams:'M6 3h9l4 4v14H6zM15 3v5h4M9 12h7M9 16h7',
    mk:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm0-5a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm0-5h.01',
    qual:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
    attendance:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 15l3 3 5-5',
    marches:'M4 19h16M4 16l5-9 4 5 2-4 5 8',
    forms:'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
    settings:'M4 7h16M4 12h16M4 17h16M8 5v4m7 1v4m-5 1v4',
    reports:'M5 3h14v18H5zM8 17v-4m4 4v-8m4 8v-6',
    search:'M15 15l6 6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
    arrow:'M19 12H5m6-6-6 6 6 6',
    plus:'M12 5v14M5 12h14',
    shield:'M12 2l8 4v6c0 4-3 8-8 10-5-2-8-6-8-10V6z',
    phone:'M7 3h10v18H7zM10 18h4'
  };
  function uiIcon(key) {
    var ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    svg.setAttribute('class','ui-icon'); svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true'); svg.setAttribute('focusable','false');
    path.setAttribute('d',V6_PATHS[key]||V6_PATHS.forms); svg.append(path); return svg;
  }
  function iconFor(route) {
    if (route==='soldiers') return 'people'; if (route==='entry') return 'entry';
    if (route==='insight/shoot') return 'mk'; if (route==='insight/fit') return 'fitness';
    if (route.indexOf('insight')===0) return 'insight';
    var key=route.replace(/^d\//,'').split('/')[0]; return V6_PATHS[key]?key:(key==='access'||key==='mgmt'?'settings':'forms');
  }
  var view = $('#view'), toastT;
  /* connectivity: a saved-state is only ever shown after a real server answer; while offline say so, plainly */
  (function () { function sync() { var b = document.getElementById('offBar'); if (navigator.onLine === false) { if (!b) { b = document.createElement('div'); b.id = 'offBar'; b.setAttribute('role', 'status'); b.style.cssText = 'position:sticky;top:0;z-index:30;background:#9d202b;color:#fff;padding:8px 14px;text-align:center;font-size:14px'; b.textContent = 'אין חיבור — שינויים לא יישמרו עד שהחיבור יחזור'; document.body.prepend(b); } } else if (b) b.remove(); } window.addEventListener('offline', sync); window.addEventListener('online', sync); })();
  function toast(msg, kind) { var o = $('.toast'); if (o) o.remove(); var t = h('div', { class: 'toast', role: kind === 'err' ? 'alert' : 'status', text: msg }); if (kind === 'err') t.style.background = '#9d202b'; document.body.append(t); clearTimeout(toastT); toastT = setTimeout(function () { t.remove(); }, 3200); }
  var GW = { pending: ['GET', '/admin/pending', 'pending'], users: ['GET', '/admin/users', 'users'], approve: ['POST', '/admin/approve'], reject: ['POST', '/admin/reject'], revoke: ['POST', '/admin/revoke'], 'set-scope': ['POST', '/admin/set-scope'], 'set-active': ['POST', '/admin/set-active'], reset: ['POST', '/admin/reset'], seed: ['POST', '/admin/seed-synthetic'] };
  function api(m, a, src) { if (m.indexOf('gw:') === 0) { var g = GW[m.slice(3)]; return C.gw(g[0], g[1], a).then(function (r) { if (r && r.ok && g[2]) return { ok: true, data: r[g[2]] || [] }; return r; }); }
    return C.api(m, a, src).catch(function () { return { ok: false, code: 'NETWORK', message: 'אין תקשורת. נסו שוב.' }; }); }
  function msgOf(r) { return (r && r.message) || 'הפעולה נכשלה.'; }
  function isAdmin() { return S.who && S.who.role === 'admin'; }
  function skeleton(n) { var w = h('div', { 'aria-busy': 'true', 'aria-label': 'טוען' }); for (var i = 0; i < (n || 3); i++) w.append(h('div', { class: 'skeleton' })); return w; }
  function sectionHead(title, aside, id) { return h('div', { class: 'section' }, [h('h2', { text: title, id: id }), aside ? h('span', { class: 'count', text: aside }) : null]); }
  function card(title, sub, right, onclick) { var d = h('div', {}, [h('h3', { text: title }), sub ? h('p', { text: sub }) : null]); var b = h(onclick ? 'button' : 'div', { class: 'card', type: onclick ? 'button' : null, onclick: onclick }, [d, right]); return b; }
  function status(text, warn) { return h('span', { class: 'status' + (warn ? ' warn' : ''), text: text }); }
  function emptyBox(t) { return h('div', { class: 'empty', text: t }); }
  function errBox(r, retry) { return h('div', {}, [h('div', { class: 'msg err', role: 'alert', text: msgOf(r) }), retry ? h('button', { class: 'secondary', type: 'button', onclick: retry, text: 'נסו שוב' }) : null]); }
  function go(route) { if (bulkLeave && bulkLeave.dirty()) { leaveAsk(function () { bulkLeave = null; go(route); }); return; } if (location.hash !== '#/' + route) location.hash = '#/' + route; else { forceTop = true; render(); } }
  function leaveAsk(cont) { dialog('שינויים שלא נשמרו', [h('p', { text: 'הוזנו נתונים שעדיין לא נשמרו. לעזוב את המסך בלי לשמור?' })], function () { cont(); return true; }, 'עזיבה בלי לשמור', true); }
  window.addEventListener('beforeunload', function (e) { if (bulkLeave && bulkLeave.dirty()) { e.preventDefault(); e.returnValue = ''; } });
  (function () { var n = document.querySelector('.notice'); if (n) n.setAttribute('role', 'note'); })();
  function setTab(name) { document.querySelectorAll('.tab').forEach(function (b) { if (b.dataset.go === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); }
  /* gentle scroll reveal for content BELOW the fold only (never hides what is already visible; fail-safe un-hides everything after 1.5 s; none under reduced motion) */
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, rvIO = null, rvT = null;
  function reveal() { if (REDUCED || !('IntersectionObserver' in window)) return; if (!rvIO) rvIO = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('rv-in'); rvIO.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
    [].slice.call(view.querySelectorAll('.card,.stat,.section,dl.kv')).forEach(function (el) { if (el.dataset.rv || el.getBoundingClientRect().top < innerHeight) return; el.dataset.rv = '1'; el.classList.add('rv-init'); rvIO.observe(el); });
    clearTimeout(rvT); rvT = setTimeout(function () { [].slice.call(view.querySelectorAll('.rv-init')).forEach(function (el) { el.classList.add('rv-in'); }); }, 1500); }
  /* Navigation feel: per-route scroll memory (back / tab return restore, a new screen starts at the top), route-enter only for deeper screens, reveal wired once per mount (no observers on every DOM change). */
  var scrollMem = Object.create(null), curKey = null, navPop = false, forceTop = false, userScrolled = false, ROOTS = /^#\/(home|soldiers|entry|followups|tasks|more)?$/;
  var navSeq = 0, riT = null, wasMounted = false;   // a fragment navigation also fires popstate, so traversal (Back/Forward) is detected from history.state: entries we have already rendered carry {mv}, a freshly pushed one has none
  ['wheel', 'touchmove', 'keydown'].forEach(function (ev) { window.addEventListener(ev, function () { userScrolled = true; }, { passive: true }); });
  function restoreScroll(y) { userScrolled = false; var n = 0; (function step() { if (userScrolled) return; window.scrollTo(0, y); if (++n < 5 && Math.abs(window.scrollY - y) > 2) setTimeout(step, n * 120); })(); }
  function mount(tab, nodes, title) {
    var key = location.hash || '#/home', changed = key !== curKey, deeper = /^#\/(soldier|d)\//.test(key), pop = navPop, top = forceTop, keep = window.scrollY; navPop = false; forceTop = false;
    bulkLeave = null;   // a group-entry screen re-arms its own guard right after mounting
    document.querySelectorAll('dialog.closing').forEach(function (x) { if (x._rawClose) x._rawClose(); });   // a sheet that was closing for a route change must not keep the page inert (modal) after the new screen is in
    view.replaceChildren.apply(view, nodes.filter(Boolean)); setTab(tab); document.title = (title ? title + ' · ' : '') + 'MASLUL 2027'; var hd = view.querySelector('h1,h2'); if (hd) { hd.setAttribute('tabindex', '-1'); hd.focus({ preventScroll: true }); }
    if (changed || top) { var y = !top && (pop || ROOTS.test(key)) ? scrollMem[key] || 0 : 0; window.scrollTo(0, 0); if (y > 0) restoreScroll(y); }
    else if (keep > 0) restoreScroll(keep);   // same route re-rendered in place (reload after a save / a filter): keep the position while the async content grows back
    curKey = key;
    view.classList.remove('route-in', 'rt-push', 'rt-pop', 'rt-tab'); clearTimeout(riT);
    /* ONE uniform, direction-aware route motion (transform-only, never a blank/translucent frame): push into a deeper screen / back out of it / switch tab. The first paint and an in-place re-render (same route) never animate. */
    if (changed && !top && wasMounted && !REDUCED) { void view.offsetWidth; view.classList.add('route-in', pop ? 'rt-pop' : deeper ? 'rt-push' : 'rt-tab'); riT = setTimeout(function () { view.classList.remove('route-in', 'rt-push', 'rt-pop', 'rt-tab'); }, 280); }
    wasMounted = true;
    if (!REDUCED) requestAnimationFrame(reveal);
  }
  function field(label, input, hint) { var id = input.id || (input.id = 'f' + Math.random().toString(36).slice(2, 8)); return h('div', { class: 'field' }, [h('label', { for: id, text: label }), input, hint ? h('div', { class: 'hint', text: hint }) : null]); }
  function fieldErr(f, text) { f.classList.add('err'); var e = f.querySelector('.errmsg'); if (!e) { e = h('div', { class: 'errmsg', role: 'alert' }); f.append(e); } e.textContent = text; }
  function clearErr(form) { form.querySelectorAll('.field.err').forEach(function (f) { f.classList.remove('err'); var e = f.querySelector('.errmsg'); if (e) e.remove(); }); }
  function busy(btn, on, label) { btn.disabled = on; if (label) btn.textContent = on ? 'שומר…' : label; btn.setAttribute('aria-busy', on ? 'true' : 'false'); }
  /* ---------- sheets / dialogs: ONE close contract for every popup (X, backdrop, Esc, device Back, Cancel; unsaved-change guard; scroll position untouched) ---------- */
  var dlgSeq = 0;
  function dlgHead(h2, d) { return h('div', { class: 'dlg-head' }, [h2, h('button', { class: 'dlg-x', type: 'button', 'aria-label': 'סגירת החלון', text: '✕', onclick: function () { d._req(); } })]); }
  function dlgKit(d, f, lockBtn) {
    var edited = false, asking = false, downOut = false, bar = null;
    function fields() { return [].slice.call(f.elements).filter(function (el) { return /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && el.type !== 'hidden' && el.type !== 'button' && el.type !== 'submit'; }); }
    function snap() { return fields().map(function (el) { return el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? 1 : 0) : el.value; }).join('\u0001'); }
    var base = snap();
    ['pointerdown', 'focusin', 'keydown'].forEach(function (ev) { f.addEventListener(ev, function () { if (!edited) base = snap(); }, true); });   // the baseline is the state just before the person's first edit (fields may arrive asynchronously)
    ['input', 'change'].forEach(function (ev) { f.addEventListener(ev, function () { edited = true; }, true); });
    function dirty() { return edited && snap() !== base; }
    d._clean = function () { edited = false; base = snap(); };
    function out(e) { var r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; }
    function ask() {
      if (asking) return; asking = true; var keep = h('button', { type: 'button', class: 'primary', text: 'המשך עריכה' }), drop = h('button', { type: 'button', class: 'secondary', text: 'סגירה בלי לשמור' });
      bar = h('div', { class: 'dlg-confirm', role: 'alertdialog', 'aria-label': 'שינויים שלא נשמרו' }, [h('p', { text: 'יש שינויים שלא נשמרו. לסגור בלי לשמור?' }), h('div', { class: 'btns' }, [keep, drop])]);
      var btns = f.querySelector(':scope > .btns'); if (btns) f.insertBefore(bar, btns); else f.append(bar);
      keep.onclick = function () { asking = false; bar.remove(); bar = null; var first = fields()[0]; if (first) first.focus({ preventScroll: true }); };
      drop.onclick = function () { asking = false; if (bar) bar.remove(); bar = null; d._edited = false; d.close(); };
      try { bar.scrollIntoView({ block: 'nearest' }); } catch (e) {} keep.focus({ preventScroll: true });
    }
    d._req = function () { if (lockBtn && lockBtn.disabled) return; if (asking) return; if (dirty()) ask(); else d.close(); };
    d.addEventListener('cancel', function (e) { e.preventDefault(); d._req(); });   // Escape
    d.addEventListener('pointerdown', function (e) { downOut = e.target === d && out(e); });
    d.addEventListener('click', function (e) { if (e.target === d && downOut && out(e)) d._req(); downOut = false; });   // backdrop only; a click inside never closes
    d._hash = location.hash;
  }
  /* device Back while a sheet is open: no extra history entry is ever added (so no race with programmatic navigation). Back lands on the previous entry; we put the person straight back
     (forward) without re-rendering the route, then close the sheet or ask about unsaved changes. */
  var dlgGuard = { skip: 0, rev: false, idx: null, mv: 0 };
  function entryIdx() { try { return window.navigation && navigation.currentEntry ? navigation.currentEntry.index : null; } catch (e) { return null; } }
  window.addEventListener('popstate', function () {
    var d = document.querySelector('dialog[open]'), now = entryIdx(), was = dlgGuard.idx, st = history.state; dlgGuard.idx = now;
    if (dlgGuard.rev) { dlgGuard.rev = false; return; }
    var back0 = now !== null && was !== null ? now < was : !!(st && st.mv && st.mv < dlgGuard.mv);
    if (!d && bulkLeave && bulkLeave.dirty() && back0) { var target = location.hash; dlgGuard.skip = 2; dlgGuard.rev = true; setTimeout(function () { dlgGuard.skip = 0; dlgGuard.rev = false; }, 700); try { history.forward(); } catch (e) { dlgGuard.skip = 0; dlgGuard.rev = false; } leaveAsk(function () { bulkLeave = null; location.hash = target; }); return; }
    if (!d || !d._req) return;
    var back = now !== null && was !== null ? now < was : !!(st && st.mv && st.mv < dlgGuard.mv);   // a fragment navigation (link / go()) also fires popstate: only a real step BACK is the device Back button
    if (!back) return;
    if (location.hash !== d._hash) { dlgGuard.skip = 2; dlgGuard.rev = true; setTimeout(function () { dlgGuard.skip = 0; dlgGuard.rev = false; }, 700); try { history.forward(); } catch (e) { dlgGuard.skip = 0; dlgGuard.rev = false; } }
    d._req();
  });
  function dialog(title, bodyNodes, onOk, okLabel, danger) {
    var opener = document.activeElement, d = h('dialog', { 'aria-labelledby': 'dlgT' }), f = h('form', { method: 'dialog' }), msg = h('div', { role: 'alert' });
    var ok = h('button', { class: danger ? 'danger' : 'primary', type: 'submit', text: okLabel || 'אישור' }), cancel = h('button', { class: 'secondary', type: 'button', text: 'ביטול', onclick: function () { d._req(); } });
    f.append(dlgHead(h('h2', { id: 'dlgT', text: title }), d), h('div', {}, bodyNodes), msg, h('div', { class: 'btns' }, [ok, cancel])); d.append(f); document.body.append(d);
    var rawClose = d.close.bind(d); d._rawClose = rawClose; d.close = function () { if (REDUCED || !d.open || d.classList.contains('closing')) return rawClose(); d.classList.add('closing'); setTimeout(rawClose, 110); };
    dlgKit(d, f, ok);
    f.addEventListener('submit', function (e) { e.preventDefault(); msg.textContent = ''; msg.className = ''; busy(ok, true); Promise.resolve(onOk(msg)).then(function (done) { if (done === false) busy(ok, false); else d.close(); }); });
    d.addEventListener('close', function () { d.remove(); if (opener && opener.isConnected && typeof opener.focus === 'function') { try { opener.focus({ preventScroll: true }); } catch (e) {} } }); d.showModal(); return d;
  }

  /* ---------- context ---------- */
  function loadContext() {
    return Promise.all([api('whoAmI'), api('courses.list', {})]).then(function (r) {
      if (!r[0].ok) throw r[0]; S.who = r[0].data; S.courses = r[1].ok ? r[1].data : [];
      if (!S.course || !S.courses.some(function (c) { return c.id === S.course.id; })) S.course = S.courses[0] || null;
      if (!S.course) return null; return api('courses.org', { courseId: S.course.id }).then(function (o) { S.org = o.ok ? o.data : { departments: [], teams: [] }; return api('assignments.mine', { courseId: S.course.id }).then(function (m) { S.mine = m.ok ? m.data : null; }); });
    });
  }
  function ctxLine() { if (C.mode === 'server') return 'מסלול 2027 · סביבת בדיקה פרטית · נתונים סינתטיים' + (C.me && C.me.role === 'viewer' ? ' · צפייה בלבד' : ''); return 'פיילוט מסלול 2027 · סביבת תצוגה בלבד'; }
  function depName(id) { var d = ((S.org || {}).departments || []).filter(function (x) { return x.id === id; })[0]; return d ? d.name.replace(/\s*\(זמני\)/, '') : ''; }

  /* ---------- HOME (smart) ---------- */
  /* insightProvider: replaceable generative layer — OFF by default. When enabled it may receive ONLY groupSafePayload(items) (titles/text/N/window of
     group-level insights already filtered by the server's N>=5 rules): no names, IDs, free-text notes or operational records. No external provider is connected. */
  var SRC = { NavigationTests: 'ניווט', MarksmanshipTests: 'קליעה', FitnessTests: 'כש״ג', TheoreticalExamAttempts: 'מבחנים', Soldiers: 'חניכים', AttendanceEvents: 'אירועי נוכחות', AttendanceRecords: 'נוכחות', Marches: 'מסעות' };
  var INSIGHT = { enabled: false, name: null };
  function groupSafePayload(items) { return (items || []).map(function (i) { return { kind: i.kind, title: i.title, text: i.text, n: i.n, window: i.window }; }); }
  function hhmm(iso) { try { var d = new Date(iso); return d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } }
  function parseTrend(it) { var m = /הוא ([\d.\-]+) לעומת ([\d.\-]+) בחודש ([\d-]+) \(([+\-]?[\d.]+)\)/.exec(it.text || ''); return m ? { b: +m[1], a: +m[2], delta: m[4], from: m[3] } : null; }
  function miniChart(t) { var mx = Math.max(t.a, t.b, 1), W = 120, H = 34, svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="ממוצע קודם ' + t.a + ', נוכחי ' + t.b + '"><rect x="4" y="' + (H - 4 - (t.a / mx) * (H - 8)) + '" width="40" height="' + ((t.a / mx) * (H - 8)) + '" rx="4" fill="#cce5e4"/><rect x="64" y="' + (H - 4 - (t.b / mx) * (H - 8)) + '" width="40" height="' + ((t.b / mx) * (H - 8)) + '" rx="4" fill="#007f83"/></svg>', w = document.createElement('span'); w.innerHTML = svg; return w; }
  var CTA = { followups: ['d/none', 'followups', 'למעקבים'], coverage: 'd/insights', trend: 'd/insights', attendance: 'd/attendance', group_gap: 'd/insights', distribution: 'd/insights' };
  function insightCard(o) { var b = h('div', { class: 'card', style: 'display:block' }, [h('h3', { text: o.title }), h('p', { text: o.text, style: 'line-height:1.6;margin:6px 0' }), o.chart || null, h('p', { class: 'muted', text: o.meta || '', style: 'margin:6px 0 8px' }), h('button', { class: 'secondary', type: 'button', text: o.cta + ' ←', onclick: function () { go(o.go); } })]); return b; }

  /* Local action finder: indexes only existing authorized entry actions and read routes.
     No soldier records, no network search, no AI provider, no persistence. */
  function actionFinder(viewer) {
    var index = [
      { title:'כרטיסי לוחמים', sub:'פתיחת רשימה אישית', route:'soldiers', words:'חניכים חיילים כרטיס אישי' },
      { title:'דוחות ותובנות', sub:'השוואות מקצועיות', route:'insight', words:'נתונים מגמות ניתוח דוח' },
      { title:'ניתוח קליעה', sub:'סקירת ציוני מטווח', route:'insight/shoot', words:'מטווח קליעה תובנות' },
      { title:'ניתוח כש״ג', sub:'ניתוח תוצאות כושר', route:'insight/fit', words:'כשג כושר כשירות תובנות' }
    ];
    if (!viewer) {
      index.unshift({title:'הזנת תוצאות',sub:'בחירת מקצוע או אירוע',route:'entry',words:'ציונים ציון דיווח הזנה',write:true});
      EH_ITEMS.forEach(function(it) {
        var pos=ehResolve(it); if (pos===null) return;
        var mode=it.kind==='g'?'הזנה קבוצתית':'הזנה אישית';
        index.push({id:it.id,write:true,title:it.name+' · '+mode,sub:it.desc,route:ehRoute(it,pos),operation:it.list?'edit':'create',words:'ציון ציונים תוצאות אירוע '+(it.dom==='mk'?'מטווח קליעה':it.dom==='fitness'?'כשג כושר':it.dom==='attendance'?'נוכחות חסרים נוכח':it.dom==='marches'?'מסע מסעות':it.dom==='nav'?'ניווט ניווטים':''),open:function(){ehOpen(it,pos);}});
      });
    }
    function norm(text){return String(text||'').toLowerCase().replace(/[״׳"'.־–-]/g,'').replace(/[?!,:;()]/g,' ').trim();}
    // Recognize a small, explicit vocabulary of action phrases; never infer or execute a write.
    var writeWords=['פתח','לפתוח','פתיחת','הוסף','להוסיף','הוספת','הזן','להזין','הזנת','עדכן','לעדכן','עדכון','תקן','לתקן','תיקון','דווח','לדווח','רשום','לרשום'];
    var readWords=['הצג','להציג','תראה','לראות','לצפות','מצא','למצוא'];
    var filler=['אני','רוצה','אפשר','איך','מה','את','לי','של','בבקשה','חדש','חדשה'];
    function openAction(i){if(i.open)i.open();else go(i.route);}
    var suggestions=(viewer ? [{route:'soldiers',label:'כרטיסי לוחמים'},{route:'insight',label:'דוחות ותובנות'}] :
      [{id:'mar-g',label:'פתיחת מסע'},{id:'mk-g',label:'אירוע קליעה'},{route:'insight',label:'דוחות'}])
      .map(function(q){var i=index.find(function(x){return q.id?x.id===q.id:x.route===q.route;});return i?{item:i,label:q.label}:null;}).filter(Boolean);
    var input=h('input',{id:'v7ActionSearch',type:'search',class:'v7-action-input',placeholder:'למשל: לפתוח מסע חדש',autocomplete:'off','aria-controls':'v7ActionResults'});
    var results=h('div',{id:'v7ActionResults',class:'v7-action-results','aria-live':'polite',hidden:true});
    var shortcuts=h('div',{class:'v7-shortcuts','aria-label':'פעולות מהירות'},suggestions.map(function(q){
      return h('button',{type:'button',class:'v7-shortcut','data-shortcut':q.item.id||q.item.route,onclick:function(){openAction(q.item);}},[uiIcon(iconFor(q.item.route)),h('span',{text:q.label})]);
    }));
    var found=[];
    function run(){
      var t=norm(input.value), tokens=t.split(/\s+/).filter(Boolean);
      var writeIntent=tokens.some(function(w){return writeWords.includes(w);}), readIntent=tokens.some(function(w){return readWords.includes(w);});
      var createIntent=tokens.some(function(w){return ['פתח','לפתוח','פתיחת','הוסף','להוסיף','הוספת'].includes(w);}), editIntent=tokens.some(function(w){return ['עדכן','לעדכן','עדכון','תקן','לתקן','תיקון'].includes(w);});
      var words=tokens.filter(function(w){return !filler.includes(w)&&!writeWords.includes(w)&&!readWords.includes(w);});
      results.replaceChildren(); found=[];
      shortcuts.hidden=!!t;
      if(!t){results.hidden=true;return;}
      results.hidden=false;
      found=index.filter(function(i){if(writeIntent&&!i.write||readIntent&&!writeIntent&&i.write)return false;
        if(createIntent&&!editIntent&&i.operation==='edit')return false;
        if(editIntent&&!createIntent&&i.operation==='create'&&i.route.indexOf('d/')===0&&/^(d\/marches|d\/attendance)\//.test(i.route))return false;
        var text=norm(i.title+' '+i.sub+' '+i.words);return words.length>0&&words.every(function(w){return text.includes(w);});});
      if(!found.length){results.append(h('p',{class:'v7-action-none',text:'לא נמצאה פעולה מתאימה. נסו שם של מקצוע או דוח.'}));return;}
      found.slice(0,7).forEach(function(i){results.append(h('button',{type:'button',class:'v7-action-result',onclick:function(){openAction(i);}},[uiIcon(iconFor(i.route)),h('span',{},[h('strong',{text:i.title}),h('small',{text:i.sub})]),uiIcon('arrow')]));});
      if(found.length>7)results.append(h('p',{class:'v7-action-none',text:'אפשר לדייק את החיפוש כדי לראות תוצאות נוספות.'}));
    }
    input.addEventListener('input',run);
    input.addEventListener('keydown',function(e){if(e.key==='Escape'){input.value='';run();}else if(e.key==='Enter'&&found.length===1){e.preventDefault();openAction(found[0]);}});
    return h('div',{class:'v7-action-finder'},[h('label',{for:'v7ActionSearch',text:'מה תרצו לעשות?'}),h('div',{class:'v7-action-field'},[uiIcon('search'),input]),shortcuts,results]);
  }
  // A lightweight daily ritual, independent of the course database. No geolocation, rankings or saved personal answers.
  var DAY_PROMPTS=[
    ['על מה תרצה לשים דגש היום?',['הקשבה','בהירות','דוגמה אישית'],'בחרת דגש ליום. כדאי להפוך אותו לפעולה אחת קטנה.'],
    ['מה יעזור לקבוצה להתקדם היום?',['תיאום ציפיות','משוב קצר','סדר ובהירות'],'פעולה אחת עקבית יכולה ליצור הרגל טוב.'],
    ['מה תרצה לעשות אחרת היום?',['לשאול יותר','להסביר בפשטות','לתת מקום לאחרים'],'כדאי לבדוק בסוף היום איך זה הרגיש.'],
    ['מה חשוב לך לזכור לפני תחילת היום?',['להיות נוכח','לשמור על סבלנות','לפרגן על מאמץ'],'קח רגע לעצמך לפני שאתה מתחיל.'],
    ['מה יעזור לך לסיים את היום בתחושה טובה?',['לסגור משימה','ללמוד משהו','לחזק את הצוות'],'צעד קטן וממוקד הוא התחלה טובה.'],
    ['איך תפתח שיחה טובה היום?',['בשאלה פתוחה','בהקשבה מלאה','בהבהרת המטרה'],'שיחה טובה מתחילה בסקרנות.'],
    ['איזה הרגל תרצה לחזק השבוע?',['דיוק','עקביות','משוב ענייני'],'בחר רגע קבוע ביום לתרגל את ההרגל.'],
    ['מה תרצה לקחת מהיום הזה?',['למידה','שיתוף פעולה','תחושת התקדמות'],'שים לב גם להישגים קטנים.']
  ];
  var dailyAnswer={day:'',value:''}, weatherCity='telaviv';
  function dailyHub(){
    var dayparts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()), parts={};dayparts.forEach(function(x){parts[x.type]=x.value;});
    var day=parts.year+'-'+parts.month+'-'+parts.day, ix=Math.floor(Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day))/86400000)%DAY_PROMPTS.length, p=DAY_PROMPTS[(ix+DAY_PROMPTS.length)%DAY_PROMPTS.length];
    if(dailyAnswer.day!==day)dailyAnswer={day:day,value:''};
    var text=new Intl.DateTimeFormat('he-IL',{timeZone:'Asia/Jerusalem',weekday:'long',day:'numeric',month:'long'}).format(new Date());
    var wstatus=h('div',{class:'daily-weather-value',id:'dailyWeather',role:'status',text:'טוען מזג אוויר…'}), wmeta=h('small',{class:'muted',id:'dailyWeatherMeta'}), cities=[['telaviv','תל אביב'],['jerusalem','ירושלים'],['haifa','חיפה'],['beersheva','באר שבע']];
    var sel=h('select',{id:'dailyWeatherCity','aria-label':'עיר ציבורית למזג אוויר'},cities.map(function(x){return h('option',{value:x[0],text:x[1]});}));sel.value=weatherCity;
    var serial=0;
    function description(code,day){if(code===0)return day?'בהיר':'לילה בהיר';if(code<=3)return 'מעונן חלקית';if(code<=48)return 'ערפל';if(code<=67)return 'גשם';if(code<=77)return 'שלג';if(code<=86)return 'ממטרים';if(code>=95)return 'סופות רעמים';return 'תנאי מזג אוויר משתנים';}
    function loadWeather(){
      var turn=++serial;weatherCity=sel.value;wstatus.textContent='טוען מזג אוויר…';wmeta.textContent='';
      if(!C.cf){wstatus.textContent='לא מחובר בסביבת ההדגמה';return;}
      C.gw('GET','/api/weather?city='+encodeURIComponent(sel.value)).then(function(r){
        if(turn!==serial||!wstatus.isConnected)return;
        if(!r.ok||!r.available){wstatus.textContent=r.disabled?'טרם חובר מקור מזג אוויר':'מזג האוויר אינו זמין כעת';wmeta.textContent='אין תצוגת נתון לא מאומת.';return;}
        wstatus.replaceChildren(h('strong',{class:'daily-temp',text:r.temperature+'°'}),h('span',{text:description(r.code,r.isDay)}));
        wmeta.textContent='Open-Meteo · נתוני מודל '+r.modelTime.replace('T',' ') +(r.stale?' · עדכון קודם':'');
      });
    }
    sel.addEventListener('change',loadWeather);
    var response=h('p',{class:'daily-answer',role:'status',text:dailyAnswer.value?p[2]:'תשובה לעצמך בלבד — לא נשמרת במערכת.'}), opts=h('div',{class:'daily-options',role:'group','aria-label':'תשובה לשאלת היום'});
    p[1].forEach(function(a){opts.append(h('button',{type:'button',class:'chip'+(dailyAnswer.value===a?' active':''),'aria-pressed':String(dailyAnswer.value===a),text:a,onclick:function(){dailyAnswer.value=a;opts.querySelectorAll('button').forEach(function(b){var selected=b.textContent===a;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected));});response.textContent=p[2];}}));});
    var block=h('section',{class:'daily-hub','aria-label':'רגע ביום'},[
      h('div',{class:'daily-panel daily-weather'},[h('div',{class:'daily-top'},[h('strong',{text:'היום'}),h('small',{text:text})]),sel,wstatus,wmeta]),
      h('div',{class:'daily-panel daily-question'},[h('strong',{text:'שאלת היום'}),h('p',{class:'daily-question-text',text:p[0]}),opts,response])
    ]);setTimeout(function(){if(block.isConnected)loadWeather();},0);return block;
  }
  function Home() {
    /* V3: scope-aware professional cockpit. Never invent metrics or send soldier
       notes/identifiers to a model. Cards use only server-visible data. */
    var hr = new Date().getHours();
    var salutation = hr < 5 ? 'לילה טוב' : hr < 12 ? 'בוקר טוב' : hr < 17 ? 'צהריים טובים' : hr < 21 ? 'ערב טוב' : 'לילה טוב';
    var me = S.who || {}, profileName = String(me.displayName || me.name || (C.me && C.me.name) || '').trim();
    var firstName = profileName.split(/\s+/)[0];
    if (!firstName || /^(משתמש|מפקד|admin|user)$/i.test(firstName)) firstName = '';
    var isViewer = C.mode === 'server' && C.role === 'viewer';
    var roleText = isAdmin() ? 'תמונת המצב של הקורס' : 'תמונת המצב של החניכים באחריותך';
    function action(icon, title, sub, route, strong) {
      return h('button', { class: 'v3-action' + (strong ? ' v3-action-main' : ''), type: 'button',
        onclick: function () { go(route); } }, [
          h('span', { class: 'v3-action-symbol', 'aria-hidden': 'true' }, [uiIcon(iconFor(route))]),
          h('span', { class: 'v3-action-copy' }, [h('b', { text: title }), h('small', { text: sub })]),
          h('span', { class: 'v3-arrow', 'aria-hidden': 'true', text: '←' })
        ]);
    }
    function insightRoute(i) {
      if (i.kind === 'trend' || i.kind === 'coverage' || i.kind === 'group_gap') return 'insight';
      if (i.kind === 'attendance') return 'd/attendance';
      return 'd/insights';
    }
    function insightNode(item, generated) {
      var src = Array.isArray(item.source) ? item.source.map(function (x) { return SRC[x] || x; }).join(' · ') : '';
      var win = item.window && (item.window.from || item.window.to) ? ' · ' + [item.window.from, item.window.to].filter(Boolean).join('–') : '';
      var m = ['מבוסס על ' + Number(item.n) + ' תצפיות', src && 'מקור: ' + src, win, generated && 'עודכן ' + hhmm(generated)]
        .filter(Boolean).join(' · ').replace(/ ·  · /g, ' · ');
      var label = item.kind === 'trend' ? 'מגמה מקצועית' : item.kind === 'coverage' ? 'שלמות דיווחים' : 'נתון שכדאי לבדוק';
      return h('button', { class: 'v3-finding', type: 'button', onclick: function () { go(insightRoute(item)); } }, [
        h('span', { class: 'v3-finding-type', text: label }),
        h('strong', { text: String(item.title || 'תובנה מקצועית') }),
        h('span', { class: 'v3-finding-body', text: String(item.text || '') }),
        h('small', { class: 'v3-finding-source', text: m }),
        h('span', { class: 'v3-finding-link', text: 'לנתונים ולדוח ←' })
      ]);
    }
    var navGraph = h('span', { class: 'v7-nav-graph' }, [h('span', { class:'v7-nav-unavailable', text:'בודק נתונים…' })]);
    var recent = !isViewer && EH_RECENT.length ? EH_ITEMS.filter(function(it){return it.id===EH_RECENT[0]})[0] : null;
    var recentPos = recent ? ehResolve(recent) : null;
    var recentLink = recentPos===null ? null : h('button',{type:'button',class:'v7-recent',onclick:function(){ehOpen(recent,recentPos);}},[uiIcon(iconFor('d/'+recent.dom)),h('span',{},[h('small',{text:'מסך ההזנה האחרון שנפתח'}),h('b',{text:recent.name+' · '+(recent.kind==='g'?'קבוצתית':'אישית')})]),uiIcon('arrow')]);
    var stats = h('div', { class: 'v3-stats', 'aria-label': 'תמונת מצב מקצועית' }, [
      h('button', { class: 'v3-stat v7-nav-summary v3-hero-secondary', type: 'button', onclick: function () { go('insight'); } },
        [h('span', { class:'v7-nav-title', text:'דיווחי תוצאות ניווט' }),
         h('span', { class:'v7-nav-data' }, [h('span',{class:'v7-nav-count'},[h('strong', { id: 'v3NavCount', text: '—' }), h('span', { text: 'תוצאות מדווחות' })]),navGraph]),
         h('span', {class:'v7-nav-link'},[h('b',{text:'פתיחת התובנות'}),uiIcon('arrow')])]),
      h('button', { class: 'v3-stat v7-stat-people v4-profile-hero', type: 'button', onclick: function () { go('soldiers'); } },
        [h('strong', { id: 'v3Soldiers', text: '—' }), h('span', { text: 'חניכים באחריותי' })]),
      h('button', { class: 'v3-stat v7-stat-findings', type: 'button', onclick: function () { go('d/insights'); } },
        [h('strong', { id: 'v3Findings', text: '—' }), h('span', { text: 'תובנות מקצועיות' })])
    ]);
    var peopleSpotlight = h('div', { class: 'v4-soldiers-grid', 'aria-live': 'polite' }, [skeleton(2)]);
    var peopleLink = h('button', { class: 'v4-soldiers-all', type: 'button', onclick: function () { go('soldiers'); }, text: 'לכל החניכים ←' });
    var findings = h('div', { class: 'v3-findings', 'aria-live': 'polite', 'aria-busy': 'true' }, [skeleton(2)]);
    var updated = h('span', { class: 'v3-updated', text: 'בודק נתונים מקצועיים…' });
    var root = h('div', { class: 'v3-home' }, [
      h('section', { class: 'v3-home-hero', 'aria-label': 'המרחב המקצועי שלי' }, [
        h('p', {class:'v7-greeting',text:salutation+(firstName?', '+firstName:'')}),
        h('h1', {},[h('span',{text:'הקורס'}),h('span',{class:'v7-heading-accent',text:'במבט אחד'})]),
        h('p', { class: 'v3-hero-desc', text: roleText + '.' }),
        actionFinder(isViewer),
        !isViewer ? h('button', { type: 'button', class: 'v3-hero-primary', onclick: function () { go('entry'); } },[h('span',{},[h('strong',{text:'הזנת תוצאות'}),h('small',{text:'בחירת מקצוע ואירוע'})]),h('span',{class:'v7-plus'},[uiIcon('plus')])]) : null,
        recentLink
      ]),
      stats,
      dailyHub(),
      h('div', { class: 'v3-section-title' }, [h('h2', { text: 'תקציר תובנות' }), updated]),
      h('div', { class: 'v3-actions', id: 'homeReportLink' }, [action('◈', 'פתיחת תמונת מצב מלאה', 'תרשימים וסיכומים קבוצתיים', 'insight/course', false)]),
      h('details', { class: 'report-detail home-insight-detail' }, [h('summary', { text: 'תקציר מילולי ועדכונים' }), findings]),
      h('div', { class: 'v3-section-title v4-soldiers-heading' }, [
        h('h2', { text: 'החניכים שלי' }),
        h('span', { class: 'v3-section-aside', text: '' })
      ]),
      peopleSpotlight,
      peopleLink,
      h('div', { class: 'v3-section-title' }, [h('h2', { text: 'גישה מהירה' }), h('span', { class: 'v3-section-aside', text: '' })]),
      h('div', { class: 'v3-actions' }, [
        !isViewer ? action('✎', 'הזנת ציונים', 'ניווט, כש״ג, קליעה ומבחנים', 'entry', true) : null,
        action('◈', 'תובנות ודוחות', 'מגמות, השוואות והפקת דוח', 'insight', false),
        action('◉', 'כרטיסי לוחמים', 'נתונים אישיים והתקדמות מקצועית', 'soldiers', false),
        action('⌕', 'קליעה', 'אירועים ותוצאות מטווח', 'insight/shoot', false)
      ].filter(Boolean)),
      h('div', { class: 'v3-section-title' }, [h('h2', { text: 'תחומי מעקב' })]),
      h('div', { class: 'v3-slim-links' }, [
        action('🧭', 'ניווטים', 'תוצאות והשוואת אירועים', 'd/nav'),
        action('🏃', 'כש״ג', 'ביצועים לפי רכיב', 'insight/fit'),
        action('📝', 'מבחנים', 'מועדים וציונים סופיים', 'd/exams'),
        action('📄', 'טופס קליטת לוחם', C.cf && isAdmin() ? 'קישור קבוצתי ואישור קליטה' : 'עדכון פרטי לוחם קיים', C.cf && isAdmin() ? 'intake-admin' : 'd/forms')
      ])
    ]);
    mount('home', [root], 'בית');
    if (!S.course) return;
    var cid = S.course.id;
    function live() { return root.isConnected && S.course && S.course.id === cid; }
    function value(id, text) { if (!live()) return; var el = root.querySelector('#' + id); if (el) el.textContent = text; }
    api('soldiers.list', { courseId: cid, opts: { active: true } }).then(function (r) {
      if (!live()) return;
      var count = r.ok && Array.isArray(r.data) ? r.data.length : null;
      value('v3Soldiers', count === null ? '—' : String(count));
      peopleSpotlight.replaceChildren();
      if (count === null) {
        peopleSpotlight.append(h('div', { class: 'v3-empty', role: 'status',
          text: 'לא ניתן לטעון כרגע את כרטיסי הלוחמים. אפשר להיכנס לרשימה המלאה.' }));
      } else if (!count) {
        peopleSpotlight.append(h('div', { class: 'v3-empty', role: 'status',
          text: 'עדיין לא שויכו לך לוחמים. כרטיסים יופיעו כאן לאחר הקליטה והשיבוץ.' }));
      } else {
        r.data.slice(0, 4).forEach(function (soldier) {
          var soldierName = String(soldier.full_name || '').trim();
          if (!soldierName || soldier.id == null) return;
          peopleSpotlight.append(h('button', { class: 'v4-soldier-card', type: 'button',
            onclick: function () { go('soldier/' + soldier.id); } }, [
              avatar(soldierName, soldier.id),
              h('span', { class: 'v4-soldier-card-copy' }, [
                h('b', { text: soldierName }),
                h('small', { text: 'כרטיס אישי · מצב מקצועי' })
              ]),
              h('span', { class: 'v4-soldier-card-arrow', 'aria-hidden': 'true', text: '←' })
            ]));
        });
      }
      peopleLink.textContent = courseDirectoryEnabled()?'לכל חניכי הקורס ←': count === null ? 'לכל החניכים ←' : 'לכל ' + count + ' כרטיסי הלוחמים ←';
    }).catch(function () {
      value('v3Soldiers', '—');
      if (live()) peopleSpotlight.replaceChildren(h('div', { class: 'v3-empty', role: 'status',
        text: 'כרטיסי הלוחמים לא נטענו. אפשר לפתוח את הרשימה המלאה.' }));
    });
    api('nav.summary', { courseId: cid }).then(function (r) {
      if (!live()) return;
      var count = r.ok && r.data && typeof r.data.count === 'number' ? r.data.count : null;
      /* A small aggregate is not surfaced just because the source has a count. */
      value('v3NavCount', count !== null && count >= 5 ? String(count) : '—');
      navGraph.replaceChildren();
      // Use only already group-gated server aggregates. No inferred trend or synthetic plot.
      var types = count !== null && count >= 5 && Array.isArray(r.data.by_type) ? r.data.by_type.filter(function(t){
        return !t.suppressed && typeof t.count==='number' && t.count>=5 && typeof t.mean==='number' && Number.isFinite(t.mean);
      }).slice(0,3) : [];
      if (!types.length) navGraph.append(h('span',{class:'v7-nav-unavailable',text:'פירוט קבוצתי יוצג כשיהיו מספיק נתונים'}));
      else {
        navGraph.append(h('span',{class:'v7-graph-label',text:'ממוצע לפי סוג ניווט'}));
        types.forEach(function(t){navGraph.append(h('span',{class:'v7-graph-row'},[
          h('span',{class:'v7-graph-caption',text:String(t.type_name||'ניווט')}),
          h('span',{class:'v7-graph-value',text:String(t.mean.toFixed(1))}),
          h('span',{class:'v7-graph-track','aria-hidden':'true'},[h('span',{style:'width:'+Math.max(0,Math.min(100,t.mean))+'%'})])
        ]));});
      }
    }).catch(function () { value('v3NavCount', '—'); if(live())navGraph.replaceChildren(h('span',{class:'v7-nav-unavailable',text:'נתוני הניווט אינם זמינים כרגע'})); });
    api('analytics.insights', { courseId: cid, f: {} }).then(function (r) {
      if (!live()) return;
      findings.replaceChildren();
      findings.setAttribute('aria-busy', 'false');
      if (!r.ok) {
        updated.textContent = 'תובנות לא זמינות כרגע';
        findings.append(h('div', { class: 'v3-empty', role: 'status', text: 'לא הצלחתי לטעון תובנות מקצועיות. התוצאות וכרטיסי הלוחמים עדיין זמינים.' }),
          h('button', { class: 'secondary', type: 'button', onclick: function () { Home(); }, text: 'רענון תובנות' }));
        return;
      }
      var data = r.data || {};
      var items = Array.isArray(data.items) ? data.items.filter(function (i) {
        return i && !i.suppressed && typeof i.n === 'number' && i.n >= 5 && typeof i.text === 'string';
      }) : [];
      /* Only verified N>=5 insight projections; no client-side analysis of raw people. */
      var weight = { coverage: 0, trend: 1, group_gap: 2, distribution: 3, attendance: 4 };
      items.sort(function (a, b) { return (weight[a.kind] === undefined ? 9 : weight[a.kind]) - (weight[b.kind] === undefined ? 9 : weight[b.kind]); });
      value('v3Findings', String(items.length));
      updated.textContent = data.generated_at ? 'נבדק ' + hhmm(data.generated_at) : 'נתוני שרת מאומתים';
      if (!items.length) {
        findings.append(h('div', { class: 'v3-empty' }, [
          h('span', { class: 'v3-empty-icon', 'aria-hidden': 'true', text: '✧' }),
          h('strong', { text: 'אין עדיין מספיק נתונים לתובנה מקצועית' }),
          h('p', { text: 'כשיצטברו מדידות מאומתות בקבוצה מתאימה, יוצגו כאן מגמות והמלצות לפתיחת דוחות. לא נציג מסקנות שאין להן בסיס.' }),
          !isViewer ? h('button', { class: 'secondary', type: 'button', onclick: function () { go('entry'); }, text: 'הזנת תוצאה ←' }) : null
        ]));
      } else {
        items.slice(0, 3).forEach(function (i) { findings.append(insightNode(i, data.generated_at)); });
        if (items.length > 3) findings.append(h('button', { class: 'secondary v3-show-all', type: 'button', onclick: function () { go('d/insights'); }, text: 'כל התובנות המקצועיות (' + items.length + ') ←' }));
      }
    }).catch(function () {
      if (!live()) return;
      findings.replaceChildren(h('div', { class: 'v3-empty', text: 'לא ניתן לטעון תובנות כרגע. אפשר להמשיך להזנת ציונים ולכרטיסי הלוחמים.' }));
      findings.setAttribute('aria-busy', 'false');
      updated.textContent = 'לא זמין';
    });
  }

  /* ---------- TRAINEES ---------- */
  var cache = { soldiers: null };
  /* design system v2: initials avatar (decorative, aria-hidden) — a stable hue per soldier id so rows are scannable without reading every name */
  function avatar(name, id, big) { var w = String(name || '?').trim().split(/\s+/), t = (w[0] || '?').charAt(0) + (w[1] ? w[1].charAt(0) : ''), hue = 0, k = String(id || name); for (var i = 0; i < k.length; i++) hue = (hue * 31 + k.charCodeAt(i)) % 360; return h('span', { class: 'av' + (big ? ' av-lg' : ''), 'aria-hidden': 'true', style: '--hue:' + hue, text: t }); }
  function courseDirectoryEnabled(){return !!C.cf&&(C.role==='commander'||C.role==='user');}
  function Soldiers() {
    var directory=courseDirectoryEnabled(), rowsLoaded=[], onlyMine=false;
    var q = h('input', { class: 'search', id: 'q', type: 'search', placeholder: 'חיפוש לפי שם, מספר אישי או מחלקה…', 'aria-label': 'חיפוש חניכים', autocomplete: 'off', value: S.q }), list = h('div', { id: 'people', 'aria-live': 'polite' }), count = h('span', { class: 'count', id: 'count', text: '' });
    var chips = h('div', { class: 'filters', role: 'group', 'aria-label': 'סינון לפי מחלקה' });
    function chip(label, val) { return h('button', { class: 'chip' + (S.filter === val ? ' active' : ''), type: 'button', 'aria-pressed': S.filter === val ? 'true' : 'false', onclick: function () { S.filter = val; chips.replaceChildren.apply(chips, mk()); draw(); } , text: label }); }
    function mk() { return [chip('הכול', 'all')].concat(((S.org || {}).departments || []).map(function (d) { return chip(d.name.replace(/\s*\(זמני\)/, ''), d.id); })); }
    chips.replaceChildren.apply(chips, mk());
    var head = h('div', { class: 'section' }, [h('h2', { text: directory?'לוחמי הקורס':'הלוחמים שלי' }), count]);
    var scopeToggle=directory?h('div',{class:'directory-switch',role:'group','aria-label':'היקף תצוגת חניכים'},[h('button',{class:'chip active',id:'directoryAll','aria-pressed':'true',type:'button',text:'כל הקורס',onclick:function(){onlyMine=false;scopePaint();draw();}}),h('button',{class:'chip',id:'directoryMine','aria-pressed':'false',type:'button',text:'באחריותי',onclick:function(){onlyMine=true;scopePaint();draw();}})]):null;
    function scopePaint(){if(!directory)return;scopeToggle.querySelectorAll('button').forEach(function(b){var on=b.id===(onlyMine?'directoryMine':'directoryAll');b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});}
    mount('soldiers', [head, !isAdmin() ? null : h('div', { class: 'btns', style: 'margin:0 0 10px' }, [h('button', { class: 'primary', type: 'button', text: '+ הוספת חניך', onclick: function () { go('soldier-new'); } }), C.cf ? h('button', {class:'secondary',type:'button',text:'קליטה בקישור',onclick:function(){go('intake-admin');}}) : null]), scopeToggle, q, chips, list], 'חניכים');
    list.append(skeleton(4));
    function draw() {
      var all = rowsLoaded, t = q.value.trim().toLowerCase(); S.q = q.value;
      var rows = all.filter(function (s) { return (!onlyMine||s.assigned_to_me) && (S.filter === 'all' || s.department_id === S.filter) && (!t || (s.full_name || '').toLowerCase().includes(t) || String(s.personal_number||'').includes(t) || (s.department_name || '').toLowerCase().includes(t) || (s.team_name || '').toLowerCase().includes(t)); });
      count.textContent = rows.length + ' חניכים'; list.replaceChildren();
      if (!rows.length) { list.append(emptyBox(all.length ? 'לא נמצאו חניכים. אפשר לנסות חיפוש אחר.' : 'עדיין אין חניכים בקורס. אפשר להוסיף את הראשון.')); return; }
      var previousGroup=null;
      rows.slice(0, 200).forEach(function (s) {
        if(directory&&previousGroup!==s.assigned_to_me){previousGroup=s.assigned_to_me;list.append(h('h3',{class:'directory-group',text:previousGroup?'החניכים שבאחריותי':'שאר חניכי הקורס · צפייה'}));}
        var cancelled = s.record_status === 'cancelled';
        var rc = card(s.full_name, (s.department_name || '').replace(/\s*\(זמני\)/, '') + ' · ' + (s.team_name || '').replace(/\s*\(זמני\)/, ''), cancelled ? status('מבוטל', true) : directory ? status(s.assigned_to_me?'באחריותי':'צפייה',false) : status(s.active ? 'פעיל' : 'לא פעיל', !s.active), function () { go('soldier/' + s.id); }); rc.classList.add('srow');if(directory)rc.setAttribute('data-assigned',String(s.assigned_to_me)); rc.insertBefore(avatar(s.full_name, s.id), rc.firstChild); list.append(rc);
      });
      if (rows.length > 200) list.append(h('p', { class: 'muted', text: 'מוצגים 200 ראשונים. צמצמו עם חיפוש.' }));
    }
    function load() { list.replaceChildren(skeleton(4)); api('soldiers.list', { courseId: S.course.id, opts: directory?{directory:true}:{} }).then(function (r) { if (!r.ok) { list.replaceChildren(errBox(r, load)); return; } rowsLoaded=r.data;if(!directory)cache.soldiers=r.data;draw(); }); }
    q.addEventListener('input', draw); load();
  }

  function SoldierCard(id) {
    mount('soldiers', [h('button', { class: 'back', type: 'button', onclick: function () { go('soldiers'); }, text: '→ חזרה לרשימה' }), skeleton(2)], 'כרטיס לוחם');
    api('soldiers.card', courseDirectoryEnabled()?{id:id,directory:true}:{id:id}).then(function (r) {
      if (!r.ok) { mount('soldiers', [h('button', { class: 'back', type: 'button', onclick: function () { go('soldiers'); }, text: '→ חזרה לרשימה' }), errBox(r, function () { SoldierCard(id); })], 'כרטיס לוחם'); return; }
      var c = r.data, s = c.soldier, cancelled = s.record_status === 'cancelled';
      if(c.directory_read_only){
        var p=c.professional||{}, inf=h('div',{class:'directory-results'},[['כש״ג — תוצאה אחרונה',p.fitness],['ניווט — תוצאה אחרונה',p.navigation],['קליעה — תוצאה אחרונה',p.marksmanship],['מבחן עיוני — מועד אחרון',p.exam]].map(function(x){var v=x[1];return h('div',{class:'card directory-result'},[h('span',{text:x[0]}),h('strong',{text:!v?'אין תוצאה':v.score===null?'חסרה תוצאה':String(v.score)}),h('small',{class:'muted',text:v&&v.date?inDate(v.date):'טרם הוזן דיווח'})]);}));
        mount('soldiers',[h('button',{class:'back',type:'button',text:'→ חזרה לרשימה',onclick:function(){go('soldiers');}}),h('div',{class:'shero',id:'sHero'},[avatar(s.full_name,s.id,true),h('div',{class:'shero-t'},[h('h2',{text:s.full_name}),h('p',{text:[c.department_name,c.team_name].filter(Boolean).join(' · ')})]),status('צפייה בלבד')]),h('p',{class:'notice',id:'directoryReadOnly',text:'חניך בקורס שאינו בשיוך שלך. מוצגות תוצאות אחרונות שנרשמו; הזנה ופרטים פרטיים אינם זמינים כאן.'}),sectionHead('מצב מקצועי','תוצאות שהוזנו, ללא דירוג אישי'),inf],s.full_name);return;
      }
      var kv = h('dl', { class: 'kv' }); [['מספר אישי', s.personal_number], ['קורס', c.course.name], ['מחלקה', (c.department_name || '').replace(/\s*\(זמני\)/, '')], ['צוות', (c.team_name || '').replace(/\s*\(זמני\)/, '')], ['מגדר', s.gender === 'F' ? 'נקבה' : 'זכר'], ['פק״ל', s.pakal || '—'], ['תאריך גיוס', s.enlistment_date || '—']].forEach(function (p) { kv.append(h('div', { class: 'kvi' }, [h('dt', { text: p[0] }), h('dd', { text: p[1] || '—', dir: p[0] === 'מספר אישי' ? 'ltr' : null })])); });
      var btns = h('div', { class: 'btns' });
      if (isAdmin()) {
      btns.append(h('button', { class: 'primary', type: 'button', disabled: cancelled, text: 'עריכה', onclick: function () { SoldierForm(s); } }));
      if (cancelled) btns.append(h('button', { class: 'secondary', type: 'button', text: 'שחזור', onclick: function () { reasonDialog('שחזור חניך', false, function (reason, msg) { return api('soldiers.restore', { id: s.id, reason: reason }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('החניך שוחזר'); SoldierCard(s.id); }); }); } }));
      else btns.append(h('button', { class: 'danger', type: 'button', text: 'ביטול חניך', onclick: function () { reasonDialog('ביטול חניך', true, function (reason, msg) { return api('soldiers.cancel', { id: s.id, reason: reason }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('החניך בוטל'); SoldierCard(s.id); }); }); } }));
      }
      var nav = c.navigation, extra = [];
      if (nav && nav.count !== undefined) extra.push(h('div', { class: 'card' }, [h('div', {}, [h('h3', { text: 'ניווט' }), h('p', { text: nav.count ? ('ממוצע ' + (nav.mean_display || '—') + ' · ' + nav.count + ' מבחנים') : 'עדיין אין מבחני ניווט' })])]));
      var mk = c.marksmanship || {}, lastRange = h('section', { class: 'range-summary', id: 'lastRange' }, [h('span', { class: 'range-label', text: 'מטווח אחרון' }), h('strong', { text: mk.last_range_date ? inDate(mk.last_range_date) : 'טרם הוזן ציון' }), h('span', { class: 'muted', text: mk.last_range_date ? 'מתעדכן אוטומטית לפי הציון האחרון שנשמר' : 'יתעדכן לאחר שמירת ציון מטווח' })]);
      var priv = h('div', { id: 'priv' }, skeleton(1)), progBox = h('div', { id: 'progBox' }, skeleton(1)), emBox = h('div', { id: 'emBox' }), fuBox = null; mount('soldiers', [h('button', { class: 'back', type: 'button', onclick: function () { go('soldiers'); }, text: '→ חזרה לרשימה' }), h('div', { class: 'shero', id: 'sHero' }, [avatar(s.full_name, s.id, true), h('div', { class: 'shero-t' }, [h('h2', { text: s.full_name }), h('p', { text: [(c.department_name || '').replace(/\s*\(זמני\)/, ''), (c.team_name || '').replace(/\s*\(זמני\)/, '')].filter(Boolean).join(' · ') })]), cancelled ? status('מבוטל', true) : status(s.active ? 'פעיל' : 'לא פעיל', !s.active)]), h('div', { class: 'card kvcard', style: 'display:block' }, [kv]), isAdmin() ? emBox : null, isAdmin() ? btns : null, lastRange, progBox].filter(Boolean).concat(extra, [fuBox, priv]).filter(Boolean), s.full_name); if (isAdmin()) emergencyBlock(s, emBox); SoldierExtras(s, priv, cancelled); soldierProgress(s, progBox); if (fuBox) soldierFollowups(s, fuBox, cancelled);
    });
  }
  /* ---------- soldier card extras (batch 4): reassign / active, private notes, assessments, favourite, emergency contact ---------- */
  /* personal follow-ups of ONE soldier, inside his card (same followups.* API; the global list is under חניכים ← מעקבים אישיים) */
  function soldierFollowups(s, box, cancelled) {
    function load() {
      box.replaceChildren(sectionHead('מעקבים אישיים', null), skeleton(1));
      api('followups.list', { courseId: S.course.id, opts: {} }).then(function (r) {
        box.replaceChildren(sectionHead('מעקבים אישיים', null));
        if (!r.ok) { box.append(r.code === 'FORBIDDEN' ? emptyBox('אין הרשאה לצפות במעקבים אישיים.') : errBox(r, load)); return; }
        var mine = (r.data || []).filter(function (f) { return f.soldier_id === s.id; });
        if (!cancelled) box.append(h('div', { class: 'btns', style: 'margin-top:0' }, [h('button', { class: 'secondary', type: 'button', id: 'fuCardAdd', text: '+ מעקב חדש לחניך', onclick: function () { go('followup-new/' + s.id); } })]));
        if (!mine.length) { box.append(emptyBox('אין מעקבים אישיים לחניך זה.')); return; }
        mine.forEach(function (f) { box.append(card(f.what_to_check, f.due_date ? 'עד ' + f.due_date : null, f.status === 'open' ? status('פתוח', true) : status(f.status === 'done' ? 'הושלם' : 'בוטל'), null)); });
      });
    }
    load();
  }
  function SoldierExtras(s, box, cancelled) {
    var cid = S.course.id, reload = function () { SoldierCard(s.id); };
    box.replaceChildren(sectionHead('ניהול כרטיס לוחם', null));
    var bar = h('div', { class: 'btns', style: 'margin-top:0' }); if (isAdmin()) box.append(bar);
    if (isAdmin()) bar.append(h('button', { class: 'secondary', type: 'button', id: 'favBtn', text: '☆ מועדף', onclick: function (e) { var b = e.currentTarget; busy(b, true); api('favorites.toggle', { courseId: cid, soldierId: s.id }).then(function (r) { busy(b, false); if (!r.ok) { toast(msgOf(r), 'err'); return; } toast(r.data && r.data.favorite ? 'נוסף למועדפים' : 'הוסר מהמועדפים'); b.textContent = (r.data && r.data.favorite ? '★' : '☆') + ' מועדף'; }); } }));
    if (isAdmin()) api('favorites.list', { courseId: cid }).then(function (r) { if (r.ok && (r.data || []).some(function (f) { return f.soldier_id === s.id; })) $('#favBtn').textContent = '★ מועדף'; });
    if (isAdmin() && !cancelled) {
      bar.append(h('button', { class: 'secondary', type: 'button', text: 'שינוי שיוך', onclick: function () {
        var dep = h('select', { id: 'rsDep' }, ((S.org || {}).departments || []).map(function (d) { return h('option', { value: d.id, text: d.name.replace(/\s*\(זמני\)/, '') }); })), team = h('select', { id: 'rsTeam' }), rs = h('input', { id: 'rsWhy' }), ex = h('input', { id: 'rsEx', type: 'checkbox', style: 'width:auto;min-height:24px' });
        function teams() { team.replaceChildren.apply(team, (S.org.teams || []).filter(function (t) { return t.department_id === dep.value; }).map(function (t) { return h('option', { value: t.id, text: t.name.replace(/\s*\(זמני\)/, '') }); })); } dep.value = s.department_id; dep.addEventListener('change', teams); teams(); team.value = s.team_id;
        dialog('שינוי שיוך חניך', [field('מחלקה', dep), field('צוות', team), field('סיבה (חובה)', rs), field('חריג מאושר (אחרי תחילת הקורס)', ex)], function (msg) { if (!rs.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } return api('soldiers.reassign', { id: s.id, target: { department_id: dep.value, team_id: team.value, approved_exception: ex.checked }, expected_updated_at: s.updated_at, reason: rs.value.trim() }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x) + (x.code === 'CONFLICT' ? ' — רעננו את הכרטיס.' : ''); msg.className = 'msg err'; return false; } cache.soldiers = null; toast('השיוך עודכן'); reload(); }); }, 'שמירה'); } }));
    }
    if (isAdmin()) bar.append(h('button', { class: 'secondary', type: 'button', text: s.active ? 'סימון כלא פעיל' : 'סימון כפעיל', onclick: function () { var rs = h('input', { id: 'saWhy' }); dialog(s.active ? 'סימון כלא פעיל' : 'סימון כפעיל', [field('סיבה (חובה)', rs)], function (msg) { if (!rs.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } return api('soldiers.setActive', { id: s.id, active: !s.active, expected_updated_at: s.updated_at, reason: rs.value.trim() }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x) + (x.code === 'CONFLICT' ? ' — רעננו את הכרטיס.' : ''); msg.className = 'msg err'; return false; } cache.soldiers = null; toast('הסטטוס עודכן'); reload(); }); }, 'שמירה', !s.active ? false : true); } }));
    /* private notes */
    var nb = h('div', { id: 'notesBox' }), ab = h('div', { id: 'assessBox' }); if (isAdmin()) box.append(sectionHead('הערת מפקד', null), nb); box.append(sectionHead('הערכות מקצועיות', null), ab);
    function loadNotes() { api('notes.list', { courseId: cid, soldierId: s.id }).then(function (r) { nb.replaceChildren(h('button', { class: 'secondary', type: 'button', text: '+ הערה פרטית', onclick: function () { var ta = h('textarea', { id: 'pnTxt' }); dialog('הערה פרטית', [field('הערה', ta)], function (msg) { if (!ta.value.trim()) { msg.textContent = 'הערה ריקה.'; msg.className = 'msg err'; return false; } return api('notes.save', { courseId: cid, data: { soldier_id: s.id, note_text: ta.value.trim() } }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('נשמר'); loadNotes(); }); }, 'שמירה'); } })); if (!r.ok) { nb.append(errBox(r)); return; } if (!(r.data || []).length) nb.append(emptyBox('אין הערות.')); (r.data || []).forEach(function (n) { nb.append(card(n.note_text, fmtD(n.created_at) + (n.revision > 1 ? ' · גרסה ' + n.revision : ''), null)); }); }); }
    function loadAssess() { api('assess.list', { courseId: cid, soldierId: s.id }).then(function (r) { ab.replaceChildren(h('button', { class: 'secondary', type: 'button', text: '+ הערכה', onclick: function () { var st = h('textarea', { id: 'asSt' }), im = h('textarea', { id: 'asIm' }), dm = h('input', { id: 'asDm' }); dialog('הערכת מפקד', [field('חוזקות', st), field('נקודות לשיפור', im), field('תחום', dm)], function (msg) { if (!st.value.trim() && !im.value.trim()) { msg.textContent = 'נדרשת חוזקה או נקודה לשיפור.'; msg.className = 'msg err'; return false; } return api('assess.add', { courseId: cid, data: { soldier_id: s.id, strengths: st.value.trim(), improvement_areas: im.value.trim(), domain: dm.value.trim() } }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('נשמר'); loadAssess(); }); }, 'שמירה'); } })); if (!r.ok) { ab.append(errBox(r)); return; } if (!(r.data || []).length) ab.append(emptyBox('אין הערכות.')); (r.data || []).forEach(function (a) { ab.append(card((a.domain || 'הערכה') + ' · ' + fmtD(a.assessment_date), [a.strengths && 'חוזקות: ' + a.strengths, a.improvement_areas && 'לשיפור: ' + a.improvement_areas].filter(Boolean).join(' | '), null)); }); }); }
    if (isAdmin()) loadNotes(); loadAssess();

  }
  /* Emergency contact — top of the soldier card, admin only (the server's emergency.get is private.read; nothing here widens access). A valid number gets a real tel: link: the phone's dialer opens on tap and the person confirms the call — nothing ever dials by itself. */
  function telHref(raw) { var d = String(raw || '').replace(/[\s\-().]/g, ''); return /^\+?\d{8,15}$/.test(d) ? 'tel:' + d : null; }
  window.__telHref = telHref;   // test hook (pure function)
  function emergencyBlock(s, host) {
    var cid = S.course.id;
    function load() { host.replaceChildren(h('div', { class: 'skeleton', style: 'height:56px' })); api('emergency.get', { courseId: cid, soldierId: s.id }).then(function (r) {
      host.replaceChildren(); if (!r.ok) { host.append(errBox(r, load)); return; } var d = r.data, tel = d.present ? telHref(d.phone) : null;
      var edit = function () { var nm = h('input', { id: 'emN', value: d.name }), rl = h('input', { id: 'emR', value: d.relation }), ph = h('input', { id: 'emP', value: d.phone, inputmode: 'tel', dir: 'ltr' }); dialog('איש קשר לחירום', [field('שם', nm), field('קרבה', rl), field('טלפון', ph)], function (msg) { return api('emergency.set', { courseId: cid, soldierId: s.id, contact: { name: nm.value.trim(), relation: rl.value.trim(), phone: ph.value.trim() } }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('נשמר'); load(); }); }, 'שמירה'); };
      host.append(h('div', { class: 'section' }, [h('h2', { text: 'איש קשר לחירום' }), h('span', { class: 'count', text: 'מנהל בלבד' })]));
      host.append(h('button', { class: 'card', type: 'button', onclick: edit }, [h('div', {}, [h('h3', { text: d.present ? d.name + ' · ' + d.relation : 'לא הוזן איש קשר' }), h('p', { text: d.present ? '' : 'ניתן להזין שם, קרבה וטלפון', dir: 'auto' }), d.present ? h('p', { class: 'em-phone', dir: 'ltr', style: 'text-align:start;font-weight:700;color:#161b20', text: d.phone_display || d.phone }) : null]), h('span', { class: 'arrow', text: d.present ? '✎' : '+' })]));
      if (d.present && tel) host.append(h('div', { class: 'btns', style: 'margin:6px 0 0' }, [h('a', { class: 'primary em-call', id: 'emCall', href: tel, role: 'button', 'aria-label': 'התקשרות אל ' + d.name + ' (' + d.relation + ')', text: '📞 התקשרות' })]));
      else if (d.present) host.append(h('p', { class: 'notice', role: 'status', id: 'emBad', text: 'מספר הטלפון שהוזן אינו תקין — אי אפשר לחייג. אפשר לתקן בעריכה.' }));
    }); }
    load();
  }
  function reasonDialog(title, required, run) {
    var ta = h('textarea', { id: 'reason', 'aria-required': required ? 'true' : 'false' });
    dialog(title, [field(required ? 'סיבה (חובה)' : 'סיבה (לא חובה)', ta)], function (msg) { if (required && !ta.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } return run(ta.value.trim(), msg); }, 'אישור', required);
  }
  function SoldierForm(s) {
    if (!isAdmin()) { toast('עריכת פרטי לוחם — למנהל בלבד', 'err'); return Soldiers(); }
    var edit = !!s, f = h('form', { novalidate: 'true' }), msg = h('div', { role: 'alert' });
    var name = h('input', { id: 'fName', value: s ? s.full_name : '', autocomplete: 'off' }), pn = h('input', { id: 'fPn', inputmode: 'numeric', dir: 'ltr', value: s ? s.personal_number : '', maxlength: '12' }), gender = h('select', { id: 'fGender' }, [h('option', { value: 'M', text: 'זכר' }), h('option', { value: 'F', text: 'נקבה' })]);
    if (s) gender.value = s.gender; var pakal = h('input', { id: 'fPakal', value: s ? s.pakal : '' }), reason = h('input', { id: 'fReason' });
    var dep = h('select', { id: 'fDep' }, ((S.org || {}).departments || []).map(function (d) { return h('option', { value: d.id, text: d.name.replace(/\s*\(זמני\)/, '') }); })), team = h('select', { id: 'fTeam' });
    function teams() { team.replaceChildren.apply(team, (S.org.teams || []).filter(function (t) { return t.department_id === dep.value; }).map(function (t) { return h('option', { value: t.id, text: t.name.replace(/\s*\(זמני\)/, '') }); })); } dep.addEventListener('change', teams); teams();
    var fN = field('שם מלא', name), fP = field('מספר אישי', pn, 'ספרות בלבד, עד 12'), fG = field('מגדר', gender);
    f.append(fN, fP, h('div', { class: 'row2' }, [fG, field('פק״ל', pakal)]));
    if (!edit) f.append(h('div', { class: 'row2' }, [field('מחלקה', dep), field('צוות', team)])); else f.append(field('סיבת העריכה', reason, 'חובה'));
    var save = h('button', { class: 'primary', type: 'submit', text: 'שמירה' }), cancel = h('button', { class: 'secondary', type: 'button', text: 'ביטול', onclick: function () { edit ? go('soldier/' + s.id) : go('soldiers'); } });
    f.append(msg, h('div', { class: 'btns' }, [save, cancel]));
    f.addEventListener('submit', function (e) {
      e.preventDefault(); clearErr(f); msg.className = ''; msg.textContent = ''; var bad = false;
      if (!name.value.trim()) { fieldErr(fN, 'שם מלא הוא שדה חובה.'); bad = true; } if (!/^\d{1,12}$/.test(pn.value.trim())) { fieldErr(fP, 'מספר אישי: ספרות בלבד (עד 12).'); bad = true; }
      if (edit && !reason.value.trim()) { fieldErr(reason.parentNode, 'יש לציין סיבה.'); bad = true; } if (bad) return; busy(save, true, 'שמירה');
      var data = { full_name: name.value.trim(), personal_number: pn.value.trim(), gender: gender.value, pakal: pakal.value.trim() }, p;
      if (edit) { var patch = {}; ['full_name', 'personal_number', 'gender', 'pakal'].forEach(function (k) { if (String(data[k]) !== String(s[k] || '')) patch[k] = data[k]; }); p = api('soldiers.update', { id: s.id, patch: patch, expected_updated_at: s.updated_at, reason: reason.value.trim() }); }
      else { data.department_id = dep.value; data.team_id = team.value; p = api('soldiers.create', { courseId: S.course.id, data: data }); }
      p.then(function (r) { busy(save, false, 'שמירה'); if (!r.ok) { msg.textContent = msgOf(r) + (r.code === 'CONFLICT' ? ' (חזרו לכרטיס לרענון)' : ''); msg.className = 'msg err'; return; } cache.soldiers = null; toast(edit ? 'נשמר' : 'החניך נוסף'); go('soldier/' + (r.data.id || s.id)); });
    });
    mount('soldiers', [h('button', { class: 'back', type: 'button', onclick: function () { cancel.click(); }, text: '→ חזרה' }), h('h1', { class: 'page', text: edit ? 'עריכת חניך' : 'הוספת חניך' }), f], edit ? 'עריכת חניך' : 'הוספת חניך');
  }

  /* ---------- FOLLOW-UPS & TASKS ---------- */
  function Tasks() {
    /* The "מעקבים" tab shows ONLY trainee follow-ups. Management tasks live in "ניהול וישיבות" (#/mgmt) and never mix with trainee data. */
    var body = h('div', { 'aria-live': 'polite', id: 'fuBody' });
    mount('soldiers', [h('button', { class: 'back', type: 'button', id: 'fuBack', onclick: function () { go('soldiers'); }, text: '→ חזרה לחניכים' }), sectionHead('מעקבים אישיים', 'מעקבי חניכים · נתונים סינתטיים'), body], 'מעקבים אישיים'); S.reloadTasks = function () { load(); };
    function load() {
      body.replaceChildren(skeleton(3));
      Promise.all([api('followups.list', { courseId: S.course.id, opts: {} }), cache.soldiers ? Promise.resolve({ ok: true, data: cache.soldiers }) : api('soldiers.list', { courseId: S.course.id, opts: {} })]).then(function (r) {
        if (!r[0].ok) { if (r[0].code === 'FORBIDDEN') { body.replaceChildren(emptyBox('מעקבי חניכים זמינים לבעלי הרשאה מתאימה בלבד. המשימות שלך מופיעות ב״ניהול וישיבות״.'), h('div', { class: 'btns' }, [h('button', { class: 'primary', type: 'button', id: 'fuToMgmt', text: 'מעבר ל״ניהול וישיבות״', onclick: function () { go('mgmt'); } })])); return; } body.replaceChildren(errBox(r[0], load)); return; } if (r[1].ok) cache.soldiers = r[1].data; var by = {}; (cache.soldiers || []).forEach(function (x) { by[x.id] = x; });
        var add = h('button', { class: 'primary', type: 'button', id: 'fuAdd', text: '+ מעקב חדש', onclick: function () { FollowForm(); } }), rows = r[0].data;
        body.replaceChildren(h('div', { class: 'btns', style: 'margin-top:0' }, [add]));
        if (!rows.length) { body.append(emptyBox('אין מעקבים אישיים. אפשר ליצור את הראשון.')); return; }
        rows.forEach(function (f) { var who = by[f.soldier_id], st = f.status === 'open' ? status('פתוח', true) : status(f.status === 'done' ? 'הושלם' : 'בוטל');
            body.append(card(f.what_to_check, (who ? who.full_name : 'חניך') + (f.due_date ? ' · עד ' + f.due_date : ''), st, f.status === 'open' ? function () { dialog('עדכון מעקב', [h('p', { text: f.what_to_check, class: 'muted' })], function (msg) { return api('followups.update', { id: f.id, patch: { status: 'done' } }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('המעקב סומן כהושלם'); load(); }); }, 'סימון כהושלם'); } : null)); });
        });
    }
    load();
  }
  function taskLabel(s) { return { open: 'פתוחה', in_progress: 'בטיפול', waiting: 'ממתינה', completed: 'הושלמה', cancelled: 'בוטלה' }[s] || s; }
  function TaskStatus(t) {
    var sel = h('select', { id: 'tsel' }, ['open', 'in_progress', 'waiting', 'completed', 'cancelled'].map(function (v) { return h('option', { value: v, text: taskLabel(v) }); })); sel.value = t.status; var note = h('textarea', { id: 'tnote' });
    var det = h('div', { 'aria-live': 'polite' }); api('tasks.get', { id: t.id }).then(function (r) { if (!r.ok) return; var d = r.data || {}; det.append(h('p', { class: 'muted', text: (d.assignee_email || t.assignee_email || '') + (d.due_date ? ' · עד ' + String(d.due_date).slice(0, 10) : '') + (d.notes ? ' · ' + d.notes : '') })); (d.history || []).slice(0, 5).forEach(function (e) { det.append(h('p', { class: 'muted', text: (e.at ? String(e.at).slice(0, 10) + ' · ' : '') + (e.to_status || e.status || '') + (e.note ? ' — ' + e.note : '') })); }); });
    if (t.meeting_id && D.meetings) det.append(h('button', { class: 'secondary', type: 'button', id: 'taskMeeting', text: 'פתיחת סיכום הישיבה' + (t.meeting_subject ? ': ' + t.meeting_subject : ''), onclick: function () { document.querySelectorAll('dialog').forEach(function (x) { x.close(); }); D.meetings.lists[0].click({ id: t.meeting_id, subject: t.meeting_subject || 'סיכום', meeting_at: '' }); } }));
    dialog(t.title, [det, field('סטטוס', sel), field('הערה', note)], function (msg) { return api('tasks.setStatus', { id: t.id, status: sel.value, note: note.value, expected_version: t.version }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('הסטטוס עודכן'); Tasks(); }); }, 'עדכון');
  }
  function FollowForm(presetSoldier) {
    var f = h('form', { novalidate: 'true' }), msg = h('div', { role: 'alert' }), sol = h('select', { id: 'fuS' }, [h('option', { value: '', text: 'בחרו חניך…' })].concat((cache.soldiers || []).filter(function (x) { return x.active; }).map(function (x) { return h('option', { value: x.id, text: x.full_name }); })));
    if (presetSoldier) sol.value = presetSoldier; var what = h('input', { id: 'fuW' }), due = h('input', { id: 'fuD', type: 'date' }), save = h('button', { class: 'primary', type: 'submit', text: 'שמירה' }); var a = field('חניך', sol), b = field('מה לבדוק', what), c = field('תאריך', due);
    f.append(a, b, c, msg, h('div', { class: 'btns' }, [save, h('button', { class: 'secondary', type: 'button', text: 'ביטול', onclick: function () { history.length > 1 ? history.back() : go('followups'); } })]));
    f.addEventListener('submit', function (e) { e.preventDefault(); clearErr(f); var bad = false; if (!sol.value) { fieldErr(a, 'יש לבחור חניך.'); bad = true; } if (!what.value.trim()) { fieldErr(b, 'יש לציין מה לבדוק.'); bad = true; } if (bad) return; busy(save, true, 'שמירה');
      var data = { soldier_id: sol.value, what_to_check: what.value.trim() }; if (due.value) data.due_date = due.value;
      api('followups.create', { courseId: S.course.id, data: data }).then(function (r) { busy(save, false, 'שמירה'); if (!r.ok) { msg.textContent = msgOf(r); msg.className = 'msg err'; return; } toast('המעקב נשמר'); S.seg = 'follow'; go(presetSoldier ? 'soldier/' + presetSoldier : 'followups'); }); });
    mount('soldiers', [h('button', { class: 'back', type: 'button', onclick: function () { history.length > 1 ? history.back() : go('followups'); }, text: '→ חזרה' }), h('h1', { class: 'page', text: 'מעקב חדש' }), f], 'מעקב חדש');
  }

  /* ---------- MORE ---------- */
  /* V3: professional-only discoverability. Legacy routes remain for rollback,
     but general meetings, CRM tasks, medical and document hubs are not advertised. */
  var DOMAINS = [
    ['ציונים והתקדמות', [
      ['🧭', 'ניווטים', 'הזנה, ציונים והשוואה', 'd/nav', true],
      ['🏃', 'כש״ג', 'תוצאות וביצועים לפי רכיב', 'd/fitness', true],
      ['🎯', 'קליעה', 'אירועי קליעה ותאריכי מטווחים', 'd/mk', true],
      ['📝', 'מבחנים', 'מועדים וציונים סופיים', 'd/exams', true],
      ['🥾', 'מסעות', 'השתתפות ומדדים מקצועיים', 'd/marches', true],
      ['📅', 'נוכחות', 'נוכחות באירועים מקצועיים בלבד', 'd/attendance', true],
      ['🎖', 'הסמכות', 'הסמכות מקצועיות', 'd/qual', true]
    ]],
    ['תובנות, דוחות וכרטיסים', [
      ['◈', 'מרכז תובנות ודוחות', 'מדדים, מגמות ודוחות מקצועיים', 'insight', true],
      ['📄', 'דוחות וייצוא', 'תצוגה מקדימה וייצוא בהתאם להרשאה', 'd/reports', true],
      ['📊', 'תמונת מצב קבוצתית', 'ניתוח בהיקף ההרשאה', 'd/insights', true],
      ['🎯', 'ניתוח קליעה', 'ניתוח ציוני מטווח', 'insight/shoot', true],
      ['🏃', 'ניתוח כש״ג', 'התפלגויות ומגמות', 'insight/fit', true],
      ['📘', 'טבלאות ייחוס לכש״ג', 'טבלאות הניקוד ומצב אישורן — לקריאה בלבד', 'd/fitref', true],
      ['👥', 'כרטיסי לוחמים', 'פרטים, ציר זמן מקצועי והערות מפקד', 'soldiers', true],
      ['✉', 'טופס קליטת לוחם', 'טפסים ואישור פרטים', 'd/forms', true],
      ['🗒', 'הערות מפקד', 'הערות מקצועיות בהרשאה בלבד', 'd/notes', true]
    ]],
    ['ניהול מערכת', [
      ['🔐', 'משתמשים והרשאות', 'חשבונות והרשאות מפקדים', 'd/admin', true],
      ['🧩', 'שיוך מפקדים ללוחמים', 'שיוך לפי מסגרת והרשאה', 'd/assign', true],
      ['🏷', 'הגדרת מסגרות', 'שיוכים ושמות', 'd/org', true],
      ['⚙', 'הגדרות מקצועיות', 'הגדרות הקורס וכללי הניקוד', 'd/settings', true],
      ['🧮', 'טבלאות ניקוד', 'עדכון גרסאות ניקוד מאושר', 'd/fitadmin', true],
      ['✔', 'אישור תיקונים', 'בקשות תיקון תוצאות', 'd/corrections', true],
      ['📜', 'יומן פעילות', 'היסטוריית עדכונים', 'd/audit', true],
      ['💾', 'גיבוי ובדיקות מערכת', 'גיבוי, שחזור ואימות מערכת למנהל', 'd/backup', true]
    ]]
  ];
  function More() {
    var morePanel, toolsMounted = false, showMoreTools = function () {}, jump = h('button', { class: 'secondary', type: 'button', id: 'moreToolsJump', text: 'כלים וחשבון', onclick: function () {
      if (!morePanel || !morePanel.isConnected) return;
      if (morePanel.hidden) { morePanel.hidden = false; jump.textContent = 'כלים וחשבון'; window.scrollTo(0, 0); return; }
      if (!toolsMounted) { morePanel.hidden = true; jump.textContent = 'תמונת מצב'; showMoreTools(); }
      var t = document.getElementById('moreTools'); if (t) { t.setAttribute('tabindex', '-1'); t.scrollIntoView({ block: 'start' }); t.focus({ preventScroll: true }); }
    } }), header = h('div', { class: 'dashboard-top' }, [h('h1', { class: 'page ci-title', text: 'תמונת מצב' }), jump]);
    function mountMore(toolNodes) {
      showMoreTools = function () {
        if (toolsMounted || !morePanel || !morePanel.isConnected) return;
        toolsMounted = true; view.append.apply(view, toolNodes.filter(Boolean));
        if (!REDUCED) requestAnimationFrame(reveal);
      };
      morePanel = courseReportPanel('all', false, true, showMoreTools);
      mount('more', [header, morePanel], 'עוד');
    }
    var nodes = [sectionHead('תובנות ודוחות', null), card('מרכז התובנות והדוחות', 'תוצאות, השוואות והפקת דוח מקצועי מתוך נתוני הקורס', uiIcon('insight'), function () { go('insight'); }), card('מגמות וניתוח קורס', 'העמקה במדדי ניווט, כש״ג, מבחנים וקליעה בהתאם להרשאות', uiIcon('reports'), function () { go('d/insights'); }), sectionHead('כל המקצועות והכלים', null, 'moreTools')], q = h('input', { class: 'search', type: 'search', placeholder: 'חיפוש תחום…', 'aria-label': 'חיפוש תחום', autocomplete: 'off' }), out = h('div', { class: 'more-groups', 'aria-live': 'polite' });
    if (S.courses.length > 1) { var sel = h('select', { id: 'courseSel', 'aria-label': 'קורס' }, S.courses.map(function (c) { return h('option', { value: c.id, text: c.name }); })); sel.value = S.course.id; sel.addEventListener('change', function () { S.course = S.courses.filter(function (c) { return c.id === sel.value; })[0]; cache.soldiers = null; loadContext().then(function () { toast('הקורס הוחלף'); More(); }); }); nodes.push(field('קורס פעיל', sel)); }
    nodes.push(q, out);
    function draw() {
      var t = q.value.trim(); out.replaceChildren();
      DOMAINS.forEach(function (g) { if (g[0] === 'ניהול מערכת' && !isAdmin()) return; var items = g[1].filter(function (i) { return (i[3] !== 'd/access' || (C.mode === 'server' && isAdmin())) && (!t || (i[1] + ' ' + i[2]).includes(t)); }); if (!items.length) return; var group = h('section', { class: 'more-group' }), groupList = h('div', { class: 'more-group-list' }); group.append(sectionHead(g[0], null), groupList); out.append(group);
        items.forEach(function (i) { var right = i[4] ? h('span', { class: 'arrow', text: '←' }) : h('span', { class: 'badge', text: 'בהכנה' });
          var d = h('div', { class: 'tile' }, [h('i', { 'aria-hidden': 'true' }, [uiIcon(iconFor(i[3]))]), h('div', {}, [h('h3', { text: i[1] }), h('p', { text: i[4] ? i[2] : i[2] + ' · טרם הועבר למסך מובנה' })])]);
          var b = h('button', { class: 'card more-item' + (i[4] ? '' : ' off'), type: 'button', 'aria-disabled': i[4] ? null : 'true', onclick: function () { if (i[4]) go(i[3] === 'd/forms' && C.cf && isAdmin() ? 'intake-admin' : i[3]); else toast('המסך הזה עדיין בהכנה', 'err'); } }, [d, right]); groupList.append(b); }); });
      if (!out.children.length) out.append(emptyBox('לא נמצא תחום תואם.'));
    }
    q.addEventListener('input', draw); draw();
    if (C.mode === 'server') { var me = C.me || {}, RN = { admin: 'מנהל', commander: 'מפקד', viewer: 'צפייה בלבד', user: 'מפקד' };
      mountMore(nodes.concat([h('div', {}, [sectionHead('חשבון', null), card(me.name || 'משתמש', 'תפקיד: ' + (RN[me.role] || me.role) + (me.role === 'viewer' ? ' · אי אפשר לבצע שינויים' : ''), uiIcon('people')), card('סביבת בדיקה פרטית', 'נתונים סינתטיים בלבד · אין אימות בעלות על מספר הטלפון · לא לשימוש מבצעי', uiIcon('shield')),
        h('div', { class: 'btns' }, [h('button', { class: 'secondary', id: 'logout', type: 'button', text: 'התנתקות', onclick: function () { C.logout(); } })])])])); return; }
    var foot = h('div', {}, [sectionHead('מידע', null), card('התקנה במסך הבית', 'Safari ← שיתוף ← הוסף למסך הבית', uiIcon('phone')), card('סביבת הדגמה', 'ללא התחברות, ללא שרת, ללא נתוני אמת — הנתונים נשמרים במכשיר הזה בלבד', uiIcon('shield')),
      h('div', { class: 'btns' }, [h('button', { class: 'secondary', type: 'button', text: 'איפוס הדגמה', onclick: function () { dialog('איפוס נתוני הדגמה', [h('p', { text: 'כל הנתונים שהוזנו בדפדפן הזה יוחלפו בנתוני הדגמה מקוריים. לפני כן נשמר עותק אחד של המצב הנוכחי באותו דפדפן בלבד (לא בשרת ולא במכשיר אחר), וניתן לשחזר אותו מהמסך הזה. הגיבוי הוא תא יחיד: איפוס נוסף ידרוס אותו.' }), (C.hasPrev && C.hasPrev()) ? h('p', { class: 'msg err', role: 'alert', text: 'שימו לב: כבר קיים עותק קודם מהאיפוס האחרון, והאיפוס הזה יחליף אותו. כדי לשמור אותו, שחזרו אותו קודם או ייצאו לקובץ ממסך זה.' }) : null, h('p', { class: 'muted', text: 'לשמירה לטווח ארוך השתמשו ב"ייצוא נתוני הדגמה לקובץ" לפני האיפוס.' })], function () { C.reset(); }, 'איפוס (עם גיבוי)', true); } }), (C.hasPrev && C.hasPrev()) ? h('button', { class: 'secondary', type: 'button', id: 'demoRestore', text: 'שחזור לפני האיפוס האחרון', onclick: function () { C.restorePrev(); } }) : null, (C.exportData && C.mode !== 'server') ? h('button', { class: 'secondary', type: 'button', id: 'demoExport', text: 'ייצוא נתוני הדגמה לקובץ', onclick: function () { var d = C.exportData(); if (!d) { toast('אין נתונים לייצוא', 'err'); return; } var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([d], { type: 'application/json' })); a.download = 'maslul-demo-state.json'; a.rel = 'noopener'; document.body.append(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500); toast('הקובץ יורד'); } }) : null, h('button', { class: 'secondary', id: 'role-switch', type: 'button', text: 'תפקיד הדגמה: ' + (C.role === 'commander' ? 'מפקד' : 'מנהל') + ' — החלפה', onclick: function () { C.as(C.role === 'commander' ? 'admin' : 'commander'); } }), h('button', { class: 'secondary', id: 'refresh-app', type: 'button', text: 'בדיקת עדכון', onclick: function () { if (navigator.serviceWorker) navigator.serviceWorker.getRegistration().then(function (registration) { return registration?.update(); }).finally(function () { var url = new URL(location.href); url.searchParams.set('v', String(Date.now())); location.replace(url); }); else location.reload(); } })]),
      h('p', { class: 'muted', text: 'הגרסה המחוברת תדרוש הרשמה ואישור מנהל, הרשאות צד שרת ואבטחת PIN. אלה אינם חלק מהדגמה זו.' }), (function () { var m = document.querySelector('meta[name="maslul-build"]'); return m && m.content ? h('p', { class: 'muted', id: 'buildId', text: 'גרסת קוד: ' + m.content.slice(0, 12) }) : null; })()].filter(Boolean));
    mountMore(nodes.concat([foot]));
  }

  /* ---------- ATTENDANCE (read) & ALERTS (read) ---------- */
  function Attendance() {
    /* One canonical attendance screen: the domain view already supports creating an event
       with a missing-trainee roster; never strand navigation in the old read-only prototype. */
    return Domain('attendance');
  }
  function Alerts() {
    var body = h('div', { 'aria-live': 'polite' }); mount('more', [h('button', { class: 'back', type: 'button', onclick: function () { go('more'); }, text: '→ חזרה ל"עוד"' }), sectionHead('התראות', null), body], 'התראות');
    body.append(skeleton(3)); api('alerts.list', { courseId: S.course.id, opts: {} }).then(function (r) {
      if (!r.ok) { body.replaceChildren(errBox(r, Alerts)); return; } var rows = r.data.alerts || r.data || []; body.replaceChildren(); if (!rows.length) { body.append(emptyBox('אין התראות פתוחות.')); return; }
      rows.slice(0, 50).forEach(function (a) { body.append(card(a.title || a.message || a.type || 'התראה', a.detail || a.soldier_name || '', status(a.severity === 'red' ? 'אדום' : 'צהוב', a.severity === 'red'))); });
    });
  }

/*DOMAINS*/
  /* Cloudflare shared TEST — manager-only intake, existing application and canonical records. */
  function IntakeAdmin() {
    if (!C.cf || !isAdmin()) { toast('קליטת חניכים בקישור — למנהל בלבד.', 'err'); return More(); }
    var cid=S.course.id, org=S.org||{}, offset=0, page=h('div',{'aria-live':'polite',id:'intakeRequests'}), linkBox=h('div',{'aria-live':'polite'});
    var dep=h('select',{id:'intakeDep'},[h('option',{value:'',text:'בחרו מחלקה'})].concat((org.departments||[]).map(function(d){return h('option',{value:d.id,text:depName(d.id)});}))),
      team=h('select',{id:'intakeTeam'}), days=h('select',{id:'intakeDays'},[1,3,7].map(function(n){return h('option',{value:n,text:n===1?'יום אחד':n+' ימים'});}));days.value='3';
    function changeTeams(){team.replaceChildren(h('option',{value:'',text:'כל המחלקה — שיוך בעת אישור'}));(org.teams||[]).filter(function(t){return t.department_id===dep.value;}).forEach(function(t){team.append(h('option',{value:t.id,text:t.name}));});}
    if((org.departments||[]).length===1)dep.value=org.departments[0].id;dep.addEventListener('change',changeTeams);changeTeams();
    var issue=h('button',{type:'submit',class:'primary',id:'intakeIssue',text:'יצירת קישור קבוצתי'}), msg=h('div',{role:'alert'}), form=h('form',{class:'card',style:'display:block'},[field('מחלקה',dep),field('מסגרת הקליטה',team),field('תוקף הקישור',days),msg,issue]);
    var get=function(path,args){return C.gw('GET','/admin/intake/'+path+'?'+Object.keys(args).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(args[k]);}).join('&'));};
    var post=function(path,body){return C.gw('POST','/admin/intake/'+path,body);};
    function scope(r){var t=(org.teams||[]).find(function(t){return t.id===r.teamId;});return [depName(r.departmentId),t?t.name:'כל המחלקה'].filter(Boolean).join(' · ');}
    function when(n){return new Date(n).toLocaleString('he-IL',{dateStyle:'short',timeStyle:'short'});}
    function error(el,r){el.textContent=msgOf(r);el.className='msg err';}
    form.addEventListener('submit',function(e){
      e.preventDefault();if(issue.disabled)return;msg.textContent='';msg.className='';
      if(!dep.value){error(msg,{message:'בחרו מחלקה.'});return;}
      busy(issue,true,'יצירת קישור קבוצתי');linkBox.replaceChildren();
      post('create',{courseId:cid,departmentId:dep.value,teamId:team.value,days:Number(days.value),mode:'group'}).then(function(r){
        busy(issue,false,'יצירת קישור קבוצתי');if(!r.ok){error(msg,r);load();return;}
        var url=location.origin+'/intake-form.html#'+r.token, inp=h('input',{id:'intakeLink',readonly:true,value:url,dir:'ltr','aria-label':'קישור קבוצתי למילוי'});
        var copy=h('button',{class:'primary',type:'button',text:'העתקת קישור',onclick:function(){
          if(navigator.clipboard)navigator.clipboard.writeText(url).then(function(){toast('הקישור הועתק');},function(){inp.focus();inp.select();toast('אפשר להעתיק את הכתובת המסומנת');});else{inp.focus();inp.select();toast('אפשר להעתיק את הכתובת המסומנת');}
        }});
        linkBox.replaceChildren(h('div',{class:'card',style:'display:block'},[h('h3',{text:'הקישור מוכן לשליחה'}),h('p',{text:'תוקף עד '+when(r.expiresAt)+' · מוצג פעם אחת בלבד. שלחו לכל חברי הקבוצה לבדיקה סינתטית; כל אחד ממלא פעם אחת.'}),inp,h('div',{class:'btns'},[copy,h('a',{class:'secondary',href:url,target:'_blank',rel:'noopener noreferrer',text:'פתיחת הטופס',style:'display:inline-flex;align-items:center;justify-content:center;min-height:44px'})])]));
        offset=0;load();
      });
    });
    function review(item){
      get('detail',{courseId:cid,id:item.id}).then(function(r){
        if(!r.ok){toast(msgOf(r),'err');load();return;}var d=r.item.data;
        var content=[h('p',{class:'muted',text:scope(item)}),field('שם מלא',h('input',{readonly:true,value:d.full_name})),field('מספר אישי',h('input',{readonly:true,value:d.personal_number,dir:'ltr'})),h('p',{text:'מגדר: '+(d.gender==='M'?'זכר':'נקבה')}),h('p',{text:'תאריך גיוס: '+(d.enlistment_date||'לא הוזן')}),h('p',{text:'פק״ל: '+(d.pakal||'לא הוזן')})];
        if(d.contact)content.push(h('h3',{text:'איש קשר לחירום — פרטי'}),h('p',{text:d.contact.name+' · '+d.contact.relation}),h('p',{text:d.contact.phone,dir:'ltr'}));
        var assign=null;if(!item.teamId){assign=h('select',{id:'intakeReviewTeam'},[h('option',{value:'',text:'בחרו שיוך אישי'})].concat((org.teams||[]).filter(function(t){return t.department_id===item.departmentId;}).map(function(t){return h('option',{value:t.id,text:t.name});})));content.push(field('שיוך אישי לצוות המפקד',assign));}
        content.push(h('p',{class:'hint',text:'אישור ייצור כרטיס חניך חדש במסגרת שנבחרה. אם המספר האישי קיים כבר, הפעולה תיחסם.'}));
        dialog('אישור בקשת קליטה',content,function(m){if(assign&&!assign.value){error(m,{message:'יש לבחור שיוך אישי לפני האישור.'});return false;}var args={id:item.id,courseId:cid};if(assign)args.teamId=assign.value;return post('approve',args).then(function(x){
          if(!x.ok){error(m,x);return false;}cache.soldiers=null;toast('החניך נקלט');go('soldier/'+x.soldierId);
        });},'אישור ויצירת כרטיס');
      });
    }
    function decide(item,kind){
      var reject=kind==='reject';dialog(reject?'דחיית בקשה':'ביטול קישור',[h('p',{text:reject?'הבקשה תימחק מתור הקליטה, ללא יצירת כרטיס.':'הקישור יפסיק לקבל בקשות חדשות. בקשות שכבר התקבלו יישארו לבדיקה.'})],function(m){return post(kind,{id:item.id,courseId:cid}).then(function(r){if(!r.ok){error(m,r);return false;}toast(reject?'הבקשה נדחתה':'הקישור בוטל');offset=0;load();});},reject?'דחייה':'ביטול קישור',true);
    }
    function load(){
      page.replaceChildren(skeleton(2));get('list',{courseId:cid,offset:offset}).then(function(r){
        if(!page.isConnected)return;page.replaceChildren();
        if(!r.ok){page.append(errBox(r,load));return;}
        if(!r.items.length)page.append(emptyBox('אין בקשות וקישורים פתוחים בעמוד זה.'));
        r.items.forEach(function(item){
          var pending=item.state==='pending', box=h('div',{class:'card',style:'display:block'},[h('h3',{text:pending?item.name:(item.kind==='group'?'קישור קבוצתי פתוח':'קישור אישי טרם נוצל')}),h('p',{class:'muted',text:scope(item)+' · '+(pending?'התקבל '+when(item.submittedAt):'תוקף עד '+when(item.expiresAt))}),h('div',{class:'btns'},[pending?h('button',{class:'primary',type:'button',text:'בדיקה ואישור',onclick:function(){review(item);}}):null,h('button',{class:'secondary',type:'button',text:pending?'דחייה':'ביטול קישור',onclick:function(){decide(item,pending?'reject':'revoke');}})])]);page.append(box);
        });
        if(offset||r.hasMore)page.append(h('div',{class:'btns'},[offset?h('button',{class:'secondary',type:'button',text:'לעמוד הקודם',onclick:function(){offset=Math.max(0,offset-10);load();}}):null,r.hasMore?h('button',{class:'secondary',type:'button',text:'לעמוד הבא',onclick:function(){offset+=10;load();}}):null]));
      });
    }
    mount('soldiers',[h('button',{class:'back',type:'button',text:'→ חזרה לכרטיסי חניכים',onclick:function(){go('soldiers');}}),h('h1',{class:'page',text:'קליטה קבוצתית בקישור'}),h('p',{class:'muted',text:'בחרו מחלקה, צרו קישור אחד ושלחו לחניכים. את השיוך האישי אפשר להשלים באישור. כל חניך ממלא פעם אחת; רק אישור שלכם ייצור כרטיס. נתונים סינתטיים בלבד.'}),form,linkBox,sectionHead('בקשות קליטה וקישורים פתוחים',null),h('button',{type:'button',class:'secondary',text:'רענון בקשות',onclick:function(){offset=0;load();}}),page,h('button',{class:'linkbtn',type:'button',text:'הזנה ידנית של חניך',onclick:function(){go('soldier-new');}}),h('button',{class:'linkbtn',type:'button',text:'טפסי עדכון חניך קיים (מסלול קודם)',onclick:function(){go('d/forms');}})],'קליטה קבוצתית');load();
  }

  /* ---------- router ---------- */
  var ROUTES = { home: Home, soldiers: Soldiers, tasks: Tasks, more: More, attendance: Attendance, alerts: Alerts, 'soldier-new': function () { SoldierForm(null); } };
  function render() {
    if (curKey) scrollMem[curKey] = window.scrollY;
    navPop = !!(history.state && history.state.mv); try { history.replaceState({ mv: ++navSeq }, ''); } catch (e) {} dlgGuard.mv = navSeq; dlgGuard.idx = entryIdx();
    var r = (location.hash || '#/home').replace(/^#\//, ''), top = $('#ctx'); if (top) top.textContent = ctxLine();
    if (!S.course) { var adm = C.cf && isAdmin(), emp = [h('div', { class: 'hero' }, [h('small', { text: adm ? 'שלב ראשון' : 'ממתינים להגדרה' }), h('h1', { text: adm ? 'הסביבה מוכנה — חסר רק קורס' : 'עדיין אין קורס זמין עבורכם' }),
        h('p', { id: 'heroWhy', text: adm ? 'אין עדיין נתונים בסביבת הבדיקה המשותפת. טענו קורס סינתטי כדי שכל ארבע הלשוניות יתמלאו בנתונים מומצאים, ואז אפשר להזמין מפקדים.' : 'החשבון שלכם פעיל, אך המנהל טרם שייך אתכם לקורס. פנו אליו; לא נדרשת פעולה נוספת מצדכם.' })])];
      if (adm) { emp[0].append(h('button', { class: 'primary', id: 'seedBtn', type: 'button', text: 'טעינת קורס סינתטי (נתונים מומצאים בלבד)', onclick: function () { this.disabled = true; this.setAttribute('aria-busy', 'true'); var b = this; api('gw:seed', {}).then(function (x) { if (!x.ok) { b.disabled = false; b.removeAttribute('aria-busy'); toast(msgOf(x), 'err'); return; } toast('הקורס הסינתטי נטען'); location.reload(); }); } }));
        emp.push(sectionHead('מה יקרה אחרי הטעינה', null), card('חניכים וצוותים', 'רשימה, חיפוש וסינון לפי מחלקה', null), card('תוצאות מקצועיות', 'הזנת ניווט, כש״ג, מבחנים וקליעה; כרטיסי לוחמים ותובנות', null), card('הזמנת מפקדים', 'בלשונית "עוד" → אישור בקשות; כל מפקד רואה רק את הצוות שלו', null)); }
      mount('home', emp); return; }
    var mevt = /^mk-event\/(.+)$/.exec(r); if (mevt) return MarksmanshipOpen(decodeURIComponent(mevt[1]));
    var m = /^soldier\/(.+)$/.exec(r); if (m) return SoldierCard(m[1]); var mt = /^meeting\/(.+)$/.exec(r); if (mt) return MeetingView(mt[1]); if (r === 'intake-admin') return IntakeAdmin(); if (r === 'mgmt') return Mgmt(); if (r === 'entry') return EntryHub(); if (r === 'insight') return InsightHub(); if(r==='insight/period') return PeriodicInsight(); if (r === 'insight/shoot') return ShootInsight(); if (r === 'insight/fit') return FitInsight(); var ie = /^insight\/exam\/([A-Za-z0-9-]+)$/.exec(r); if (ie) return ExamInsight(ie[1]); var ci = /^insight\/course(?:\/([a-z]+))?$/.exec(r); if (ci) return CourseInsight(ci[1] || 'all'); var ni = /^insight\/nav\/([^\/]+)\/(\d{4}-\d{2}-\d{2})(?:\/([^\/]+))?$/.exec(r); if (ni) return NavInsight(ni[1], ni[2], ni[3]); if (r === 'followups' || r === 'tasks') return Tasks(); var fn = /^followup-new\/(.+)$/.exec(r); if (fn) return FollowForm(fn[1]); var dm = /^d\/([a-z]+)(?:\/(\d+))?$/.exec(r); if (dm) return dm[2] === undefined ? Domain(dm[1]) : DomainForm(dm[1], +dm[2]); (ROUTES[r] || Home)();
  }
  /* Read warm-up (server mode only): the data a tab needs is requested on touch-down (before the click completes) and once when the app is ready; the client's short read memo hands it over, so the screen paints real content instead of a skeleton. Reads only, same arguments as the screens use. */
  var WARM = { soldiers: [['soldiers.list', { opts: {} }]] };
  function warm(tab) { if (C.mode !== 'server' || !S.course || !WARM[tab]) return; WARM[tab].forEach(function (w) { var a = { courseId: S.course.id, opts: w[1].opts }; api(w[0], a, 'direct'); }); }
  document.querySelectorAll('.tab').forEach(function (b) { b.addEventListener('pointerdown', function () { warm(b.dataset.go); }, { passive: true }); b.addEventListener('click', function () { go(b.dataset.go); }); });
  window.addEventListener('hashchange', function () { if (dlgGuard.skip > 0) { dlgGuard.skip--; return; } render(); });
  window.__app = { api: function (m, a) { return api(m, a, 'direct'); },   /* test hook: calls through it are recorded as DIRECT (not UI) in the evidence ledger */ state: S, insightProvider: INSIGHT, groupSafePayload: groupSafePayload };
  view.replaceChildren(skeleton(3));
  C.ready.then(loadContext).then(function () { $('#ctx').textContent = ctxLine(); render(); setTimeout(function () { warm('soldiers'); }, 400); }).catch(function (e) { view.replaceChildren(errBox(e && e.message ? e : { message: 'לא ניתן לטעון את האפליקציה.' }, function () { location.reload(); })); });
})();
