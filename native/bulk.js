  /* ============ SMART ENTRY — one shared "enter a whole group at once" screen (a dedicated work screen inside the existing navigation, never a popup per soldier) ============
     Config-driven: each module supplies its shared fields, per-soldier columns, validation and the EXISTING API calls (create / record.edit / correction.request). No new routes, no schema change.
     Honest limits: the server has no optimistic-lock or uniqueness rule, so before every save the screen re-reads the saved results (reconcile) and refuses to overwrite a result somebody else
     changed meanwhile; the writes are one request per record (NOT atomic) — the screen reports exactly which records were saved and which failed, and retries only the failed ones.
     Nothing sensitive is kept in browser storage: Cloudflare TEST saves encrypted, scoped server drafts; other previews keep unsaved changes in memory. */
  var BULK = {};
  var bulkLeave = null;   // { dirty: fn } while a group-entry screen holds unsaved input
  function numParse(v) { var t = String(v === null || v === undefined ? '' : v).trim().replace(',', '.'); if (t === '') return { blank: true }; if (!/^-?\d+(\.\d+)?$/.test(t)) return { bad: true }; return { n: Number(t) }; }
  function cv(c, raw) { var t = String(raw === null || raw === undefined ? '' : raw).trim(); if (t === '') return null; if (c.t === 'sel' || c.t === 'txt') return t; if (c.t === 'time') return /^\d{1,3}:[0-5]\d$/.test(t) ? t : undefined; var p = numParse(t); return p.bad ? undefined : p.n; }   // null = empty, undefined = invalid
  function eqv(a, b) { return a === b || (a === null && b === null); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function BulkEntry(cfg) {
    if (C.mode === 'server' && C.role === 'viewer') return Domain(cfg.domain);
    var cid = S.course.id, sh = {}, rows = [], P = {}, existing = null, saving = false, loaded = false, loadSeq = 0, autoFill = {}, filt = { q: '', dep: '', team: '', st: 'all' }, reason = '';
    var progress = h('div', { class: 'be-progress', id: 'beProgress', role: 'status', 'aria-live': 'polite' }), list = h('div', { class: 'be-list', id: 'beList' }), summary = h('div', { id: 'beSummary', 'aria-live': 'polite' });
    var shHost = h('div', { class: 'be-shared', id: 'beShared' }), holder = h('div', {}, skeleton(3));
    var lastEventKey='',lastShared={};
    var draftDomain=cfg.draftDomain||cfg.domain;
    var draftEnabled=!!C.cf, draftReady=!draftEnabled, draftRevision='', draftSaved='', draftTimer=null, draftFlight=false, draftAgain=false, draftBlocked=false;
    var draftStatus=h('div',{class:'muted',id:'beDraftStatus',role:'status','aria-live':'polite',text:draftEnabled?'טוען טיוטה…':'שינויים שלא אושרו נשמרים בזיכרון המסך בלבד.'});
    function baseKey(r){return r.rec ? String(r.rec.id)+'|'+String(r.rec.updated_at||r.rec.version||'') : '';}
    function snapshot(){
      return {shared:shared(),reason:reason,rows:rows.filter(function(r){return !r.pending&&['new','edited','partial','invalid','failed'].includes(statusOf(r).k);}).map(function(r){
        var v={};cfg.cols.forEach(function(c){v[c.n]=String(colVal(r,c));});return {id:r.s.id,base:baseKey(r),vals:v};
      })};
    }
    function draftCall(mode,d){return C.gw('POST','/api/draft/'+mode,Object.assign({courseId:cid,domain:draftDomain},d||{}));}
    function scheduleDraft(){
      if(!draftEnabled||!draftReady||draftBlocked||saving||!holder.isConnected)return;
      clearTimeout(draftTimer);draftStatus.textContent='טיוטה ממתינה לשמירה…';
      draftTimer=setTimeout(flushDraft,1000);
    }
    function flushDraft(){
      if(!draftEnabled||!draftReady||draftBlocked||saving||!holder.isConnected)return;
      if(draftFlight){draftAgain=true;return;}
      var snap=snapshot(), raw=JSON.stringify(snap);
      if(raw===draftSaved){draftStatus.textContent=draftRevision?'טיוטה נשמרה בשרת · טרם אושרה':'אין טיוטה פתוחה';return;}
      var mode=snap.rows.length||snap.reason?'save':draftRevision?'clear':null;
      if(!mode){draftSaved=raw;draftStatus.textContent='אין טיוטה פתוחה';return;}
      // Never let an older request clear or overwrite a more recent revision.
      draftFlight=true;paintProgress();
      draftCall(mode,Object.assign({revision:draftRevision},mode==='save'?{draft:snap}:{})).then(function(r){
        draftFlight=false;
        if(!holder.isConnected)return;paintProgress();
        if(r.ok){draftRevision=r.revision;draftSaved=raw;draftStatus.textContent=mode==='save'?'טיוטה נשמרה בשרת · טרם אושרה':'טיוטה נסגרה';}
        else{draftStatus.textContent='הטיוטה לא נשמרה: '+msgOf(r);draftStatus.className='msg err';if(r.code==='CONFLICT'||r.code==='UNKNOWN_OUTCOME')draftBlocked=true;}
        if(r.ok)draftStatus.className='muted';
        if(draftAgain){draftAgain=false;scheduleDraft();}
      });
    }
    function restoreDraft(){
      if(!draftEnabled){lastShared=shared();lastEventKey=cfg.existingKey(lastShared);loadExisting().then(function(){refreshAll();applyFilter();});return;}
      var controls=[].slice.call(shHost.querySelectorAll('input,select'));controls.forEach(function(e){e.disabled=true;});
      draftCall('load').then(function(r){
        if(!holder.isConnected)return;
        var d=r.ok?r.draft:null;
        if(r.ok){draftRevision=r.revision;draftSaved=d?JSON.stringify(d):'';}
        else{draftBlocked=true;draftStatus.textContent='לא ניתן לטעון טיוטה: '+msgOf(r);draftStatus.className='msg err';}
        if(d){cfg.shared.forEach(function(f){var el=$('#be_'+f.n);if(el&&typeof d.shared[f.n]==='string')el.value=d.shared[f.n];});reason=d.reason||'';$('#beReason').value=reason;}
        loadExisting().then(function(){
          if(!holder.isConnected)return;
          lastShared=shared();lastEventKey=cfg.existingKey(lastShared);draftReady=true;controls.forEach(function(e){e.disabled=false;});
          var conflicts=0;
          if(d&&loaded){
            d.rows.forEach(function(x){
              var row=rows.find(function(rr){return rr.s.id===x.id;});if(!row){conflicts++;return;}
              if(baseKey(row)!==x.base||(row.rec&&!row.editable)){
                // An already committed matching value needs no replay; changed values are never overwritten.
                if(!row.rec||!cfg.cols.every(function(c){return eqv(cv(c,colVal(row,c)),cv(c,x.vals[c.n]));}))conflicts++;
                return;
              }
              cfg.cols.forEach(function(c){if(typeof x.vals[c.n]==='string'){row.vals[c.n]=x.vals[c.n];}});row.cells.forEach(function(x){x.inp.value=colVal(row,x.c);});row.touched=true;
            });
          }
          if(d&&!loaded){draftBlocked=true;draftStatus.textContent='הטיוטה קיימת; לא ניתן לבדוק את התוצאות בשרת. פתחו את המסך מחדש.';draftStatus.className='msg err';}
          else if(conflicts||r.scopeChanged){draftBlocked=true;draftStatus.textContent='לא שוחזרו נתונים ששונו בשרת או יצאו מההרשאה. הטיוטה המקורית לא נדרסה. יש לפתוח מחדש או לבטל אותה.';draftStatus.className='msg err';}
          else if(r.ok){draftStatus.textContent=d?'טיוטה שוחזרה · טרם אושרה':'טיוטות נשמרות אוטומטית';draftSaved=JSON.stringify(snapshot());}
          refreshAll();applyFilter();
        });
      });
    }
    function discardDraft(){
      if(draftFlight){toast('ממתינים לסיום שמירת הטיוטה. נסו שוב.','err');return;}
      dialog('ביטול טיוטה',[h('p',{text:'נתונים שטרם אושרו יימחקו. רשומות שכבר נשמרו לא ישתנו.'})],function(m){
        clearTimeout(draftTimer);draftBlocked=true;
        if(!draftEnabled){bulkLeave=null;go(location.hash.replace(/^#\//,''));return true;}
        return draftCall('clear',{revision:draftRevision}).then(function(r){if(!r.ok){m.textContent=msgOf(r);m.className='msg err';return false;}bulkLeave=null;go(location.hash.replace(/^#\//,''));return true;});
      },'ביטול טיוטה',true);
    }

    mount('more', [h('button', { class: 'back', type: 'button', onclick: function () { go(cfg.back); }, text: '→ חזרה' }), h('h1', { class: 'page', text: cfg.title }), cfg.description ? h('p', { class: 'muted be-event-description', text: cfg.description }) : null, holder].filter(Boolean), cfg.title);
    Promise.all([ensureSoldiers()].concat((cfg.pre || []).map(function (m) { return api(m, CID()).then(function (r) { P[m] = r.ok ? r.data : []; }); }))).then(build);
    function sols() { return (cache.soldiers || []).filter(function (x) { return x.active && x.record_status !== 'cancelled'; }); }
    function dirty() { if (saving || !holder.isConnected) return false; return rows.some(function (r) { var k = statusOf(r).k; return k === 'new' || k === 'edited' || k === 'partial' || k === 'invalid' || k === 'failed' || (k === 'skip' && !r.rec); }); }
    function colVal(r, c) { return r.vals[c.n] === undefined ? '' : r.vals[c.n]; }
    function shared() { var o = {}; cfg.shared.forEach(function (f) { var el = $('#be_' + f.n); o[f.n] = el ? el.value : (sh[f.n] || ''); }); return o; }
    function sharedErr(o) { var e = ''; cfg.shared.forEach(function (f) { if (e) return; var v = o[f.n]; if (f.req && String(v).trim() === '') { e = 'יש למלא: ' + f.l; return; } if (f.t === 'number' && String(v).trim() !== '') { var p = numParse(v); if (p.bad) { e = f.l + ': ערך לא תקין'; return; } if (f.min !== undefined && p.n < f.min) e = f.l + ': מינימום ' + f.min; else if (f.max !== undefined && p.n > f.max) e = f.l + ': מקסימום ' + f.max; else if (f.int && !Number.isInteger(p.n)) e = f.l + ': מספר שלם'; else if (f.step && Math.abs(p.n / f.step - Math.round(p.n / f.step)) > 1e-9) e = f.l + ': בקפיצות של ' + f.step; } }); return e; }
    /* per-cell validation → message or '' */
    function cellErr(r, c, o) { var raw = colVal(r, c), v = cv(c, raw); if (v === null) return ''; if (c.t === 'txt') return c.max_len && v.length > c.max_len ? 'עד ' + c.max_len + ' תווים' : ''; if (c.t === 'sel') return c.o.some(function (x) { return x[0] === v; }) ? '' : 'ערך לא תקין'; if (v === undefined) return c.t === 'time' ? 'פורמט דק׳:שנ׳ (למשל 13:05)' : 'ערך לא תקין'; if (c.t === 'time') return ''; var min = c.min, max = typeof c.max === 'string' ? numParse(o[c.max]).n : c.max; if (min !== undefined && v < min) return 'מינימום ' + min; if (max !== undefined && max !== null && !isNaN(max) && v > max) return 'מקסימום ' + max; if (c.int && !Number.isInteger(v)) return 'מספר שלם'; return ''; }
    /* row status: saved | edited | new | partial | invalid | failed | skip | empty | locked */
    function statusOf(r) {
      var o = shared(), reqCols = cfg.cols.filter(function (c) { return c.req; }), filled = cfg.cols.filter(function (c) { return String(colVal(r, c)).trim() !== ''; }).length, need = cfg.minFilled || reqCols.length || 1;
      function lack() { var m = reqCols.filter(function (c) { return String(colVal(r, c)).trim() === ''; })[0]; return m ? 'חסר ' + m.l : 'יש להזין לפחות ' + need + ' שדות'; }
      var missing = reqCols.some(function (c) { return String(colVal(r, c)).trim() === ''; }) || (!reqCols.length && filled < need);
      if (r.fail) return { k: 'failed', t: 'נכשל: ' + r.fail };
      if (r.pending) return { k: 'pending', t: 'בקשת תיקון נשלחה לאישור' };
      for (var i = 0; i < cfg.cols.length; i++) { var e = cellErr(r, cfg.cols[i], o); if (e) return { k: 'invalid', t: cfg.cols[i].l + ': ' + e }; }
      if (cfg.rowErr && !r.state) { var re = cfg.rowErr(function (n) { var cc = cfg.cols.filter(function (x) { return x.n === n; })[0]; return cc ? cv(cc, colVal(r, cc)) : null; }); if (re) return { k: 'invalid', t: re }; }
      if (r.rec) { var same = cfg.cols.every(function (c) { return eqv(cv(c, colVal(r, c)), cv(c, r.orig[c.n])); }) && sharedSame(r, o);
        if (!r.editable) return { k: 'locked', t: 'נשמר · של מפקד אחר (לא ניתן לעריכה כאן)' }; if (same) return { k: 'saved', t: 'נשמר ✓' + (cfg.savedLabel ? ' · ' + cfg.savedLabel(r.rec) : '') }; if (missing) return { k: 'partial', t: lack() }; return { k: 'edited', t: isAdmin() ? 'שונה — יישמר כתיקון' : 'שונה — תישלח בקשת תיקון' }; }
      if (r.state) return { k: 'skip', t: r.state === 'absent' ? 'נעדר — לא נבחן, אין ציון' : 'פטור — לא נבחן, אין ציון' };
      if (!filled) return { k: 'empty', t: 'לא הוזן' };
      if (missing) return { k: 'partial', t: lack() };
      return { k: 'new', t: 'מוכן לשמירה' };
    }
    function sharedSame(r, o) { return (cfg.sharedEdit || []).every(function (n) { var f = cfg.shared.filter(function (x) { return x.n === n; })[0] || {}; return String(o[n]).trim() === '' || (f.t === 'number' ? numParse(o[n]).n === numParse(r.orig[n]).n : String(o[n]) === String(r.orig[n])); }); }
    function pctLine() {
      var cnt = { saved: 0, edited: 0, new: 0, partial: 0, invalid: 0, failed: 0, skip: 0, empty: 0, locked: 0, pending: 0 }; rows.forEach(function (r) { cnt[statusOf(r).k]++; });
      var entered = cnt.saved + cnt.edited + cnt.new + cnt.locked + cnt.pending, prob = cnt.partial + cnt.invalid + cnt.failed;
      return { cnt: cnt, entered: entered, prob: prob, text: 'הוזנו ' + entered + ' מתוך ' + rows.length + ' · חסרים ' + cnt.empty + (cnt.skip ? ' · נעדרים/פטורים ' + cnt.skip : '') + ' · לשמירה ' + (cnt.new + cnt.edited) + (prob ? ' · דורשים תיקון ' + prob : '') };
    }
    function refreshAll() { if (!holder.isConnected) return; rows.forEach(paintRow); paintProgress(); }
    function paintProgress() { var p = pctLine(); progress.replaceChildren(h('strong', { text: p.text }), h('div', { class: 'be-bar', 'aria-hidden': 'true' }, [h('span', { style: 'width:' + Math.round(100 * p.entered / Math.max(1, rows.length)) + '%' })])); var sv = $('#beSave'); if (sv) { var n = p.cnt.new + p.cnt.edited, rf = p.cnt.failed; sv.disabled = saving || draftFlight || !loaded || !draftReady || (n === 0 && rf === 0); sv.textContent = saving ? 'שומר…' : !loaded ? 'טוען תוצאות שמורות…' : rf > 0 ? 'ניסיון חוזר ל-' + rf + ' שנכשלו' + (n ? ' + שמירת ' + n : '') : n ? 'אישור ושמירה סופית (' + n + ' רשומות)' : 'אין שינויים לשמירה'; } }
    function paintRow(r) { var st = statusOf(r); r.node.className = 'be-row be-' + st.k; r.msg.textContent = st.t; r.msg.className = 'be-msg' + (st.k === 'invalid' || st.k === 'partial' || st.k === 'failed' ? ' err' : st.k === 'saved' ? ' ok' : ''); r.cells.forEach(function (x) { var e = cellErr(r, x.c, shared()); x.inp.setAttribute('aria-invalid', e ? 'true' : 'false'); var ap = !cfg.colApplies || cfg.colApplies(x.c, shared(), P); if (!ap && x.inp.value) { x.inp.value = ''; r.vals[x.c.n] = ''; } x.inp.disabled = !!r.state || (r.rec && !r.editable) || saving || !ap || !loaded || !draftReady || !cfg.existingKey(shared()); x.inp.title = ap ? '' : 'הרכיב אינו חלק מסוג המבחן שנבחר'; }); r.sel.disabled = !!r.rec || saving; }
    function visible(r) { var s = r.s, t = filt.q.trim().toLowerCase(); if (filt.dep && s.department_id !== filt.dep) return false; if (filt.team && s.team_id !== filt.team) return false; if (t && !((s.full_name || '').toLowerCase().includes(t) || String(s.personal_number).includes(t))) return false; var k = statusOf(r).k; if (filt.st === 'missing') return k === 'empty'; if (filt.st === 'entered') return k === 'saved' || k === 'edited' || k === 'new' || k === 'locked' || k === 'pending'; if (filt.st === 'fix') return k === 'partial' || k === 'invalid' || k === 'failed'; return true; }
    function applyFilter() { var shown = 0; rows.forEach(function (r) { var v = visible(r); r.node.hidden = !v; if (v) shown++; }); var em = $('#beEmpty'); if (em) em.hidden = shown > 0; }
    function focusCell(r, ci) { if (!r) return; var x = r.cells[ci]; if (x && !x.inp.disabled) { x.inp.focus(); try { x.inp.select(); } catch (e) {} } }
    function nextVisible(i, dir) { for (var j = i + dir; j >= 0 && j < rows.length; j += dir) if (!rows[j].node.hidden) return rows[j]; return null; }
    function makeRow(s) {
      var r = { s: s, vals: {}, state: '', rec: null, orig: null, cells: [], touched: false, fail: '', pending: false, editable: true };
      var nm = h('button', { class: 'be-name linkbtn', type: 'button', text: s.full_name, title: 'פתיחת כרטיס החניך', onclick: function () { go('soldier/' + s.id); } });
      var cells = cfg.cols.map(function (c, ci) { var inp = c.t === 'sel' ? h('select', { class: 'be-in', id: 'be_' + s.id + '_' + c.n, 'aria-label': s.full_name + ' — ' + c.l }, [['', '—']].concat(c.o).map(function (o) { return h('option', { value: o[0], text: o[1] }); })) : c.t === 'txt' ? h('input', { class: 'be-in', id: 'be_' + s.id + '_' + c.n, autocomplete: 'off', enterkeyhint: 'next', maxlength: String(c.max_len || 300), 'aria-label': s.full_name + ' — ' + c.l, placeholder: c.l }) : h('input', { class: 'be-in', id: 'be_' + s.id + '_' + c.n, inputmode: c.t === 'time' ? 'numeric' : c.int ? 'numeric' : 'decimal', autocomplete: 'off', enterkeyhint: 'next', maxlength: '8', placeholder: c.t === 'time' ? 'ד:שש' : null, 'aria-label': s.full_name + ' — ' + c.l, dir: 'ltr' });
        inp.addEventListener(c.t === 'sel' ? 'change' : 'input', function () { r.vals[c.n] = inp.value; r.touched = true; r.fail = ''; paintRow(r); paintProgress(); if (filt.st !== 'all') applyFilter(); scheduleDraft(); });
        inp.addEventListener('keydown', function (e) { var i = rows.indexOf(r); if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); var n = nextVisible(i, 1); if (n) focusCell(n, ci); else if (e.key === 'Enter' && ci + 1 < cfg.cols.length) { var f = rows.filter(function (x) { return !x.node.hidden; })[0]; focusCell(f, ci + 1); } else { var sv = $('#beSave'); if (sv && !sv.disabled) sv.focus(); } } else if (e.key === 'ArrowUp') { e.preventDefault(); focusCell(nextVisible(i, -1), ci); } });
        var lab = h('label', { class: 'be-cell', for: inp.id }, [h('span', { class: 'be-lab', text: c.l }), inp]); r.cells.push({ c: c, inp: inp }); return lab; });
      var sel = h('select', { class: 'be-state', 'aria-label': s.full_name + ' — מצב' }, [['', 'מצב: להזנה'], ['absent', 'נעדר'], ['exempt', 'פטור']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
      sel.addEventListener('change', function () { r.state = sel.value; r.touched = true; if (r.state) { cfg.cols.forEach(function (c) { r.vals[c.n] = ''; }); r.cells.forEach(function (x) { x.inp.value = ''; }); } paintRow(r); paintProgress(); });
      sel.hidden = true; sel.disabled = true;   /* absent / exempt are NOT supported by the data model — no fake client-only state is offered */ r.sel = sel; r.msg = h('div', { class: 'be-msg', 'aria-live': 'polite' });
      r.node = h('div', { class: 'be-row be-empty', 'data-sid': s.id }, [h('div', { class: 'be-who' }, [nm, h('small', { class: 'muted', text: (s.team_name || s.department_name || '').replace(/\s*\(זמני\)/g, '') })]), h('div', { class: 'be-cells' }, cells), sel, r.msg]);
      return r;
    }
    function overlay() {   // put the saved results of the chosen test onto the rows (rows the person already touched keep their own typing)
      var by = {}; (existing || []).forEach(function (x) { if (x.record_status === 'cancelled') return; (by[x.soldier_id] = by[x.soldier_id] || []).push(x); });
      rows.forEach(function (r) { var ex = by[r.s.id] && by[r.s.id][0]; if (!ex) { if (r.rec) { var same = !r.touched || sameVals(r); r.rec = null; r.orig = null; if (same) { cfg.cols.forEach(function (c) { r.vals[c.n] = ''; }); r.cells.forEach(function (x) { x.inp.value = ''; }); r.touched = false; } } return; } r.rec = ex; r.orig = cfg.recVals(ex); r.editable = isAdmin() || ex.own === true || C.mode !== 'server'; r.state = ''; r.sel.value = ''; if (!r.touched || sameVals(r)) { cfg.cols.forEach(function (c) { r.vals[c.n] = r.orig[c.n] === undefined || r.orig[c.n] === null ? '' : String(r.orig[c.n]); }); r.cells.forEach(function (x) { x.inp.value = r.vals[x.c.n]; }); r.touched = false; } r.dup = by[r.s.id].length > 1; });
    }
    function sameVals(r) { return cfg.cols.every(function (c) { return eqv(cv(c, colVal(r, c)), cv(c, r.orig[c.n])); }); }
    function loadFailed(r) { loaded = false; refreshAll(); summary.replaceChildren(h('div', { class: 'msg err', role: 'alert' }, [h('span', { text: 'לא ניתן לטעון את התוצאות השמורות (' + (r && r.message ? msgOf(r) : 'אין תקשורת') + ') — השמירה חסומה כדי לא לדרוס תוצאות קיימות. ' }), h('button', { class: 'linkbtn', type: 'button', id: 'beRetryLoad', text: 'נסו לטעון שוב', onclick: function () { loadExisting(); } })])); }
    /* loadExisting: every call gets a sequence number; only the LATEST answer may touch the rows (quickly switching tester/test type/date can never paint an older test's results onto the new one).
       Rows are detached from the previous test's records immediately, and saving stays blocked until the matching saved list has really arrived. */
    function loadExisting() {
      if (!holder.isConnected) return Promise.resolve();
      var seq = ++loadSeq, o = shared(), key = cfg.existingKey(o); loaded = false; existing = []; overlay(); refreshAll();
      if (!key) { loaded = true; existing = []; summary.replaceChildren(); refreshAll(); applyFilter(); return Promise.resolve(); }
      summary.replaceChildren(h('p', { class: 'muted', id: 'beLoading', role: 'status', text: 'טוען תוצאות שמורות…' }));
      return Promise.resolve().then(function () { return cfg.existing(o); }).then(function (r) {
        if (seq !== loadSeq || !holder.isConnected) return;
        if (!r || !r.ok) { loadFailed(r); return; }
        existing = r.data || []; var evNote = [];
        (cfg.sharedEdit || []).forEach(function (n) { var el = $('#be_' + n); if (!el) return;
          var vals = []; existing.forEach(function (x) { if (x.record_status === 'cancelled') return; var v = x[n]; if (v === undefined || v === null || v === '') return; v = String(v); if (vals.indexOf(v) < 0) vals.push(v); });
          /* a value that was auto-filled from ANOTHER event (other type/date) must never leak into this one */
          if (autoFill[n] && autoFill[n].key !== key && el.value === autoFill[n].val) el.value = '';
          if (vals.length > 1) { if (autoFill[n] && el.value === autoFill[n].val) el.value = ''; evNote.push({ t: 'err', n: n, m: 'באירוע זה שמורות הגדרות שונות זו מזו בשדה "' + ((cfg.shared.filter(function (f) { return f.n === n; })[0] || {}).l || n) + '" (' + vals.join(' / ') + '). לא נבחר ערך אוטומטית — הזינו ערך מפורש ובדקו את הרשומות הקיימות.' }); }
          else if (vals.length === 1 && String(el.value).trim() === '') { el.value = vals[0]; autoFill[n] = { key: key, val: vals[0] }; evNote.push({ t: 'ok', n: n }); }
          else if (vals.length === 1 && Number(el.value) !== Number(vals[0])) evNote.push({ t: 'warn', n: n, m: 'הערך שהוזן (' + el.value + ') שונה מהמוגדר באירוע הקיים (' + vals[0] + ').' }); });
        loaded = true; summary.replaceChildren();
        var nAct = existing.filter(function (x) { return x.record_status !== 'cancelled'; }).length; if (nAct && evNote.some(function (x) { return x.t === 'ok'; })) summary.append(h('p', { class: 'muted', id: 'beRestored', role: 'status', text: 'הגדרות האירוע שוחזרו מהתוצאות השמורות (' + nAct + ' חניכים עם תוצאה).' }));
        evNote.filter(function (x) { return x.t !== 'ok'; }).forEach(function (x) { summary.append(h('div', { class: x.t === 'err' ? 'msg err' : 'msg', id: 'beEvent_' + x.n, role: x.t === 'err' ? 'alert' : 'status', text: x.m })); });
        overlay(); refreshAll(); applyFilter();
      }, function () { if (seq === loadSeq && holder.isConnected) loadFailed(null); });
    }
    function build() {
      // The user may have already switched screens while the roster was loading.
      if (!holder.isConnected) return;
      holder.replaceChildren();
      if (!sols().length) { holder.append(emptyBox('אין חניכים פעילים בהרשאה שלכם.')); return; }
      var cfgShared = cfg.shared.map(function (f) { var inp; if (f.t === 'select') inp = h('select', { id: 'be_' + f.n }, [h('option', { value: '', text: 'בחרו…' })].concat(f.o(P).map(function (x) { return h('option', { value: x[0], text: x[1] }); }))); else { inp = h('input', { id: 'be_' + f.n, type: f.t === 'date' ? 'date' : 'text', maxlength: f.max_len || null, inputmode: f.t === 'number' ? (f.int ? 'numeric' : 'decimal') : null, autocomplete: 'off', value: f.def === 'today' ? today() : (f.def || '') }); }
        if (f.t === 'select' && P[cfg.pre && cfg.pre[0]] && f.first) { var opts = f.o(P); if (opts.length === 1) inp.value = opts[0][0]; }
        inp.addEventListener('change', function () {
          var oldKey=lastEventKey, newKey=cfg.existingKey(shared());
          if(oldKey!==newKey && rows.some(function(r){return r.touched&&!r.pending;})){inp.value=lastShared[f.n]||'';toast('סיימו או בטלו את הטיוטה לפני מעבר לאירוע אחר.','err');refreshAll();return;}
          if(oldKey!==newKey)loadExisting().then(function(){refreshAll();scheduleDraft();});else{refreshAll();scheduleDraft();}
          lastShared=shared();lastEventKey=cfg.existingKey(lastShared);
        }); inp.addEventListener('input', function () { refreshAll(); });

        if (f.t === 'select' && f.single) {   /* exactly ONE valid choice: no redundant dropdown — the id is kept (still sent to the server), shown as a compact read-only label; 0 choices: explained, 2+: the selector */
          var oo = f.o(P);
          if (oo.length === 1) { inp.value = oo[0][0]; inp.hidden = true; if (f.omitLabel) return h('div', { id: 'be_fixed_' + f.n, hidden: true }, [inp]); return h('div', { class: 'fixed-choice', id: 'be_fixed_' + f.n }, [h('small', { text: f.l }), h('b', { text: oo[0][1] }), inp]); }
          if (!oo.length) return h('div', { class: 'notice', role: 'status', id: 'be_none_' + f.n, text: f.l + ': אין אפשרות זמינה כרגע — יש לפנות למנהל להגדרת הסוג.' });
        }
        return field(f.l + (f.req ? ' *' : ''), inp, f.hint); });
      shHost.replaceChildren.apply(shHost, cfgShared);
      var org = S.org || { departments: [], teams: [] };
      var q = h('input', { class: 'search', id: 'beQ', type: 'search', placeholder: 'חיפוש שם / מספר אישי', 'aria-label': 'חיפוש חניך' }), dep = h('select', { id: 'beDep', 'aria-label': 'סינון לפי מחלקה' }, [h('option', { value: '', text: 'כל המחלקות' })].concat(org.departments.map(function (d) { return h('option', { value: d.id, text: d.name.replace(/\s*\(זמני\)/, '') }); }))), team = h('select', { id: 'beTeam', 'aria-label': 'סינון לפי צוות' }, [h('option', { value: '', text: 'כל הצוותים' })].concat(org.teams.map(function (t) { return h('option', { value: t.id, text: t.name.replace(/\s*\(זמני\)/, ''), 'data-dep': t.department_id }); })));
      var chips = h('div', { class: 'filters', role: 'group', 'aria-label': 'סינון לפי מצב הזנה' }, [['all', 'הכול'], ['missing', 'חסרים'], ['entered', 'הוזנו'], ['fix', 'דורשי תיקון']].map(function (c) { return h('button', { class: 'chip' + (c[0] === 'all' ? ' active' : ''), type: 'button', 'data-st': c[0], 'aria-pressed': c[0] === 'all' ? 'true' : 'false', text: c[1], onclick: function (ev) { filt.st = c[0]; [].forEach.call(chips.children, function (b) { b.classList.toggle('active', b === ev.currentTarget); b.setAttribute('aria-pressed', b === ev.currentTarget ? 'true' : 'false'); }); applyFilter(); } }); }));
      q.addEventListener('input', function () { filt.q = q.value; applyFilter(); }); dep.addEventListener('change', function () { filt.dep = dep.value; [].forEach.call(team.options, function (o) { o.hidden = !!(dep.value && o.dataset.dep && o.dataset.dep !== dep.value); }); if (team.selectedOptions[0] && team.selectedOptions[0].hidden) { team.value = ''; filt.team = ''; } applyFilter(); }); team.addEventListener('change', function () { filt.team = team.value; applyFilter(); });
      var head = h('div', { class: 'be-head', 'aria-hidden': 'true' }, [h('span', { text: 'חניך' }), h('div', { class: 'be-cells' }, cfg.cols.map(function (c) { return h('span', { text: c.l }); })), h('span', { text: 'מצב' }), h('span', { text: 'סטטוס' })]); list.style.setProperty('--be-n', cfg.cols.length); list.append(head);
      rows = sols().map(makeRow); rows.forEach(function (r) { list.append(r.node); });
      var why = h('input', { id: 'beReason', maxlength: '300', placeholder: 'סיבת התיקון (נדרשת רק כשמתקנים תוצאות שנשמרו)', autocomplete: 'off', 'aria-label': 'סיבת התיקון' }); why.addEventListener('input', function () { reason = why.value; scheduleDraft(); });
      var save = h('button', { class: 'primary', type: 'button', id: 'beSave', disabled: true, text: 'אין שינויים לשמירה', onclick: doSave });
      holder.append(h('p', { class: 'muted', text: cfg.instructions || 'מגדירים פעם אחת את פרטי האירוע, ואז מזינים תוצאות ברשימה. Enter — לחניך הבא. טיוטה נשמרת אוטומטית בסביבת TEST; הרשומות הסופיות נשלחות רק באישור, וכל חניך נשמר בנפרד. חניך שלא נבחן — משאירים ריק (לא נוצרת רשומה); סימון "נעדר/פטור" אינו נתמך במודל הנתונים ולכן לא מוצג.' }), h('div', { class: 'card be-card' }, [shHost]),h('div',{class:'be-draft-strip'},[draftStatus,h('button',{class:'secondary',type:'button',id:'beDiscardDraft',text:'ביטול טיוטה',onclick:discardDraft})]), h('div', { class: 'be-tools' }, [q, h('div', { class: 'be-two' }, [dep, team]), chips]), progress, list, h('div', { class: 'empty', id: 'beEmpty', hidden: true, text: 'לא נמצאו חניכים לפי הסינון.' }), h('div', { class: 'be-reasonrow' }, [field('סיבת תיקון', why)]), summary, h('div', { class: 'stickybar' }, [save]));
      bulkLeave = { dirty: function(){return (dirty()||!!reason.trim())&&(!draftEnabled||draftBlocked||draftFlight||JSON.stringify(snapshot())!==draftSaved);} };
      restoreDraft();
      refreshAll(); applyFilter();
      var firstIn = $('#be_' + cfg.shared[0].n); if (firstIn && !firstIn.value) firstIn.focus({ preventScroll: true });
    }
    /* re-read the saved results for the SNAPSHOT of the shared fields that was used for this save (never the live inputs) — a rejected promise counts as a failed read */
    function reconcile(o) { return Promise.resolve().then(function () { return cfg.existing(o, true); }).then(function (r) { if (r && r.ok) { existing = r.data || []; return true; } return false; }, function () { return false; }); }
    function doSave() {
      if (saving || !draftReady) return; if(draftFlight){toast('ממתינים לשמירת הטיוטה. נסו שוב.','err');return;}clearTimeout(draftTimer); if (!loaded) { toast('התוצאות השמורות עדיין לא נטענו — אי אפשר לשמור', 'err'); return; } var o = shared(), e = sharedErr(o); if (e) { toast(e, 'err'); return; }
      var todo = rows.filter(function (r) { var k = statusOf(r).k; return k === 'new' || k === 'edited' || k === 'failed'; }), bad = rows.filter(function (r) { var k = statusOf(r).k; return k === 'partial' || k === 'invalid'; });
      if (bad.length) { summary.replaceChildren(h('div', { class: 'msg err', role: 'alert', text: 'לא נשמר דבר: ' + bad.length + ' שורות דורשות תיקון (מסומנות באדום). ' + bad.slice(0, 3).map(function (r) { return r.s.full_name + ' — ' + statusOf(r).t; }).join(' · ') })); var f = bad[0]; f.node.scrollIntoView({ block: 'center' }); return; }
      if (!todo.length) return;
      var edits = todo.filter(function (r) { return r.rec; }); if (edits.length && !reason.trim()) { $('#beReason').focus(); summary.replaceChildren(h('div', { class: 'msg err', role: 'alert', text: 'מתקנים ' + edits.length + ' תוצאות שכבר נשמרו — יש לציין סיבת תיקון.' })); return; }
      if (edits.length > 0 && todo.length >= 5) { dialog('אישור שינוי מרוכז', [h('p', { text: 'יישמרו ' + todo.length + ' רשומות, מהן ' + edits.length + ' תיקוני תוצאות קיימות' + (isAdmin() ? '.' : ' (יישלחו לאישור).') })], function () { run(todo, o); return true; }, 'אישור ושמירה'); return; }
      run(todo, o);
    }
    /* ---- verification: a saved record counts only if its id, its soldier, EVERY sent value and the shared test fields equal what was sent ---- */
    function sharedMatch(rec, o, names) {
      return names.every(function (n) { var f = cfg.shared.filter(function (x) { return x.n === n; })[0]; if (!f) return true; var want = o[n], got = rec[n]; if (String(want == null ? '' : want).trim() === '') return true; if (got === undefined || got === null || got === '') return false;   /* a field the server should return but did not is NOT verified */
        if (f.t === 'number') return numParse(want).n === Number(got); if (f.t === 'date') return String(got).slice(0, 10) === String(want).slice(0, 10); return String(got).trim() === String(want).trim(); });
    }
    function verifyRow(r, by2, preIds, o) {   // → '' when verified, otherwise the reason
      var cands = by2[r.s.id] || [], rec = null;
      if (r.expId) rec = cands.filter(function (x) { return x.id === r.expId; })[0]; else if (r.created) { var nw = cands.filter(function (x) { return !preIds[x.id]; }); rec = nw[0]; if (nw.length > 1) return 'נמצאו כמה רשומות חדשות לחניך (כמה רשומות חדשות) — נדרשת בדיקה'; }
      if (!rec) return r.expId ? 'הרשומה ' + 'שנשלחה לא נמצאה בשרת' : 'לא נמצאה בשרת רשומה חדשה לחניך';
      if (rec.soldier_id !== undefined && rec.soldier_id !== r.s.id) return 'הרשומה שנמצאה שייכת לחניך אחר';
      var extra = cands.filter(function (x) { return x.id !== rec.id && !preIds[x.id]; }); if (extra.length) return 'נוספה במקביל רשומה נוספת לאותו חניך באותו מבחן (כמה רשומות חדשות) — נדרשת בדיקה ואיחוד';
      var got = cfg.recVals(rec), bad = cfg.cols.filter(function (c) { return !eqv(cv(c, got[c.n]), r.sent[c.n]); })[0];
      if (bad) return 'השרת החזיר ערך שונה מהנשלח (' + bad.l + ': נשלח ' + (r.sent[bad.n] === null ? 'ריק' : r.sent[bad.n]) + ', נשמר ' + (got[bad.n] === '' || got[bad.n] === null || got[bad.n] === undefined ? 'ריק' : got[bad.n]) + ')';
      if (!sharedMatch(rec, o, r.created ? cfg.shared.map(function (f) { return f.n; }) : (cfg.sharedEdit || []))) return 'פרטי המבחן שנשמרו שונים מהנשלח';
      r.verifiedRec = rec; return '';
    }
    function run(todo, o) {
      saving = true; refreshAll(); var locks = [].slice.call(shHost.querySelectorAll('input,select')); locks.forEach(function (el) { el.disabled = true; });
      summary.replaceChildren(h('p', { class: 'muted', text: 'שומר ' + todo.length + ' רשומות…' }));
      function end() { saving = false; locks.forEach(function (el) { el.disabled = false; }); }
      function crash() { end(); refreshAll();scheduleDraft(); summary.replaceChildren(h('div', { class: 'msg err', role: 'alert', text: 'השמירה הופסקה בשגיאה בלתי צפויה. לא כל הרשומות אומתו — רעננו את המסך ובדקו מה נשמר לפני ניסיון חוזר (ניסיון חוזר לא ייצור כפילויות).' })); }
      reconcile(o).then(function (rok) {
        if (!rok) { end(); refreshAll(); summary.replaceChildren(h('div', { class: 'msg err', role: 'alert', text: 'לא ניתן היה לוודא את המצב השמור בשרת — דבר לא נשלח. נסו שוב.' })); return; }
        var by = {}, preIds = {}; existing.forEach(function (x) { if (x.record_status !== 'cancelled') { (by[x.soldier_id] = by[x.soldier_id] || []).push(x); preIds[x.id] = 1; } });
        var ok = [], fail = [], q = todo.slice(), active = 0, MAXC = 3;
        function one(r) {
          var fresh = by[r.s.id] && by[r.s.id][0], vals = {}; cfg.cols.forEach(function (c) { vals[c.n] = cv(c, colVal(r, c)); }); r.sent = vals; r.expId = null; r.created = false;
          if (!r.rec && fresh) {   // somebody (or an earlier lost reply) already saved this soldier for this test: never create a second record
            var fv = cfg.recVals(fresh), same = cfg.cols.every(function (c) { return eqv(cv(c, fv[c.n]), vals[c.n]); });
            if (same) { r.expId = fresh.id; r.fail = ''; ok.push(r); return Promise.resolve(); }
            r.fail = 'כבר קיימת תוצאה שנשמרה בינתיים (' + cfg.cols.map(function (c) { return fv[c.n]; }).join(' / ') + ') — רעננו כדי לערוך אותה'; fail.push(r); return Promise.resolve(); }
          if (r.rec) { var fr = fresh && fresh.id === r.rec.id ? fresh : null; if (!fr) { r.fail = 'התוצאה השמורה לא נמצאה/בוטלה — רעננו'; fail.push(r); return Promise.resolve(); } var fv2 = cfg.recVals(fr); if (cfg.cols.every(function (c) { return eqv(cv(c, fv2[c.n]), vals[c.n]); }) && isAdmin()) { r.fail = ''; ok.push(r); return Promise.resolve(); } if (!cfg.cols.every(function (c) { return eqv(cv(c, fv2[c.n]), cv(c, r.orig[c.n])); })) { r.fail = 'התוצאה עודכנה בינתיים על ידי משתמש אחר (' + cfg.cols.map(function (c) { return fv2[c.n]; }).join(' / ') + ') — לא נדרסה. רעננו ונסו שוב'; fail.push(r); return Promise.resolve(); } }
          var call;
          if (r.rec) { r.expId = r.rec.id; var patch = {}; cfg.cols.forEach(function (c) { if (!eqv(cv(c, r.orig[c.n]), vals[c.n])) patch[c.n] = vals[c.n] === null ? '' : vals[c.n]; }); (cfg.sharedEdit || []).forEach(function (n) { var f = cfg.shared.filter(function (x) { return x.n === n; })[0] || {}; if (String(o[n]).trim() === '') return; var v = f.t === 'number' ? numParse(o[n]).n : o[n]; if (String(r.orig[n]) !== String(v)) patch[n] = v; });
            call = isAdmin() ? api('record.edit', { table: cfg.table, id: r.rec.id, patch: patch, reason: reason.trim() }) : api('correction.request', { table: cfg.table, id: r.rec.id, changes: patch, reason: reason.trim() }); }
          else { r.created = true; var rk = cfg.existingKey(o) + '|' + r.s.id; if (r.reqK !== rk) { r.reqK = rk; r.reqId = rid(); } call = api(cfg.createM, cfg.createArgs(r.s, vals, o, r.reqId)); }   /* one stable request id per soldier+test: the server's own duplicate guard makes a repeated send harmless */
          return call.then(function (x) { if (x && x.ok) { var d = x.data || {}, nid = d.id || (d.record && d.record.id) || null; if (r.created && nid) r.expId = nid; if (r.rec && !isAdmin()) { r.pending = true; } r.fail = ''; ok.push(r); } else { r.fail = (x && x.message) || 'השמירה נכשלה'; fail.push(r); } }, function () { r.fail = 'אין תקשורת'; fail.push(r); });
        }
        function safe(r) { var p; try { p = Promise.resolve(one(r)); } catch (e) { p = Promise.reject(e); } return p.catch(function () { if (fail.indexOf(r) < 0) { ok = ok.filter(function (x) { return x !== r; }); r.fail = 'שגיאה בלתי צפויה בשמירה'; fail.push(r); } }); }
        function pump() { return new Promise(function (res) { function next() { if (!q.length && active === 0) return res(); while (active < MAXC && q.length) { (function (r) { active++; safe(r).then(function () { active--; paintRow(r); paintProgress(); next(); }); })(q.shift()); } } next(); }); }
        pump().then(function () { return reconcile(o); }).then(function (rok2) {   // trust only what the server now holds — and only if that read itself succeeded
          var by2 = {}; (existing || []).forEach(function (x) { if (x.record_status !== 'cancelled') (by2[x.soldier_id] = by2[x.soldier_id] || []).push(x); });
          var verified = [], unv = [], pend = ok.filter(function (r) { return r.pending; });
          ok.filter(function (r) { return !r.pending; }).forEach(function (r) {
            var why = rok2 ? verifyRow(r, by2, preIds, o) : 'השמירה נשלחה אך קריאת האימות מהשרת נכשלה — לא ניתן לדעת מה נשמר';
            if (why) { r.fail = why; r.verifiedRec = null; unv.push(r); } else { var ex = r.verifiedRec; r.rec = ex; r.orig = cfg.recVals(ex); r.touched = false; r.fail = ''; r.editable = isAdmin() || ex.own === true || C.mode !== 'server'; verified.push(r); }
          });
          end(); refreshAll(); applyFilter();
          var bad = fail.length + unv.length, allGood = !bad && !pend.length && verified.length > 0;
          if(!bad){reason='';$('#beReason').value='';}scheduleDraft();
          var parts = ['אומתו בשרת: ' + verified.length]; if (bad) parts.push('נכשלו או לא אומתו: ' + bad); if (pend.length) parts.push('בקשות תיקון שנשלחו וממתינות לאישור מנהל: ' + pend.length + ' (הערכים השמורים טרם שונו)');
          var box = [h('div', { class: 'msg' + (allGood ? ' ok' : bad ? ' err' : ''), role: bad ? 'alert' : 'status', id: 'beResult', text: (allGood ? 'נשמרו ' + verified.length + ' רשומות ואומתו בשרת (מזהה, חניך וכל הערכים תואמים לנשלח). ' : '') + (allGood ? '' : parts.join(' · ') + '.') })];
          var list = fail.concat(unv); if (list.length) box.push(h('ul', { class: 'be-fails' }, list.map(function (r) { return h('li', { text: r.s.full_name + ' — ' + r.fail }); })), h('p', { class: 'muted', text: 'לחיצה על "ניסיון חוזר" תבדוק מחדש מול השרת ותשלח רק את מה שעדיין חסר; שאר החניכים לא ישתנו ולא ייווצרו כפילויות.' }));
          summary.replaceChildren.apply(summary, box); if (allGood && cfg.domain === 'nav') NavAfterSave(summary, o.navigation_type_id, o.test_date); if (allGood) toast('נשמר ואומת בשרת'); else if (!bad && pend.length) toast('בקשות התיקון נשלחו לאישור', 'ok'); else if (list[0]) list[0].node.scrollIntoView({ block: 'center' });
        }).catch(crash);
      }).catch(crash);
    }
    window.__bulk = { rows: function () { return rows.length; } };
  }

  /* ---- navigation: the first module on the shared screen (approved formula unchanged: points = 90*done/total, final = plan + debrief + points — computed by the server) ---- */
  BULK.nav = {
    domain: 'nav', back: 'd/nav', title: 'הזנה קבוצתית — ניווט', table: 'NavigationTests', createM: 'nav.create', pre: ['navtypes.list'],
    shared: [{ n: 'navigation_type_id', l: 'סוג ניווט', t: 'select', req: 1, o: function (P) { return (P['navtypes.list'] || []).filter(function (t) { return t.active; }).map(function (t) { return [t.id, t.name]; }); } },
      { n: 'test_date', l: 'תאריך', t: 'date', req: 1, def: 'today' },
      { n: 'distance_km', l: 'מרחק משוער (ק״מ)', t: 'number', req: 1, min: 0.5, max: 100, step: 0.5, hint: 'בקפיצות של 0.5' },
      { n: 'points_total', l: 'סך נקודות בניווט (מרבי)', t: 'number', req: 1, int: 1, min: 1 }],
    sharedEdit: ['distance_km', 'points_total'],
    cols: [{ n: 'plan_score', l: 'תכנון (0–5)', min: 0, max: 5, req: 1 }, { n: 'debrief_score', l: 'תחקיר (0–5)', min: 0, max: 5, req: 1 }, { n: 'points_completed', l: 'נקודות שנדקרו', int: 1, min: 0, max: 'points_total', req: 1 }],
    existingKey: function (o) { return o.navigation_type_id && /^\d{4}-\d{2}-\d{2}$/.test(o.test_date) ? o.navigation_type_id + '|' + o.test_date : ''; },
    existing: function (o, fresh) { return api('nav.list', { courseId: S.course.id, typeId: o.navigation_type_id, from: o.test_date, to: o.test_date }, fresh ? 'fresh' : undefined); },
    recVals: function (r) { return { plan_score: r.plan_score, debrief_score: r.debrief_score, points_completed: r.points_completed, distance_km: r.distance_km, points_total: r.points_total }; },
    createArgs: function (s, v, o, req) { return { courseId: S.course.id, data: { request_id: req, soldier_id: s.id, navigation_type_id: o.navigation_type_id, test_date: o.test_date, distance_km: numParse(o.distance_km).n, plan_score: v.plan_score, debrief_score: v.debrief_score, points_completed: v.points_completed, points_total: numParse(o.points_total).n, notes: '' } }; }
  };

  /* ---- fitness (regular כש״ג only; the approved scoring tables are applied by the server — nothing is scored here) ---- */
  var FIT_COLS = FIT_INPUTS.map(function (f) { return f.time ? { n: f.n, l: f.l, t: 'time' } : { n: f.n, l: f.l, int: 1, min: 0, max: 200 }; });
  BULK.fitness = {
    domain: 'fitness', back: 'd/fitness', title: 'הזנת כש״ג קבוצתית', description: 'הציון יוצג ליד כל תוצאה לאחר השמירה. אם לא ניתן לחשב ציון, תוצג הסיבה.',
    savedLabel: function(r) { if (r.weighted_score !== null && r.weighted_score !== undefined && r.weighted_score !== '') return (r.test_only ? 'ציון TEST ' : 'ציון ') + r.weighted_display; if (!r.scoring_version_id || Object.keys(r.components || {}).some(function (k) { return r.components[k] && r.components[k].reason === 'no_table'; })) return 'אין ציון — טבלאות הניקוד לא הופעלו'; return r.weighted_display || 'אין ציון סופי — בדקו את התוצאות'; }, table: 'FitnessTests', createM: 'fitness.create', pre: ['fitness.types'], minFilled: 1,
    shared: [{ n: 'test_type_id', l: 'הגדרת כש״ג', t: 'select', req: 1, single: 1, omitLabel: true, o: function (P) { return regularFitnessTypes(P['fitness.types']).map(function (t) { return [t.id, t.name]; }); } }, { n: 'test_date', l: 'תאריך', t: 'date', req: 1, def: 'today' }],
    cols: FIT_COLS, sharedEdit: [],
    colApplies: function (c, o, P) { var t = (P['fitness.types'] || []).filter(function (x) { return x.id === o.test_type_id; })[0]; return !t || !t.weights || t.weights[c.n] !== undefined; },
    existingKey: function (o) { return o.test_type_id && /^\d{4}-\d{2}-\d{2}$/.test(o.test_date) ? o.test_type_id + '|' + o.test_date : ''; },
    existing: function (o, fresh) { return api('fitness.list', { courseId: S.course.id, opts: {} }, fresh ? 'fresh' : undefined).then(function (r) { if (r.ok) r = { ok: true, data: (r.data || []).filter(function (x) { return x.test_type_id === o.test_type_id && String(x.test_date).slice(0, 10) === o.test_date; }) }; return r; }); },
    recVals: function (r) { var v = {}; FIT_COLS.forEach(function (c) { v[c.n] = r.raw && r.raw[c.n] !== undefined && r.raw[c.n] !== null ? r.raw[c.n] : ''; }); return v; },
    createArgs: function (s, v, o, req) { var d = { request_id: req, soldier_id: s.id, test_type_id: o.test_type_id, test_date: o.test_date, notes: '' }; FIT_COLS.forEach(function (c) { if (v[c.n] !== null && v[c.n] !== undefined) d[c.n] = v[c.n]; }); return { courseId: S.course.id, data: d }; }
  };
  BULK.maslulFitness = {
    domain:'fitness',draftDomain:'maslul-fitness',back:'d/fitness',title:'בוחן מסלול — הזנה קבוצתית',description:'הזינו זמן בדקות:שניות וציון ידני לכל חניך. אין חישוב אוטומטי בשלב זה.',table:'MaslulFitnessTests',createM:'fitness.create',pre:[],
    shared:[{n:'test_date',l:'תאריך',t:'date',req:1,def:'today'}],cols:[{n:'duration',l:'זמן (דק׳:שנ׳)',t:'time',req:1},{n:'score',l:'ציון ידני',t:'number',min:0,max:100,req:1}],sharedEdit:[],
    rowErr:function(v){var t=v('duration');return t&&/^0+:00$/.test(t)?'זמן חייב להיות גדול מאפס':'';},
    savedLabel:function(r){return 'זמן '+r.duration+' · ציון '+r.score;},existingKey:function(o){return /^\d{4}-\d{2}-\d{2}$/.test(o.test_date)?o.test_date:'';},
    existing:function(o,fresh){return api('fitness.list',{courseId:S.course.id,opts:{test_kind:'maslul_manual'}},fresh?'fresh':undefined).then(function(r){if(r.ok)r={ok:true,data:(r.data||[]).filter(function(x){return x.test_date===o.test_date;})};return r;});},
    recVals:function(r){return {duration:r.duration,score:r.score};},createArgs:function(s,v,o,req){return {courseId:S.course.id,data:{request_id:req,test_kind:'maslul_manual',soldier_id:s.id,test_date:o.test_date,duration:v.duration,score:v.score}};}
  };
  /* ---- theoretical exams: one moed (A/B/C) of one exam for the whole group; the server keeps the A→B→C order rules and opens the required meeting itself ---- */
  BULK.exams = {
    domain: 'exams', back: 'd/exams', title: 'הזנה קבוצתית — ציוני מבחן', table: 'TheoreticalExamAttempts', createM: 'exams.attempt', pre: ['exams.defs'],
    shared: [{ n: 'exam_id', l: 'מבחן', t: 'select', req: 1, o: function (P) { return (P['exams.defs'] || []).map(function (d) { return [d.id, d.name]; }); } }, { n: 'attempt', l: 'מועד', t: 'select', req: 1, o: function () { return [['A', 'א׳'], ['B', 'ב׳'], ['C', 'ג׳']]; } }, { n: 'attempt_date', l: 'תאריך המבחן', t: 'date', req: 1, def: 'today' }],
    sharedEdit: [], cols: [{ n: 'score', l: 'ציון (0–100)', min: 0, max: 100, req: 1 }],
    existingKey: function (o) { return o.exam_id && o.attempt ? o.exam_id + '|' + o.attempt : ''; },
    existing: function (o, fresh) { return api('exams.attempts', { courseId: S.course.id, opts: {} }, fresh ? 'fresh' : undefined).then(function (r) { if (r.ok) r = { ok: true, data: (r.data || []).filter(function (x) { return x.exam_id === o.exam_id && x.attempt === o.attempt; }) }; return r; }); },
    recVals: function (r) { return { score: r.score }; },
    createArgs: function (s, v, o, req) { return { courseId: S.course.id, data: { request_id: req, soldier_id: s.id, exam_id: o.exam_id, attempt: o.attempt, attempt_date: o.attempt_date, score: v.score } }; }
  };
  function marksmanshipEventConfig(ev) {
    return { domain: 'mk', draftDomain: 'mk/'+ev.id, back: 'd/mk', title: ev.name, instructions: 'הזינו ציון לכל משתתף. חניך שלא השתתף — השאירו ריק. תאריך המטווח האחרון מתעדכן לאחר שמירת הציון.', description: 'אירוע קליעה · ' + inDate(ev.event_date) + (ev.notes ? ' · ' + ev.notes : ''), table: 'MarksmanshipTests', createM: 'mk.create', pre: [],
      shared: [{ n: 'event_id', l: 'אירוע שנבחר', t: 'select', req: 1, single: 1, o: function () { return [[ev.id, ev.name]]; } }], sharedEdit: [], cols: [{ n: 'examiner_score', l: 'ציון מטווח', min: 0, max: 100, req: 1 }],
      existingKey: function (o) { return o.event_id || ''; }, existing: function (o, fresh) { return api('mk.list', { courseId: S.course.id, opts: { eventId: ev.id } }, fresh ? 'fresh' : undefined); },
      recVals: function (r) { return { examiner_score: r.examiner_score }; }, createArgs: function (s, v, o, req) { return { courseId: S.course.id, data: { request_id: req, event_id: ev.id, soldier_id: s.id, examiner_score: v.examiner_score } }; } };
  }
  /* ---- readiness: group status update (quick marking). A new status is a NEW record (history is kept); the activity-limit text never carries a diagnosis ---- */
  BULK.readiness = {
    domain: 'readiness', back: 'd/readiness', title: 'עדכון כשירות מבצעית — קבוצתי', table: 'ReadinessRecords', createM: 'readiness.assess', pre: [], noState: true, minFilled: 1,
    shared: [{ n: 'start_date', l: 'בתוקף מתאריך', t: 'date', req: 1, def: 'today' }, { n: 'next_review_date', l: 'מועד בדיקה הבא (אופציונלי)', t: 'date' }],
    sharedEdit: [],
    cols: [{ n: 'status', l: 'סטטוס', t: 'sel', req: 1, o: [['fit', 'כשיר'], ['fit_with_restrictions', 'כשיר עם מגבלות'], ['unfit', 'לא כשיר']] }, { n: 'restrictions', l: 'מגבלות פעילות (ללא אבחנה)', t: 'txt', max_len: 300 }],
    rowErr: function (g) { var st = g('status'), rs = g('restrictions'); if (st === 'fit_with_restrictions' && !rs) return 'כשיר עם מגבלות מחייב תיאור מגבלות פעילות'; if (st === 'fit' && rs) return 'כשיר אינו כולל מגבלות'; return ''; },
    existingKey: function (o) { return /^\d{4}-\d{2}-\d{2}$/.test(o.start_date) ? o.start_date : ''; },
    existing: function (o, fresh) { return api('readiness.list', { courseId: S.course.id, opts: {} }, fresh ? 'fresh' : undefined).then(function (r) { if (r.ok) r = { ok: true, data: (r.data || []).filter(function (x) { return String(x.start_date).slice(0, 10) === o.start_date; }) }; return r; }); },
    recVals: function (r) { return { status: r.status, restrictions: r.restrictions || '' }; },
    createArgs: function (s, v, o, req) { var d = { request_id: req, soldier_id: s.id, status: v.status, restrictions: v.restrictions || '', start_date: o.start_date }; if (o.next_review_date) d.next_review_date = o.next_review_date; return { courseId: S.course.id, data: d }; }
  };

  /* ---- assignments: move SEVERAL soldiers to one department/team in one controlled action (admin only). Each soldier keeps the server's own reassign rules: audit entry, mandatory reason,
         optimistic check on the soldier's updated_at (a soldier changed by someone else meanwhile is reported and left untouched), approved-exception flag after the course start. ---- */
  function BulkReassign() {
    if (!isAdmin()) return Domain('org');
    var sel = {}, filt = '', msgBox = h('div', { id: 'brMsg', 'aria-live': 'polite' }), listBox = h('div', { id: 'brList', class: 'be-list' }), saving = false;
    var dep = h('select', { id: 'brDep' }, ((S.org || {}).departments || []).map(function (d) { return h('option', { value: d.id, text: d.name.replace(/\s*\(זמני\)/, '') }); })), team = h('select', { id: 'brTeam' }), why = h('input', { id: 'brWhy', maxlength: '300' }), ex = h('input', { id: 'brEx', type: 'checkbox', style: 'width:auto;min-height:24px' });
    function teams() { team.replaceChildren.apply(team, ((S.org || {}).teams || []).filter(function (t) { return t.department_id === dep.value; }).map(function (t) { return h('option', { value: t.id, text: t.name.replace(/\s*\(זמני\)/, '') }); })); } dep.addEventListener('change', function () { teams(); count(); }); teams(); team.addEventListener('change', count);
    var q = h('input', { id: 'brQ', type: 'search', placeholder: 'חיפוש חניך', 'aria-label': 'חיפוש חניך' }), cnt = h('strong', { id: 'brCount', 'aria-live': 'polite' }), go1 = h('button', { class: 'primary', type: 'button', id: 'brGo', text: 'העברת החניכים שנבחרו', disabled: true });
    mount('more', [h('button', { class: 'back', type: 'button', onclick: function () { go('d/org'); }, text: '→ חזרה' }), h('h1', { class: 'page', text: 'שיוך קבוצתי של חניכים' }), h('p', { class: 'muted', text: 'בוחרים חניכים, יעד אחד וסיבה אחת. כל חניך נשמר בנפרד ונרשם ביומן; חניך שהשתנה בינתיים אצל מישהו אחר לא ישונה ויוצג בשגיאה.' }), field('מחלקה יעד', dep), field('צוות יעד', team), field('סיבה (חובה)', why), h('label', { class: 'be-inline' }, [ex, h('span', { text: ' חריג מאושר (נדרש אחרי תחילת הקורס)' })]), field('חיפוש', q), cnt, listBox, msgBox, go1], 'שיוך קבוצתי');
    function names(s) { return (s.department_name || '') + ' · ' + (s.team_name || ''); }
    var sols = []; ensureSoldiers().then(function () { sols = (cache.soldiers || []).filter(function (x) { return x.active && x.record_status !== 'cancelled'; }); paint(); });
    function same(s) { return s.department_id === dep.value && s.team_id === team.value; }
    function count() { var n = Object.keys(sel).filter(function (id) { var s = sols.filter(function (x) { return x.id === id; })[0]; return s && !same(s); }).length; cnt.textContent = n ? 'נבחרו ' + n + ' חניכים להעברה' : 'לא נבחרו חניכים'; go1.disabled = saving || !n || !why.value.trim(); paint(true); }
    function paint(keep) { var t = q.value.trim().toLowerCase(); listBox.replaceChildren.apply(listBox, sols.filter(function (s) { return !t || (s.full_name || '').toLowerCase().includes(t); }).map(function (s) { var cb = h('input', { type: 'checkbox', id: 'br_' + s.id, style: 'width:auto' }); cb.checked = !!sel[s.id]; cb.disabled = saving || same(s); cb.addEventListener('change', function () { if (cb.checked) sel[s.id] = 1; else delete sel[s.id]; count(); }); return h('label', { class: 'be-row be-pick', for: cb.id }, [cb, h('span', { class: 'be-who' }, [h('strong', { text: s.full_name }), h('small', { class: 'muted', text: names(s) + (same(s) ? ' · כבר ביעד' : '') })])]); })); }
    q.addEventListener('input', function () { paint(); }); why.addEventListener('input', count);
    go1.addEventListener('click', function () {
      var todo = sols.filter(function (s) { return sel[s.id] && !same(s); }); if (!todo.length) return; if (!why.value.trim()) { why.focus(); msgBox.replaceChildren(h('div', { class: 'msg err', role: 'alert', text: 'יש לציין סיבה.' })); return; }
      dialog('אישור שיוך קבוצתי', [h('p', { text: 'יועברו ' + todo.length + ' חניכים אל ' + dep.selectedOptions[0].text + ' / ' + team.selectedOptions[0].text + '. כל חניך נרשם ביומן הפעולות.' })], function () { run(todo); return true; }, 'אישור והעברה');
    });
    function run(todo) {
      saving = true; count(); msgBox.replaceChildren(h('p', { class: 'muted', text: 'מעביר ' + todo.length + ' חניכים…' })); var ok = [], fail = [], i = 0;
      function next() { if (i >= todo.length) return Promise.resolve(); var s = todo[i++]; return api('soldiers.card', { id: s.id }, 'fresh').then(function (cr) { var cur = cr && cr.ok && (cr.data.soldier || cr.data); if (!cur || !cur.updated_at) return { ok: false, message: 'לא ניתן לקרוא את החניך מהשרת' }; if (cur.department_id !== s.department_id || cur.team_id !== s.team_id) return { ok: false, code: 'CONFLICT', message: 'השיוך שונה בינתיים על ידי משתמש אחר — לא שונה' }; return api('soldiers.reassign', { id: s.id, target: { department_id: dep.value, team_id: team.value, approved_exception: ex.checked }, expected_updated_at: cur.updated_at, reason: why.value.trim() }); }).then(function (x) { if (x && x.ok) ok.push(s); else fail.push([s, (x && x.message) || 'נכשל', x && x.code]); }).then(next); }
      next().then(function () { cache.soldiers = null; return ensureSoldiers(); }).then(function () {
        saving = false; sols = (cache.soldiers || []).filter(function (x) { return x.active && x.record_status !== 'cancelled'; }); var moved = ok.filter(function (s) { var n = sols.filter(function (y) { return y.id === s.id; })[0]; return n && n.department_id === dep.value && n.team_id === team.value; }); sel = {}; fail.forEach(function (f) { sel[f[0].id] = 1; });
        msgBox.replaceChildren(h('div', { class: 'msg ' + (fail.length || moved.length !== ok.length ? 'err' : 'ok'), role: 'status', text: 'הועברו ' + moved.length + ' · לא הועברו ' + (fail.length + ok.length - moved.length) + '.' + (moved.length ? ' אומת בשרת.' : '') }), fail.length ? h('ul', { class: 'be-fails' }, fail.map(function (f) { return h('li', { text: f[0].full_name + ' — ' + f[1] + (f[2] === 'CONFLICT' ? ' (רעננו ונסו שוב)' : '') }); })) : h('span')); paint(); count(); if (!fail.length) toast('השיוך עודכן ואומת');
      });
    }
    count();
  }
  window.BulkReassign = BulkReassign;

  /* ---- correction requests: handle several pending requests in one pass (admin only). Nothing is pre-selected; every request shows what would change; each decision is its own server call and is reported separately. ---- */
  function BulkCorrections() {
    if (!isAdmin()) return Domain('corrections');
    var sel = {}, items = [], saving = false, list = h('div', { id: 'bcList', class: 'be-list' }), msgBox = h('div', { id: 'bcMsg', 'aria-live': 'polite' }), cnt = h('strong', { id: 'bcCount', 'aria-live': 'polite' });
    var dec = h('select', { id: 'bcDec' }, [h('option', { value: 'approve', text: 'אישור' }), h('option', { value: 'reject', text: 'דחייה' })]), note = h('input', { id: 'bcNote', maxlength: '300' }), go1 = h('button', { class: 'primary', type: 'button', id: 'bcGo', text: 'החלה על הבקשות שנבחרו', disabled: true });
    mount('more', [h('button', { class: 'back', type: 'button', onclick: function () { go('d/corrections'); }, text: '→ חזרה' }), h('h1', { class: 'page', text: 'טיפול קבוצתי בבקשות תיקון' }), h('p', { class: 'muted', text: 'לא נבחר דבר מראש. כל בקשה מציגה מה ישתנה; ההחלטה נשלחת לכל בקשה בנפרד ומדווחת בנפרד.' }), field('החלטה', dec), field('הערה (אופציונלי)', note), cnt, list, msgBox, go1], 'בקשות תיקון');
    function load() { return api('correction.list', { courseId: S.course.id, status: 'pending' }, 'fresh').then(function (r) { items = r.ok ? (r.data || []) : []; if (!r.ok) msgBox.replaceChildren(errBox(r)); paint(); }); }
    function desc(c) { var ch = c.changes || c.patch || c.proposed || {}; var t = ''; try { t = typeof ch === 'string' ? ch : Object.keys(ch).map(function (k) { return k + ': ' + ch[k]; }).join(' · '); } catch (e) {} return (c.table_name || '') + ' · ' + (c.reason || '') + (t ? ' · ' + t : '') + ' · ' + (c.requested_by || ''); }
    function paint() { cnt.textContent = Object.keys(sel).length ? 'נבחרו ' + Object.keys(sel).length + ' בקשות' : 'לא נבחרו בקשות'; go1.disabled = saving || !Object.keys(sel).length; if (!items.length) { list.replaceChildren(emptyBox('אין בקשות תיקון ממתינות.')); return; } list.replaceChildren.apply(list, items.map(function (c) { var cb = h('input', { type: 'checkbox', id: 'bc_' + c.id, style: 'width:auto' }); cb.checked = !!sel[c.id]; cb.disabled = saving; cb.addEventListener('change', function () { if (cb.checked) sel[c.id] = 1; else delete sel[c.id]; paint(); }); return h('label', { class: 'be-row be-pick', for: cb.id }, [cb, h('span', { class: 'be-who' }, [h('strong', { text: desc(c) })])]); })); }
    go1.addEventListener('click', function () { var todo = items.filter(function (c) { return sel[c.id]; }); if (!todo.length) return; dialog('אישור טיפול קבוצתי', [h('p', { text: (dec.value === 'approve' ? 'יאושרו ' : 'יידחו ') + todo.length + ' בקשות תיקון.' })], function () { run(todo); return true; }, 'אישור', dec.value === 'reject'); });
    function run(todo) { saving = true; paint(); var ok = [], fail = [], i = 0; function next() { if (i >= todo.length) return Promise.resolve(); var c = todo[i++]; return api('correction.review', { requestId: c.id, decision: dec.value, note: note.value.trim() }).then(function (x) { if (x && x.ok) ok.push(c); else fail.push([c, (x && x.message) || 'נכשל']); }).then(next); }
      next().then(function () { sel = {}; fail.forEach(function (f) { sel[f[0].id] = 1; }); return load(); }).then(function () { saving = false; var still = ok.filter(function (c) { return items.some(function (x) { return x.id === c.id; }); }).length; msgBox.replaceChildren(h('div', { class: 'msg ' + (fail.length || still ? 'err' : 'ok'), role: 'status', text: 'טופלו ' + (ok.length - still) + ' · לא טופלו ' + (fail.length + still) + '.' + (ok.length - still ? ' אומת בשרת (הבקשות יצאו מרשימת הממתינות).' : '') }), fail.length ? h('ul', { class: 'be-fails' }, fail.map(function (f) { return h('li', { text: desc(f[0]) + ' — ' + f[1] }); })) : h('span')); paint(); if (!fail.length && !still) toast('הבקשות טופלו ואומתו'); }); }
    load();
  }
  window.BulkCorrections = BulkCorrections;


  /* ---- qualifications: update the status of SEVERAL soldiers for one qualification in one controlled pass. Each soldier keeps the server's rules (history entry, audit, completion needs a date,
         un-completing needs a reason, approved exclusions are refused). Before each write the assignment is re-read: a status someone else changed meanwhile is reported and left untouched. ---- */
  function BulkQual() {
    if (C.mode==='server'&&C.role==='viewer') return Domain('qual');
    var cid=S.course.id, useDraft=!!C.cf, sel={}, rowsA=[], qid='', saving=false, loading=true, flight=false, blocked=false, confirmed=false, revision='', saved='', timer=null, activeIds=null;
    var qs=h('select',{id:'bqQ'}), st=h('select',{id:'bqS'},[['in_progress','בתהליך'],['completed','הושלם'],['pending','טרם החל']].map(function(o){return h('option',{value:o[0],text:o[1]});})), dt=h('input',{id:'bqD',type:'date',value:today()}), why=h('input',{id:'bqWhy',maxlength:'300'});
    var list=h('div',{id:'bqList',class:'be-list'}), msgBox=h('div',{id:'bqMsg','aria-live':'polite'}), cnt=h('strong',{id:'bqCount','aria-live':'polite'}), go1=h('button',{class:'primary',type:'button',id:'bqGo',text:useDraft?'אישור ושמירה סופית':'עדכון החניכים שנבחרו',disabled:true});
    var status=h('p',{id:'bqDraftStatus',role:'status','aria-live':'polite',class:'muted',text:useDraft?'בחרו הסמכה כדי לפתוח טיוטה.':'השינויים נשמרים בזיכרון המסך עד אישור.'}), discard=h('button',{id:'bqDiscard',class:'secondary',type:'button',text:'ביטול טיוטה',hidden:!useDraft,disabled:true}), dtF=field('תאריך השלמה (רק בסטטוס "הושלם")',dt);
    mount('more',[h('button',{class:'back',type:'button',onclick:function(){go('d/qual');},text:'→ חזרה'}),h('h1',{class:'page',text:'עדכון הסמכה — קבוצתי'}),h('p',{class:'muted',text:'בוחרים הסמכה, מסמנים חניכים ומחילים סטטוס אחד. כל חניך נשמר ונבדק בנפרד. שינוי מקביל או החרגה לא יידרסו.'}),field('הסמכה',qs),h('div',{class:'be-draft-strip'},[status,discard]),field('סטטוס חדש',st),dtF,field('סיבה (חובה בביטול השלמה)',why),cnt,list,msgBox,go1],'עדכון הסמכה');
    function here(){return list.isConnected;}
    function notice(t,err){if(here()){status.textContent=t;status.className=err?'msg err':'muted';}}
    function snapshot(){return {shared:{qualification_id:qid,status:st.value,completion_date:dt.value,confirmed:confirmed?'1':'0'},reason:why.value.trim(),rows:Object.keys(sel).sort().map(function(k){return sel[k];})};}
    function raw(){return JSON.stringify(snapshot());}
    function key(a){return {id:a.soldier_id,base:String(a.updated_at||''),vals:{assignment_id:a.id,prior_status:a.status,prior_date:a.completion_date||''}};}
    function call(mode,data){return C.gw('POST','/api/draft/'+mode,Object.assign({courseId:cid,domain:'qual/'+qid},data||{}));}
    function match(a,d){return a&&a.status===d.shared.status&&(a.completion_date||'')===(d.shared.status==='completed'?d.shared.completion_date:'');}
    function sync(){
      var lock=loading||saving||blocked||confirmed||!qid;
      dtF.hidden=st.value!=='completed';qs.disabled=loading||saving||flight;
      st.disabled=dt.disabled=why.disabled=lock;
      list.querySelectorAll('input[type=checkbox]').forEach(function(cb){cb.disabled=lock||cb.dataset.excluded==='1';});
      var n=Object.keys(sel).length;cnt.textContent=n?'נבחרו '+n+' חניכים':'לא נבחרו חניכים';
      go1.disabled=loading||saving||flight||blocked||!n||!qid;
      go1.textContent=saving?'מעדכן…':confirmed?'בדיקה וניסיון חוזר':useDraft?'אישור ושמירה סופית':'עדכון החניכים שנבחרו';
      discard.disabled=!qid||loading||saving||flight;
    }
    function paint(){
      if(!rowsA.length){list.replaceChildren(emptyBox(qid?'אין חניכים משויכים להסמכה זו.':'בחרו הסמכה.'));sync();return;}
      list.replaceChildren.apply(list,rowsA.map(function(a){var cb=h('input',{type:'checkbox',id:'bq_'+a.id,style:'width:auto','data-excluded':a.excluded?'1':'0'});cb.checked=!!sel[a.id];cb.addEventListener('change',function(){if(cb.checked)sel[a.id]=key(a);else delete sel[a.id];sync();schedule();});return h('label',{class:'be-row be-pick',for:cb.id},[cb,h('span',{class:'be-who'},[h('strong',{text:a.soldier_name}),h('small',{class:'muted',text:a.excluded?'הוחרג באישור מנהל':a.status_label+(a.completion_date?' · '+fmtD(a.completion_date):'')})])]);}));sync();
    }
    function persist(){
      if(!useDraft)return Promise.resolve(true);
      if(!here()||!qid||loading||blocked||flight)return Promise.resolve(false);
      var d=snapshot(),v=JSON.stringify(d);if(v===saved)return Promise.resolve(true);
      flight=true;sync();
      return call('save',{revision:revision,draft:d}).then(function(r){
        flight=false;if(!here())return false;
        if(r.ok){revision=r.revision;saved=v;notice(confirmed?'אישור ממתין לבדיקה ולשמירה':'טיוטה נשמרה בשרת · טרם אושרה');}
        else {if(['CONFLICT','FORBIDDEN','UNKNOWN_OUTCOME'].includes(r.code))blocked=true;notice('הטיוטה לא נשמרה: '+msgOf(r)+(blocked?' · פתחו מחדש את ההסמכה.':''),true);}
        sync();if(r.ok&&raw()!==saved&&!confirmed)schedule();return r.ok;
      }).catch(function(){flight=false;blocked=true;notice('לא ניתן לאמת את הטיוטה. פתחו מחדש.',true);sync();return false;});
    }
    function schedule(){if(!useDraft||loading||saving||blocked||confirmed||!qid)return;clearTimeout(timer);notice('טיוטה ממתינה לשמירה…');timer=setTimeout(function(){if(!here())return;if(flight)schedule();else persist();},1000);}
    function read(q){return api('qual.assignments',{courseId:cid,opts:{qualificationId:q}},'fresh');}
    function openQ(q){
      clearTimeout(timer);qid=q;sel={};rowsA=[];revision='';saved='';blocked=false;confirmed=false;loading=!!q;st.value='in_progress';dt.value=today();why.value='';msgBox.replaceChildren();paint();
      if(!q){notice('בחרו הסמכה כדי לפתוח טיוטה.');return Promise.resolve();}
      notice('טוען הסמכה וטיוטה…');
      return Promise.all([read(q),useDraft?call('load'):Promise.resolve({ok:true,draft:null,revision:''})]).then(function(rs){
        if(!here()||qid!==q)return;
        var r=rs[0],d=rs[1];loading=false;rowsA=r.ok?(r.data||[]).filter(function(a){return !activeIds||activeIds.has(a.soldier_id);}):[];
        if(!r.ok||!d.ok){blocked=true;notice('לא ניתן לטעון את ההסמכה או הטיוטה: '+msgOf(!r.ok?r:d),true);paint();return;}
        revision=d.revision||'';
        if(d.scopeChanged){blocked=true;confirmed=!!d.confirmationPending;notice('תחולת הטיוטה השתנתה. בדקו תוצאות שמורות ובטלו את הטיוטה.',true);paint();return;}
        if(d.draft){var v=d.draft;st.value=v.shared.status;dt.value=v.shared.completion_date;why.value=v.reason;confirmed=v.shared.confirmed==='1';var stale=false;
          v.rows.forEach(function(x){var a=rowsA.find(function(r){return r.id===x.vals.assignment_id&&r.soldier_id===x.id;});if(!a||a.excluded){stale=true;return;}sel[a.id]=x;if(!confirmed&&String(a.updated_at)!==x.base)stale=true;});
          if(stale){blocked=true;notice('שיוך או סטטוס בטיוטה השתנו. בטלו את הטיוטה ובדקו מחדש; דבר לא יידרס.',true);}
          else notice(confirmed?'תוצאת האישור הקודם דורשת בדיקה · ניסיון חוזר ללא כפילות':'טיוטה שוחזרה · טרם אושרה');
        }else notice(useDraft?'טיוטות נשמרות אוטומטית':'השינויים נשמרים בזיכרון המסך עד אישור.');
        saved=raw();paint();
      }).catch(function(){loading=false;blocked=true;notice('טעינת ההסמכה נכשלה. פתחו מחדש.',true);paint();});
    }
    Promise.all([api('qual.list',{courseId:cid},'fresh'),useDraft?api('soldiers.list',{courseId:cid,opts:{}},'fresh'):Promise.resolve({ok:true,data:null})]).then(function(rs){
      if(!here())return;loading=false;
      if(!rs[0].ok||!rs[1].ok){blocked=true;notice('טעינת ההסמכות נכשלה. פתחו מחדש.',true);sync();return;}
      if(useDraft)activeIds=new Set(rs[1].data.filter(function(x){return x.active&&x.record_status!=='cancelled';}).map(function(x){return x.id;}));
      qs.replaceChildren.apply(qs,[h('option',{value:'',text:'בחרו…'})].concat((rs[0].data||[]).filter(function(q){return q.active!==false;}).map(function(q){return h('option',{value:q.id,text:q.name});})));paint();
    });
    qs.addEventListener('change',function(){var next=qs.value;if(useDraft&&qid&&!blocked&&raw()!==saved){qs.value=qid;notice('ממתינים לשמירת הטיוטה לפני מעבר להסמכה אחרת.');persist();return;}openQ(next);});
    st.addEventListener('change',function(){sync();schedule();});dt.addEventListener('change',schedule);why.addEventListener('input',schedule);
    discard.addEventListener('click',function(){dialog('ביטול טיוטה',[h('p',{text:'הבחירה שטרם אומתה תימחק. עדכונים שכבר נשמרו לא יבוטלו; אם אישור קודם נקטע, בדקו את התוצאות השמורות.'})],function(m){clearTimeout(timer);flight=true;sync();return call('clear',{revision:revision}).then(function(r){flight=false;if(!r.ok){m.textContent=msgOf(r);sync();return false;}return openQ(qid).then(function(){return true;});});},'ביטול טיוטה',true);});
    bulkLeave={dirty:function(){return here()&&qid&&!saving&&!loading&&(useDraft?raw()!==saved:Object.keys(sel).length>0);}};
    go1.addEventListener('click',function(){
      if(go1.disabled)return;var d=snapshot();if(!d.rows.length)return;
      if(d.shared.status==='completed'&&!d.shared.completion_date){dt.focus();msgBox.replaceChildren(h('div',{class:'msg err',role:'alert',text:'הושלם מחייב תאריך השלמה.'}));return;}
      if(d.shared.status!=='completed'&&d.rows.some(function(a){return a.vals.prior_status==='completed';})&&!d.reason){why.focus();msgBox.replaceChildren(h('div',{class:'msg err',role:'alert',text:'ביטול השלמה מחייב סיבה.'}));return;}
      dialog('אישור עדכון קבוצתי',[h('p',{text:'סטטוס "'+st.selectedOptions[0].text+'" יוחל על '+d.rows.length+' חניכים. רק לאחר האישור הרשומות יעודכנו.'})],function(){run();return true;},'אישור');
    });
    function run(){
      if(saving||blocked||loading||flight)return;clearTimeout(timer);saving=true;confirmed=true;sync();
      persist().then(function(ok){if(!ok){saving=false;confirmed=false;sync();return;}var d=snapshot(),fail=[],i=0;
        msgBox.replaceChildren(h('p',{class:'muted',text:'בודק ומעדכן '+d.rows.length+'…'}));
        function next(){if(i>=d.rows.length||!here())return Promise.resolve();var x=d.rows[i++];return api('qual.assignments',{courseId:cid,opts:{qualificationId:qid,soldierId:x.id}},'fresh').then(function(r){
          var a=r.ok&&(r.data||[]).find(function(z){return z.id===x.vals.assignment_id&&z.soldier_id===x.id;});
          if(!a||a.excluded)return {ok:false,message:'השיוך אינו זמין או הוחרג.'};
          if(match(a,d))return {ok:true}; // exact current state was verified; no second write or history row
          if(String(a.updated_at||'')!==x.base)return {ok:false,code:'CONFLICT',message:'השיוך שונה בינתיים — לא נדרס.'};
          var patch={status:d.shared.status};if(patch.status==='completed')patch.completion_date=d.shared.completion_date;
          return api('qual.update',Object.assign({id:a.id,patch:patch,expected_updated_at:x.base,reason:d.reason},useDraft?{courseId:cid,expectedQualification:{qualificationId:qid,soldierId:x.id}}:{}));
        }).then(function(r){if(!r.ok)fail.push({row:x,message:msgOf(r)});}).catch(function(){fail.push({row:x,message:'לא התקבל אישור שרת.'});}).then(next);}
        return next().then(function(){if(!here())return;return read(qid);}).then(function(r){
          if(!here())return;var current=r&&r.ok?r.data:[],bad=d.rows.filter(function(x){return !current.some(function(a){return a.id===x.vals.assignment_id&&a.soldier_id===x.id&&!a.excluded&&match(a,d);});}),n=d.rows.length-bad.length;
          var finish=function(){saving=false;msgBox.replaceChildren(h('div',{class:'msg '+(bad.length?'err':'ok'),role:'status',text:(useDraft?'אומתו ':'עודכנו ')+n+(useDraft?' · לא אומתו ':' · לא עודכנו ')+bad.length+'. '+(bad.length?'בדקו את השיוכים ונסו שוב או בטלו את הטיוטה.':'המצב אומת בשרת.')}),bad.length?h('ul',{class:'be-fails'},bad.map(function(x){var a=rowsA.find(function(z){return z.id===x.vals.assignment_id;}),f=fail.find(function(y){return y.row.id===x.id;});return h('li',{text:(a?a.soldier_name:'שיוך')+' — '+(f?f.message:'לא אומת בקריאה החוזרת')});})):h('span'));sync();};
          if(bad.length){notice('האישור טרם הושלם במלואו. ניסיון חוזר יבדוק קודם את המצב השמור.',true);
            if(!useDraft){
              // Refresh the visible assignments after a partial confirmation, without
              // replacing the failed rows' captured versions. A newly selected row
              // must use its CURRENT status/date (including a newly completed row).
              confirmed=false;sel={};bad.forEach(function(x){sel[x.vals.assignment_id]=x;});
              if(r&&r.ok)rowsA=current;paint();
            }
            finish();return;
          }
          var close=useDraft?call('clear',{revision:revision}):Promise.resolve({ok:true});return close.then(function(c){if(!c.ok){notice('התוצאות אומתו אך סגירת הטיוטה לא אומתה. פתחו מחדש כדי לבדוק אותה.',true);finish();return;}return openQ(qid).then(function(){finish();toast('ההסמכות עודכנו ואומתו');});});
        });
      }).catch(function(){saving=false;notice('התוצאה אינה ודאית. בדקו מחדש לפני ניסיון נוסף.',true);sync();});
    }
    paint();
  }
  window.BulkQual = BulkQual;

  /* ---- commander assessments: a continuous flow from soldier to soldier (personal content — one soldier at a time, never a table). The server keeps its permission rules; the screen never double-sends:
         a lost reply is reconciled against the saved list before a retry. ---- */
  function AssessFlow() {
    var order = [], pos = 0, done = {}, saving = false, pending = null, filt = { dep: '', team: '' };
    var holder = h('div', {}, skeleton(3));
    mount('more', [h('button', { class: 'back', type: 'button', onclick: function () { go('d/events'); }, text: '→ חזרה' }), h('h1', { class: 'page', text: 'הערכות מפקד — מעבר רציף' }), holder], 'הערכות מפקד');
    bulkLeave = { dirty: function () { return !saving && !!(($('#afSt') && $('#afSt').value.trim()) || ($('#afIm') && $('#afIm').value.trim())); } };
    ensureSoldiers().then(start);
    function sols() { return (cache.soldiers || []).filter(function (x) { return x.active && x.record_status !== 'cancelled' && (!filt.dep || x.department_id === filt.dep) && (!filt.team || x.team_id === filt.team); }); }
    function start() {
      var dep = h('select', { id: 'afDep', 'aria-label': 'מחלקה' }, [h('option', { value: '', text: 'כל המחלקות' })].concat(((S.org || {}).departments || []).map(function (d) { return h('option', { value: d.id, text: d.name.replace(/\s*\(זמני\)/, '') }); }))), team = h('select', { id: 'afTeam', 'aria-label': 'צוות' });
      function teams() { team.replaceChildren.apply(team, [h('option', { value: '', text: 'כל הצוותים' })].concat(((S.org || {}).teams || []).filter(function (t) { return !dep.value || t.department_id === dep.value; }).map(function (t) { return h('option', { value: t.id, text: t.name.replace(/\s*\(זמני\)/, '') }); }))); } teams();
      function reset() { filt.dep = dep.value; filt.team = team.value; order = sols(); pos = 0; done = {}; show(); }
      dep.addEventListener('change', function () { teams(); reset(); }); team.addEventListener('change', reset);
      holder.replaceChildren(h('p', { class: 'muted', text: 'עוברים חניך אחרי חניך: כותבים, "שמירה והבא", או "דילוג". כל הערכה נשמרת בנפרד; אין שמירה אוטומטית.' }), h('div', { class: 'be-tools' }, [dep, team]), h('div', { id: 'afBox' })); order = sols(); show();
    }
    function show() {
      var box = $('#afBox'); if (!box) return; if (!order.length) { box.replaceChildren(emptyBox('אין חניכים להצגה.')); return; } if (pos >= order.length) pos = order.length - 1; var s = order[pos];
      var st = h('textarea', { id: 'afSt', rows: '3', maxlength: '1000' }), im = h('textarea', { id: 'afIm', rows: '3', maxlength: '1000' }), dm = h('input', { id: 'afDm', maxlength: '60' }), msg = h('div', { id: 'afMsg', role: 'alert', 'aria-live': 'polite' }), prev = h('div', { id: 'afPrev', class: 'muted' });
      var save = h('button', { class: 'primary', type: 'button', id: 'afSave', text: 'שמירה והבא' }), skip = h('button', { class: 'secondary', type: 'button', id: 'afSkip', text: 'דילוג' }), back = h('button', { class: 'secondary', type: 'button', id: 'afPrevBtn', text: 'הקודם', disabled: pos === 0 });
      var doneN = Object.keys(done).length;
      box.replaceChildren(h('div', { class: 'be-progress', id: 'afProg', role: 'status', 'aria-live': 'polite' }, [h('strong', { text: 'חניך ' + (pos + 1) + ' מתוך ' + order.length + ' · נשמרו ' + doneN })]), h('div', { class: 'card' }, [h('h2', { id: 'afWho', text: s.full_name }), h('small', { class: 'muted', text: (s.team_name || s.department_name || '').replace(/\s*\(זמני\)/g, '') }), prev]), field('חוזקות', st), field('נקודות לשיפור', im), field('תחום (אופציונלי)', dm), msg, h('div', { class: 'btns' }, [save, skip, back]));
      api('assess.list', { courseId: S.course.id, soldierId: s.id }).then(function (r) { if ($('#afWho') && $('#afWho').textContent === s.full_name) prev.textContent = r.ok ? (r.data || []).length ? 'הערכות קודמות: ' + (r.data || []).length + (done[s.id] ? ' (כולל זו ששמרת עכשיו)' : '') : 'אין הערכות קודמות.' : ''; });
      function step(d) { var np = pos + d; if (np < 0 || np >= order.length) { if (np >= order.length) { msg.className = 'msg ok'; msg.textContent = 'סיימתם את הרשימה — נשמרו ' + Object.keys(done).length + ' הערכות.'; } return; } pos = np; show(); var f = $('#afSt'); if (f) f.focus(); }
      function dirty() { return st.value.trim() || im.value.trim() || dm.value.trim(); }
      skip.addEventListener('click', function () { if (dirty()) { dialog('להמשיך בלי לשמור?', [h('p', { text: 'ההערכה שהוקלדה לא תישמר.' })], function () { step(1); return true; }, 'דילוג בלי לשמור', true); return; } step(1); });
      back.addEventListener('click', function () { if (dirty()) { dialog('לחזור בלי לשמור?', [h('p', { text: 'ההערכה שהוקלדה לא תישמר.' })], function () { step(-1); return true; }, 'חזרה בלי לשמור', true); return; } step(-1); });
      save.addEventListener('click', function () {
        if (saving) return; if (!st.value.trim() && !im.value.trim()) { msg.className = 'msg err'; msg.textContent = 'נדרשת חוזקה או נקודה לשיפור.'; (st.value ? im : st).focus(); return; }
        saving = true; busy(save, true); msg.textContent = ''; var data = { soldier_id: s.id, strengths: st.value.trim(), improvement_areas: im.value.trim(), domain: dm.value.trim() }, sig = JSON.stringify(data);
        var reconcile = pending && pending.sig === sig ? api('assess.list', { courseId: S.course.id, soldierId: s.id }, 'fresh').then(function (r) { return r.ok && (r.data || []).some(function (a) { return String(a.strengths || '') === data.strengths && String(a.improvement_areas || '') === data.improvement_areas && a.own !== false && String(a.created_at || a.assessment_date || '').slice(0, 10) === today(); }); }) : Promise.resolve(false);
        reconcile.then(function (already) { return already ? { ok: true, already: true } : api('assess.add', { courseId: S.course.id, data: data }); }).then(function (x) {
          saving = false; busy(save, false);
          if (x && x.ok) { pending = null; done[s.id] = 1; toast('נשמר'); if (pos + 1 < order.length) { pos++; show(); var f = $('#afSt'); if (f) f.focus(); } else { show(); var m2 = $('#afMsg'); if (m2) { m2.className = 'msg ok'; m2.textContent = 'סיימתם את הרשימה — נשמרו ' + Object.keys(done).length + ' הערכות.'; } } }
          else { pending = x && x.code === 'NETWORK' || x && x.code === 'UNKNOWN_OUTCOME' ? { sig: sig } : null; msg.className = 'msg err'; msg.textContent = ((x && x.message) || 'השמירה נכשלה') + ' — ההערכה נשארה על המסך.' + (pending ? ' בלחיצה נוספת תיבדק קודם הרשימה השמורה כדי שלא תיווצר כפילות.' : ''); }
        });
      });
    }
  }
  window.AssessFlow = AssessFlow;
