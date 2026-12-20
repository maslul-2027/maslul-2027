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
  var view = $('#view'), toastT, bulkLeave = null;
  /* connectivity: a saved-state is only ever shown after a real server answer; while offline say so, plainly */
  (function () { function sync() { var b = document.getElementById('offBar'); if (navigator.onLine === false) { if (!b) { b = document.createElement('div'); b.id = 'offBar'; b.setAttribute('role', 'status'); b.style.cssText = 'position:sticky;top:0;z-index:30;background:#9d202b;color:#fff;padding:8px 14px;text-align:center;font-size:14px'; b.textContent = 'אין חיבור — שינויים לא יישמרו עד שהחיבור יחזור'; document.body.prepend(b); } } else if (b) b.remove(); } window.addEventListener('offline', sync); window.addEventListener('online', sync); })();
  function toast(msg, kind) { var o = $('.toast'); if (o) o.remove(); var t = h('div', { class: 'toast', role: kind === 'err' ? 'alert' : 'status', text: msg }); if (kind === 'err') t.style.background = '#9d202b'; document.body.append(t); clearTimeout(toastT); toastT = setTimeout(function () { t.remove(); }, 3200); }
  var GW = { pending: ['GET', '/admin/pending', 'pending'], users: ['GET', '/admin/users', 'users'], approve: ['POST', '/admin/approve'], reject: ['POST', '/admin/reject'], revoke: ['POST', '/admin/revoke'], 'set-scope': ['POST', '/admin/set-scope'], 'set-active': ['POST', '/admin/set-active'], reset: ['POST', '/admin/reset'], seed: ['POST', '/admin/seed-administrative-synthetic'] };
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
  var scrollMem = Object.create(null), curKey = null, navPop = false, forceTop = false, userScrolled = false, ROOTS = /^#\/(home|soldiers|entry|more)?$/;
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
    return Promise.all([api('whoAmI', {}, 'fresh'), api('courses.list', {}, 'fresh')]).then(function (r) {
      if (!r[0].ok) throw r[0]; if (!r[1].ok) throw r[1]; S.who = r[0].data; S.courses = r[1].data;
      if (!S.course || !S.courses.some(function (c) { return c.id === S.course.id; })) S.course = S.courses[0] || null;
      if (!S.course) return null; return api('courses.org', { courseId: S.course.id }).then(function (o) { if (!o.ok) throw o; S.org = o.data; S.mine = null; });
    });
  }
  function ctxLine() { if (C.mode === 'server') return 'מסלול 2027 · סביבת בדיקה פרטית · נתונים סינתטיים' + (C.me && C.me.role === 'viewer' ? ' · צפייה בלבד' : ''); return 'פיילוט מסלול 2027 · סביבת תצוגה בלבד'; }
  function depName(id) { var d = ((S.org || {}).departments || []).filter(function (x) { return x.id === id; })[0]; return d ? d.name.replace(/\s*\(זמני\)/, '') : ''; }

  /* ---------- TRAINEES ---------- */
  var cache = { soldiers: null };
  /* design system v2: initials avatar (decorative, aria-hidden) — a stable hue per soldier id so rows are scannable without reading every name */
  function avatar(name, id, big) { var w = String(name || '?').trim().split(/\s+/), t = (w[0] || '?').charAt(0) + (w[1] ? w[1].charAt(0) : ''), hue = 0, k = String(id || name); for (var i = 0; i < k.length; i++) hue = (hue * 31 + k.charCodeAt(i)) % 360; return h('span', { class: 'av' + (big ? ' av-lg' : ''), 'aria-hidden': 'true', style: '--hue:' + hue, text: t }); }
  function Soldiers() {
    var q = h('input', { class: 'search', id: 'q', type: 'search', placeholder: 'חיפוש לפי שם, מספר אישי או מחלקה…', 'aria-label': 'חיפוש חניכים', autocomplete: 'off', value: S.q }), list = h('div', { id: 'people', 'aria-live': 'polite' }), count = h('span', { class: 'count', id: 'count', text: '' });
    var chips = h('div', { class: 'filters', role: 'group', 'aria-label': 'סינון לפי מחלקה' });
    function chip(label, val) { return h('button', { class: 'chip' + (S.filter === val ? ' active' : ''), type: 'button', 'aria-pressed': S.filter === val ? 'true' : 'false', onclick: function () { S.filter = val; chips.replaceChildren.apply(chips, mk()); draw(); } , text: label }); }
    function mk() { return [chip('הכול', 'all')].concat(((S.org || {}).departments || []).map(function (d) { return chip(d.name.replace(/\s*\(זמני\)/, ''), d.id); })); }
    chips.replaceChildren.apply(chips, mk());
    var head = h('div', { class: 'section' }, [h('h2', { text: 'חניכים' }), count]);
    mount('soldiers', [head, !isAdmin() ? null : h('div', { class: 'btns', style: 'margin:0 0 10px' }, [h('button', { class: 'primary', type: 'button', text: '+ הוספת חניך', onclick: function () { go('soldier-new'); } })]), q, chips, list], 'חניכים');
    list.append(skeleton(4));
    function draw() {
      var all = cache.soldiers || [], t = q.value.trim().toLowerCase(); S.q = q.value;
      var rows = all.filter(function (s) { return (S.filter === 'all' || s.department_id === S.filter) && (!t || (s.full_name || '').toLowerCase().includes(t) || String(s.personal_number).includes(t) || (s.department_name || '').toLowerCase().includes(t) || (s.team_name || '').toLowerCase().includes(t)); });
      count.textContent = rows.length + ' חניכים'; list.replaceChildren();
      if (!rows.length) { list.append(emptyBox(all.length ? 'לא נמצאו חניכים. אפשר לנסות חיפוש אחר.' : 'עדיין אין חניכים בקורס. אפשר להוסיף את הראשון.')); return; }
      rows.slice(0, 200).forEach(function (s) {
        var cancelled = s.record_status === 'cancelled';
        var rc = card(s.full_name, (s.department_name || '').replace(/\s*\(זמני\)/, '') + ' · ' + (s.team_name || '').replace(/\s*\(זמני\)/, ''), cancelled ? status('מבוטל', true) : status(s.active ? 'פעיל' : 'לא פעיל', !s.active), function () { go('soldier/' + s.id); }); rc.classList.add('srow'); rc.insertBefore(avatar(s.full_name, s.id), rc.firstChild); list.append(rc);
      });
      if (rows.length > 200) list.append(h('p', { class: 'muted', text: 'מוצגים 200 ראשונים. צמצמו עם חיפוש.' }));
    }
    function load() { list.replaceChildren(skeleton(4)); api('soldiers.list', { courseId: S.course.id, opts: {} }).then(function (r) { if (!r.ok) { list.replaceChildren(errBox(r, load)); return; } cache.soldiers = r.data; draw(); }); }
    q.addEventListener('input', draw); load();
  }

  function SoldierCard(id) {
    var back = h('button', { class: 'back', type: 'button', onclick: function () { go('soldiers'); }, text: '→ חזרה לרשימה' });
    mount('soldiers', [back, skeleton(2)], 'כרטיס חניך');
    api('soldiers.card', { id: id }).then(function (r) {
      if(location.hash !== '#/soldier/' + id) return; if (!r.ok) { mount('soldiers', [back, errBox(r, function () { SoldierCard(id); })], 'כרטיס חניך'); return; }
      if(location.hash !== '#/soldier/' + id) return; var c = r.data, s = c.soldier, cancelled = s.record_status === 'cancelled';
      var kv = h('dl', { class: 'kv' });
      [['מספר אישי', s.personal_number], ['קורס', c.course.name], ['מחלקה', c.department_name], ['צוות', c.team_name], ['מגדר', s.gender === 'F' ? 'נקבה' : 'זכר'], ['תאריך גיוס', s.enlistment_date], ['סטטוס', cancelled ? 'מבוטל' : (s.active ? 'פעיל' : 'לא פעיל')]].forEach(function (p) {
        kv.append(h('div', { class: 'kvi' }, [h('dt', { text: p[0] }), h('dd', { text: p[1] || '—', dir: p[0] === 'מספר אישי' ? 'ltr' : null })]));
      });
      mount('soldiers', [back, h('div', { class: 'shero' }, [avatar(s.full_name, s.id, true), h('div', { class: 'shero-t' }, [h('h2', { text: s.full_name }), h('p', { text: c.course.name })])]), kv,
        isAdmin() && !cancelled ? h('div', { class: 'btns' }, [h('button', { class: 'primary', type: 'button', text: 'עריכת פרטים', onclick: function () { SoldierForm(s); } })]) : null], 'כרטיס חניך');
    });
  }
  function SoldierForm(s) {
    if (!isAdmin()) { toast('עריכת פרטי חניך — למנהל בלבד', 'err'); return Soldiers(); }
    var edit = !!s, f = h('form', { novalidate: 'true' }), msg = h('div', { role: 'alert' });
    var name = h('input', { id: 'fName', value: s ? s.full_name : '', autocomplete: 'off' }), pn = h('input', { id: 'fPn', inputmode: 'numeric', dir: 'ltr', value: s ? s.personal_number : '', maxlength: '12' }), gender = h('select', { id: 'fGender' }, [h('option', { value: 'M', text: 'זכר' }), h('option', { value: 'F', text: 'נקבה' })]);
    if (s) gender.value = s.gender; var joined = h('input', { id: 'fJoined', type: 'date', value: s ? s.enlistment_date : '' }), reason = h('input', { id: 'fReason' });
    var dep = h('select', { id: 'fDep' }, ((S.org || {}).departments || []).map(function (d) { return h('option', { value: d.id, text: d.name.replace(/\s*\(זמני\)/, '') }); })), team = h('select', { id: 'fTeam' });
    function teams() { team.replaceChildren.apply(team, (S.org.teams || []).filter(function (t) { return t.department_id === dep.value; }).map(function (t) { return h('option', { value: t.id, text: t.name.replace(/\s*\(זמני\)/, '') }); })); } dep.addEventListener('change', teams); teams();
    var fN = field('שם מלא', name), fP = field('מספר אישי', pn, 'ספרות בלבד, עד 12'), fG = field('מגדר', gender);
    f.append(fN, fP, h('div', { class: 'row2' }, [fG, field('תאריך גיוס (לא חובה)', joined)]));
    if (!edit) f.append(h('div', { class: 'row2' }, [field('מחלקה', dep), field('צוות', team)])); else f.append(field('סיבת העריכה', reason, 'חובה'));
    var save = h('button', { class: 'primary', type: 'submit', text: 'שמירה' }), cancel = h('button', { class: 'secondary', type: 'button', text: 'ביטול', onclick: function () { edit ? go('soldier/' + s.id) : go('soldiers'); } });
    f.append(msg, h('div', { class: 'btns' }, [save, cancel]));
    f.addEventListener('submit', function (e) {
      e.preventDefault(); if (save.disabled) return; clearErr(f); msg.className = ''; msg.textContent = ''; var bad = false;
      if (!name.value.trim()) { fieldErr(fN, 'שם מלא הוא שדה חובה.'); bad = true; } if (!/^\d{1,12}$/.test(pn.value.trim())) { fieldErr(fP, 'מספר אישי: ספרות בלבד (עד 12).'); bad = true; }
      if (edit && !reason.value.trim()) { fieldErr(reason.parentNode, 'יש לציין סיבה.'); bad = true; } if (bad) return; busy(save, true, 'שמירה');
      var data = { full_name: name.value.trim(), personal_number: pn.value.trim(), gender: gender.value, enlistment_date: joined.value }, p;
      if (edit) { var patch = {}; ['full_name', 'personal_number', 'gender', 'enlistment_date'].forEach(function (k) { if (String(data[k]) !== String(s[k] || '')) patch[k] = data[k]; }); p = api('soldiers.update', { id: s.id, patch: patch, expected_updated_at: s.updated_at, reason: reason.value.trim() }); }
      else { data.department_id = dep.value; data.team_id = team.value; p = api('soldiers.create', { courseId: S.course.id, data: data }); }
      p.then(function (r) { busy(save, false, 'שמירה'); if (!r.ok) { msg.textContent = msgOf(r) + (r.code === 'CONFLICT' ? ' (חזרו לכרטיס לרענון)' : ''); msg.className = 'msg err'; return; } cache.soldiers = null; toast(edit ? 'נשמר' : 'החניך נוסף'); go('soldier/' + (r.data.id || s.id)); });
    });
    mount('soldiers', [h('button', { class: 'back', type: 'button', onclick: function () { cancel.click(); }, text: '→ חזרה' }), h('h1', { class: 'page', text: edit ? 'עריכת חניך' : 'הוספת חניך' }), f], edit ? 'עריכת חניך' : 'הוספת חניך');
  }

  function fmtD(d) { return d ? String(d).slice(0,10) : ''; }
  var ROLE_HE = { admin: 'מנהל', commander: 'מפקד', viewer: 'צפייה בלבד', user: 'מפקד' };
  /* Cloudflare shared TEST: the admin hands the one-time enrolment link to the person (their own channel). The link works once, for 24 h, and is shown only here. */
  function enrollLinkDialog(name, token) { var link = location.origin + '/#enroll=' + token, inp = h('input', { id: 'enrLink', readonly: 'readonly', dir: 'ltr', value: link, 'aria-label': 'קישור הצטרפות' });
    dialog('קישור הצטרפות עבור ' + name, [h('p', { class: 'muted', text: 'שלחו את הקישור לאדם בערוץ שלכם (לא במייל ציבורי). הוא חד-פעמי, תקף 24 שעות, ולא יוצג שוב. המשתמש יגדיר קוד PIN אישי בסביבת ה־TEST.' }), inp], function () { inp.select(); if(!navigator.clipboard) return false; return navigator.clipboard.writeText(link).then(function(){toast('הקישור הועתק'); return true;},function(){toast('לא ניתן להעתיק אוטומטית. אפשר להעתיק מהשדה.','err'); return false;}); }, 'העתקת הקישור'); }
  var AccessSpec = { title: 'משתמשים ואישורי גישה', forms: [], lists: [
    { h: 'בקשות גישה ממתינות', m: 'gw:pending', a: function () { return {}; }, empty: 'אין בקשות ממתינות.', row: function (r) { return [r.name, (r.email ? 'אימייל ' + r.email : 'טלפון ' + r.phone) + ' · ' + fmtD(r.created_at)]; },
      click: function (r, reload) { var role = h('select', { id: 'acRole' }, [['commander', 'מפקד'], ['viewer', 'צפייה בלבד'], ['admin', 'מנהל']].map(function (o) { return h('option', { value: o[0], text: o[1] }); })), cs = h('select', { id: 'acCourse' }, S.courses.map(function (c) { return h('option', { value: c.id, text: c.name }); })),
        sc = h('select', { id: 'acScope' }, [h('option', { value: '', text: 'כל הקורס' }), h('option', { value: 'team', text: 'צוות מסוים' }), h('option', { value: 'department', text: 'מחלקה מסוימת' })]), un = h('select', { id: 'acUnit' }), unW = field('יחידה', un);
        function fillUnits() { un.replaceChildren(); unW.hidden = !sc.value || role.value === 'admin'; if (!sc.value || role.value === 'admin') return; api('courses.org', { courseId: cs.value }).then(function (o) { if (!o.ok) return; (sc.value === 'team' ? o.data.teams : o.data.departments || []).forEach(function (x) { un.append(h('option', { value: x.id, text: x.name })); }); }); }
        sc.onchange = fillUnits; cs.onchange = fillUnits; role.onchange = function(){sc.disabled=role.value==='admin';if(sc.disabled)sc.value='';fillUnits();}; unW.hidden = true;
        var dlg = dialog('אישור גישה: ' + r.name, [h('p', { class: 'muted', text: 'האישור חד-פעמי. ההרשאות נאכפות בשרת לפי תפקיד, קורס ויחידה.' }), field('תפקיד', role), field('קורס', cs), field('היקף', sc), unW], function (msg) { var grant = { role: role.value, courseIds: role.value === 'admin' ? ['*'] : [cs.value], unitIds: [] };
          if ((role.value === 'commander' || role.value === 'viewer') && sc.value) grant.scope = { type: sc.value, id: un.value };
          return api('gw:approve', { requestId: r.id, grant: grant }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('המשתמש אושר'); reload(); if (x.enrollToken) enrollLinkDialog(r.name, x.enrollToken); }); }, 'אישור');
        var rj = h('button', { class: 'secondary', id: 'acReject', type: 'button', text: 'דחיית הבקשה', onclick: function () { api('gw:reject', { requestId: r.id }).then(function (x) { if (!x.ok) { toast(msgOf(x), 'err'); return; } dlg.close(); toast('הבקשה נדחתה'); reload(); }); } });
        dlg.querySelector('.btns').append(rj); } },
    { h: 'משתמשים רשומים', m: 'gw:users', a: function () { return {}; }, empty: 'אין משתמשים.', row: function (u) { return [u.name, (ROLE_HE[u.role] || u.role) + ' · ' + u.phone + (u.active ? '' : ' · מושבת') + (u.locked ? ' · נעול זמנית' : ''), status(u.active ? 'פעיל' : 'מושבת', !u.active)]; },
      click: function (u, reload) { var dg = dialog('ניהול משתמש: ' + u.name, [h('p', { class: 'muted', text: (ROLE_HE[u.role] || u.role) + ' · קורסים: ' + ((u.courseIds || []).join(', ') || '—') })], function (msg) { return api('gw:set-active', { targetUserId: u.id, active: !u.active }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast(u.active ? 'המשתמש הושבת' : 'המשתמש הופעל'); reload(); }); }, u.active ? 'השבתת משתמש' : 'הפעלת משתמש', u.active);
        if (C.cf) dg.querySelector('.btns').append(h('button', { class: 'secondary', id: 'acReset', type: 'button', text: 'איפוס פרטי כניסה (טלפון אבד)', onclick: function () { api('gw:reset', { targetUserId: u.id }).then(function (x) { if (!x.ok) { toast(msgOf(x), 'err'); return; } dg.close(); reload(); enrollLinkDialog(u.name, x.enrollToken); }); } })); } }
  ] };

  function AdministrativeAccess() {
    if(!isAdmin()) return AdministrativeMore();
    var body=h('div', {'aria-live':'polite'});
    mount('more',[h('button',{class:'back',type:'button',text:'→ חזרה לניהול',onclick:function(){go('more');}}),sectionHead(AccessSpec.title,null),body],AccessSpec.title);
    AccessSpec.lists.forEach(function(l){
      var box=h('section',{});body.append(box);
      function load(){
        box.replaceChildren(sectionHead(l.h,null),skeleton(2));
        api(l.m,l.a()).then(function(r){
          if(!box.isConnected)return;
          box.replaceChildren(sectionHead(l.h,null));
          if(!r.ok){box.append(errBox(r,load));return;}
          var rows=Array.isArray(r.data)?r.data:[];
          if(!rows.length){box.append(emptyBox(l.empty));return;}
          rows.forEach(function(x){var t=l.row(x);box.append(card(t[0],t[1],t[2]||null,function(){l.click(x,load);}));});
        });
      }
      load();
    });
  }

  /* ---------- router ---------- */
  function AdministrativeHome() {
    var nodes = [h('div', { class: 'hero' }, [h('h1', { text: 'מסלול 2027' }), h('p', { text: S.course ? S.course.name : 'סביבת בדיקה מנהלית · נתונים מומצאים בלבד' })])];
    if (S.course) {
      nodes.push(card('כרטיסי חניכים', 'חיפוש, סינון וצפייה בפרטי קליטה', null, function () { go('soldiers'); }));
      if (isAdmin()) nodes.push(card('הוספת חניך', 'הזנת פרטים מנהליים', null, function () { go('soldier-new'); }));
    } else if (isAdmin()) {
      var seed = h('button', { id: 'seedBtn', class: 'primary', type: 'button', text: 'טעינת 60 חניכים סינתטיים' });
      seed.onclick = function () { if (seed.disabled) return; busy(seed, true); api('gw:seed', {}).then(function (x) { busy(seed, false); if (!x.ok) { toast(msgOf(x),'err'); return; } loadContext().then(function () { toast('נתוני הדוגמה נטענו'); render(); }).catch(function(e){toast(msgOf(e),'err');}); }); };
      nodes.push(seed);
    } else nodes.push(emptyBox('המנהל טרם שייך אתכם לקורס.'));
    mount('home', nodes, 'בית');
  }
  function AdministrativeEntry() {
    if (!S.course) { AdministrativeHome(); return; }
    mount('entry',[sectionHead('הזנת נתונים מנהלית',null),
      isAdmin() ? card('קליטת חניך','פתיחת כרטיס חדש',null,function(){go('soldier-new');}) : null,
      card('כרטיסים קיימים','צפייה בפרטים לפי הרשאה',null,function(){go('soldiers');})], 'הזנה');
  }
  function AdministrativeMore() {
    var nodes=[sectionHead('ניהול החשבון',null)];
    if(isAdmin() && S.course) nodes.push(card('משתמשים ואישורי גישה','ניהול הרשאות קיימות',null,function(){go('d/access');}));
    nodes.push(h('button',{class:'secondary',type:'button',text:'התנתקות',onclick:function(){C.logout();}}));
    mount('more',nodes,'ניהול');
  }
  function render() {
    if (curKey) scrollMem[curKey] = window.scrollY;
    navPop = !!(history.state && history.state.mv); try { history.replaceState({ mv: ++navSeq }, ''); } catch (e) {} dlgGuard.mv = navSeq; dlgGuard.idx = entryIdx();
    var r=(location.hash || '#/home').replace(/^#\//,''), top=$('#ctx'); if(top) top.textContent=ctxLine();
    if(r==='more') return AdministrativeMore();
    if(!S.course) return AdministrativeHome();
    if(r==='soldiers') return Soldiers();
    if(r==='entry') return AdministrativeEntry();
    if(r==='soldier-new' && isAdmin()) return SoldierForm(null);
    if(r==='d/access' && isAdmin()) return AdministrativeAccess();
    var m = /^soldier\/([A-Za-z0-9_-]+)$/.exec(r); if(m) return SoldierCard(m[1]);
    return AdministrativeHome();
  }
  /* Read warm-up (server mode only): the data a tab needs is requested on touch-down (before the click completes) and once when the app is ready; the client's short read memo hands it over, so the screen paints real content instead of a skeleton. Reads only, same arguments as the screens use. */
  var WARM = { soldiers: [['soldiers.list', { opts: {} }]] };
  function warm(tab) { if (C.mode !== 'server' || !S.course || !WARM[tab]) return; WARM[tab].forEach(function (w) { var a = { courseId: S.course.id, opts: w[1].opts }; api(w[0], a, 'direct'); }); }
  document.querySelectorAll('.tab').forEach(function (b) { b.addEventListener('pointerdown', function () { warm(b.dataset.go); }, { passive: true }); b.addEventListener('click', function () { go(b.dataset.go); }); });
  window.addEventListener('hashchange', function () { if (dlgGuard.skip > 0) { dlgGuard.skip--; return; } render(); });
  window.__app = { api: function (m, a) { return api(m, a, 'direct'); },   /* test hook: calls through it are recorded as DIRECT (not UI) in the evidence ledger */ state: S };
  view.replaceChildren(skeleton(3));
  C.ready.then(loadContext).then(function () { $('#ctx').textContent = ctxLine(); render(); setTimeout(function () { warm('soldiers'); }, 400); }).catch(function (e) { view.replaceChildren(errBox(e && e.message ? e : { message: 'לא ניתן לטעון את האפליקציה.' }, function () { location.reload(); })); });
})();

