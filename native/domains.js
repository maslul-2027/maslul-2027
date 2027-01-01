  /* ---------- DOMAINS: one generic native list+form engine over appClient (shared scope with app.js) ---------- */
  function rid() { return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function soldiersOpts() { return (cache.soldiers || []).filter(function (x) { return x.active; }).map(function (x) { return [x.id, x.full_name + ' · ' + x.personal_number]; }); }
  function ensureSoldiers() { return cache.soldiers ? Promise.resolve() : api('soldiers.list', { courseId: S.course.id, opts: {} }).then(function (r) { if (r.ok) cache.soldiers = r.data; }); }
  function sname(id) { var s = (cache.soldiers || []).filter(function (x) { return x.id === id; })[0]; return s ? s.full_name : ''; }
  function fmtD(d) { return d ? String(d).slice(0, 10) : ''; }
  var YES = function (v) { return v === true || v === 'true' || v === 1 ? 'כן' : v === false || v === 'false' || v === 0 ? 'לא' : (v === null || v === undefined ? '—' : v); };
  /* the scope a user may record for: whole course for admin/course-wide commanders, otherwise their own team (or department) — the server re-checks this */
  function myScope() { var m = S.mine; if (isAdmin() || !m || m.course_wide) return { t: 'course', id: S.course.id }; if ((m.team_ids || []).length) return { t: 'team', id: m.team_ids[0] }; if ((m.department_ids || []).length) return { t: 'department', id: m.department_ids[0] }; return { t: 'course', id: S.course.id }; }
  /* Operational attendance editor: a saved event/march opens a REAL scoped roster.
     Edit one participant per confirmed server transaction (admin); commanders submit audited
     correction requests only for records they originally entered. No fake local toggle. */
  function participantEditor(kind, item, reload) {
    var march = kind === 'marches', title = march ? item.location : (item.type_name || 'אירוע נוכחות');
    var area = h('div', { id: 'participantRoster', 'aria-live': 'polite' }, [skeleton(2)]);
    var detail = march ? h('button', { type: 'button', class: 'secondary', text: 'עריכת פרטי המסע', onclick: function () { dlg.close(); setTimeout(function () { recordSheet('Marches', item, reload); }, 140); } }) : null;
    var dlg = dialog('משתתפים — ' + title, march ? [detail, area] : [area], function () { return true; }, 'סגירה');
    function loadRoster() {
      area.replaceChildren(skeleton(2));
      var method = march ? 'marches.list' : 'attendance.roll';
      var args = march ? { courseId: S.course.id, opts: { marchId: item.id, includeRoster: true } } : { courseId: S.course.id, eventId: item.id };
      api(method, args).then(function (r) {
        if (!dlg.isConnected) return;
        if (!r.ok) { area.replaceChildren(errBox(r, loadRoster)); return; }
        var raw = march ? ((r.data || [])[0] || {}).roster : r.data;
        if (!Array.isArray(raw)) { area.replaceChildren(h('p', { class: 'msg err', role: 'alert', text: 'לא ניתן לטעון את רשימת המשתתפים.' })); return; }
        var present = raw.filter(function (x) { return x.present; }).length;
        area.replaceChildren(h('p', { class: 'muted', role: 'status', text: 'נוכחים ' + present + ' · חסרים ' + (raw.length - present) + ' · מתוך ' + raw.length + ' חניכים בתחום ההרשאה שלך' }));
        if (!raw.length) { area.append(emptyBox('אין חניכים בתחום ההרשאה לאירוע הזה.')); return; }
        raw.forEach(function (r) {
          var editable = isAdmin() || (C.mode !== 'server' || C.role === 'commander') && r.own;
          var btn = editable ? h('button', { type: 'button', class: 'secondary', text: isAdmin() ? 'שינוי נוכחות' : 'בקשת תיקון', onclick: function () {
            var sel = h('select', { id: 'rosterPresent' }, [h('option', { value: 'true', text: 'נוכח' }), h('option', { value: 'false', text: 'חסר' })]);
            sel.value = r.present ? 'true' : 'false';
            var reason = h('input', { id: 'rosterReason', placeholder: 'סיבת השינוי', maxlength: '300' });
            dialog('נוכחות — ' + r.soldier_name, [h('p', { text: 'הסטטוס הקיים: ' + (r.present ? 'נוכח' : 'חסר') }), field('סטטוס מתוקן', sel), field('סיבה לתיקון *', reason)], function (msg) {
              if (!reason.value.trim()) { msg.textContent = 'חובה לציין סיבה לתיקון.'; msg.className = 'msg err'; return false; }
              var wanted = sel.value === 'true'; if (wanted === r.present) { msg.textContent = 'לא בוצע שינוי.'; msg.className = 'msg err'; return false; }
              var tab = march ? 'MarchAttendance' : 'AttendanceRecords', args = isAdmin()
                ? { table: tab, id: r.id, patch: { present: wanted }, reason: reason.value.trim() }
                : { table: tab, id: r.id, changes: { present: wanted }, reason: reason.value.trim() };
              return api(isAdmin() ? 'record.edit' : 'correction.request', args).then(function (res) {
                if (!res.ok) { errMsg(msg, res); return false; }
                toast(isAdmin() ? 'הנוכחות עודכנה ונשמרה' : 'בקשת התיקון נשלחה לאישור');
                loadRoster(); if (reload) reload(); return true;
              });
            }, isAdmin() ? 'שמירת שינוי' : 'שליחת בקשה');
          } }) : null;
          area.append(h('div', { class: 'card', style: 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap' }, [
            h('div', {}, [h('strong', { text: r.soldier_name }), h('p', { class: 'muted', text: (r.present ? 'נוכח' : 'חסר') + (r.early_exit ? ' · יציאה מוקדמת' : '') + (r.absence_approved ? ' · היעדרות מאושרת' : '') + (r.notes ? ' · ' + r.notes : '') })]), btn
          ]));
        });
      });
    }
    loadRoster(); return dlg;
  }
  var CID = function () { return { courseId: S.course.id }; };
  /* One ordered definition for both personal and group entry. Presentation only; scoring stays on the server. */
  var FIT_INPUTS = [
    { n: 'pullups', l: 'מתח (חזרות)' },
    { n: 'parallel_bars', l: 'מקבילים (חזרות)' },
    { n: 'trap_bar', l: 'Trap Bar (חזרות)' },
    { n: 'run150x2', l: 'ריצת 300 מ׳ (דק׳:שנ׳)', time: true, ph: '00:50' },
    { n: 'run3km', l: 'ריצת 3 ק״מ (דק׳:שנ׳)', time: true, ph: '13:00' }
  ];
  function fitnessPersonalFields() { return FIT_INPUTS.map(function (f) { return f.time ? { n: f.n, l: f.l, comp: 1, ph: f.ph } : { n: f.n, l: f.l, comp: 1, t: 'number' }; }); }
  var D = {
    attendance: { title: 'נוכחות ואירועים', lists: [{ h: 'אירועי נוכחות', m: 'attendance.events', a: CID, row: function (e) { return [(e.type_name || 'אירוע') + ' · ' + fmtD(e.event_date), 'נוכחים ' + (e.present === null || e.present === undefined ? 'מדוכא' : e.present) + ' · חסרים ' + (e.absent === null || e.absent === undefined ? 'מדוכא' : e.absent) + ' · סה״כ ' + (e.total || 0) + ' · לחצו לעריכת משתתפים']; }, click: function (e, reload) { participantEditor('attendance', e, reload); } }],
      forms: [{ t: 'אירוע נוכחות חדש', m: 'attendance.create', pre: ['acttypes.list'], fields: function (P) { return [{ n: 'event_date', l: 'תאריך', t: 'date', req: 1 }, { n: 'activity_type_id', l: 'סוג פעילות', t: 'select', req: 1, o: (P['acttypes.list'] || []).filter(function (t) { return t.active; }).map(function (t) { return [t.id, t.name]; }) }, { n: 'absent', l: 'חסרים', t: 'multisoldier' }]; }, build: function (x, requestId) { return { request_id: requestId, event_date: x.event_date, activity_type_id: x.activity_type_id, scope_type: myScope().t, scope_id: myScope().id, absent: (x.absent || []).map(function (id) { return { soldier_id: id }; }) }; } },
        { t: 'סוג פעילות חדש', admin: 1, m: 'acttypes.create', fields: function () { return [{ n: 'name', l: 'שם', req: 1 }]; }, build: function (x) { return { courseId: S.course.id, name: x.name }; }, raw: 1 }] },
    fitness: { title: 'כושר', lists: [{ h: 'תוצאות כש״ג', m: 'fitness.list', a: CID, row: function (r) { return [(r.soldier_name || sname(r.soldier_id)) + ' · ' + fmtD(r.test_date) + (r.type_name ? ' · ' + r.type_name : ''), fitScoreText(r)]; } }, {h:'תוצאות בוחן מסלול',m:'fitness.list',a:function(){return {courseId:S.course.id,opts:{test_kind:'maslul_manual'}};},row:function(r){return [(r.soldier_name||sname(r.soldier_id))+' · '+fmtD(r.test_date),'זמן: '+r.duration+' · ציון: '+r.score];},click:function(r,reload){recordSheet('MaslulFitnessTests',r,reload);}}],
      forms: [{ t: 'הזנה קבוצתית — כש״ג', m: 'fitness.create', screen: function () { BulkEntry(BULK.fitness); } }, { t: 'הזנת כש״ג — חניך בודד', m: 'fitness.create', pre: ['fitness.types'], live: fitLive, fields: function (P) { return [{ n: 'soldier_id', l: 'חייל', t: 'soldier', req: 1 }, { n: 'test_type_id', l: 'סוג מבחן', t: 'select', req: 1, o: regularFitnessTypes(P['fitness.types']).map(function (t) { return [t.id, t.name]; }) }, { n: 'test_date', l: 'תאריך', t: 'date', req: 1 }].concat(fitnessPersonalFields(), [{ n: 'notes', l: 'הערות' }]); } }, {t:'בוחן מסלול — חניך בודד',m:'fitness.create',manual:true,fields:function(){return [{n:'soldier_id',l:'חניך',t:'soldier',req:1},{n:'test_date',l:'תאריך',t:'date',req:1},{n:'duration',l:'זמן (דקות:שניות)',ph:'12:30',req:1},{n:'score',l:'ציון ידני (0–100)',t:'number',req:1},{n:'notes',l:'הערות'}];},build:function(x,req){return Object.assign({request_id:req,test_kind:'maslul_manual'},x);}}, {t:'בוחן מסלול — הזנה קבוצתית',m:'fitness.create',screen:function(){BulkEntry(BULK.maslulFitness);}}] },
    exams: { title: 'מבחנים עיוניים', lists: [{ h: 'ניסיונות', m: 'exams.attempts', a: CID, row: function (r) { return [(r.soldier_name || sname(r.soldier_id)) + ' · ' + (r.exam_name || ''), 'מועד ' + r.attempt + ' · ' + fmtD(r.attempt_date) + ' · ציון ' + r.score]; } }, { h: 'שיחות/ועדות נדרשות', m: 'exams.meetings', a: CID, row: function (r) { return [(r.soldier_name || sname(r.soldier_id)) + ' · ' + (r.exam_name || ''), 'בוצע: ' + YES(r.done)]; } }],
      forms: [{ t: 'הזנה קבוצתית — ציוני מבחן (ברירת מחדל)', m: 'exams.attempt', screen: function () { BulkEntry(BULK.exams); } }, { t: 'הגדרת מבחן', admin: 1, m: 'exams.defCreate', fields: function () { return [{ n: 'name', l: 'שם המבחן', req: 1 }]; } }, { t: 'הזנת מועד (א׳/ב׳/ג׳)', m: 'exams.attempt', pre: ['exams.defs'], fields: function (P) { return [{ n: 'soldier_id', l: 'חייל', t: 'soldier', req: 1 }, { n: 'exam_id', l: 'מבחן', t: 'select', req: 1, o: (P['exams.defs'] || []).map(function (d) { return [d.id, d.name]; }) }, { n: 'attempt', l: 'מועד', t: 'select', req: 1, o: [['A', 'א׳'], ['B', 'ב׳'], ['C', 'ג׳']] }, { n: 'attempt_date', l: 'תאריך', t: 'date', req: 1 }, { n: 'score', l: 'ציון', t: 'number', req: 1 }]; }, build: function (x) { return Object.assign({ request_id: rid() }, x); } }] },
    nav: { title: 'ניווט', lists: [{ h: 'תוצאות', m: 'nav.list', a: CID, row: function (r) { return [(r.soldier_name || sname(r.soldier_id)) + ' · ' + fmtD(r.test_date), 'ציון סופי: ' + (r.final_score === null || r.final_score === undefined ? '—' : Math.round(r.final_score * 10) / 10)]; } }],
      forms: [{ t: 'הזנה קבוצתית — ניווט (ברירת מחדל)', m: 'nav.create', screen: function () { BulkEntry(BULK.nav); } }, { t: 'הזנת תוצאת ניווט בודדת', m: 'nav.create', pre: ['navtypes.list'], fields: function (P) { return [{ n: 'soldier_id', l: 'חייל', t: 'soldier', req: 1 }, { n: 'navigation_type_id', l: 'סוג ניווט', t: 'select', req: 1, o: (P['navtypes.list'] || []).filter(function (t) { return t.active; }).map(function (t) { return [t.id, t.name]; }) }, { n: 'test_date', l: 'תאריך', t: 'date', req: 1 }, { n: 'distance_km', l: 'מרחק משוער (ק״מ)', t: 'number', req: 1, step: '0.5' }, { n: 'plan_score', l: 'ציון תכנון (0–5)', t: 'number', req: 1, step: '0.5' }, { n: 'debrief_score', l: 'ציון תחקיר (0–5)', t: 'number', req: 1, step: '0.5' }, { n: 'points_completed', l: 'נקודות שנדקרו', t: 'number', req: 1 }, { n: 'points_total', l: 'סך נקודות', t: 'number', req: 1 }, { n: 'notes', l: 'הערות' }]; } }, { t: 'סוג ניווט חדש', admin: 1, m: 'navtypes.create', fields: function () { return [{ n: 'name', l: 'שם', req: 1 }]; }, build: function (x) { return { courseId: S.course.id, name: x.name }; }, raw: 1 }] },
    mk: { title: 'קליעה', lists: [
      { h: 'אירועי קליעה', eventList: true, m: 'mk.list', a: function () { return { courseId: S.course.id, opts: { events: true } }; }, empty: 'עדיין לא נפתחו אירועי קליעה.', row: function (r) { return [r.name, inDate(r.event_date) + (r.notes ? ' · ' + r.notes : '')]; }, click: function (r) { go('mk-event/' + encodeURIComponent(r.id)); } },
      { h: 'ציונים שנשמרו', m: 'mk.list', a: CID, row: function (r) { var score = r.examiner_score === null || r.examiner_score === undefined ? r.ylm_score : r.examiner_score; return [(r.soldier_name || sname(r.soldier_id)) + ' · ' + inDate(r.test_date), (r.event_name || 'רשומה קודמת') + ' · ציון ' + (score === null || score === undefined ? '—' : score)]; } }
      ], forms: [{ t: 'אירוע קליעה חדש', m: 'mk.create', screen: function () { MarksmanshipNewEvent(); } }] },
    marches: { title: 'מסעות', lists: [{ h: 'מסעות', m: 'marches.list', a: CID, row: function (r) { return [(r.location || 'מסע') + ' · ' + fmtD(r.march_date), 'ק״מ ללא אלונקה ' + (r.km_no_stretcher || 0) + ' · עם אלונקה ' + (r.km_stretcher || 0) + ' · ' + marchCounts(r) + ' · לחצו לעריכת משתתפים']; }, click: function (r, reload) { participantEditor('marches', r, reload); } }],
      forms: [{ t: 'מסע חדש', m: 'marches.create', fields: function () { return [{ n: 'march_date', l: 'תאריך', t: 'date', req: 1 }, { n: 'location', l: 'מקום', req: 1 }, { n: 'km_no_stretcher', l: 'ק״מ ללא אלונקה', t: 'number' }, { n: 'km_stretcher', l: 'ק״מ עם אלונקה', t: 'number' }, { n: 'scope', l: 'תחולה (ברירת מחדל: כל הקורס)', t: 'select', o: scopeOpts() }, { n: 'absent', l: 'מי חסר במסע?', t: 'multisoldier' }]; }, build: function (x, requestId) { var p = String(x.scope || ('course:' + S.course.id)).split(':'); var d = Object.assign({ request_id: requestId, km_no_stretcher: 0, km_stretcher: 0 }, x); delete d.scope; d.scope_type = p[0]; d.scope_id = p[1]; d.absent = (x.absent || []).map(function (id) { return { soldier_id: id }; }); return d; } }] },
    readiness: { title: 'כשירות מבצעית', lists: [{ h: 'סטטוסים', m: 'readiness.list', a: CID, row: function (r) { return [(r.soldier_name || sname(r.soldier_id)), (r.status || '') + (r.start_date ? ' · מ-' + fmtD(r.start_date) : '')]; } }],
      forms: [{ t: 'עדכון כשירות — קבוצתי (ברירת מחדל)', m: 'readiness.assess', screen: function () { BulkEntry(BULK.readiness); } }, { t: 'עדכון כשירות — חניך בודד', m: 'readiness.assess', fields: function () { return [{ n: 'soldier_id', l: 'חייל', t: 'soldier', req: 1 }, { n: 'status', l: 'סטטוס', t: 'select', req: 1, o: [['fit', 'כשיר'], ['fit_with_restrictions', 'כשיר עם מגבלות'], ['unfit', 'לא כשיר']] }, { n: 'restrictions', l: 'מגבלות פעילות (ללא אבחנה)' }, { n: 'start_date', l: 'מתאריך', t: 'date', req: 1 }, { n: 'next_review_date', l: 'מועד בדיקה הבא', t: 'date' }]; } }] },
    events: { title: 'אירועים והישגים', lists: [{ h: 'אירועים', m: 'events.list', a: CID, row: function (r) { return [(r.soldier_name || sname(r.soldier_id)) + ' · ' + fmtD(r.event_date), (r.event_type === 'achievement' ? 'הישג' : 'אירוע') + ': ' + (r.description || '')]; } }],
      forms: [{ t: 'אירוע / הישג', m: 'events.create', fields: function () { return [{ n: 'soldier_id', l: 'חייל', t: 'soldier', req: 1 }, { n: 'event_date', l: 'תאריך', t: 'date', req: 1 }, { n: 'event_type', l: 'סוג', t: 'select', req: 1, o: [['achievement', 'הישג'], ['event', 'אירוע']] }, { n: 'description', l: 'תיאור', t: 'textarea', req: 1 }]; } }, { t: 'הערכות מפקד — מעבר רציף', m: 'assess.add', screen: function () { AssessFlow(); } }] },
    qual: { title: 'הסמכות', lists: [{ h: 'הסמכות', m: 'qual.list', a: CID, row: function (r) { return [r.name, (r.completion_terms || '') + (r.target_date ? ' · יעד ' + fmtD(r.target_date) : '')]; } }],
      forms: [{ t: 'עדכון הסמכה — קבוצתי', m: 'qual.update', screen: function () { BulkQual(); } }, { t: 'הגדרת הסמכה', admin: 1, m: 'qual.define', fields: function () { return [{ n: 'name', l: 'שם', req: 1 }, { n: 'completion_terms', l: 'תנאי השלמה', req: 1 }, { n: 'scope_type', l: 'תחולה', t: 'select', req: 1, o: [['course', 'כל הקורס'], ['individual', 'אישית']] }, { n: 'target_date', l: 'תאריך יעד', t: 'date' }]; } }] },
    notes: { title: 'הערות פרטיות', lists: [], forms: [{ t: 'הערה פרטית', m: 'notes.save', fields: function () { return [{ n: 'soldier_id', l: 'חייל', t: 'soldier', req: 1 }, { n: 'note_text', l: 'הערה', t: 'textarea', req: 1 }]; } }] },
    admin: { title: 'ניהול', lists: [{ h: 'משתמשים', m: 'users.list', a: function () { return {}; }, row: function (u) { return [u.display_name || u.email, (u.role === 'admin' ? 'מ״פ (מנהל)' : 'מפקד') + ' · ' + u.email]; } }, { h: 'קורסים', m: 'courses.list', a: function () { return {}; }, row: function (c) { return [c.name, c.status === 'archived' ? 'בארכיון' : 'פעיל']; } }],
      forms: [{ t: 'משתמש חדש', admin: 1, m: 'users.add', fields: function () { return [{ n: 'email', l: 'אימייל', req: 1 }, { n: 'display_name', l: 'שם תצוגה', req: 1 }, { n: 'role', l: 'תפקיד', t: 'select', req: 1, o: [['commander', 'מפקד'], ['admin', 'מ״פ (מנהל)']] }]; }, build: function (x) { return { email: x.email, display_name: x.display_name, role: x.role, course_ids: x.role === 'commander' ? [S.course.id] : undefined }; }, raw: 1 }, { t: 'קורס חדש', admin: 1, m: 'courses.create', fields: function () { return [{ n: 'name', l: 'שם', req: 1 }, { n: 'start_date', l: 'תאריך פתיחה', t: 'date', req: 1 }]; }, build: function (x) { return { name: x.name, start_date: x.start_date,structure:'one_department_four' }; }, raw: 1 }] }
  };

  function kv(box, rows) { var dl = h('dl', { class: 'kv' }); rows.forEach(function (p) { dl.append(h('dt', { text: p[0] }), h('dd', { text: p[1] === null || p[1] === undefined || p[1] === '' ? '—' : String(p[1]) })); }); box.append(h('div', { class: 'card', style: 'display:block' }, [dl])); }
  var ALERT_ST = { open: 'פתוחה', handled: 'טופלה', archived: 'בארכיון' };
  var ALERT_TOPIC = { attendance: 'נוכחות', readiness: 'כשירות', followup: 'מעקב', qualification: 'הסמכה', fitness: 'כושר', navigation: 'ניווט', marksmanship: 'קליעה', exam: 'מבחן', exams: 'מבחנים', march: 'מסע', task: 'משימה', meeting: 'ישיבה', data: 'נתונים' };
  D.alerts = { title: 'התראות', actions: [{ t: 'רענון התראות', admin: 0, ok: 'ההתראות עודכנו', run: function () { return api('alerts.refresh', CID()); } }], forms: [],
    lists: [{ h: 'התראות', m: 'alerts.list', a: function () { return { courseId: S.course.id, opts: {} }; }, empty: 'אין התראות. אפשר לרענן.', row: function (a) { return [(a.soldier_name ? a.soldier_name + ' · ' : '') + (ALERT_TOPIC[a.topic] || 'התראה'), (a.reason || '') + (a.due_date ? ' · עד ' + fmtD(a.due_date) : ''), status((ALERT_ST[a.status] || a.status) + ((a.urgency === 'high' || a.urgency === 'red') && a.status === 'open' ? ' · דחופה' : ''), a.status === 'open')]; },
      click: function (a, reload) { if (!isAdmin()) { toast('טיפול בהתראה — למנהל בלבד', 'err'); return; } var sel = h('select', { id: 'alTo' }, ['handled', 'archived', 'open'].map(function (v) { return h('option', { value: v, text: ALERT_ST[v] }); })), note = h('textarea', { id: 'alNote' }); dialog((ALERT_TOPIC[a.topic] || 'התראה') + (a.soldier_name ? ' · ' + a.soldier_name : ''), [h('p', { text: a.reason || '' }), field('סטטוס חדש', sel), field('הערה (חובה לטיפול)', note)], function (msg) { return api('alerts.handle', { id: a.id, to: sel.value, note: note.value }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('ההתראה עודכנה'); reload(); }); }, 'עדכון'); } }] };
  D.meetings = { title: 'ישיבות ומשימות', lists: [{ h: 'סיכומי ישיבות', m: 'meetings.list', a: CID, row: function (m) { return [m.subject, fmtD(m.meeting_at) + (m.tasks_open !== undefined ? ' · משימות פתוחות ' + m.tasks_open : '')]; } }],
    forms: [{ t: 'סיכום ישיבה חדש', m: 'meetings.save', screen: function () { MeetingEditor(); } }] };
  D.settings = { title: 'הגדרות מקצועיות', forms: [], lists: [{ h: 'פרמטרים (שינוי נרשם עם נימוק ותאריך תחילה)', m: 'settings.list', a: CID, row: function (st) { return [st.label, 'ערך נוכחי: ' + (st.value == null || st.value === '' ? 'לא הוגדר (ממתין לאישור מקצועי)' : st.value) + (st.history && st.history.length ? ' · ' + st.history.length + ' שינויים' : ''), null]; },
    click: function (st, reload) { if (!isAdmin()) { toast('שינוי הגדרות — למנהל בלבד', 'err'); return; } var v = h('input', { id: 'sv', value: st.value }), ef = h('input', { id: 'se', type: 'date' }), rs = h('input', { id: 'sr' }); dialog(st.label, [field('ערך חדש', v), field('בתוקף מתאריך', ef), field('נימוק (חובה)', rs)], function (msg) { if (!rs.value.trim()) { msg.textContent = 'יש לציין נימוק.'; msg.className = 'msg err'; return false; } return api('settings.set', { courseId: S.course.id, key: st.key, value: st.type === 'number' || st.type === 'int' ? Number(v.value) : v.value, effective_from: ef.value || undefined, reason: rs.value.trim() }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('ההגדרה נשמרה'); reload(); }); }, 'שמירה'); } }] };
  /* Reports: real files. Generate on the server, then download the real PDF/XLSX (server mode). In the public demo nothing is connected, so the server says so and no fake file is produced. */
  function dlReport(id) { return C.download ? C.download(id) : Promise.resolve({ ok: false, code: 'NOT_CONNECTED', message: 'הורדת קבצים זמינה רק בסביבת הבדיקה המאובטחת.' }); }
  function genDl(m, a) { return api(m, a).then(function (r) { if (!r.ok) return r; return dlReport(r.data.id).then(function (d) { return d.ok ? { ok: true } : d; }); }); }
  D.reports = { title: 'דוחות וייצוא', forms: [], actions: [
    { t: 'ייצוא מלא (Excel)', admin: 1, ok: 'הקובץ הורד', run: function () { return genDl('reports.fullExport', { courseId: S.course.id, include_private: false }); } },
    { t: 'דוח אנליטי (PDF)', admin: 1, ok: 'הקובץ הורד', run: function () { return genDl('reports.generate', { courseId: S.course.id, spec: {}, format: 'pdf' }); } },
    { t: 'דוח חניכים (Excel)', admin: 1, ok: 'הקובץ הורד', run: function () { return genDl('reports.generate', { courseId: S.course.id, spec: { sections: ['soldiers'] }, format: 'xlsx' }); } }],
    lists: [{ h: 'תצוגה מקדימה — מדדים קבוצתיים בלבד', m: 'reports.preview', a: function () { return { courseId: S.course.id, spec: {} }; }, view: function (d, box) { var k = (d.data && d.data.kpis) || []; box.append(h('p', { class: 'muted', text: d.title || '' })); kv(box, k.map(function (x) { return [x.label, x.value === null || x.value === undefined ? 'מדוכא (N<5)' : x.value]; })); } },
      { h: 'דוחות שנוצרו (הקשה = הורדה)', m: 'reports.jobs', a: CID, row: function (j) { return [(j.format === 'pdf' ? 'PDF' : 'Excel') + (j.include_private ? ' · כולל מידע פרטי' : ''), fmtD(j.requested_at) + ' · ' + (j.rows_count || 0) + ' שורות']; }, click: function (j) { if (!isAdmin()) return; dlReport(j.id).then(function (d) { if (d.ok) toast('הקובץ הורד'); else toast(msgOf(d), 'err'); }); } }] };
  D.forms = { title: 'טפסי חיילים', actions: [], lists: [{ h: 'קישור כללי', m: 'forms.generalLink', a: CID, view: function (d, box) { kv(box, [['מצב', d.configured ? 'מוגדר' : 'לא מוגדר'], ['הסבר', d.message || d.url || '']]); } }, { h: 'עדכונים ממתינים לאישור', m: 'forms.list', a: function () { return { courseId: S.course.id, status: 'pending' }; }, row: function (f) { return [f.soldier_name || sname(f.soldier_id) || 'עדכון', fmtD(f.created_at) + ' · ' + (f.status || '')]; }, click: function (f, reload) { if (!isAdmin()) return; var note = h('input', { id: 'fnote' }); dialog('בדיקת עדכון', [field('הערה', note)], function (msg) { return api('forms.review', { id: f.id, decision: 'approve', note: note.value }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('אושר'); reload(); }); }, 'אישור'); } }],
    forms: [{ t: 'יצירת קישור חד-פעמי לחייל', admin: 1, m: 'forms.createLink', fields: function () { return [{ n: 'soldierId', l: 'חייל', t: 'soldier', req: 1 }, { n: 'days', l: 'תוקף בימים', t: 'number', req: 1 }]; }, build: function (x) { return { courseId: S.course.id, soldierId: x.soldierId, days: x.days }; }, raw: 1 }] };
  D.backup = { title: 'גיבוי ובדיקות מערכת', forms: [], actions: [{ t: 'יצירת גיבוי', admin: 1, ok: 'הגיבוי נוצר', run: function () { return api('backup.create', { kind: 'manual' }); } }, { t: 'בדיקת מוכנות (Preflight)', admin: 1, ok: 'הבדיקה הושלמה', run: function () { return api('preflight.run', {}); } }],
    lists: [{ h: 'גיבויים', m: 'backup.list', a: function () { return {}; }, row: function (b) { var K = { manual: 'ידני', daily: 'יומי', pre_restore: 'לפני שחזור', pre_migration: 'לפני מיגרציה', restore: 'שחזור' }, S2 = { ok: 'תקין', failed: 'נכשל', expired: 'נמחק לפי שמירה', restoring: 'שחזור לא הושלם — הקשה להתאוששות', rollback_failed: 'שחזור נכשל — הקשה להתאוששות', recovered: 'הותאושש' }; return [fmtD(b.started_at || b.created_at) + ' · ' + (K[b.kind] ? K[b.kind] + ' (' + b.kind + ')' : (b.kind || '')) + (b.rows_count ? ' · ' + b.rows_count + ' שורות' : ''), S2[b.status] || b.status || '']; }, empty: 'אין גיבויים. יצירת גיבוי דורשת אחסון מחובר (חסום בהדגמה).' }, { h: 'תוצאת Preflight אחרונה', m: 'preflight.last', a: function () { return {}; }, view: function (d, box) { if (!d || !d.checks) { box.append(emptyBox('טרם הורצה בדיקה.')); return; } box.append(h('p', { class: 'muted', text: 'סיכום: ' + d.overall })); (d.checks || []).slice(0, 12).forEach(function (c) { box.append(card(c.target || c.id, c.detail || '', status(c.status, c.status !== 'PASS'))); }); } }] };
  D.audit = { title: 'יומן פעולות (Audit)', forms: [], lists: [{ h: 'פעולות אחרונות', m: 'audit.list', a: function () { return {}; }, row: function (a) { return [a.action + ' · ' + (a.table_name || ''), fmtD(a.timestamp) + ' · ' + (a.actor_email || '') + (a.reason ? ' · ' + a.reason : '')]; } }] };
  D.corrections = { title: 'תיקונים ואישורם', forms: [{ t: 'טיפול קבוצתי בבקשות תיקון', admin: 1, m: 'correction.review', screen: function () { BulkCorrections(); } }], lists: [{ h: 'בקשות תיקון', m: 'correction.list', a: function () { return { courseId: S.course.id, status: 'pending' }; }, empty: 'אין בקשות תיקון ממתינות.', row: function (c) { return [(c.table_name || '') + ' · ' + (c.reason || ''), (c.requested_by || '') + ' · ' + (c.status || '')]; }, click: function (c, reload) { if (!isAdmin()) return; var note = h('input', { id: 'cnote' }), dec = h('select', { id: 'cdec' }, [h('option', { value: 'approve', text: 'אישור' }), h('option', { value: 'reject', text: 'דחייה' })]); dialog('בדיקת בקשת תיקון', [field('החלטה', dec), field('הערה', note)], function (msg) { return api('correction.review', { requestId: c.id, decision: dec.value, note: note.value }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('נשמר'); reload(); }); }, 'שמירה'); } }] };
  D.insights = { title: 'תמונת מצב קבוצתית', forms: [], lists: [{ h: 'תובנות (מצרפיות בלבד, N≥5)', m: 'analytics.insights', a: function () { return { courseId: S.course.id, f: {} }; }, view: function (d, box) { (d.items || []).forEach(function (i) { box.append(card(i.title, i.text, null)); }); if (!(d.items || []).length) box.append(emptyBox('אין תובנות.')); } }] };
  D.imports = { title: 'ייבוא ומסמכים', forms: [], lists: [{ h: 'עבודות ייבוא', m: 'import.jobs', a: CID, row: function (j) { return [((IMT[j.target] || [j.target])[0] || 'ייבוא') + (j.file_name ? ' · ' + j.file_name : ''), fmtD(j.created_at) + ' · ' + (IMST[j.status] || j.status || '')]; } }, { h: 'מסמכים', m: 'docs.list', a: CID, row: function (d) { return [d.file_name || d.document_type, fmtD(d.created_at)]; }, empty: 'אין מסמכים. העלאה ו-OCR דורשים אחסון קבצים (טרם מחובר בהדגמה).' }] };

  /* ---------- batch 3: course admin, org rename, users, commander assignments, type rename/active ---------- */
  function errMsg(msg, x) { msg.textContent = msgOf(x) + (x.code === 'CONFLICT' ? ' — רעננו את המסך וטפלו שוב.' : ''); msg.className = 'msg err'; }
  function confirmBox(title, text, run, label, danger) { dialog(title, [h('p', { text: text, style: 'line-height:1.6;margin:0 0 8px' })], function (msg) { return run().then(function (x) { if (!x.ok) { errMsg(msg, x); return false; } return true; }); }, label, danger); }
  function courseDialog(c, reload) {
    if (!isAdmin()) { toast('ניהול קורסים — למנהל בלבד', 'err'); return; }
    if (c.status === 'archived') { var rs = h('input', { id: 'cr' }); dialog('פתיחה מחדש: ' + c.name, [h('p', { text: 'הקורס בארכיון (קריאה בלבד). פתיחה מחדש מחזירה אפשרות כתיבה.', style: 'line-height:1.6;margin:0 0 8px' }), field('סיבה (חובה)', rs)], function (msg) { if (!rs.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } return api('courses.reopen', { courseId: c.id, reason: rs.value.trim() }).then(function (x) { if (!x.ok) { errMsg(msg, x); return false; } toast('הקורס נפתח מחדש'); loadContext().then(reload); }); }, 'פתיחה מחדש'); }
    else confirmBox('ארכוב: ' + c.name, 'ארכוב הופך את הקורס לקריאה בלבד. אפשר לפתוח אותו מחדש בהמשך (עם סיבה). להמשיך?', function () { return api('courses.archive', { courseId: c.id }).then(function (x) { if (x.ok) { toast('הקורס עבר לארכיון'); loadContext().then(reload); } return x; }); }, 'ארכוב', true);
  }
  function userDialog(u, reload) {
    if (!isAdmin()) { toast('ניהול משתמשים — למנהל בלבד', 'err'); return; }
    var act = h('input', { id: 'ua', type: 'checkbox', style: 'width:auto;min-height:24px' }); act.checked = !!u.active; var scope = (u.course_scope || '').split(',').filter(Boolean), boxes = [];
    var nodes = [h('p', { class: 'muted', text: u.email + ' · ' + (u.role === 'admin' ? 'מ״פ (מנהל)' : 'מפקד') + ' · התפקיד אינו ניתן לשינוי במסך זה.' }), field('פעיל', act)];
    if (u.role === 'commander') { var g = h('div', { role: 'group', 'aria-label': 'קורסים מורשים' }); S.courses.forEach(function (c, i) { var cb = h('input', { type: 'checkbox', id: 'uc' + i, value: c.id, style: 'width:22px;min-height:22px' }); cb.checked = scope.indexOf(c.id) !== -1; boxes.push(cb); g.append(h('div', { style: 'display:flex;gap:10px;align-items:center;min-height:44px' }, [cb, h('label', { for: 'uc' + i, text: c.name, style: 'margin:0;font-weight:400;flex:1;min-height:44px;display:flex;align-items:center;cursor:pointer' })])); }); nodes.push(h('div', { class: 'field' }, [h('label', { text: 'קורסים מורשים' }), g])); }
    dialog('עדכון משתמש', nodes, function (msg) { var patch = {}; if (act.checked !== !!u.active) patch.active = act.checked; if (u.role === 'commander') { var ids = boxes.filter(function (b) { return b.checked; }).map(function (b) { return b.value; }); if (ids.slice().sort().join() !== scope.slice().sort().join()) patch.course_ids = ids; } if (!Object.keys(patch).length) { msg.textContent = 'לא בוצע שינוי.'; msg.className = 'msg err'; return false; }
      return api('users.set', { userId: u.id, patch: patch }).then(function (x) { if (!x.ok) { errMsg(msg, x); return false; } toast('המשתמש עודכן'); reload(); }); }, 'שמירת שינוי');
  }
  function typeDialog(prefix, t, reload, label) {
    if (!isAdmin()) { toast('שינוי סוגים — למנהל בלבד', 'err'); return; }
    var nm = h('input', { id: 'tn', value: t.name }), act = h('input', { id: 'ta', type: 'checkbox', style: 'width:auto;min-height:24px' }); act.checked = t.active !== false;
    dialog(label + ': ' + t.name, [field('שם', nm), field('פעיל', act)], function (msg) { var name = nm.value.trim(), calls = []; if (!name) { msg.textContent = 'שם חובה.'; msg.className = 'msg err'; return false; } if (name !== t.name) calls.push([prefix + '.rename', { id: t.id, name: name }]); if (act.checked !== (t.active !== false)) calls.push([prefix + '.setActive', { id: t.id, active: act.checked }]); if (!calls.length) { msg.textContent = 'לא בוצע שינוי.'; msg.className = 'msg err'; return false; }
      return calls.reduce(function (pr, c) { return pr.then(function (r) { return r && !r.ok ? r : api(c[0], c[1]); }); }, Promise.resolve(null)).then(function (x) { if (x && !x.ok) { errMsg(msg, x); return false; } toast('נשמר'); reload(); }); }, 'שמירה');
  }
  function scopeOpts() { var o = [['course:' + S.course.id, 'כל הקורס']]; ((S.org || {}).departments || []).forEach(function (d) { o.push(['department:' + d.id, 'מחלקה: ' + d.name.replace(/\s*\(זמני\)/, '')]); }); (S.org.teams || []).forEach(function (t) { o.push(['team:' + t.id, 'צוות: ' + t.name.replace(/\s*\(זמני\)/, '') + ' (' + depName(t.department_id) + ')']); }); return o; }
  function assignDialog(a, reload) {
    if (!isAdmin()) { toast('שינוי שיוך — למנהל בלבד', 'err'); return; }
    var act = h('select', { id: 'aact' }, [h('option', { value: 'scope', text: 'שינוי יעד השיוך' }), h('option', { value: 'toggle', text: a.active ? 'ביטול השיוך' : 'שחזור השיוך' })]), sc = h('select', { id: 'asc' }, scopeOpts().map(function (o) { return h('option', { value: o[0], text: o[1] }); })), rs = h('input', { id: 'ars' }); sc.value = a.scope_type + ':' + a.scope_id;
    act.addEventListener('change', function () { sc.parentNode.hidden = act.value === 'toggle'; });
    dialog('שיוך: ' + a.user_email, [h('p', { class: 'muted', text: 'כעת: ' + (a.scope_name || a.scope_type) + ' · ' + (a.active ? 'פעיל' : 'מבוטל') }), field('פעולה', act), field('יעד חדש', sc), field('סיבה (חובה)', rs)], function (msg) { if (!rs.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } var p; if (act.value === 'toggle') p = api('assignments.setActive', { id: a.id, active: !a.active, expected_updated_at: a.updated_at, reason: rs.value.trim() }); else { var parts = sc.value.split(':'); p = api('assignments.update', { id: a.id, patch: { scope_type: parts[0], scope_id: parts[1] }, expected_updated_at: a.updated_at, reason: rs.value.trim() }); }
      return p.then(function (x) { if (!x.ok) { errMsg(msg, x); return false; } toast('השיוך עודכן'); reload(); }); }, 'שמירה', false);
  }
  D.assign = { title: 'שיוך מפקדים', lists: [
    { role: 'admin', h: 'שיוכי מפקדים בקורס', m: 'assignments.list', a: CID, empty: 'אין שיוכים. אפשר ליצור שיוך חדש.', row: function (a) { return [a.user_email, (a.scope_name || a.scope_type) + ' · עודכן ' + fmtD(a.updated_at), status(a.active ? 'פעיל' : 'מבוטל', !a.active)]; }, click: assignDialog },
    { role: 'commander', h: 'ההרשאות שלי בקורס', m: 'assignments.mine', a: CID, view: function (d, box) { kv(box, [['היקף', d.course_wide ? 'כל הקורס' : (d.has_assignment ? 'מחלקות/צוותים משויכים' : 'אין שיוך — לא יוצגו חניכים')], ['מחלקות', (d.department_ids || []).map(depName).join(', ') || '—'], ['צוותים', (d.team_ids || []).length]]); } }],
    forms: [{ t: 'שיוך מפקד חדש', admin: 1, m: 'assignments.create', pre: ['users.list'], fields: function (P) { return [{ n: 'user_email', l: 'מפקד', t: 'select', req: 1, o: (P['users.list'] || []).filter(function (u) { return u.role === 'commander' && u.active && (u.course_scope || '').split(',').indexOf(S.course.id) !== -1; }).map(function (u) { return [u.email, (u.display_name || u.email) + ' · ' + u.email]; }) }, { n: 'scope', l: 'יעד', t: 'select', req: 1, o: scopeOpts() }, { n: 'reason', l: 'סיבה', req: 1 }]; }, build: function (x) { var p = x.scope.split(':'); return { course_id: S.course.id, user_email: x.user_email, scope_type: p[0], scope_id: p[1], reason: x.reason }; }, raw: 1, rawKey: 'data' }] };
  D.org = { title: 'שמות מחלקות וצוותים', forms: [{ t: 'שיוך קבוצתי של חניכים', admin: 1, m: 'soldiers.reassign', screen: function () { BulkReassign(); } }], lists: [{ h: 'יחידות הקורס (שינוי שם נרשם ביומן)', m: 'courses.org', a: CID, view: function (d, box, reload) { var rows = [].concat((d.departments || []).map(function (x) { return ['department', x, 'מחלקה']; }), (d.teams || []).map(function (x) { return ['team', x, 'צוות']; })); rows.forEach(function (r) { box.append(card(r[1].name, r[2], null, function () { if (!isAdmin()) { toast('שינוי שם — למנהל בלבד', 'err'); return; } var nm = h('input', { id: 'on', value: r[1].name }); dialog('שינוי שם ' + r[2], [field('שם חדש', nm)], function (msg) { if (!nm.value.trim()) { msg.textContent = 'שם חובה.'; msg.className = 'msg err'; return false; } return api('courses.rename', { courseId: S.course.id, kind: r[0], id: r[1].id, name: nm.value.trim() }).then(function (x) { if (!x.ok) { errMsg(msg, x); return false; } toast('השם עודכן'); loadContext().then(reload); }); }, 'שמירה'); })); }); } }] };
  D.admin.lists[0].click = userDialog; D.admin.lists[1].click = courseDialog;
  D.admin.lists[1].row = function (c) { return [c.name, 'התחלה ' + fmtD(c.start_date), status(c.status === 'archived' ? 'בארכיון' : 'פעיל', c.status === 'archived')]; };
  D.admin.lists[0].row = function (u) { return [u.display_name || u.email, (u.role === 'admin' ? 'מ״פ (מנהל)' : 'מפקד') + ' · ' + u.email, status(u.active ? 'פעיל' : 'מושבת', !u.active)]; };
  function marchCounts(r) { return r.counts_suppressed ? 'נוכחים/חסרים: מוסתר (קבוצה קטנה)' : (r.participants === null || r.participants === undefined ? '' : 'נוכחים ' + r.participants + ' מתוך ' + r.total + ' · חסרים ' + (r.absent === null || r.absent === undefined ? (r.total - r.participants) : r.absent)); }
  D.attendance.lists.push({ h: 'סוגי פעילות (לחיצה לשינוי שם/סטטוס)', m: 'acttypes.list', a: CID, row: function (t) { return [t.name, '', status(t.active ? 'פעיל' : 'מושבת', !t.active)]; }, click: function (t, reload) { typeDialog('acttypes', t, reload, 'סוג פעילות'); } });
  D.nav.lists.push({ h: 'סוגי ניווט (לחיצה לשינוי שם/סטטוס)', m: 'navtypes.list', a: CID, row: function (t) { return [t.name, '', status(t.active ? 'פעיל' : 'מושבת', !t.active)]; }, click: function (t, reload) { typeDialog('navtypes', t, reload, 'סוג ניווט'); } });
  /* One saved event, one grading screen; reconnecting or refreshing never creates a duplicate event. */
  function MarksmanshipNewEvent() {
    if (C.mode === 'server' && C.role === 'viewer') return Domain('mk');
    var req = rid(), f = h('form', { class: 'mk-event-form' }), msg = h('div', { role: 'alert' });
    var name = h('input', { id: 'mkEventName', required: true, maxlength: 120, placeholder: 'שם האירוע' }), dt = h('input', { id: 'mkEventDate', type: 'date', required: true, value: today() }), notes = h('textarea', { id: 'mkEventNotes', maxlength: 500, placeholder: 'פרטים כלליים (לא חובה)' });
    var save = h('button', { class: 'primary', type: 'submit', id: 'mkEventSave', text: 'פתיחת אירוע והזנת ציונים' });
    f.append(field('שם האירוע', name), field('תאריך האירוע', dt), field('הערות', notes), msg, h('div', { class: 'btns' }, [save]));
    f.addEventListener('submit', function (e) { e.preventDefault(); if (save.disabled) return; msg.textContent = ''; if (!name.value.trim() || !dt.value) { msg.textContent = 'יש למלא שם ותאריך.'; return; } busy(save, true, 'פותח אירוע…'); api('mk.create', { courseId: S.course.id, mode: 'event', data: { name: name.value.trim(), event_date: dt.value, notes: notes.value.trim(), request_id: req } }).then(function (r) { busy(save, false, 'פתיחת אירוע והזנת ציונים'); if (!r.ok) { errMsg(msg, r); return; } toast('האירוע נשמר'); if (!f.isConnected) return; go('mk-event/' + encodeURIComponent(r.data.record.id)); }); });
    mount('more', [h('button', { class: 'back', type: 'button', onclick: function () { go('d/mk'); }, text: '→ חזרה לקליעה' }), h('h1', { class: 'page', text: 'אירוע קליעה חדש' }), h('p', { class: 'muted', text: 'פותחים אירוע פעם אחת, ולאחר מכן מזינים ציון לכל משתתף. תאריך המטווח האחרון מתעדכן לאחר שמירת ציון.' }), f], 'קליעה');
  }
  function MarksmanshipOpen(id) {
    if (C.mode === 'server' && C.role === 'viewer') return Domain('mk');
    var b = h('div', { 'aria-live': 'polite' }, skeleton(2)); mount('more', [h('button', { class: 'back', type: 'button', onclick: function () { go('d/mk'); }, text: '→ חזרה לקליעה' }), b], 'קליעה');
    api('mk.list', { courseId: S.course.id, opts: { events: true } }, 'fresh').then(function (r) { if (!b.isConnected) return; if (!r.ok) { b.replaceChildren(errBox(r, function () { MarksmanshipOpen(id); })); return; } var ev = (r.data || []).find(function (x) { return x.id === id; }); if (!ev) { b.replaceChildren(emptyBox('אירוע הקליעה אינו זמין בחשבון זה.')); return; } BulkEntry(marksmanshipEventConfig(ev)); });
  }
  function Domain(id) {

    if (id === 'reports' && C.cf) return CourseInsight('all', true);
    var d = D[id]; if (!d || (id === 'access' && !(C.mode === 'server' && isAdmin()))) return More();
    var body = h('div', { 'aria-live': 'polite' }), top = [h('button', { class: 'back', type: 'button', onclick: function () { go('more'); }, text: '→ חזרה ל"עוד"' }), sectionHead(d.title, null), body];
    mount('more', top, d.title);
    var bar = h('div', { class: 'btns', style: 'margin-top:0' }); if (completionAllowed() && ['fitness','qual','attendance','marches'].indexOf(id) !== -1) bar.append(h('button',{class:'secondary',type:'button',text:'רשימת השלמות בתחום',onclick:function(){go('completion/'+id);}})); if(id === 'forms' && C.cf && isAdmin()) bar.append(h('button',{class:'primary',type:'button',text:'קליטת חניך חדש בקישור',onclick:function(){go('intake-admin');}})); if (id === 'reports') bar.append(h('button',{class:'primary',type:'button',text:'תמונת מצב קורס — PDF ו-Excel',onclick:function(){go('insight/course');}})); (d.actions || []).forEach(function (ac) { if (ac.admin && !isAdmin()) return; if (ac.noViewer && !canCreateTasks()) return; bar.append(h('button', { class: 'secondary', type: 'button', text: ac.t, onclick: function (ev) { var btn = ev.currentTarget; busy(btn, true); ac.run().then(function (r) { busy(btn, false); if (!r.ok) { toast(msgOf(r) + (r.code === 'NOT_CONNECTED' ? '' : ''), 'err'); } else if (!r.silent) { toast(ac.ok || 'בוצע'); Domain(id); } }); } })); }); d.forms.forEach(function (f, i) { if (C.mode === 'server' && C.role === 'viewer' || f.admin && !isAdmin()) return; bar.append(h('button', { class: i ? 'secondary' : 'primary', type: 'button', text: '+ ' + f.t, onclick: function () { go('d/' + id + '/' + i); } })); }); if (bar.children.length) body.append(bar);
    ensureSoldiers().then(function () { d.lists.forEach(function (l) { if (l.role && (l.role === 'admin') !== isAdmin()) return; var box = h('div', {}, [h('h3', { text: l.h, style: 'margin:16px 0 4px;font-size:15px' }), skeleton(2)]); body.append(box);
      function load() { api(l.m, l.a()).then(function (r) { box.replaceChildren(h('h3', { text: l.h, style: 'margin:16px 0 4px;font-size:15px' })); if (!r.ok) { box.append(errBox(r, load)); return; } var rows = Array.isArray(r.data) ? r.data : (r.data && (r.data.rows || r.data.items)) || []; if (!l.view && !rows.length) { box.append(emptyBox(l.empty || 'אין רשומות עדיין.')); return; } if (l.view) { l.view(r.data, box, load); return; } rows.slice(0, 100).forEach(function (x) { var t = l.row(x); var row = card(t[0], t[1], t[2] || null, l.click ? function () { l.click(x, load); } : null); if (l.eventList) row.setAttribute('data-mk-event', x.id); else if (id === 'mk') row.setAttribute('data-mk-score', x.id); box.append(row); }); if (rows.length > 100) box.append(h('p', { class: 'muted', text: 'מוצגות 100 ראשונות.' })); }); }
      load(); });
    });
  }
  function DomainForm(id, idx) {
    var d = D[id], spec = d && d.forms[idx]; if (!spec) return More();
    /* Never expose a write form through a guessed deep URL to a read-only account. The server independently denies mutations. */
    if (C.mode === 'server' && C.role === 'viewer') return Domain(id);
    if (spec.screen) return spec.screen(spec);
    var f = h('form', { novalidate: 'true' }), msg = h('div', { role: 'alert' }), holder = h('div', {}, skeleton(2));
    mount('more', [h('button', { class: 'back', type: 'button', onclick: function () { go('d/' + id); }, text: '→ חזרה' }), h('h1', { class: 'page', text: spec.t }), holder], spec.t);
    var P = {}; Promise.all([ensureSoldiers()].concat((spec.pre || []).map(function (m) { return api(m, CID()).then(function (r) { P[m] = r.ok ? r.data : []; }); }))).then(function () {
      var fields = spec.fields(P), ins = {}, wraps = {}, req = rid();
      fields.forEach(function (fd) { var inp, id2 = 'x_' + fd.n;
        if (fd.t === 'select' || fd.t === 'soldier') { inp = h('select', { id: id2 }, [h('option', { value: '', text: 'בחרו…' })].concat((fd.t === 'soldier' ? soldiersOpts() : fd.o || []).map(function (o) { return h('option', { value: o[0], text: o[1] }); }))); }
        else if (fd.t === 'textarea') inp = h('textarea', { id: id2 });
        else if (fd.t === 'check') inp = h('input', { id: id2, type: 'checkbox', style: 'width:auto;min-height:24px' });
        else if (fd.t === 'multisoldier') { inp = h('div', { id: id2, role: 'group', 'aria-label': fd.l, style: 'max-height:240px;overflow:auto;border:1px solid #dce3e6;border-radius:13px;padding:6px 10px' }, soldiersOpts().map(function (o, k) { var cid = id2 + k; return h('div', { style: 'display:flex;gap:10px;align-items:center;min-height:44px' }, [h('input', { type: 'checkbox', id: cid, value: o[0], style: 'width:22px;min-height:22px' }), h('label', { for: cid, text: o[1], style: 'margin:0;font-weight:400;flex:1;min-height:44px;display:flex;align-items:center;cursor:pointer' })]); })); }
        else inp = h('input', { id: id2, type: fd.t === 'date' ? 'date' : fd.t === 'datetime' ? 'datetime-local' : fd.t === 'number' ? 'number' : 'text', step: fd.step || (fd.t === 'number' ? 'any' : null), placeholder: fd.ph || null, inputmode: fd.t === 'number' ? 'decimal' : null });
        if(fd.default!==undefined)inp.value=fd.default;ins[fd.n] = inp; var w = field((fd.l || fd.n) + (fd.req ? ' *' : ''), inp); wraps[fd.n] = w; f.append(w); });
      var tf = ins.test_type_id, types = P['fitness.types'] || [];
      if (tf && fields.some(function (fd) { return fd.comp; })) { var sync = function () { var t = types.filter(function (x) { return x.id === tf.value; })[0], w = (t && t.weights) || {}; fields.forEach(function (fd) { if (fd.comp) wraps[fd.n].hidden = !(w[fd.n] > 0); }); }; tf.addEventListener('change', sync); sync(); }
      /* Keep the missing-trainee chooser in sync with the event scope. Unchecked = present by default.
         Server policy revalidates every ID and scope; the UI never substitutes for authorization. */
      if (ins.absent) {
        var miss = ins.absent, selScope = ins.scope, searchMiss = h('input', { type: 'search', placeholder: 'חיפוש חניך לפי שם', 'aria-label': 'חיפוש חניך חסר' }),
          missCount = h('p', { role: 'status', 'aria-live': 'polite', class: 'muted' });
        wraps.absent.insertBefore(searchMiss, miss); wraps.absent.append(missCount);
        if (selScope && !isAdmin() && S.mine && !S.mine.course_wide) {
          var mine = S.mine, teamIds = mine.team_ids || [], depIds = mine.department_ids || [];
          [].slice.call(selScope.options).forEach(function (o) {
            var p = o.value.split(':'), dteams = (S.org.teams || []).filter(function (t) { return t.department_id === p[1]; }),
              allowed = p[0] === 'team' && teamIds.indexOf(p[1]) !== -1 ||      // mine.team_ids already contains every team he may act on (own team assignments + all teams of an assigned department)
              p[0] === 'department' && depIds.indexOf(p[1]) !== -1 && dteams.length > 0 && dteams.every(function (t) { return teamIds.indexOf(t.id) !== -1; });
            if (!allowed) o.remove();
          });
          if (selScope.options.length) selScope.value = selScope.options[0].value;
        }
        var selectedScope = function () { var sp=selScope&&selScope.value?selScope.value.split(':'):[myScope().t,myScope().id]; return {t:sp[0],id:sp[1]}; };
        var inEventScope = function (ch) { var sp=selectedScope(),s=(cache.soldiers||[]).find(function(r){return r.id===ch.value;}); return !!s&&s.active&&s.record_status!=='cancelled'&&(sp.t==='course'||sp.t==='department'&&s.department_id===sp.id||sp.t==='team'&&s.team_id===sp.id); };
        var eligibleChecks = function(){return [].slice.call(miss.querySelectorAll('input[type=checkbox]')).filter(inEventScope);};
        var syncMissing = function () {
          var term = searchMiss.value.trim().toLowerCase(), eligible = 0, absent = 0;
          [].slice.call(miss.querySelectorAll('input[type=checkbox]')).forEach(function (ch) {
            var s = (cache.soldiers || []).find(function (r) { return r.id === ch.value; }), inScope = inEventScope(ch);
            if (!inScope) ch.checked = false;
            if (inScope) eligible++;
            if (inScope && ch.checked) absent++;
            // Inline display:flex otherwise overrides the browser's default [hidden] styling.
            var hidden = !inScope || !!term && String(s.full_name || '').toLowerCase().indexOf(term) === -1;
            ch.parentNode.hidden = hidden;
            ch.parentNode.style.display = hidden ? 'none' : 'flex';
          });
          missCount.textContent = 'חסרים ' + absent + ' מתוך ' + eligible + ' · כל מי שלא סומן יירשם כנוכח';
        };
        searchMiss.addEventListener('input', syncMissing); miss.addEventListener('change', syncMissing);
        if (selScope) selScope.addEventListener('change', syncMissing);
        /* guided flow inside ONE screen: 1 details → 2 who is missing → 3 review (named, live) → save once */
        var stepHd = function (n, t) { return h('h2', { class: 'stepHd', style: 'font-size:15px;margin:16px 0 6px;display:flex;gap:8px;align-items:center' }, [h('span', { 'aria-hidden': 'true', text: String(n), style: 'background:#007f83;color:#fff;border-radius:50%;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;font-size:13px;flex:none' }), h('span', { text: 'שלב ' + n + ' · ' + t })]); },
          rv = h('div', { id: 'review', role: 'status', 'aria-live': 'polite', style: 'background:#f1f8f8;border:1px solid #cfe3e1;border-radius:14px;padding:10px 12px;line-height:1.7' });
        f.insertBefore(stepHd(1, 'פרטים'), f.firstChild); f.insertBefore(stepHd(2, 'מי חסר? (כל מי שלא סומן נרשם כנוכח)'), wraps.absent); wraps.absent.after(stepHd(3, 'סקירה ושמירה (נשמר פעם אחת, אחרי אישור השרת)'), rv);
        var syncReview = function () {
          var eligible=eligibleChecks(), names=eligible.filter(function(c){return c.checked;}).map(function(c){return (c.nextSibling&&c.nextSibling.textContent||'').split(' · ')[0];}), sp=selectedScope(),
            what = (ins.location && ins.location.value.trim()) || (ins.activity_type_id && ins.activity_type_id.selectedOptions[0] && ins.activity_type_id.value ? ins.activity_type_id.selectedOptions[0].text : ''), dt = (ins.march_date || ins.event_date || {}).value || '',
            unit=(sp.t==='team'?(S.org.teams||[]):(S.org.departments||[])).find(function(x){return x.id===sp.id;}),sc=sp.t==='course'?'כל הקורס':unit?unit.name:'תחולה לא זמינה';
          rv.replaceChildren(h('div', { text: (what || 'ללא כותרת עדיין') + (dt ? ' · ' + fmtD(dt) : '') + ' · תחולה: ' + sc }), h('div', { text: 'חסרים ' + names.length + ' · נוכחים (כל השאר) ' + Math.max(0, eligible.length - names.length) }), names.length ? h('div', { class: 'muted', text: 'חסרים: ' + names.slice(0, 12).join(', ') + (names.length > 12 ? ' ועוד ' + (names.length - 12) : '') }) : h('div', { class: 'muted', text: 'לא סומן אף חסר — כולם יירשמו כנוכחים.' }));
        };
        f.addEventListener('input', syncReview); f.addEventListener('change', syncReview); var _sm = syncMissing; syncMissing = function () { _sm(); syncReview(); };
        syncMissing();
      }
      if (spec.live) spec.live({ ins: ins, wraps: wraps, f: f, P: P });
      var personalDraft=!!C.cf&&!!ins.soldier_id&&['fitness.create','nav.create','exams.attempt','readiness.assess'].includes(spec.m), eventDraft=!!C.cf&&idx===0&&(id==='attendance'||id==='marches');
      var useDraft=eventDraft||personalDraft, saveLabel=useDraft?'אישור ושמירה סופית':'שמירה';
      var save = h('button', { class: 'primary', type: 'submit', text: saveLabel }); f.append(msg, h('div', { class: 'btns' }, [save, h('button', { class: 'secondary', type: 'button', text: 'ביטול', onclick: function () { go('d/' + id); } })]));
      var dfCid=S.course.id,dfReady=!useDraft,dfBlocked=false,dfFlight=false,dfFinal=false,dfConfirmed=false,dfRevision='',dfSaved='',dfTimer=null,dfStatus,dfDiscard;
      var dfCall=function(mode,data){return C.gw('POST','/api/draft/'+mode,Object.assign({courseId:dfCid,domain:(spec.manual?'maslul-fitness':id)+(personalDraft?'/personal':'/new')},data||{}));};
      function dfSnapshot(){
        if(personalDraft){var sid=ins.soldier_id.value,vals={};fields.forEach(function(fd){if(fd.n!=='soldier_id'&&!wraps[fd.n].hidden)vals[fd.n]=String(ins[fd.n].value||'');});return {shared:{request_id:req,confirmed:dfConfirmed?'1':'0'},reason:'',rows:sid?[{id:sid,base:'',vals:vals}]:[]};}
        var sp=selectedScope(), sh={request_id:req,scope_type:sp.t,scope_id:sp.id,confirmed:dfConfirmed?'1':'0'};fields.forEach(function(fd){if(fd.n!=='absent'&&fd.n!=='scope')sh[fd.n]=String(ins[fd.n].value||'');});return {shared:sh,reason:'',rows:eligibleChecks().map(function(ch){return {id:ch.value,base:'',vals:{absent:ch.checked?'1':'0'}};})};}
      function dfNotice(t,err){dfStatus.textContent=t;dfStatus.className=err?'msg err':'muted';}
      function dfPaint(){if(!useDraft)return;var lock=!dfReady||dfBlocked||dfFinal||dfConfirmed;Object.keys(ins).forEach(function(k){var el=ins[k];if(k==='absent'){el.querySelectorAll('input').forEach(function(ch){ch.disabled=lock;});}else el.disabled=lock||personalDraft&&(k==='soldier_id'?!!ins.soldier_id.value:!ins.soldier_id.value);});save.disabled=!dfReady||dfBlocked||dfFlight||dfFinal||personalDraft&&!ins.soldier_id.value;dfDiscard.disabled=!dfReady||dfFlight||dfFinal||dfConfirmed;}
      function dfPersist(){
        if(!dfReady||dfBlocked||dfFlight||personalDraft&&!ins.soldier_id.value)return Promise.resolve(false);
        var snap=dfSnapshot(),raw=JSON.stringify(snap);if(raw===dfSaved)return Promise.resolve(true);
        dfFlight=true;dfPaint();return dfCall('save',{revision:dfRevision,draft:snap}).then(function(r){dfFlight=false;if(!f.isConnected)return false;if(r.ok){dfRevision=r.revision;dfSaved=raw;dfNotice(dfConfirmed?'אישור שמירה ממתין לביצוע':'טיוטה נשמרה בשרת · טרם אושרה');}else{if(r.code==='CONFLICT'||r.code==='UNKNOWN_OUTCOME'||r.code==='FORBIDDEN')dfBlocked=true;dfNotice('הטיוטה לא נשמרה: '+msgOf(r)+(dfBlocked?' · פתחו מחדש את המסך.':''),true);}dfPaint();if(r.ok&&!dfFinal&&JSON.stringify(dfSnapshot())!==dfSaved)dfSchedule();return r.ok;}).catch(function(){dfFlight=false;if(f.isConnected){dfBlocked=true;dfNotice('לא ניתן לאמת את מצב הטיוטה. פתחו מחדש את המסך.',true);dfPaint();}return false;});
      }
      function dfSchedule(){if(!useDraft||!dfReady||dfBlocked||dfFinal||dfConfirmed)return;if(personalDraft){dfPaint();if(!ins.soldier_id.value)return;}clearTimeout(dfTimer);dfNotice('טיוטה ממתינה לשמירה…');dfTimer=setTimeout(function(){if(f.isConnected){if(dfFlight)dfSchedule();else dfPersist();}},1000);}
      function dfReset(){clearTimeout(dfTimer);dfBlocked=true;dfPaint();return dfCall('clear',{revision:dfRevision}).then(function(r){if(!r.ok){dfNotice('הטיוטה לא נמחקה: '+msgOf(r),true);return false;}bulkLeave=null;go(location.hash.replace(/^#\//,''));return true;});}
      function dfInit(){
        dfStatus=h('p',{id:'eventDraftStatus',role:'status','aria-live':'polite',class:'muted',text:'טוען טיוטה…'});dfDiscard=h('button',{id:'eventDraftDiscard',class:'secondary',type:'button',text:'ביטול טיוטה',onclick:function(){dialog('ביטול טיוטה',[h('p',{text:'הפרטים שטרם אושרו יימחקו. רשומות שמורות לא ישתנו.'})],dfReset,'ביטול טיוטה',true);}});f.insertBefore(h('div',{class:'be-draft-strip'},[dfStatus,dfDiscard]),f.firstChild);if(personalDraft){if(ins.notes)ins.notes.maxLength=1000;if(ins.restrictions)ins.restrictions.maxLength=300;wraps.soldier_id.append(h('p',{class:'muted',text:'הטיוטה קשורה לחניך שנבחר. להחלפת חניך, בטלו את הטיוטה.'}));}dfPaint();
        dfSaved=JSON.stringify(dfSnapshot());f.addEventListener('input',dfSchedule);f.addEventListener('change',dfSchedule);
        dfCall('load').then(function(r){if(!f.isConnected)return;dfReady=true;if(!r.ok||r.scopeChanged){dfBlocked=true;dfRevision=r.revision||'';dfConfirmed=!!r.confirmationPending;dfNotice(r.scopeChanged?(dfConfirmed?'תחולת בקשה שאושרה השתנתה. יש לבדוק את האירועים השמורים לפני כל ניסיון חדש.':'תחולת הטיוטה או רשימת המשתתפים השתנו. יש לבטל את הטיוטה ולבדוק מחדש.'):'לא ניתן לטעון טיוטה: '+msgOf(r),true);dfPaint();return;}
          dfRevision=r.revision||'';var d=r.draft;
          if(d){var sh=d.shared;dfConfirmed=sh.confirmed==='1';
            if(personalDraft){
              var row=d.rows[0],wrong=!row||!Array.from(ins.soldier_id.options).some(function(o){return o.value===row.id;});
              if(!wrong){ins.soldier_id.value=row.id;fields.forEach(function(fd){if(fd.n==='soldier_id'||typeof row.vals[fd.n]!=='string')return;var el=ins[fd.n],v=row.vals[fd.n];if(el.tagName==='SELECT'&&!Array.from(el.options).some(function(o){return o.value===v;}))wrong=true;else el.value=v;});}
              if(wrong){dfBlocked=true;dfNotice('החניך או אחת האפשרויות בטיוטה אינם זמינים עוד. בדקו מחדש; לא נשמר דבר.',true);dfPaint();return;}
              req=sh.request_id;if(tf)tf.dispatchEvent(new Event('change',{bubbles:true}));else ins.soldier_id.dispatchEvent(new Event('change',{bubbles:true}));clearTimeout(dfTimer);
              dfSaved=JSON.stringify(dfSnapshot());dfNotice(dfConfirmed?'תוצאת האישור הקודם לא ודאית. לחצו על אישור ושמירה לבדיקת ניסיון קודם ללא כפילות.':'טיוטה שוחזרה · טרם אושרה');dfPaint();return;
            }
            if(ins.scope&&[].slice.call(ins.scope.options).some(function(o){return o.value===sh.scope_type+':'+sh.scope_id;}))ins.scope.value=sh.scope_type+':'+sh.scope_id;
            var sp=selectedScope();if(sp.t!==sh.scope_type||sp.id!==sh.scope_id){dfBlocked=true;dfNotice('תחולת הטיוטה השתנתה. בטלו אותה ובדקו מחדש.',true);dfPaint();return;}
            fields.forEach(function(fd){if(fd.n!=='absent'&&fd.n!=='scope'&&typeof sh[fd.n]==='string')ins[fd.n].value=sh[fd.n];});syncMissing();var checks=eligibleChecks();if(checks.length!==d.rows.length||checks.some(function(ch){return !d.rows.some(function(row){return row.id===ch.value;});})){dfBlocked=true;dfNotice('רשימת המשתתפים השתנתה. לא שוחזרו ערכים.',true);dfPaint();return;}
            checks.forEach(function(ch){ch.checked=d.rows.find(function(row){return row.id===ch.value;}).vals.absent==='1';});req=sh.request_id;dfConfirmed=sh.confirmed==='1';syncMissing();syncReview();dfSaved=JSON.stringify(dfSnapshot());dfNotice(dfConfirmed?'תוצאת האישור הקודם לא ודאית. לחצו על אישור ושמירה לבדיקת ניסיון קודם ללא כפילות.':'טיוטה שוחזרה · טרם אושרה');
          }else{dfSaved=JSON.stringify(dfSnapshot());dfNotice(personalDraft?'בחרו חניך. לאחר הבחירה הטיוטה תישמר אוטומטית; להחלפת חניך בטלו את הטיוטה.':'טיוטות נשמרות אוטומטית');}dfPaint();
        }).catch(function(){if(f.isConnected){dfReady=true;dfBlocked=true;dfNotice('לא ניתן לטעון טיוטה. פתחו מחדש את המסך.',true);dfPaint();}});
        bulkLeave={dirty:function(){return f.isConnected&&dfReady&&!dfFinal&&JSON.stringify(dfSnapshot())!==dfSaved;}};
      }
      function val(fd) { var i = ins[fd.n]; if (fd.t === 'check') return i.checked; if (fd.t === 'multisoldier') return [].slice.call(i.querySelectorAll('input:checked')).map(function (c) { return c.value; }); return i.value; }
      f.addEventListener('submit', function (e) { e.preventDefault(); if(save.disabled)return; clearErr(f); msg.className = ''; msg.textContent = ''; var bad = false, x = {};
        fields.forEach(function (fd) { if (wraps[fd.n].hidden) return; var v = val(fd); if (fd.req && (v === '' || v === null || v === undefined || (fd.t === 'check' && v === false))) { fieldErr(wraps[fd.n], 'שדה חובה.'); bad = true; return; } if (fd.t === 'number' && v !== '' && !isFinite(Number(v))) { fieldErr(wraps[fd.n], 'ערך מספרי בלבד.'); bad = true; return; } if (v !== '' && !(Array.isArray(v) && !v.length)) x[fd.n] = fd.t === 'number' ? Number(v) : v; else if (fd.t === 'multisoldier') x[fd.n] = []; });
        if (bad) return; busy(save, true, saveLabel);
        var data; try { data = spec.build ? spec.build(x, req) : Object.assign({ request_id: req }, x); } catch (er) { busy(save, false, saveLabel); msg.textContent = er.message; msg.className = 'msg err'; return; } if(personalDraft)data.request_id=req; var args = spec.rawKey ? Object.fromEntries([[spec.rawKey, data]]) : (spec.raw ? data : { courseId: S.course.id, data: data });
        function done(r){if(!f.isConnected)return;busy(save,false,saveLabel);toast((r.data&&r.data.duplicate)?'הרשומה כבר נשמרה':id==='marches'||id==='attendance'&&idx===0?'נשמר. לחצו על האירוע כדי לערוך משתתפים.':'נשמר');var newId=r.data&&((r.data.record&&r.data.record.id)||r.data.id);if(spec.m==='nav.create'&&newId&&args&&args.data){go('insight/nav/'+args.data.navigation_type_id+'/'+String(args.data.test_date).slice(0,10)+'/'+newId);return;}bulkLeave=null;go('d/'+id);}
        function failed(r){if(!f.isConnected)return;busy(save,false,saveLabel);msg.textContent=msgOf(r);msg.className='msg err';if(useDraft){dfFinal=false;dfPaint();if(dfConfirmed)dfNotice('האישור לא הושלם. נסו שוב באותו מזהה בקשה, ללא יצירה כפולה.',true);}}
        function send(){return api(spec.m,args).then(function(r){if(!r.ok){if(useDraft&&r.code==='CONFLICT'){dfFinal=false;dfConfirmed=false;dfBlocked=true;dfPaint();dfNotice(msgOf(r)+' בטלו את הטיוטה ובדקו את הרשימה מחדש.',true);return;}if(useDraft&&['VALIDATION','INVALID','FORBIDDEN','NOT_FOUND'].includes(r.code)){dfConfirmed=false;dfFinal=false;dfPersist().then(function(){failed(r);});}else failed(r);return;}if(!useDraft){done(r);return;}dfCall('clear',{revision:dfRevision}).then(function(c){if(c.ok)done(r);else{dfBlocked=true;dfFinal=false;dfPaint();dfNotice('הרשומה נשמרה בשרת, אך סגירת הטיוטה לא אומתה. פתחו מחדש כדי לבדוק את אותה בקשה.',true);}});}).catch(function(){failed({message:'לא התקבל אישור שרת. נסו שוב.'});});}
        if(!useDraft){send();return;}
        clearTimeout(dfTimer);if(eventDraft)args.expectedRoster=dfSnapshot().rows.map(function(row){return row.id;});dfFinal=true;dfConfirmed=true;dfPaint();dfPersist().then(function(ok){if(ok)send();else{dfFinal=false;dfConfirmed=false;busy(save,false,saveLabel);dfPaint();}});
      });
      holder.replaceWith(f);if(useDraft)dfInit();
    });
  }
  /* ---------- batch 5: group summaries, scoring admin, qualification workflow, record sheet, shared notes ---------- */
  /* Fitness (Issue #66): the server returns weighted_score / weighted_display (NOT final_score). A missing score always shows WHY. */
  var FIT_L = { pullups: 'מתח', parallel_bars: 'מקבילים', trap_bar: 'Trap Bar', run150x2: 'ריצה 300 מ׳', run3km: 'ריצת 3 ק״מ' }, FIT_R = { not_entered: 'לא הוזן', no_table: 'אין טבלה מאושרת', out_of_range: 'מחוץ לטווח הטבלה', gender_missing: 'מין לא מוגדר' };
  function fitScoreText(r) {
    if (r.weighted_score !== null && r.weighted_score !== undefined) return (r.test_only ? 'ציון TEST: ' : 'ציון משוקלל: ') + (r.weighted_display || Math.round(r.weighted_score * 10) / 10);
    var why = []; Object.keys(r.components || {}).forEach(function (c) { var x = r.components[c]; if (x && x.reason && x.reason !== 'ok') why.push((FIT_L[c] || c) + ': ' + (FIT_R[x.reason] || x.reason)); });
    return 'ציון משוקלל: ' + (r.weighted_display || 'ממתין להשלמת נתונים') + (why.length ? ' · ' + why.join(' · ') : '');
  }
  function regularFitnessTypes(list) { var active = (list || []).filter(function (t) { return t.active !== false && t.selectable !== false && !t.is_opening; }); var named = active.filter(function (t) { return /^(?:מבחן |כש[״"']?ג )?רגיל$/.test(String(t.name || '').trim()); }); return named.length === 1 ? named : active.length === 1 ? active : []; }
  function fitLive(c) {
    var box = h('div', { class: 'card', id: 'fitLive', style: 'display:block', 'aria-live': 'polite' }), types = c.P['fitness.types'] || [], seq = 0, timer = null, ins = c.ins;
    var tf = ins.test_type_id; if (tf) { var sel = regularFitnessTypes(types); if (sel.length === 1) { if (!tf.value) { tf.value = sel[0].id; tf.dispatchEvent(new Event('change')); } var tw = c.wraps && c.wraps.test_type_id; if (tw && !tw.dataset.fixed) { tw.dataset.fixed = '1'; tw.style.display = 'none'; tw.after(h('div', { id: 'fit_fixed_type', hidden: true })); } } else if (!sel.length) { c.f.append(h('div', { class: 'notice', role: 'status', id: 'fit_no_type', text: 'לא מוגדר מבחן כש״ג פעיל יחיד. יש לפנות למנהל.' })); } }
    c.f.append(box);
    function comps() { var raw = {}; FIT_INPUTS.forEach(function (f) { var i = ins[f.n]; if (i && i.value !== '' && !c.wraps[f.n].hidden) raw[f.n] = f.time ? i.value.trim() : Number(i.value); }); return raw; }
    function renderScore(value, message, warning) {
      box.replaceChildren(h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:12px' }, [h('h3', { style: 'margin:0', text: 'ציון משוקלל' }), h('b', { id: 'fitScore', style: 'font-size:24px;font-variant-numeric:tabular-nums', text: value === null || value === undefined ? '—' : String(value) })]));
      if (message) box.append(h('p', { class: warning ? 'notice' : 'muted', style: 'margin:8px 0 0', text: message }));
    }
    function draw(d) {
      if (d.state === 'no_approved_table' || d.state === 'missing_table') {
        renderScore(null, 'לא ניתן לחשב ציון סופי — אין טבלאות ניקוד מאושרות.', true); return;
      }
      var details = [];
      if (d.state === 'invalid' || d.state === 'out_of_range') FIT_INPUTS.forEach(function (f) { var x = (d.components || {})[f.n]; if (x && (x.reason === 'invalid' || x.reason === 'out_of_range')) details.push(x.label + ': ' + x.text); });
      renderScore(d.weighted_display, (d.test_only ? 'TEST בלבד — ניקוד זמני לא מאומת. ' : '') + (d.state === 'ok' ? 'הציון יחושב מחדש בעת השמירה.' : [d.explain].concat(details).filter(Boolean).join(' · ')), d.state !== 'ok' && d.state !== 'incomplete');
    }
    function run() {
      var my = ++seq, sid = ins.soldier_id && ins.soldier_id.value, courseId = S.course.id;
      if (!sid) { renderScore(null, 'בחרו חניך והזינו תוצאות.'); return; }
      renderScore(null, 'מחשב ציון…');
      api('fitness.preview', { courseId: courseId, data: { soldier_id: sid, test_type_id: tf && tf.value || undefined, raw: comps() } }, 'fresh').then(function (r) { if (my !== seq || !box.isConnected || !S.course || S.course.id !== courseId) return; if (!r.ok) { renderScore(null, msgOf(r), true); return; } draw(r.data); }).catch(function () { if (my === seq && box.isConnected && S.course && S.course.id === courseId) renderScore(null, 'לא ניתן לחשב כרגע — נסו להזין שוב.', true); });
    }
    function later() { ++seq; clearTimeout(timer); renderScore(null, 'מחשב ציון…'); timer = setTimeout(run, 220); }
    Object.keys(ins).forEach(function (k) { ins[k].addEventListener('input', later); ins[k].addEventListener('change', later); }); run();
  }
  var TBL = { fitness: 'FitnessTests', nav: 'NavigationTests', mk: 'MarksmanshipTests', exams: 'TheoreticalExamAttempts', marches: 'Marches', readiness: 'ReadinessRecords', events: 'SoldierEvents' };
  var FIELD_LBL = { duration:'זמן (דקות:שניות)', test_date: 'תאריך', notes: 'הערות', score: 'ציון', attempt_date: 'תאריך', distance_km: 'מרחק (ק״מ)', plan_score: 'ציון תכנון', debrief_score: 'ציון תחקיר', points_completed: 'נקודות שנדקרו', points_total: 'סך נקודות', weapon_type: 'נשק', distance_m: 'מרחק (מ׳)', examiner_score: 'ציון מטווח', ylm_score: 'ציון מטווח קודם', march_date: 'תאריך', location: 'מקום', km_no_stretcher: 'ק״מ ללא אלונקה', km_stretcher: 'ק״מ עם אלונקה', description: 'תיאור', restrictions: 'מגבלות', status: 'סטטוס', pullups: 'מתח', parallel_bars: 'מקבילים', trap_bar: 'Trap Bar', run150x2: 'ריצת 300 מ׳', run3km: 'ריצת 3 ק״מ' };
  var SKIP_F = /^(id|course_id|soldier_id|record_status|created_at|created_by|updated_at|updated_by|version|request_id|cancel_reason|cancelled_at|cancelled_by|exam_id|test_type_id|navigation_type_id|scoring_version_id|final_score|attempt)$/;
  function recordSheet(table, row, reload) {
    var body = h('div', {}), hist = h('div', { 'aria-live': 'polite' }), notes = h('div', { 'aria-live': 'polite' }), nt = h('textarea', { id: 'snT', maxlength: '500' });
    function loadNotes() { api('snote.list', { table: table, id: row.id }).then(function (r) { notes.replaceChildren(); if (!r.ok) { notes.append(errBox(r)); return; } if (!r.data.length) notes.append(h('p', { class: 'muted', text: 'אין הערות משותפות.' })); r.data.forEach(function (n) { var line = h('div', { style: 'display:flex;gap:8px;align-items:center;justify-content:space-between;border-bottom:1px solid #e6e9eb;padding:6px 0' }, [h('span', { style: 'font-size:14px', text: n.text + ' — ' + (n.author_name || n.author || '') + (n.cancelled ? ' · בוטלה' : ''), style: 'font-size:14px' + (n.cancelled ? ';text-decoration:line-through;color:#68747a' : '') })]); if (!n.cancelled && (n.own || isAdmin())) line.append(h('button', { class: 'secondary', type: 'button', id: 'snC_' + n.id, 'aria-label': 'ביטול הערה', style: 'min-height:44px', text: 'ביטול', onclick: function () { api('snote.cancel', { id: n.id }).then(function (x) { if (!x.ok) toast(msgOf(x), 'err'); else loadNotes(); }); } })); notes.append(line); }); }); }
    loadNotes();
    var fsel = h('select', { id: 'rcF' }, [h('option', { value: '', text: 'בחרו שדה…' })].concat(Object.keys(row).filter(function (k) { return (table !== 'MarksmanshipTests' || (row.event_id ? ['examiner_score','notes'].indexOf(k) >= 0 : ['test_date','examiner_score','ylm_score','notes'].indexOf(k) >= 0)) && !SKIP_F.test(k) && (typeof row[k] === 'string' || typeof row[k] === 'number') && FIELD_LBL[k]; }).map(function (k) { return h('option', { value: k, text: FIELD_LBL[k] + ' (נוכחי: ' + row[k] + ')' }); }))), nv = h('input', { id: 'rcV' }), rs = h('input', { id: 'rcR' });
    body.append(h('button', { class: 'secondary', type: 'button', text: 'היסטוריית שינויים', onclick: function () { hist.replaceChildren(skeleton(1)); api('record.history', { table: table, id: row.id }).then(function (r) { hist.replaceChildren(); if (!r.ok) { hist.append(errBox(r)); return; } if (!r.data.length) hist.append(h('p', { class: 'muted', text: 'אין היסטוריה.' })); r.data.slice(0, 20).forEach(function (a) { hist.append(h('p', { class: 'muted', style: 'margin:4px 0;font-size:13px', text: fmtD(a.timestamp) + ' · ' + a.action + (a.actor ? ' · ' + a.actor : '') + (a.reason ? ' · ' + a.reason : '') })); }); }); } }), hist,
      h('h3', { text: 'הערות משותפות', style: 'margin:14px 0 4px' }), notes, field('הערה חדשה (עד 500 תווים)', nt), h('button', { class: 'secondary', type: 'button', id: 'snAdd', text: 'הוספת הערה', onclick: function (ev) { var b = ev.currentTarget; if (!nt.value.trim()) { toast('יש לכתוב הערה.', 'err'); return; } busy(b, true); api('snote.add', { table: table, id: row.id, text: nt.value.trim() }).then(function (r) { busy(b, false); if (!r.ok) { toast(msgOf(r), 'err'); return; } nt.value = ''; loadNotes(); }); } }),
      h('h3', { text: isAdmin() ? 'עריכה ישירה (מנהל, נרשמת ביומן)' : 'בקשת תיקון', style: 'margin:14px 0 4px' }), field('שדה לתיקון', fsel), field('ערך חדש', nv), field('סיבה (חובה)', rs));
    var d = dialog('פעולות על רשומה', [body], function (msg) { if (!fsel.value) { msg.textContent = 'בחרו שדה לתיקון, או סגרו.'; msg.className = 'msg err'; return false; } if (!rs.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } var raw = nv.value.trim(), numeric = typeof row[fsel.value] === 'number'; if (numeric && (!raw || !Number.isFinite(Number(raw)))) { msg.textContent = 'יש להזין ערך מספרי תקין.'; msg.className = 'msg err'; return false; } var v = numeric ? Number(raw) : nv.value; var ch = {}; ch[fsel.value] = v; var adm = isAdmin(); return api(adm ? 'record.edit' : 'correction.request', adm ? { table: table, id: row.id, patch: ch, reason: rs.value.trim() } : { table: table, id: row.id, changes: ch, reason: rs.value.trim() }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast(adm ? 'הרשומה עודכנה' : 'בקשת התיקון נשלחה לאישור מנהל'); reload(); }); }, isAdmin() ? 'שמירת עריכה' : 'שליחת בקשת תיקון');
    if (isAdmin()) { var cb = h('button', { class: 'danger', type: 'button', text: row.record_status === 'cancelled' ? 'שחזור רשומה' : 'ביטול רשומה', onclick: function () { var why = row.record_status === 'cancelled' ? null : window.prompt ? null : null; var rr = h('input', { id: 'rcC' }); d.close(); dialog(row.record_status === 'cancelled' ? 'שחזור רשומה' : 'ביטול רשומה', [field('סיבה' + (row.record_status === 'cancelled' ? '' : ' (חובה)'), rr)], function (msg) { if (row.record_status !== 'cancelled' && !rr.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } return api(row.record_status === 'cancelled' ? 'record.restore' : 'record.cancel', { table: table, id: row.id, reason: rr.value.trim() }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('בוצע'); reload(); }); }, 'אישור', true); } }); body.append(h('div', { class: 'btns' }, [cb])); }
  }
  ['fitness', 'nav', 'mk', 'exams', 'readiness', 'events'].forEach(function (k) { var l = D[k].lists[k === 'mk' ? 1 : 0]; l.click = function (x, reload) { recordSheet(TBL[k], x, reload); }; }); // Marches uses its scoped participant editor (above), not generic recordSheet.
  function sumList(h2, m, fn, a) { return { h: h2, m: m, a: a || CID, view: function (d, box) { fn(d, box); } }; }
  function pct(x) { return x === null || x === undefined ? '—' : x + '%'; }
  D.summaries = { title: 'סיכומי תחומים (קבוצתי)', forms: [], lists: [
    sumList('כש״ג — השלמת נתונים', 'fitness.completion', function (d, box) { var c = completionGroupCounts(d.counts || {}); kv(box, [['חיילים', c.total], ['עם נתונים מלאים', c.complete], ['חסרי נתונים', c.incomplete]]); box.append(h('p',{class:'muted',text:'חלוקה לקבוצות קטנות מוסתרת; פירוט אישי זמין רק במסך ההשלמות התפעולי לבעלי הרשאה.'})); if (completionAllowed()) box.append(h('button',{type:'button',class:'secondary',text:'לרשימת ההשלמות',onclick:function(){go('completion/fitness');}})); }),
    sumList('כש״ג — איכות ונתונים', 'fitness.quality', function (d, box) { kv(box, [['תוצאות', d.results], ['גרסת ניקוד פעילה', d.active_version_id ? 'כן' : 'אין'], ['הערה', d.advice]]); }),
    sumList('כש״ג — סיכום', 'fitness.summary', function (d, box) { kv(box, [['מספר תוצאות', d.count], ['ממוצע', d.mean_display || 'ממתין לגרסת ניקוד מאושרת']]); }),
    sumList('קליעה', 'mk.summary', function (d, box) { kv(box, [['מספר תוצאות', d.count], ['ממוצע ציונים', d.regular && d.regular.mean_display]]); }),
    sumList('ניווט', 'nav.summary', function (d, box) { kv(box, [['מספר תוצאות', d.count], ['ממוצע', d.mean_display]]); }),
    sumList('מבחנים עיוניים', 'exams.summary', function (d, box) { (d.exams || []).forEach(function (e) { kv(box, [[e.exam_name, e.suppressed ? 'מדוכא (N<5)' : (e.pass_rate_display !== null && e.pass_rate_display !== undefined ? 'אחוז עוברים ' + e.pass_rate_display + '%' : 'אין נתונים')]]); }); if (!(d.exams || []).length) box.append(emptyBox('אין מבחנים.')); }),
    sumList('נוכחות', 'attendance.summary', function (d, box) { kv(box, [['נוכחות מצטברת', d.percent_display ? d.percent_display + '%' : '—'], ['נוכחים', d.present], ['חסרים', d.absent], ['סה״כ רישומים', d.total], ['יציאות מוקדמות', d.early_exits_suppressed ? 'מדוכא' : d.early_exits]]); }),
    sumList('מסעות', 'marches.summary', function (d, box) { kv(box, [['מסעות', d.marches_total], ['סה״כ ק״מ', d.total_km], ['הערה', d.note]]); }),
    sumList('כשירות מבצעית', 'readiness.summary', function (d, box) { var c = d.counts || {}; kv(box, [['כשירים', c.fit], ['כשירים עם מגבלות', c.fit_with_restrictions], ['לא כשירים', c.unfit], ['טרם הוזנו', c.not_entered]]); }),
    sumList('שלמות ישיבות', 'meetings.integrity', function (d, box) { kv(box, [['פערי audit', d.audit_gap_count], ['יתומים', d.orphan_count]]); }),
    sumList('חוזקות ופערים', 'dash.strengthsGaps', function (d, box) { if (!d.available) box.append(emptyBox(d.reason || 'לא זמין.')); else { (d.strengths || []).forEach(function (x) { box.append(card('חוזקה: ' + x.label, x.text || '', null)); }); (d.gaps || []).forEach(function (x) { box.append(card('פער: ' + x.label, x.text || '', null)); }); } }),
    sumList('סקירת קורסים', 'dash.home', function (d, box) { (d.courses || []).forEach(function (c) { kv(box, [[c.name, 'חיילים ' + c.soldiers + ' · התראות פתוחות ' + (c.alerts ? c.alerts.open : '—')]]); }); }, function () { return {}; })] };
  /* Fitness SOURCES registry (static, reviewed by hand; no live fetching). Status words are literal: nothing here is normative unless VERIFIED by the owner. Scoring tables are NOT derived from these sources. */
  var FIT_SOURCES = [
    { name: 'מחשבון קצבים לאימונים — אתר כושר קרבי', url: 'https://kosherkraviruning.netlify.app/', status: 'נבדק תוכן · מקור לא מאומת', note: 'מחשבון קצבי אימון לפי תוצאת 3 ק״מ (לא טבלת ניקוד). נבדק 25.11.2026. מצוין על הדף "© 2026 כל הזכויות שמורות למערך כושר קרבי"; אין רישיון שימוש חוזר, אין גרסה, והדומיין אינו idf.il — לכן משמש כהקשר בלבד ולא מועתק.' },
    { name: 'מאגר כושר קרבי (הדגמות, בטיחות, תוכניות)', url: 'https://kosherkraviinfo.places2run.com/', status: 'ממתין לאימות מקור', note: 'מקור הקשר נפרד. לא נבדק לעומק; אינו נורמטיבי.' },
    { name: 'פקודת צה״ל — כושר (order5.pdf)', url: 'https://m.www.idf.il/media/rtzdsiye/order5.pdf', status: 'ממתין לבדיקת גרסה', note: 'מסמך רשמי שפורסם; יש לאמת תאריך וגרסה וסעיפים לפני שימוש נורמטיבי. טבלאות הניקוד המאושרות במערכת לא שונו.' }
  ];
  function sourcesBox(box) {
    box.append(h('h3', { text: 'מקורות כושר (רישום)', style: 'margin:14px 0 6px' }), h('div', { class: 'notice', role: 'note', text: 'מקור שלא אומת אינו משנה ניקוד, ואינו מוצג כמקור רשמי. כל שינוי ניקוד דורש אישור בעלים.' }));
    FIT_SOURCES.forEach(function (x) { box.append(h('div', { class: 'card', style: 'display:block' }, [h('div', { style: 'font-weight:700' }, [h('a', { href: x.url, target: '_blank', rel: 'noopener noreferrer', dir: 'ltr', text: x.name })]), h('span', { class: 'badge', text: x.status }), h('p', { class: 'muted', style: 'margin:6px 0 0', text: x.note })])); });
  }
  D.fitref = { title: 'טבלאות ניקוד כש״ג', actions: [], forms: [], lists: [{ h: 'מבחן כש״ג רגיל — טבלאות ניקוד (לקריאה בלבד)', m: 'fitness.reference', a: CID, view: function (d, box) {
    var ok = d.status === 'APPROVED'; sourcesBox(box);
    box.append(h('div', { class: ok ? 'card' : 'notice', style: ok ? 'display:block' : 'font-weight:600', role: 'status' }, [h('div', { text: ok ? 'גרסת ניקוד מאושרת: ' + (d.version && d.version.label || '') + (d.version && d.version.approved_at ? ' · אושרה ' + fmtD(d.version.approved_at) : '') : d.status === 'TEST_UNVERIFIED' ? 'TEST בלבד — טבלאות זמניות פעילות, לא מאומתות' : 'טבלאות לא מאושרות — לא משמשות לחישוב ציון רשמי' }), ok ? null : h('div', { style: 'font-weight:400', text: d.warning })]));
    kv(box, [['סוג מבחן', d.test_type], ['משקלות', Object.keys(d.weights || {}).map(function (k) { return (d.weight_labels[k] || k) + ' ' + d.weights[k] + '%'; }).join(' · ')], ['מקור', ok ? 'גרסה מאושרת במערכת' : d.source === 'test_transcription' ? 'תמלול זמני ל-TEST בלבד' : d.source === 'draft_version' ? 'טיוטה שנטענה למערכת (לא מאושרת)' : 'תמלול טיוטה מתמונות המקור (לא נטען, לא מאושר)'], ['כלל מתח בנים', d.rule_note]]);
    if ((d.missing_tables || []).length) box.append(h('div', { class: 'notice', text: 'טבלאות חסרות: ' + d.missing_tables.map(function (m) { return m.gender_label + ' — ' + m.component_label; }).join(' · ') }));
    (d.open_items || []).forEach(function (u) { box.append(h('div', { class: 'notice', text: 'סעיף פתוח ' + u.id + ': ' + u.topic + (u.detail ? ' — ' + u.detail : '') })); });
    (d.tables || []).forEach(function (t) {
      var time = t.kind === 'time', tb = h('table', { class: 'fittbl', style: 'width:100%;border-collapse:collapse;font-size:14px' }, [h('caption', { style: 'text-align:start;font-weight:700;padding:6px 0', text: t.gender_label + ' · ' + t.component_label + (t.variant ? ' · ' + t.variant : '') + (ok ? '' : ' (טיוטה)') }), h('thead', {}, [h('tr', {}, [h('th', { scope: 'col', style: 'text-align:start', text: time ? 'זמן (דק׳:שנ׳)' : 'חזרות' }), h('th', { scope: 'col', style: 'text-align:start', text: 'ציון' })])]), h('tbody', {}, t.rows.map(function (r) { var rg = (r.from === null ? '' : r.from) + (r.from !== r.to ? ' – ' + (r.to === null ? (time ? 'ומעלה' : '+') : r.to) : ''); if (r.from === null) rg = 'עד ' + r.to; return h('tr', { style: 'border-top:1px solid #eef2f3' }, [h('td', { style: 'padding:6px 0;font-variant-numeric:tabular-nums', dir: 'ltr', text: rg }), h('td', { text: String(r.score) })]); }))]);
      box.append(h('div', { class: 'card', style: 'display:block;overflow-x:auto' }, [tb]));
    });
    if (!(d.tables || []).length) box.append(emptyBox('אין טבלאות להצגה.'));
  } }] };
  D.fitadmin = { title: 'גרסאות ניקוד כש״ג', actions: [], lists: [{ h: 'גרסאות ניקוד', m: 'fitness.versions', a: CID, empty: 'אין גרסאות. אפשר לטעון טיוטה ממקור התמלול.', row: function (v) { return [v.label, (v.status === 'APPROVED' ? 'מאושרת' : v.status === 'DRAFT' ? 'טיוטה — לא בשימוש בחישוב' : v.status) + (v.approved_at ? ' · ' + fmtD(v.approved_at) : '')]; } }, { h: 'מקור הטיוטה', m: 'fitness.draftSource', a: function () { return {}; }, view: function (d, box) { kv(box, [['סטטוס מקור', d.status === 'TRANSCRIBED_FROM_IMAGES_PENDING_USER_CONFIRMATION' ? 'טבלאות הכושר תומללו, אך טרם אומתו מול מסמכי המקור' : d.status], ['טבלאות במקור', (d.tables || []).length], ['הערה', 'התמלול נטען כטיוטה בלבד. אין שימוש בו בחישוב ציונים עד שמנהל מאשר במפורש שהערכים אומתו מול מסמכי המקור.']]); } }],
    forms: [{ t: 'טעינת טיוטת טבלאות', admin: 1, m: 'fitness.importDraft', fields: function () { return [{ n: 'label', l: 'שם הגרסה' }, { n: 'sheets', l: 'גיליונות', t: 'select', req: 1, o: [['both', 'בנים ובנות'], ['M', 'בנים'], ['F', 'בנות']] }]; }, build: function (x) { return { courseId: S.course.id, data: { label: x.label || undefined, sheets: x.sheets === 'both' ? ['M', 'F'] : [x.sheets] } }; }, raw: 1 },
      { t: 'אישור גרסה (הערכים אומתו מול המקור)', admin: 1, m: 'fitness.approve', pre: ['fitness.versions'], fields: function (P) { return [{ n: 'versionId', l: 'גרסת טיוטה', t: 'select', req: 1, o: (P['fitness.versions'] || []).filter(function (v) { return v.status === 'DRAFT'; }).map(function (v) { return [v.id, v.label]; }) }, { n: 'verified', l: 'אני מאשר/ת שהערכים אומתו מול המקור', t: 'check', req: 1 }, { n: 'reason', l: 'סיבה (חובה)', req: 1 }]; }, build: function (x) { if (x.verified !== true) throw new Error('נדרש אישור אימות מול המקור.'); return { versionId: x.versionId, data: { verified_against_source: true, reason: x.reason } }; }, raw: 1 },
      { t: 'סוג מבחן כש״ג חדש', admin: 1, m: 'fitness.typeCreate', fields: function () { return [{ n: 'name', l: 'שם', req: 1 }, { n: 'pullups', l: 'משקל מתח (%)', t: 'number', req: 1 }, { n: 'parallel_bars', l: 'משקל מקבילים (%)', t: 'number', req: 1 }, { n: 'trap_bar', l: 'משקל Trap Bar (%)', t: 'number', req: 1 }, { n: 'run150x2', l: 'משקל ריצת 300 מ׳ (%)', t: 'number', req: 1 }, { n: 'run3km', l: 'משקל ריצת 3 ק״מ (%)', t: 'number', req: 1 }]; }, build: function (x) { return { courseId: S.course.id, data: { name: x.name, weights: { pullups: x.pullups, parallel_bars: x.parallel_bars, trap_bar: x.trap_bar, run150x2: x.run150x2, run3km: x.run3km } } }; }, raw: 1 }] };

  /* qualification lifecycle (qualification-level: postpone / activate / due history; assignment-level: status update / exclusion request / review) */
  (function () { var q = D.qual;
    function act(label, cls, fn) { return h('button', { class: cls || 'secondary', type: 'button', text: label, onclick: fn }); }
    function reasonAct(title, label, cls, run, needDate) { return act(label, cls, function () { var dt = needDate ? h('input', { id: 'qpD', type: 'date' }) : null, rs = h('input', { id: 'qR' }); dialog(title, [needDate ? field('מועד חדש', dt) : null, field('סיבה (חובה)', rs)], function (msg) { if ((needDate && !dt.value) || !rs.value.trim()) { msg.textContent = 'כל השדות חובה.'; msg.className = 'msg err'; return false; } return run(dt ? dt.value : null, rs.value.trim()).then(function (z) { if (!z.ok) { msg.textContent = msgOf(z); msg.className = 'msg err'; return false; } toast('נשמר'); document.querySelectorAll('dialog').forEach(function (d0) { if (d0 !== document.querySelector('dialog:last-of-type')) d0.close(); }); reloadCur(); }); }, 'אישור', cls === 'danger'); }); }
    var reloadCur = function () { if (/^#\/completion\/qual$/.test(location.hash)) CompletionQueue('qual'); else Domain('qual'); };
    q.lists[0].click = function (x) { var out = h('div', { 'aria-live': 'polite' }), body = h('div', {}, [h('p', { class: 'muted', text: (x.completion_terms || '') + (x.target_date ? ' · יעד ' + fmtD(x.target_date) : '') + (x.active === false ? ' · לא פעילה' : '') }), h('div', { class: 'btns', style: 'margin-top:0' }, [act('היסטוריית מועדים', 'secondary', function () { out.replaceChildren(skeleton(1)); api('qual.dueHistory', { id: x.id }).then(function (r) { out.replaceChildren(); if (!r.ok) { out.append(errBox(r)); return; } if (!r.data.length) out.append(h('p', { class: 'muted', text: 'אין שינויי מועד.' })); r.data.forEach(function (e) { out.append(h('p', { class: 'muted', style: 'margin:4px 0;font-size:13px', text: fmtD(e.original_date) + ' ← ' + fmtD(e.new_date) + (e.reason ? ' · ' + e.reason : '') })); }); }); })]), out]);
      if (isAdmin()) body.append(h('div', { class: 'btns' }, [reasonAct('דחיית מועד יעד', 'דחיית מועד יעד', 'secondary', function (d, r) { return api('qual.postpone', { id: x.id, date: d, reason: r }); }, true), reasonAct(x.active === false ? 'הפעלת הסמכה' : 'השבתת הסמכה', x.active === false ? 'הפעלה' : 'השבתה', 'danger', function (d, r) { return api('qual.setActive', { id: x.id, active: x.active === false, reason: r }); })]));
      dialog(x.name, [body], function () { }, 'סגירה'); };
    q.lists.push({ h: 'שיוכי הסמכות (אישי-תפעולי)', m: 'qual.assignments', a: CID, empty: 'אין שיוכים.', row: function (a) { return [(a.soldier_name || sname(a.soldier_id)) + ' · ' + a.qualification_name, (a.status_label || a.status) + (a.completion_date ? ' · ' + fmtD(a.completion_date) : '') + (a.exclusion_status ? ' · פטור: ' + ({ requested: 'ממתין', approved: 'אושר', rejected: 'נדחה' }[a.exclusion_status] || a.exclusion_status) : ''), a.exclusion_status === 'requested' ? status('פטור ממתין', true) : null]; },
      click: function (a) { var body = h('div', {}), st = h('select', { id: 'qaS' }, [['pending', 'טרם החל'], ['in_progress', 'בתהליך'], ['completed', 'הושלם']].map(function (o) { return h('option', { value: o[0], text: o[1] }); })), cd = h('input', { id: 'qaC', type: 'date', value: fmtD(a.completion_date) }), nt = h('input', { id: 'qaN', value: a.notes || '' }), rs = h('input', { id: 'qaR' }); st.value = a.status;
        body.append(field('סטטוס', st), field('תאריך השלמה', cd), field('הערה', nt), field('סיבה (לא חובה)', rs));
        var d = dialog((a.soldier_name || '') + ' · ' + a.qualification_name, [body], function (msg) { var patch = { status: st.value, notes: nt.value }; if (cd.value) patch.completion_date = cd.value; return api('qual.update', { id: a.id, patch: patch, expected_updated_at: a.updated_at, reason: rs.value.trim() }).then(function (z) { if (!z.ok) { msg.textContent = msgOf(z) + (z.code === 'CONFLICT' ? ' (רעננו את המסך)' : ''); msg.className = 'msg err'; return false; } toast('עודכן'); reloadCur(); }); }, 'עדכון');
        body.append(h('div', { class: 'btns' }, [reasonAct('בקשת פטור', 'בקשת פטור', 'secondary', function (_d, r) { return api('qual.requestExclusion', { id: a.id, reason: r }); })]));
        if (isAdmin() && a.exclusion_status === 'requested') { var dc = h('select', { id: 'qeD' }, [h('option', { value: 'approve', text: 'אישור פטור' }), h('option', { value: 'reject', text: 'דחיית פטור' })]), en = h('input', { id: 'qeN' }); body.append(field('החלטה בבקשת פטור', dc), field('הערת החלטה', en), h('button', { class: 'secondary', type: 'button', id: 'qeGo', text: 'שמירת החלטה', onclick: function () { api('qual.reviewExclusion', { id: a.id, decision: dc.value, note: en.value }).then(function (z) { if (!z.ok) toast(msgOf(z), 'err'); else { toast('נשמר'); d.close(); reloadCur(); } }); } })); } return d; } });
    q.lists.push({ h: 'סיכום הסמכות (קבוצתי)', m: 'qual.summary', a: CID, view: function (d, box) { var rows = Array.isArray(d) ? d : (d.items || []); if (!rows.length) { box.append(emptyBox('אין הסמכות להצגה.')); return; } rows.forEach(function (r) { kv(box, [[r.name, r.assigned < 5 ? 'מדוכא (N<5)' : (r.completed + ' מתוך ' + r.assigned + ' (' + r.completion_percent + '%)')]]); }); } });
  })();

  /* ============ Batch 6 (#55): fitness grading admin, domain queues/summaries, course dashboard, meetings/tasks detail + audit repair, emergency orphans ============ */
  var FCOMP = [['pullups', 'מתח'], ['parallel_bars', 'מקבילים'], ['trap_bar', 'Trap Bar'], ['run150x2', 'ריצת 300 מ׳'], ['run3km', 'ריצת 3 ק״מ']], VEST = 'אפוד אישי 7 ק״ג';
  function bAct(label, cls, id, fn) { return h('button', { class: cls || 'secondary', type: 'button', id: id || null, text: label, onclick: fn }); }
  function errAt(msg, x) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; }
  /* --- fitness test types: weights (must total exactly 100), active, pull-up rule; reason required; never recomputes saved scores --- */
  function typeEditor(t, reload) {
    if (!isAdmin()) { toast('שינוי סוגי מבחן — למנהל בלבד', 'err'); return; }
    var inputs = {}, sum = h('p', { class: 'muted', id: 'ftSum', 'aria-live': 'polite' }), act = h('input', { id: 'fta', type: 'checkbox', style: 'width:auto;min-height:24px' }), vr = h('select', { id: 'ftv' }, [h('option', { value: '', text: 'ללא בחירה' }), h('option', { value: VEST, text: VEST })]), rs = h('input', { id: 'ftr' });
    act.checked = t.active !== false; vr.value = (t.variants && t.variants.pullups) || '';
    var nodes = FCOMP.map(function (c) { var i = h('input', { id: 'ftw_' + c[0], type: 'number', min: '0', max: '100', step: '1', inputmode: 'numeric', value: t.weights && t.weights[c[0]] !== undefined ? t.weights[c[0]] : '' }); inputs[c[0]] = i; i.addEventListener('input', upd); return field('משקל ' + c[1] + ' (%)', i); });
    function cur() { var w = {}; FCOMP.forEach(function (c) { if (inputs[c[0]].value !== '') w[c[0]] = Number(inputs[c[0]].value); }); return w; }
    function upd() { var w = cur(), tot = Object.keys(w).reduce(function (a, k) { return a + w[k]; }, 0); sum.textContent = 'סה״כ משקלים: ' + tot + '% (חייב להיות בדיוק 100)'; }
    upd();
    dialog('סוג מבחן: ' + t.name, [h('p', { class: 'muted', text: 'שינוי משקלים אינו מחשב מחדש ציונים שנשמרו — זאת רק בפעולת "חישוב מחדש" מפורשת על רשומה.' })].concat(nodes, [sum, field('פעיל', act), field('מתח — מסלול (בנים: רק אפוד 7 ק״ג)', vr), field('סיבה (חובה)', rs)]), function (msg) {
      if (!rs.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } var w = cur(), calls = [], old = JSON.stringify(t.weights || {});
      if (JSON.stringify(w) !== old) calls.push(['fitness.typeWeights', { id: t.id, weights: w, reason: rs.value.trim() }]);
      if (act.checked !== (t.active !== false)) calls.push(['fitness.typeActive', { id: t.id, active: act.checked, reason: rs.value.trim() }]);
      if (vr.value !== ((t.variants && t.variants.pullups) || '')) calls.push(['fitness.typeVariant', { id: t.id, component: 'pullups', variant: vr.value, reason: rs.value.trim() }]);
      if (!calls.length) { msg.textContent = 'לא בוצע שינוי.'; msg.className = 'msg err'; return false; }
      return calls.reduce(function (pr, c) { return pr.then(function (r) { return r && !r.ok ? r : api(c[0], c[1]); }); }, Promise.resolve(null)).then(function (x) { if (x && !x.ok) return errAt(msg, x); toast('נשמר'); reload(); });
    }, 'שמירה');
  }
  /* --- scoring version sheet: tables, DRAFT-only row edit and table add (approved versions are immutable) --- */
  function versionSheet(v, reload) {
    var box = h('div', {}), draft = v.status === 'DRAFT';
    box.append(h('p', { class: 'muted', text: (v.status === 'APPROVED' ? 'מאושרת' : v.status === 'DRAFT' ? 'טיוטה — לא בשימוש בחישוב' : 'הוחלפה') + (draft ? '' : ' — בלתי ניתנת לעריכה') }));
    (v.tables || []).forEach(function (t) { box.append(h('p', { text: (t.gender === 'M' ? 'בנים' : 'בנות') + ' · ' + (FCOMP.filter(function (c) { return c[0] === t.component; })[0] || ['', t.component])[1] + (t.variant ? ' · ' + t.variant : '') + ' · ' + t.rows + ' שורות' })); });
    if ((v.issues || []).length) box.append(h('p', { class: 'msg err', text: (v.issues || []).length + ' ממצאי מבנה — יש לתקן לפני אישור' }));
    if (draft && isAdmin()) box.append(h('div', { class: 'btns' }, [bAct('עריכת שורה בטבלה', 'secondary', 'fvEdit', function () { d.close(); rowEditor(v, reload); }), bAct('הוספת טבלה', 'secondary', 'fvAdd', function () { d.close(); tableAdder(v, reload); })]));
    var d = dialog(v.label, [box], function () { }, 'סגירה');
  }
  function rowEditor(v, reload) {
    var tsel = h('select', { id: 'fvT' }, [h('option', { value: '', text: 'בחרו טבלה…' })].concat((v.tables || []).map(function (t, i) { return h('option', { value: String(i), text: (t.gender === 'M' ? 'בנים' : 'בנות') + ' · ' + t.component + (t.variant ? ' · ' + t.variant : '') }); }))), rsel = h('select', { id: 'fvRow' }), sc = h('input', { id: 'fvS', type: 'number', step: 'any' }), fr = h('input', { id: 'fvF' }), to = h('input', { id: 'fvTo' }), rs = h('input', { id: 'fvR' }), rows = [];
    function pick() { var r = rows[rsel.value]; if (r) { sc.value = r.score; fr.value = r.from === '' ? '' : r.from; to.value = r.to === '' ? '' : r.to; } }
    tsel.addEventListener('change', function () { var t = v.tables[tsel.value]; rsel.replaceChildren(); if (!t) return; api('fitness.versions', { courseId: S.course.id, rowsFor: v.id }).then(function (r) { if (!r.ok) { toast(msgOf(r), 'err'); return; } var ver = r.data.filter(function (x) { return x.id === v.id; })[0] || {}; rows = (ver.table_rows || []).filter(function (x) { return x.gender === t.gender && x.component === t.component && x.variant === t.variant; }); rows.forEach(function (x, i) { rsel.append(h('option', { value: String(i), text: '#' + x.row_no + ' · ציון ' + x.score + ' · מ-' + (x.from === '' ? '—' : x.from) + ' עד ' + (x.to === '' ? '—' : x.to) })); }); pick(); }); });
    rsel.addEventListener('change', pick);
    dialog('עריכת שורה — ' + v.label, [field('טבלה', tsel), field('שורה', rsel), field('ציון', sc), field('מערך (מ-)', fr), field('עד', to), field('סיבה (חובה)', rs)], function (msg) {
      var r = rows[rsel.value]; if (!r) { msg.textContent = 'בחרו טבלה ושורה.'; msg.className = 'msg err'; return false; } if (!rs.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; }
      var patch = {}; if (String(sc.value) !== String(r.score)) patch.score = Number(sc.value); if (fr.value !== String(r.from)) patch.from_value = fr.value === '' ? '' : Number(fr.value); if (to.value !== String(r.to)) patch.to_value = to.value === '' ? '' : Number(to.value);
      if (!Object.keys(patch).length) { msg.textContent = 'לא בוצע שינוי.'; msg.className = 'msg err'; return false; }
      return api('fitness.editRow', { versionId: v.id, rowId: r.id, patch: patch, reason: rs.value.trim() }).then(function (x) { if (!x.ok) return errAt(msg, x); toast('השורה עודכנה'); reload(); });
    }, 'שמירת שורה');
  }
  function tableAdder(v, reload) {
    var g = h('select', { id: 'faG' }, [h('option', { value: 'M', text: 'בנים' }), h('option', { value: 'F', text: 'בנות' })]), c = h('select', { id: 'faC' }, FCOMP.map(function (x) { return h('option', { value: x[0], text: x[1] }); })), va = h('input', { id: 'faV' }), ta = h('textarea', { id: 'faRows', rows: '6', placeholder: 'שורה לכל טווח: ציון,מ-,עד  (לדוגמה 80,10,12)' }), rs = h('input', { id: 'faR' });
    dialog('הוספת טבלה — ' + v.label, [field('מגדר', g), field('רכיב', c), field('מסלול (אופציונלי)', va), field('שורות (ציון,מ-,עד)', ta), field('סיבה (חובה)', rs)], function (msg) {
      if (!rs.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } var rows = []; try { rows = ta.value.split('\n').map(function (l) { return l.trim(); }).filter(Boolean).map(function (l) { var p = l.split(',').map(function (x) { return x.trim(); }); if (p.length < 1 || p[0] === '' || isNaN(Number(p[0]))) throw new Error('שורה לא תקינה: ' + l); return { score: Number(p[0]), from: p[1] === undefined || p[1] === '' ? '' : Number(p[1]), to: p[2] === undefined || p[2] === '' ? '' : Number(p[2]) }; }); } catch (e) { msg.textContent = e.message; msg.className = 'msg err'; return false; }
      if (!rows.length) { msg.textContent = 'יש להזין שורות.'; msg.className = 'msg err'; return false; }
      return api('fitness.addTable', { versionId: v.id, data: { gender: g.value, component: c.value, variant: va.value.trim(), rows: rows, reason: rs.value.trim() } }).then(function (x) { if (!x.ok) return errAt(msg, x); toast('הטבלה נוספה' + ((x.data.issues || []).length ? ' — יש ' + x.data.issues.length + ' ממצאי מבנה' : '')); reload(); });
    }, 'הוספה');
  }
  D.fitadmin.lists.unshift({ h: 'סוגי מבחן כש״ג (לחיצה לעריכת משקלים/מסלול/פעילות)', m: 'fitness.types', a: CID, row: function (t) { return [t.name, 'משקלים: ' + Object.keys(t.weights || {}).map(function (k) { return ((FCOMP.filter(function (c) { return c[0] === k; })[0] || ['', k])[1]) + ' ' + t.weights[k]; }).join(' · '), status(t.active ? 'פעיל' : 'מושבת', !t.active)]; }, click: typeEditor });
  D.fitadmin.lists.forEach(function (l) { l.role = 'admin'; });
  D.fitadmin.lists[1].click = versionSheet;
  D.fitadmin.lists[1].h = 'גרסאות ניקוד (לחיצה לפרטים, עריכת שורות בטיוטה, הוספת טבלה)';
  /* --- recompute: explicit, reasoned, admin-only action on a single fitness record --- */
  var _rs = recordSheet; recordSheet = function (table, row, reload) {
    _rs(table, row, reload);
    if (table === 'FitnessTests' && isAdmin()) { var dl = document.querySelectorAll('dialog'), last = dl[dl.length - 1], btns = last && last.querySelector('.btns'); if (btns) btns.prepend(bAct('חישוב מחדש לפי הגרסה הפעילה', 'secondary', 'fcRe', function () { var rr = h('input', { id: 'fcReR' }); last.close(); dialog('חישוב מחדש של ציון', [h('p', { class: 'muted', text: 'הציון יחושב מחדש רק לרשומה זו, לפי גרסת הניקוד המאושרת הפעילה. הפעולה נרשמת ביומן.' }), field('סיבה (חובה)', rr)], function (msg) { if (!rr.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } return api('fitness.recompute', { id: row.id, reason: rr.value.trim() }).then(function (x) { if (!x.ok) return errAt(msg, x); toast('הציון חושב מחדש'); reload(); }); }, 'חישוב מחדש'); })); }
  };
  ['fitness'].forEach(function (k) { D[k].lists[0].click = function (x, reload) { recordSheet(TBL[k], x, reload); }; });
  /* --- exams: definitions with pass score (admin, reason) --- */
  D.exams.lists.push({ h: 'הגדרות מבחנים — ציון עובר (לחיצה לשינוי, מנהל)', m: 'exams.defs', a: CID, row: function (d) { return [d.name, 'ציון עובר: ' + (d.own_pass_score === null || d.own_pass_score === undefined ? (d.pass_score + ' (ברירת מחדל)') : d.own_pass_score)]; }, click: function (d, reload) {
    if (!isAdmin()) { toast('שינוי ציון עובר — למנהל בלבד', 'err'); return; } var ps = h('input', { id: 'dpS', type: 'number', min: '0', max: '100', step: '1', value: d.own_pass_score === null || d.own_pass_score === undefined ? '' : d.own_pass_score, placeholder: 'ריק = ברירת מחדל' }), rs = h('input', { id: 'dpR' });
    dialog('ציון עובר — ' + d.name, [field('ציון עובר (0–100)', ps), field('סיבה (חובה)', rs)], function (msg) { if (!rs.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } return api('exams.defPass', { id: d.id, pass: ps.value === '' ? '' : Number(ps.value), reason: rs.value.trim() }).then(function (x) { if (!x.ok) return errAt(msg, x); toast('נשמר'); reload(); }); }, 'שמירה'); } });
  /* --- navigation group summary (N>=5 suppression comes from the server) / readiness action queue --- */
  function navRow(box, g) { if (g.suppressed) { box.append(card(g.name || 'קבוצה', 'מדוכא — קבוצה קטנה מ-5 חיילים', null)); return; } box.append(card(g.name || 'קורס', 'חיילים ' + g.soldiers + ' · עם תוצאות ' + (g.soldiers_with_results == null ? 'פחות מ-5' : g.soldiers_with_results) + ' · תוצאות ' + (g.count == null ? 'פחות מ-5' : g.count) + ' · ממוצע ' + (g.mean_display || '—'), null)); }
  D.nav.lists.push({ h: 'סיכום קבוצתי', m: 'nav.groups', a: CID, view: function (d, box) { navRow(box, d.course || {}); (d.departments || []).forEach(function (x) { navRow(box, x); }); (d.teams || []).forEach(function (x) { navRow(box, x); }); } });
  D.readiness.lists.push({ h: 'תור פעולה — חניכים ללא סטטוס כשירות', m: 'readiness.notEntered', a: CID, empty: 'לכל החניכים הוזן סטטוס.', row: function (r) { return [sname(r.soldier_id) || r.soldier_id, 'לא הוזן סטטוס כשירות — לחיצה להזנה', null]; }, click: function (r) { location.hash = '#/d/readiness/0'; toast('בחרו את החניך בטופס "עדכון כשירות"'); } });
  /* --- course dashboard: overview, groups, compare courses, per-soldier trends --- */
  function num(x) { return x === null || x === undefined || isNaN(Number(x)) ? '—' : String(x); }
  /* a group row never prints a count or metric for a suppressed row (small group or complementary suppression); null/undefined never reach the screen */
  function groupRow(g) { var hid = g.suppressed || g.small_group || g.soldiers === null || g.soldiers === undefined; if (hid) return [g.name || 'קבוצה', 'מוסתר — קבוצה קטנה מ-5 חיילים או הסתרה משלימה', status('מוסתר', true)]; var nvs = g.navigation && !g.navigation.suppressed ? pctTxt(g.navigation.by_results) : 'מוסתר'; return [g.name, 'חניכים ' + g.soldiers + ' · נוכחות ' + pctTxt(g.attendance) + ' · ניווט ' + nvs, null]; }
  function pctTxt(x) { return x === null || x === undefined ? '—' : (Math.round(x * 10) / 10) + ''; }
  D.dash = { title: 'לוח קורס', forms: [], lists: [
    { h: 'סקירת קורס', m: 'dash.overview', a: CID, view: function (d, box) { if (d && (d.suppressed || d.small_group)) { box.append(h('p', { class: 'muted', role: 'status', text: 'נתוני הקורס מוסתרים: קבוצה קטנה מ-5 חיילים. לא מוצגים מדדים, ספירות או השוואות.' })); return; } var f = d.fitness || {}, mk = d.marksmanship || {}, nv = d.navigation || {}, at = d.attendance || {}; kv(box, [['חניכים (פעילים)', num(d.soldiers) + ' (' + num(d.active_soldiers) + ')'], ['כושר — ממוצע', f.suppressed ? 'מוסתר' : (f.mean_display || f.note || '—')], ['קליעה — ממוצע', (mk.suppressed ? 'מוסתר' : (mk.regular && mk.regular.mean_display)) || '—'], ['ניווט — ממוצע', nv.suppressed ? 'מוסתר' : (nv.mean_display || '—')], ['נוכחות מצטברת', at.suppressed ? 'מוסתרת' : (at.percent_display ? at.percent_display + '%' : '—')]]); } },
    { h: 'לפי מחלקה', m: 'dash.groups', a: function () { return { courseId: S.course.id, by: 'department' }; }, row: function (g) { return groupRow(g); } },
    { h: 'לפי צוות', m: 'dash.groups', a: function () { return { courseId: S.course.id, by: 'team' }; }, row: function (g) { return groupRow(g); } }],
    actions: [] };
  D.dash.lists.push({ h: 'השוואת קורסים (מנהל, 2–10 קורסים)', m: 'courses.list', a: function () { return {}; }, role: 'admin', view: function (cs, box) {
    var list = Array.isArray(cs) ? cs : [], checks = [], out = h('div', { 'aria-live': 'polite' }); if (list.length < 2) { box.append(emptyBox('נדרשים לפחות שני קורסים להשוואה.')); return; }
    list.forEach(function (c) { var ck = h('input', { type: 'checkbox', id: 'cmp_' + c.id, style: 'width:auto;min-height:24px' }); ck.dataset.id = c.id; checks.push(ck); box.append(h('label', { class: 'row', style: 'display:flex;gap:10px;align-items:center;min-height:44px' }, [ck, h('span', { text: c.name })])); });
    box.append(bAct('השוואה', 'primary', 'cmpGo', function () { var ids = checks.filter(function (x) { return x.checked; }).map(function (x) { return x.dataset.id; }); out.replaceChildren(skeleton(1)); api('dash.compareCourses', { courseIds: ids }).then(function (r) { out.replaceChildren(); if (!r.ok) { out.append(errBox(r)); return; } r.data.forEach(function (c) { out.append(c.suppressed || c.small_group ? card(c.name || 'קורס', 'מוסתר — קבוצה קטנה מ-5 חיילים', null) : card(c.name, 'חניכים ' + num(c.soldiers) + ' · ניווט ' + pctTxt(c.navigation) + ' · קליעה ' + pctTxt(c.marksmanship) + ' · נוכחות ' + pctTxt(c.attendance), null)); }); }); }), out); } });
  /* per-soldier trends (dash.trends) are intentionally NOT exposed in analytics: owner charter 2026-11-20 allows group-level analytics only. The server route is kept for an owner-approved disposition. */
  /* --- meetings: detail (meetings.get), tasks detail (tasks.get), integrity + audit repair --- */
  D.meetings.lists[0].click = function (m) { go('meeting/' + m.id); };   /* full reading screen (MeetingView) instead of a plain dialog */
  D.meetings.lists.push({ h: 'שלמות סיכומים (מנהל)', m: 'meetings.integrity', a: CID, view: function (d, box) { kv(box, [['פערי audit', d.audit_gap_count], ['יתומים', d.orphan_count]]); if (!(d.audit_gaps || []).length) { box.append(h('p', { class: 'muted', text: 'אין פערי ביקורת.' })); return; } (d.audit_gaps || []).forEach(function (g) { var gid = g.id || g.meeting_id, rev = g.rev || g.revision || 1; box.append(card('סיכום ' + (g.subject || gid) + ' · גרסה ' + rev, 'חסר רישום ביקורת', null)); if (isAdmin()) box.append(bAct('תיקון פער ביקורת', 'secondary', 'mrFix_' + gid, function () { var rr = h('input', { id: 'mrR' }); dialog('תיקון פער ביקורת', [field('סיבה (חובה)', rr)], function (msg) { if (!rr.value.trim()) { msg.textContent = 'יש לציין סיבה.'; msg.className = 'msg err'; return false; } return api('meetings.auditRepair', { courseId: S.course.id, id: gid, rev: rev, reason: rr.value.trim() }).then(function (x) { if (!x.ok) return errAt(msg, x); toast('הפער תוקן'); Domain('meetings'); }); }, 'תיקון'); })); }); } });
  /* --- admin: emergency-contact orphan reconciliation (preview first, explicit cleanup, no contact values) --- */
  D.admin.lists.push({ h: 'התאוששות אנשי קשר לחירום יתומים (מנהל)', m: 'emergency.orphans', a: CID, role: 'admin', view: function (d, box) {
    kv(box, [['קבוצות יתומות', d.orphan_groups], ['רשומות יתומות', d.orphan_rows], ['קבוצות דו-משמעיות', d.ambiguous_groups], ['דורשות בדיקה ידנית', d.review_required_groups]]);
    if (d.orphan_rows > 0 && isAdmin()) box.append(bAct('ניקוי יתומים (פעולה בלתי הפיכה)', 'danger', 'orphApply', function () { dialog('ניקוי רשומות יתומות', [h('p', { text: 'יימחקו ' + d.orphan_rows + ' רשומות יתומות. לא יימחקו קבוצות דו-משמעיות או כאלה שדורשות בדיקה.' })], function (msg) { return api('emergency.orphans', { courseId: S.course.id, apply: true }).then(function (x) { if (!x.ok) return errAt(msg, x); toast('הניקוי בוצע'); Domain('admin'); }); }, 'ניקוי', true); })); else box.append(h('p', { class: 'muted', text: 'אין רשומות יתומות לניקוי.' })); } });
  /* --- admin: show cancelled records so they can be opened and restored (record.restore) --- */
  var SHOWC = false;
  ['fitness', 'nav', 'mk', 'exams', 'marches', 'readiness', 'events'].forEach(function (k) {
    var l = D[k].lists[k === 'mk' ? 1 : 0], base = l.a, row0 = l.row; D[k].actions = (D[k].actions || []).concat([{ t: 'הצגת/הסתרת רשומות מבוטלות', admin: 1, ok: 'התצוגה עודכנה', run: function () { SHOWC = !SHOWC; return Promise.resolve({ ok: true }); } }]);
    l.a = function () { var x = base(); if (!(isAdmin() && SHOWC)) return x; return k === 'nav' ? Object.assign({}, x, { includeCancelled: true }) : Object.assign({}, x, { opts: Object.assign({}, x.opts || {}, { includeCancelled: true }) }); };
    l.row = function (r) { var o = row0(r); if (r && r.record_status === 'cancelled') { o = o.slice(); o[1] = (o[1] || '') + ' · בוטלה'; o[2] = status('בוטלה', true); } return o; };
  });

  /* ============ Batch 7 (#56): reports builder, CSV import wizard, documents/links/evidence, OCR review, rule-based drafts, backup plan, migration ============ */
  function b7table(label, header, rows, cap) {
    var t = h('table', { class: 'b7t', 'aria-label': label }), hr = h('tr'); header.forEach(function (x) { hr.append(h('th', { scope: 'col', text: x })); }); t.append(h('thead', {}, [hr]));
    var tb = h('tbody'); rows.slice(0, cap || 200).forEach(function (r) { var tr = h('tr'); r.forEach(function (c) { tr.append(h('td', { text: c === null || c === undefined || c === '' ? '—' : (c === true ? 'כן' : c === false ? 'לא' : String(c)) })); }); tb.append(tr); }); t.append(tb);
    return h('div', { class: 'b7wrap', tabindex: '0', role: 'region', 'aria-label': label }, [t]);
  }
  /* an adapter that is not connected is shown as a BLOCKED state with the exact action required — never as success or a fake result */
  function blockedBox(r, action, always) {
    var nc = always || (r && (r.code === 'NOT_CONNECTED' || r.code === 'NOT_CONFIGURED'));
    return h('div', { class: 'msg err', role: 'alert' }, [h('strong', { text: nc ? 'חסום — אין חיבור: ' : 'שגיאה: ' }), h('span', { text: msgOf(r) }), nc ? h('p', { class: 'muted', text: 'פעולה נדרשת: ' + action }) : null]);
  }
  function reasonDlg(title, run, label) {
    var rs = h('input', { id: 'b7R' });
    dialog(title, [field(label || 'סיבה (חובה)', rs)], function (msg) { if (!rs.value.trim()) { msg.textContent = 'סיבה חובה.'; msg.className = 'msg err'; return false; } return run(rs.value.trim()).then(function (z) { if (!z.ok) { msg.textContent = msgOf(z); msg.className = 'msg err'; return false; } }); });
  }

  /* reports.build is intentionally NOT exposed: it returns per-soldier rows (names, personal numbers, individual scores). Owner charter 2026-11-20: analytics and tabular reporting are group-level only (N>=5 + complementary suppression). The group-safe course report stays reports.preview (above); operational per-soldier records live on the soldier card. */

  /* ---- CSV import wizard: parse in the browser -> map columns -> server dry-run -> per-row decisions -> explicit confirm -> commit / cancel ---- */
  var IMT = { soldiers: ['חיילים', [['personal_number', 'מספר אישי', 1], ['full_name', 'שם מלא', 1], ['gender', 'מגדר', 1], ['department', 'מחלקה', 1], ['team', 'צוות', 1], ['enlistment_date', 'תאריך גיוס']]],
    navigation: ['ניווטים', [['personal_number', 'מספר אישי', 1], ['test_date', 'תאריך', 1], ['navigation_type', 'סוג ניווט', 1], ['distance_km', 'מרחק (ק״מ)', 1], ['plan_score', 'ציון תכנון', 1], ['debrief_score', 'ציון תחקיר', 1], ['points_completed', 'נקודות שבוצעו', 1], ['points_total', 'סה״כ נקודות', 1]]],
    marksmanship: ['קליעה', [['personal_number', 'מספר אישי', 1], ['test_date', 'תאריך', 1], ['weapon_type', 'נשק', 1], ['distance_m', 'מרחק (מ׳)', 1], ['examiner_score', 'ציון מטווח'], ['ylm_score', 'ציון יל״מ'], ['weapon_zeroed', 'נשק מאופס (כן/לא)', 1]]],
    fitness: ['כש״ג', [['personal_number', 'מספר אישי', 1], ['test_date', 'תאריך', 1], ['test_type', 'סוג מבחן', 1], ['pullups', 'מתח'], ['parallel_bars', 'מקבילים'], ['trap_bar', 'Trap Bar'], ['run150x2', 'ריצת 300 מ׳'], ['run3km', 'ריצת 3 ק״מ']]],
    exams: ['מבחנים עיוניים', [['personal_number', 'מספר אישי', 1], ['exam', 'מבחן', 1], ['attempt', 'מועד', 1], ['attempt_date', 'תאריך מועד', 1], ['score', 'ציון', 1]]] };
  var IMST = { preview: 'ממתין לאישור', committed: 'בוצע', partial: 'בוצע חלקית', cancelled: 'בוטל' }, IMRS = { ok: 'תקין', error: 'שגיאה', conflict: 'סתירה — נדרשת החלטה', duplicate: 'כפילות — לא ייווצר', committed: 'נשמר', skipped: 'דולג' };
  function parseCsv(text) {
    text = String(text || '').replace(/^﻿/, ''); var first = text.split(/\r?\n/)[0] || '', delim = [',', ';', '\t'].map(function (d) { return [d, first.split(d).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var rows = [], row = [], cell = '', q = false, i, c;
    for (i = 0; i < text.length; i++) { c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true; else if (c === delim) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row); row = []; } else cell += c; }
    row.push(cell); if (row.some(function (x) { return x.trim() !== ''; })) rows.push(row); return rows;
  }
  function importJobDialog(jobId, reload) {
    var holder = h('div', { 'aria-live': 'polite' }), page = 0, dlg, state = { status: '' };
    function draw() {
      holder.replaceChildren(skeleton(2));
      api('import.preview', { id: jobId, page: page }).then(function (r) {
        holder.replaceChildren(); if (!r.ok) { holder.append(errBox(r, draw)); return; } var d = r.data; state.status = d.status; state.counts = d.counts;
        var tl = (IMT[d.target] || [d.target])[0];
        holder.append(h('p', { class: 'muted', id: 'imInfo', text: tl + ' · ' + (IMST[d.status] || d.status) + ' · ' + d.total + ' שורות' }));
        kv(holder, Object.keys(d.counts).filter(function (k) { return d.counts[k]; }).map(function (k) { return [IMRS[k] || k, d.counts[k]]; }));
        var fields = (IMT[d.target] || [0, []])[1].map(function (f) { return f[0]; });
        var body = d.rows.map(function (x) { var dc = x.decision || ''; return [x.row_no, IMRS[x.status] || x.status, (x.issues || []).join(' · '), fields.slice(0, 4).map(function (f) { var v = (x.data || {})[f]; return v === undefined ? '' : v; }).filter(function (v) { return v !== ''; }).join(' | '), dc === 'update' ? 'עדכון' : dc === 'skip' ? 'דילוג' : '']; });
        holder.append(b7table('שורות הייבוא', ['שורה', 'מצב', 'הערות', 'נתונים', 'החלטה'], body, 100));
        d.rows.filter(function (x) { return x.status === 'conflict'; }).forEach(function (x) {
          var sel = h('select', { id: 'imDec_' + x.row_no }, [h('option', { value: '', text: 'בחרו…' }), h('option', { value: 'update', text: 'עדכון הנתונים הקיימים' }), h('option', { value: 'skip', text: 'דילוג' })]); sel.value = x.decision || '';
          var st = h('span', { class: 'muted', role: 'status', id: 'imDecS_' + x.row_no });
          sel.addEventListener('change', function () { if (!sel.value) return; api('import.decide', { id: jobId, rowNo: x.row_no, decision: sel.value }).then(function (z) { st.textContent = z.ok ? 'נשמרה החלטה' : msgOf(z); }); });
          holder.append(h('div', { class: 'card', style: 'display:block' }, [h('h3', { text: 'שורה ' + x.row_no + ' — סתירה מול חייל קיים' }), h('p', { text: x.diff ? JSON.stringify(x.diff.changes || x.diff) : (x.issues || []).join(' · ') }), field('החלטה', sel), st]));
        });
        if (d.total > 100) holder.append(h('div', { class: 'btns' }, [bAct('הקודם', 'secondary', 'imPrev', function () { if (page > 0) { page--; draw(); } }), bAct('הבא', 'secondary', 'imNext', function () { if ((page + 1) * 100 < d.total) { page++; draw(); } })]));
        var open = d.status === 'preview' || d.status === 'partial';
        if (open) { holder.append(h('div', { style: 'display:flex;gap:10px;align-items:center;min-height:44px' }, [h('input', { type: 'checkbox', id: 'imConfirm', style: 'width:22px;min-height:22px' }), h('label', { for: 'imConfirm', text: 'אני מאשר/ת לבצע את הייבוא של השורות התקינות (לא יוחלף דבר ללא החלטה)', style: 'margin:0;font-weight:400' })]), h('div', { class: 'btns' }, [bAct('ביטול הייבוא', 'danger', 'imCx', function () { reasonDlg('ביטול ייבוא', function (rs) { return api('import.cancel', { id: jobId, reason: rs }).then(function (z) { if (z.ok) { toast('הייבוא בוטל'); draw(); if (reload) reload(); } return z; }); }); })])); }
        var ok = dlg && dlg.querySelector('button[type=submit]'); if (ok) { ok.hidden = !open; }
      });
    }
    dlg = dialog('בדיקת ייבוא', [holder], function (msg) {
      if (state.status !== 'preview' && state.status !== 'partial') return true;
      var cf = document.getElementById('imConfirm'); if (!cf || !cf.checked) { msg.textContent = 'יש לאשר במפורש לפני ביצוע.'; msg.className = 'msg err'; return false; }
      return api('import.commit', { id: jobId, confirm: true }).then(function (z) { if (!z.ok) { msg.textContent = msgOf(z); msg.className = 'msg err'; return false; } toast('בוצע: נוצרו ' + z.data.created + ', עודכנו ' + z.data.updated + ', נכשלו ' + z.data.failed + ', דולגו ' + z.data.skipped); if (reload) reload(); });
    }, 'אישור וביצוע');
    draw();
  }
  D.imports.lists[0].role = 'admin'; D.imports.lists[0].click = function (j) { importJobDialog(j.id, function () { Domain('imports'); }); };
  D.imports.lists[0].empty = 'אין עבודות ייבוא. אפשר להתחיל ייבוא חדש למעלה.';
  D.imports.lists.unshift({ h: 'ייבוא חדש מקובץ CSV (מנהל)', m: 'whoAmI', a: function () { return {}; }, role: 'admin', view: function (_d, box, reload) {
    var tsel = h('select', { id: 'imT' }, Object.keys(IMT).map(function (k) { return h('option', { value: k, text: IMT[k][0] }); })), file = h('input', { id: 'imFile', type: 'file', accept: '.csv,.tsv,.txt,text/csv' }), paste = h('textarea', { id: 'imPaste', rows: '4', placeholder: 'או הדביקו כאן טבלה (שורה ראשונה = כותרות)' }), out = h('div', { id: 'imMapBox', 'aria-live': 'polite' }), parsed = null;
    box.append(h('p', { class: 'muted', text: 'הקובץ נקרא בדפדפן בלבד; שום דבר לא נכתב עד אישור מפורש. לייצוא מ-Excel: שמירה כ-CSV (UTF-8). קובצי xlsx ישירים אינם נתמכים כאן.' }), field('סוג הנתונים', tsel), field('קובץ CSV', file), field('או הדבקה', paste), h('div', { class: 'btns' }, [bAct('קריאת הקובץ', 'primary', 'imParse', function () {
      var go = function (text) { var rows = parseCsv(text); out.replaceChildren(); if (rows.length < 2) { out.append(h('div', { class: 'msg err', role: 'alert', text: 'לא נמצאו כותרות ושורות נתונים.' })); return; } var hd = rows[0].map(function (x) { return x.trim(); }); if (hd.some(function (x) { return !x; }) || new Set(hd).size !== hd.length) { out.append(h('div', { class: 'msg err', role: 'alert', text: 'כותרות העמודות חייבות להיות ייחודיות ולא ריקות.' })); return; } if (rows.length - 1 > 1000) { out.append(h('div', { class: 'msg err', role: 'alert', text: 'עד 1000 שורות בכל ייבוא.' })); return; }
        parsed = { header: hd, rows: rows.slice(1) }; mapping(); };
      if (file.files && file.files[0]) { file.files[0].text().then(go); } else go(paste.value);
    })]), out);
    function mapping() {
      var t = tsel.value, fields = IMT[t][1], sels = {}, nm = h('input', { id: 'imName', value: (file.files && file.files[0] && file.files[0].name) || 'הדבקה' }), msg = h('div', { role: 'alert' });
      out.replaceChildren(h('p', { class: 'muted', role: 'status', text: 'נקראו ' + parsed.rows.length + ' שורות ו-' + parsed.header.length + ' עמודות. התאימו כל שדה לעמודה (שדות עם * הם חובה).' }));
      fields.forEach(function (f) { var s = h('select', { id: 'imMap_' + f[0] }, [h('option', { value: '', text: 'ללא' })].concat(parsed.header.map(function (c) { return h('option', { value: c, text: c }); }))); var guess = parsed.header.filter(function (c) { return c === f[0] || c === f[1]; })[0]; if (guess) s.value = guess; sels[f[0]] = s; out.append(field(f[1] + (f[2] ? ' *' : ''), s)); });
      var start = bAct('בדיקה מקדימה (לא נכתב כלום)', 'primary', 'imStart', function () {
        var map = {}, miss = []; fields.forEach(function (f) { if (sels[f[0]].value) map[f[0]] = sels[f[0]].value; else if (f[2]) miss.push(f[1]); });
        if (miss.length) { msg.textContent = 'שדות חובה ללא מיפוי: ' + miss.join(', '); msg.className = 'msg err'; return; }
        var rows = parsed.rows.map(function (r) { var o = {}; parsed.header.forEach(function (c, i) { o[c] = r[i] === undefined ? '' : r[i].trim(); }); return o; }); busy(start, true, 'בדיקה מקדימה (לא נכתב כלום)');
        api('import.start', { courseId: S.course.id, data: { target: t, file_name: nm.value, mapping: map, rows: rows } }).then(function (r) { busy(start, false, 'בדיקה מקדימה (לא נכתב כלום)'); if (!r.ok) { msg.textContent = msgOf(r); msg.className = 'msg err'; return; } parsed = null; out.replaceChildren(); paste.value = ''; file.value = ''; toast('הבדיקה המקדימה הושלמה'); importJobDialog(r.data.id, function () { Domain('imports'); }); });
      });
      out.append(field('שם קובץ לתיעוד', nm), msg, h('div', { class: 'btns' }, [start]));
    }
  } });

  /* ---- documents: list, link request (commander/admin) + admin review, upload/download (adapter-blocked), qualification evidence ---- */
  var LNK = { NavigationTests: ['ניווט', 'nav.list', function () { return { courseId: S.course.id }; }], FitnessTests: ['כש״ג', 'fitness.list', function () { return { courseId: S.course.id, opts: {} }; }], MarksmanshipTests: ['קליעה', 'mk.list', function () { return { courseId: S.course.id, opts: {} }; }], TheoreticalExamAttempts: ['מבחן עיוני', 'exams.attempts', function () { return { courseId: S.course.id }; }], ReadinessRecords: ['כשירות', 'readiness.list', function () { return { courseId: S.course.id, opts: {} }; }], SoldierEvents: ['אירוע/הישג', 'events.list', function () { return { courseId: S.course.id, opts: {} }; }], QualificationAssignments: ['הסמכה', 'qual.assignments', function () { return { courseId: S.course.id }; }] };
  var DLS = { pending: 'ממתין לאישור קישור', approved: 'מקושר', rejected: 'הקישור נדחה' };
  function recLabel(t, r) { return fmtD(r.test_date || r.attempt_date || r.event_date || r.start_date || r.completion_date || r.created_at) + ' · ' + (r.navigation_type_name || r.test_type_name || r.exam_name || r.qualification_name || r.status || r.event_type || r.id); }
  function docDialog(d, reload) {
    var nodes = [], out = h('div', { 'aria-live': 'polite' });
    var info = h('div'); kv(info, [['קובץ', d.can_open ? d.file_name : 'מטא-נתונים בלבד'], ['סוג מסמך', d.document_type], ['חייל', d.soldier_name || '—'], ['הועלה', fmtD(d.uploaded_at) + ' · ' + (d.uploaded_by || '')], ['מצב קישור', DLS[d.link_status] || 'לא מקושר'], ['מקושר ל', d.linked_table ? (LNK[d.linked_table] || [d.linked_table])[0] : '—']]); nodes.push(info);
    if (d.can_open) nodes.push(h('div', { class: 'btns', style: 'margin-top:0' }, [bAct('פתיחת הקובץ', 'secondary', 'dlOpen', function () { (C.download ? C.download(d.id, 'document') : api('docs.download', { id: d.id })).then(function (r) { out.replaceChildren(r.ok ? h('p', { id: 'dlDone', class: 'msg ok', role: 'status', text: C.download ? 'הקובץ הורד: ' + (r.filename || '') : 'הקובץ נפתח' }) : blockedBox(r, 'חיבור אחסון קבצים פרטי (Drive פרטי של המנהל) — טרם אושר.')); }); })]));
    if (d.can_open && d.soldier_id && (!d.link_status || d.link_status === 'rejected')) {
      var ts = h('select', { id: 'dlT' }, [h('option', { value: '', text: 'בחרו סוג רשומה…' })].concat(Object.keys(LNK).map(function (k) { return h('option', { value: k, text: LNK[k][0] }); }))), rs = h('select', { id: 'dlR' }, [h('option', { value: '', text: 'בחרו קודם סוג…' })]), msg = h('div', { role: 'alert' });
      ts.addEventListener('change', function () { rs.replaceChildren(h('option', { value: '', text: 'טוען…' })); if (!ts.value) { rs.replaceChildren(h('option', { value: '', text: 'בחרו קודם סוג…' })); return; } var spec = LNK[ts.value]; api(spec[1], spec[2]()).then(function (r) { var rows = r.ok ? (Array.isArray(r.data) ? r.data : (r.data.rows || r.data.items || [])).filter(function (x) { return x.soldier_id === d.soldier_id; }) : []; rs.replaceChildren(h('option', { value: '', text: rows.length ? 'בחרו רשומה…' : 'אין רשומות של החייל' })); rows.forEach(function (x) { rs.append(h('option', { value: x.id, text: recLabel(ts.value, x) })); }); }); });
      nodes.push(h('h3', { text: 'בקשת קישור לרשומה', style: 'font-size:15px;margin:12px 0 4px' }), field('סוג רשומה', ts), field('רשומה של אותו חייל', rs), msg, h('div', { class: 'btns' }, [bAct('שליחת בקשת קישור', 'primary', 'dlReq', function (ev) { if (!ts.value || !rs.value) { msg.textContent = 'בחרו סוג ורשומה.'; msg.className = 'msg err'; return; } var b = ev.currentTarget; busy(b, true, 'שליחת בקשת קישור'); api('docs.requestLink', { id: d.id, table: ts.value, recordId: rs.value }).then(function (r) { busy(b, false, 'שליחת בקשת קישור'); if (!r.ok) { msg.textContent = msgOf(r); msg.className = 'msg err'; return; } toast('בקשת הקישור נשלחה לאישור המנהל'); dlg.close(); if (reload) reload(); }); })]));
    } else if (d.can_open && !d.soldier_id) nodes.push(h('p', { class: 'muted', text: 'מסמך כללי (ללא חייל) — אי אפשר לבקש קישור לרשומה.' }));
    nodes.push(out); var dlg = dialog(d.can_open ? d.file_name : 'מסמך', nodes, function () { }, 'סגירה');
  }
  function linkReviewDialog(d, reload) {
    var note = h('textarea', { id: 'dlNote' }), dec = h('select', { id: 'dlDec' }, [h('option', { value: 'approve', text: 'אישור הקישור' }), h('option', { value: 'reject', text: 'דחייה (נדרשת הערה)' })]), info = h('div'); kv(info, [['מסמך', d.file_name || d.document_type], ['חייל', d.soldier_name || '—'], ['מבקש', d.uploaded_by], ['יעד', (LNK[d.linked_table] || [d.linked_table])[0]]]);
    dialog('בדיקת בקשת קישור', [info, field('החלטה', dec), field('הערה', note)], function (msg) { if (dec.value === 'reject' && !note.value.trim()) { msg.textContent = 'דחייה דורשת הערה.'; msg.className = 'msg err'; return false; } return api('docs.reviewLink', { id: d.id, decision: dec.value, note: note.value.trim() }).then(function (r) { if (!r.ok) { msg.textContent = msgOf(r); msg.className = 'msg err'; return false; } toast(dec.value === 'approve' ? 'הקישור אושר' : 'הקישור נדחה'); if (reload) reload(); }); });
  }
  D.docs = { title: 'מסמכים וקישורים', forms: [], actions: [{ t: 'העלאת מסמך', noViewer: 1, ok: 'המסמך הועלה', run: function () { return new Promise(function (res) {
      var file = h('input', { id: 'duFile', type: 'file', accept: '.pdf,.png,.jpg,.jpeg,.docx,.xlsx' }), sol = h('select', { id: 'duS' }, [h('option', { value: '', text: 'ללא (מסמך כללי)' })].concat(soldiersOpts().map(function (o) { return h('option', { value: o[0], text: o[1] }); }))), ty = h('input', { id: 'duT', placeholder: 'למשל: אישור רפואי' });
      dialog('העלאת מסמך', [field('קובץ', file), field('חייל', sol), field('סוג מסמך *', ty)], function (msg) { if (!file.files[0] || !ty.value.trim()) { msg.textContent = 'קובץ וסוג מסמך חובה.'; msg.className = 'msg err'; return false; } if (file.files[0].size > 8 * 1024 * 1024) { msg.textContent = 'הקובץ גדול מ-8MB.'; msg.className = 'msg err'; return false; }
        return new Promise(function (ok) { var fr = new FileReader(); fr.onload = function () { var b64 = String(fr.result).split(',')[1] || ''; api('docs.upload', { courseId: S.course.id, data: { soldier_id: sol.value, document_type: ty.value.trim(), file_name: file.files[0].name, mime_type: file.files[0].type, content_base64: b64 } }).then(function (r) { if (!r.ok) { msg.replaceChildren(r.code === 'VALIDATION' || r.code === 'FORBIDDEN' ? h('div', { class: 'msg err', role: 'alert', text: msgOf(r) }) : blockedBox(r, 'חיבור אחסון קבצים פרטי (Drive פרטי של המנהל) — טרם אושר.')); msg.className = ''; ok(false); } else { toast('המסמך הועלה'); ok(true); Domain('docs'); } }); }; fr.readAsDataURL(file.files[0]); }); });
      res({ ok: true, silent: true, data: {} }); }); } }],
    lists: [{ h: 'בקשות קישור ממתינות', m: 'docs.pendingLinks', a: CID, role: 'admin', empty: 'אין בקשות קישור ממתינות.', row: function (d) { return [(d.file_name || d.document_type) + ' · ' + (d.soldier_name || ''), 'יעד: ' + (LNK[d.linked_table] || [d.linked_table])[0] + ' · ' + (d.uploaded_by || ''), status('ממתין', true)]; }, click: function (d) { linkReviewDialog(d, function () { Domain('docs'); }); } },
      { h: 'מסמכים', m: 'docs.list', a: CID, empty: 'אין מסמכים. העלאה דורשת אחסון קבצים פרטי (טרם מחובר בהדגמה).', row: function (d) { return [(d.can_open ? d.file_name : 'מסמך') + ' · ' + (d.document_type || ''), (d.soldier_name || 'כללי') + ' · ' + fmtD(d.uploaded_at) + ' · ' + (DLS[d.link_status] || 'לא מקושר'), d.link_status === 'pending' ? status('ממתין', true) : null]; }, click: function (d) { docDialog(d, function () { Domain('docs'); }); } }] };
  D.imports.lists[2].click = function (d) { docDialog(d, function () { Domain('imports'); }); };
  /* qualification evidence: appended into the assignment dialog (docs.evidence / docs.attachEvidence) */
  (function () { var ql = D.qual.lists.filter(function (l) { return l.h === 'שיוכי הסמכות (אישי-תפעולי)'; })[0]; if (!ql || !ql.click) return; var orig = ql.click;
    ql.click = function (a, reload) {
      // Use the dialog returned by this editor; the first form DIV is its sticky
      // header, never a container for fields or evidence.
      var dlg = orig(a, reload), body = dlg && dlg.querySelector('form > .dlg-body');
      if (!body) return dlg;
      dlg.classList.add('qa-dialog');
      var list = h('div', { id: 'qeList', 'aria-live': 'polite' }),
        sel = h('select', { id: 'qeDoc', disabled: true }, [h('option', { value: '', text: 'טוען מסמכים…' })]),
        msg = h('div', { role: 'alert', id: 'qeMsg' }),
        evidence = h('details', { id: 'qaEvidence', class: 'qa-evidence' }),
        started = false;
      function alive() { return dlg.isConnected && dlg.open; }
      function loadEv() {
        list.replaceChildren(skeleton(1));
        api('docs.evidence', { assignmentId: a.id }).then(function (r) {
          if (!alive()) return;
          list.replaceChildren();
          if (!r.ok) { list.append(errBox(r, loadEv)); return; }
          if (!r.data.length) list.append(h('p', { class: 'muted', text: 'אין ראיות מצורפות.' }));
          r.data.forEach(function (e) { list.append(card(e.file_name || 'מסמך', fmtD(e.uploaded_at) + ' · ' + (e.uploaded_by || ''), null)); });
        });
      }
      var add = bAct('צירוף כראיה', 'secondary', 'qeAdd', function () {
        if (!sel.value || sel.disabled) return;
        busy(add, true, 'צירוף כראיה'); sel.disabled = true;
        api('docs.attachEvidence', { assignmentId: a.id, documentId: sel.value }).then(function (r) {
          if (!alive()) return;
          busy(add, false, 'צירוף כראיה'); sel.disabled = false; add.disabled = !sel.value;
          if (!r.ok) { msg.textContent = msgOf(r); msg.className = 'msg err'; return; }
          msg.textContent = 'הראיה צורפה'; msg.className = 'msg ok'; loadEv();
        });
      });
      add.disabled = true;
      sel.addEventListener('change', function () { add.disabled = !sel.value; });
      function loadDocs() {
        sel.disabled = true; add.disabled = true; msg.replaceChildren();
        sel.replaceChildren(h('option', { value: '', text: 'טוען מסמכים…' }));
        api('docs.list', { courseId: S.course.id, soldierId: a.soldier_id }).then(function (r) {
          if (!alive()) return;
          if (!r.ok) {
            sel.replaceChildren(h('option', { value: '', text: 'לא ניתן לטעון מסמכים' }));
            msg.replaceChildren(errBox(r, loadDocs)); return;
          }
          var ds = r.data.filter(function (d) { return d.can_open; });
          sel.replaceChildren(h('option', { value: '', text: ds.length ? 'בחרו מסמך…' : 'אין מסמכים זמינים של החייל' }));
          ds.forEach(function (d) { sel.append(h('option', { value: d.id, text: d.file_name })); });
          sel.disabled = !ds.length;
        });
      }
      evidence.append(h('summary', { text: 'ראיות (מסמכים מצורפים)' }), list, field('צירוף מסמך של החייל', sel), msg, h('div', { class: 'btns' }, [add]));
      evidence.addEventListener('toggle', function () {
        if (!evidence.open || started) return;
        started = true; loadEv(); loadDocs();
      });
      body.append(evidence);
      return dlg;
    }; })();

  /* ---- OCR review: provider is NOT connected -> start shows a blocked state; synthetic/real extracted rows are drafts reviewed one by one ---- */
  var FLB = {}; Object.keys(IMT).forEach(function (k) { IMT[k][1].forEach(function (f) { FLB[f[0]] = f[1].replace(' (כן/לא)', ''); }); });
  function fl(k) { return FLB[k] || k; }
  function ocrRowDialog(row, job, reload) {
    var fields = row.fields || {}, ins = {}, nodes = [], msg = h('div', { role: 'alert', id: 'ocMsg' });
    var sol = h('select', { id: 'ocS' }, [h('option', { value: '', text: 'בחרו חייל…' })].concat(soldiersOpts().map(function (o) { return h('option', { value: o[0], text: o[1] }); }))); sol.value = row.soldier_id || '';
    nodes.push(h('p', { class: 'muted', text: row.identity_certain ? 'זהות החייל זוהתה לפי מספר אישי מדויק.' : 'זהות החייל אינה וודאית — יש לבחור חייל' + ((row.candidates || []).length ? ' (מועמדים: ' + row.candidates.map(function (c) { return c.name; }).join(', ') + ')' : '') + '.' }), field('חייל', sol));
    Object.keys(fields).forEach(function (k) { var unc = (row.uncertain_fields || []).indexOf(k) !== -1, i = h('input', { id: 'ocF_' + k, value: typeof fields[k] === 'boolean' ? YES(fields[k]) : (fields[k] === null || fields[k] === undefined ? '' : fields[k]) }); ins[k] = i; nodes.push(field(fl(k) + (unc ? ' (לא ברור)' : ''), i)); });
    var cu = h('input', { type: 'checkbox', id: 'ocCU', style: 'width:22px;min-height:22px' });
    if ((row.uncertain_fields || []).length) nodes.push(h('div', { style: 'display:flex;gap:10px;align-items:center;min-height:44px' }, [cu, h('label', { for: 'ocCU', text: 'אני מאשר/ת במפורש את השדות הלא ברורים (' + row.uncertain_fields.map(fl).join(', ') + ')', style: 'margin:0;font-weight:400' })]));
    nodes.push(msg);
    var dlg;
    /* only fields the reviewer actually changed are sent: editing a field clears its 'uncertain' flag on the server, so untouched uncertain fields must stay uncertain until explicitly confirmed */
    function collect() { var f = {}; Object.keys(ins).forEach(function (k) { var b = typeof fields[k] === 'boolean', o = b ? YES(fields[k]) : (fields[k] === null || fields[k] === undefined ? '' : String(fields[k])); if (ins[k].value !== o) f[k] = b ? (ins[k].value === 'כן' ? true : ins[k].value === 'לא' ? false : ins[k].value) : ins[k].value; }); return f; }
    function patch() { var d = {}, f = collect(); if (Object.keys(f).length) d.fields = f; if (sol.value && sol.value !== (row.soldier_id || '')) d.soldier_id = sol.value; return d; }
    function done(r, t) { if (!r.ok) { msg.textContent = msgOf(r); msg.className = 'msg err'; return; } toast(t); dlg.close(); if (reload) reload(); }
    nodes.push(h('div', { class: 'btns' }, [bAct('שמירת תיקון', 'secondary', 'ocSave', function () { var d = patch(); if (!Object.keys(d).length) { msg.textContent = 'לא בוצע שינוי.'; msg.className = 'msg err'; return; } api('ocr.editRow', { id: row.id, data: d }).then(function (r) { done(r, 'התיקון נשמר'); }); }),
      bAct('אישור השורה', 'primary', 'ocApprove', function () { var d = patch(), save = function () { return Object.keys(d).length ? api('ocr.editRow', { id: row.id, data: d }) : Promise.resolve({ ok: true }); }; save().then(function (e) { if (!e.ok) { done(e); return; } api('ocr.approveRow', { id: row.id, confirm_uncertain: cu.checked }).then(function (r) { done(r, 'השורה אושרה ונוצרה רשומה'); }); }); }),
      bAct('דחיית השורה', 'danger', 'ocRej', function () { reasonDlg('דחיית שורת OCR', function (rs) { return api('ocr.rejectRow', { id: row.id, note: rs }).then(function (z) { if (z.ok) { toast('השורה נדחתה'); dlg.close(); if (reload) reload(); } return z; }); }); })]));
    dlg = dialog('שורת OCR — טיוטה בלבד', nodes, function () { }, 'סגירה');
  }
  function ocrJobDialog(jobId) {
    var holder = h('div', { 'aria-live': 'polite' }); function draw() { holder.replaceChildren(skeleton(2)); api('ocr.rows', { id: jobId }).then(function (r) { holder.replaceChildren(); if (!r.ok) { holder.append(errBox(r, draw)); return; } holder.append(h('p', { class: 'muted', id: 'ocInfo', text: 'יעד: ' + ({ navigation: 'ניווט', marksmanship: 'קליעה', fitness: 'כש״ג', exams: 'מבחנים עיוניים' }[r.data.job.target] || '') + ' · מצב: ' + ({ review: 'לבדיקה', no_provider: 'ללא ספק OCR', done: 'הושלם' }[r.data.job.status] || '') + ' · שורות: ' + r.data.rows.length + ' — כל שורה היא טיוטה שאינה נספרת עד אישור.' })); if (!r.data.rows.length) holder.append(emptyBox('אין שורות לבדיקה (ספק OCR לא מחובר — אין חילוץ אוטומטי).')); r.data.rows.forEach(function (x) { holder.append(card((x.soldier_name || 'זהות לא וודאית') + ' · ' + ({ draft: 'טיוטה', approved: 'אושרה', rejected: 'נדחתה' }[x.status] || x.status), Object.keys(x.fields || {}).map(function (k) { return fl(k) + ': ' + (typeof x.fields[k] === 'boolean' ? YES(x.fields[k]) : x.fields[k]); }).join(' · ') + ((x.uncertain_fields || []).length ? ' · לא ברור: ' + x.uncertain_fields.map(fl).join(', ') : ''), x.status === 'draft' ? status('לבדיקה', true) : null, x.status === 'draft' ? function () { ocrRowDialog(x, r.data.job, draw); } : null)); }); }); }
    dialog('משימת OCR', [holder], function () { }, 'סגירה'); draw();
  }
  D.ocr = { title: 'OCR לבדיקה (מנהל)', forms: [], actions: [],
    lists: [{ h: 'התחלת חילוץ ממסמך', m: 'docs.list', a: CID, role: 'admin', view: function (docs, box, reload) {
        var ok = (docs || []).filter(function (d) { return d.can_open && ['application/pdf', 'image/png', 'image/jpeg'].indexOf(d.mime_type) !== -1; }), ds = h('select', { id: 'ocD' }, [h('option', { value: '', text: ok.length ? 'בחרו מסמך…' : 'אין מסמכי PDF/תמונה' })].concat(ok.map(function (d) { return h('option', { value: d.id, text: d.file_name }); }))), ts = h('select', { id: 'ocT' }, [['navigation', 'ניווט'], ['marksmanship', 'קליעה'], ['fitness', 'כש״ג'], ['exams', 'מבחנים עיוניים']].map(function (o) { return h('option', { value: o[0], text: o[1] }); })), out = h('div', { id: 'ocOut', 'aria-live': 'polite' });
        box.append(h('p', { class: 'muted', text: 'ספק OCR טרם נבחר/אושר, ולכן אין חילוץ אוטומטי. שורות שמחולצות בעתיד הן טיוטות שמאושרות אחת-אחת.' }), field('מסמך', ds), field('יעד', ts), h('div', { class: 'btns' }, [bAct('התחלת חילוץ', 'primary', 'ocGo', function (ev) { if (!ds.value) { out.replaceChildren(h('div', { class: 'msg err', role: 'alert', text: 'בחרו מסמך.' })); return; } var b = ev.currentTarget; busy(b, true, 'התחלת חילוץ'); api('ocr.start', { courseId: S.course.id, data: { document_id: ds.value, target: ts.value } }).then(function (r) { busy(b, false, 'התחלת חילוץ'); out.replaceChildren(); if (!r.ok) { out.append(blockedBox(r, 'בחירה ואישור של ספק OCR וחיבור אחסון קבצים פרטי.')); return; } if (r.data.status === 'no_provider') { out.append(blockedBox({ code: 'NOT_CONFIGURED', message: r.data.message || 'ספק OCR לא הוגדר.' }, 'בחירה ואישור של ספק OCR (החלטת בעלים) וחיבורו.')); } else ocrJobDialog(r.data.id); }); })]), out); } },
      { h: 'משימות OCR', m: 'audit.list', a: function () { return { courseId: S.course.id, action: 'OCR_START' }; }, role: 'admin', empty: 'לא הופעלה משימת OCR.', row: function (a) { return ['משימה ' + String(a.record_id || '').slice(-6), fmtD(a.timestamp) + ' · ' + (a.actor_email || '')]; }, click: function (a) { ocrJobDialog(a.record_id); } },
      { h: 'OCR', m: 'whoAmI', a: function () { return {}; }, role: 'cmd', view: function (_d, box) { box.append(emptyBox('בדיקת OCR — למנהל בלבד.')); } }] };

  /* ai.draft / ai.drafts / ai.reviewDraft are intentionally NOT exposed: they generate and approve an individual per-soldier assessment, which the owner charter (2026-11-20) excludes from analytics. Group-only, N>=5 explainable insight stays in analytics.insights (תמונת מצב קבוצתית). */

  /* ---- backup restore plan (read-only) + migration (needs a private backup first) ---- */
  (function () { var bl = D.backup.lists[0]; bl.role = 'admin';
    var SERVER = !!(C && C.mode === 'server');
    function recoverDialog(m) { var reason = h('input', { id: 'rcReason' }), conf = h('input', { id: 'rcConfirm', dir: 'ltr', autocomplete: 'off' });
      dialog('התאוששות משחזור שלא הושלם', [h('p', { text: 'שחזור קודם נקטע. התאוששות מחזירה את המצב (נתונים וקבצים) שנשמר אוטומטית לפני אותו שחזור. כל המשתמשים יתנתקו.' }), field('סיבה (חובה)', reason), field('לאישור הקלידו RECOVER', conf)], function (msg) {
        if (conf.value.trim() !== 'RECOVER' || reason.value.trim().length < 5) { msg.textContent = 'יש להזין סיבה (5 תווים לפחות) ולהקליד RECOVER.'; msg.className = 'msg err'; return false; }
        return api('backup.recover', { id: m.id, data: { confirm: 'RECOVER', reason: reason.value.trim() } }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('ההתאוששות הושלמה — יש להיכנס מחדש'); setTimeout(function () { location.reload(); }, 900); }); }, 'התאוששות', true); }
    bl.click = function (b) {
      if (b.kind === 'restore') { if (SERVER && (b.status === 'restoring' || b.status === 'rollback_failed')) recoverDialog(b); return; }
      if (b.status !== 'ok') return;
      var out = h('div', { id: 'bkOut', 'aria-live': 'polite' }, [skeleton(1)]), reason = h('input', { id: 'bkReason' }), conf = h('input', { id: 'bkConfirm', dir: 'ltr', autocomplete: 'off' }), restoreBox = h('div', { id: 'bkRestoreBox', hidden: 'hidden' }, [h('p', { class: 'msg err', text: 'שחזור מחליף את הנתונים הנוכחיים בנתוני הגיבוי, מחזיר קבצי דוחות שאבדו או נפגעו (קבצים חדשים נשמרים), ומנתק את כל המשתמשים. נוצר גיבוי אוטומטי לפני השחזור.' }), field('סיבה (חובה)', reason), field('לאישור הקלידו RESTORE', conf)]);
      var vbtn = h('button', { class: 'secondary', type: 'button', id: 'bkVerify', text: 'אימות גיבוי', onclick: function (ev) { var bt = ev.currentTarget; busy(bt, true); api('backup.verify', { id: b.id }).then(function (r) { busy(bt, false); var old = document.getElementById('bkVerifyOut'); if (old) old.remove(); out.append(h('div', { id: 'bkVerifyOut', class: r.ok ? 'msg ok' : 'msg err', role: 'status', text: r.ok ? 'הגיבוי תקין: ' + r.data.rows + ' שורות · ' + ((r.data.files && r.data.files.count) || 0) + ' קבצים — סכומי ביקורת ואימות הצפנה עברו.' : msgOf(r) })); }); } });
      api('backup.plan', { id: b.id }).then(function (r) { out.replaceChildren(); if (!r.ok) { out.append(blockedBox(r, 'חיבור אחסון הגיבויים הפרטי (קריאת תמונת הגיבוי) — טרם אושר.', true)); return; }
        out.append(h('p', { class: 'muted', text: 'תכנית שחזור — קריאה בלבד, לא משנה כלום. טבלאות שלא ישוחזרו: ' + (r.data.excluded || []).join(', ') + (r.data.newer_than_app ? ' · הגיבוי חדש מגרסת הקוד!' : '') })); var ch = r.data.tables.filter(function (t) { return t.change !== 0; }); out.append(h('p', { id: 'bkDiff', text: ch.length ? 'טבלאות שישתנו: ' + ch.length + ' מתוך ' + r.data.tables.length : 'אין הבדלים בטבלאות הנתונים בין המצב הנוכחי לגיבוי.' })); if (ch.length) out.append(b7table('טבלאות שישתנו', ['טבלה', 'כעת', 'בגיבוי', 'שינוי'], ch.map(function (t) { return [t.table, t.now, t.backup, t.change]; }), 80));
        var f = r.data.files; if (f) { out.append(h('p', { id: 'bkFiles', class: f.ok ? 'muted' : 'msg err', text: 'קבצי דוחות — בגיבוי: ' + f.count + ' · חסרים כעת: ' + f.missing + ' · פגומים כעת: ' + f.divergent + ' · חדשים שיישמרו: ' + f.newer_kept + (f.ok ? '' : ' · מערך הקבצים של הגיבוי אינו תקין — השחזור יידחה.') })); }
        if (SERVER && (!f || f.ok)) { restoreBox.hidden = false; restoreBox.removeAttribute('hidden'); } });
      dialog('גיבוי — ' + fmtD(b.started_at), [out, h('div', { class: 'btns', style: 'margin-top:8px' }, [vbtn]), restoreBox], function (msg) {
        if (restoreBox.hidden || restoreBox.hasAttribute('hidden')) return true;
        if (conf.value.trim() !== 'RESTORE' || reason.value.trim().length < 5) { msg.textContent = 'יש להזין סיבה (5 תווים לפחות) ולהקליד RESTORE.'; msg.className = 'msg err'; return false; }
        return api('backup.restore', { id: b.id, data: { confirm: 'RESTORE', reason: reason.value.trim() } }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('השחזור הושלם — יש להיכנס מחדש'); setTimeout(function () { location.reload(); }, 900); }); }, SERVER ? 'שחזור' : 'סגירה', SERVER); };
    if (SERVER) D.backup.actions.push({ t: 'מחיקת גיבויים ישנים', admin: 1, run: function () { return new Promise(function (res) {
      var keep = h('input', { id: 'pkKeep', type: 'number', inputmode: 'numeric', min: '3', max: '365', value: '7' }), conf = h('input', { id: 'pkConfirm', dir: 'ltr', autocomplete: 'off' }), prev = h('div', { id: 'pkPrev', 'aria-live': 'polite' });
      var pb = h('button', { class: 'secondary', type: 'button', id: 'pkDry', text: 'תצוגה מקדימה', onclick: function () { api('backup.prune', { keep: parseInt(keep.value, 10), dry_run: true }).then(function (r) { prev.replaceChildren(h('p', { class: r.ok ? 'muted' : 'msg err', text: r.ok ? 'יימחקו ' + r.data.would_expire + ' גיבויים ישנים; יישמרו ' + r.data.kept + '. גיבויי "לפני שחזור" לא נמחקים לעולם.' : msgOf(r) })); }); } });
      dialog('מחיקת גיבויים ישנים', [h('p', { text: 'נשמרים הגיבויים הידניים/היומיים החדשים ביותר (לפחות 3). מחיקה אינה הפיכה.' }), field('כמה גיבויים לשמור (3–365)', keep), h('div', { class: 'btns', style: 'margin-top:8px' }, [pb]), prev, field('לאישור הקלידו PRUNE', conf)], function (msg) {
        if (conf.value.trim() !== 'PRUNE') { msg.textContent = 'לאישור יש להקליד PRUNE.'; msg.className = 'msg err'; return false; }
        return api('backup.prune', { keep: parseInt(keep.value, 10), confirm: 'PRUNE' }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('נמחקו ' + x.data.expired + ' גיבויים'); Domain('backup'); }); }, 'מחיקה', true); res({ ok: true, silent: true, data: {} }); }); } });
    D.backup.actions.push({ t: 'מיגרציית סכמה — מידע', admin: 1, run: function () { return new Promise(function (res) {
      dialog('מיגרציית סכמה — לא זמינה בגרסה זו', [h('p', { id: 'mgInfo', text: 'הרצת מיגרציה משנה טבלאות ועמודות ולכן אינה מופעלת מהממשק בגרסה זו. היא תתאפשר רק בשרת פרטי מאושר, לפי תכנית מיגרציה שנבדקה בנפרד (אבטחת מידע + בעלים). כאן לא מתבצעת שום קריאה לשרת.' }), h('p', { class: 'muted', text: 'לבדיקה לקריאה בלבד: תכנית שחזור מגיבוי (לחיצה על גיבוי ברשימה) ובדיקת מוכנות (Preflight).' })], function () { }, 'סגירה');
      res({ ok: true, silent: true, data: {} }); }); } });
  })();
  /* ---------- Access control (server mode only): approvals + users. Same engine/list helpers; data and enforcement are on the server. ---------- */
  var ROLE_HE = { admin: 'מנהל', commander: 'מפקד', viewer: 'צפייה בלבד', user: 'מפקד' };
  /* Cloudflare shared TEST: the admin hands the one-time enrolment link to the person (their own channel). The link works once, for 24 h, and is shown only here. */
  function enrollLinkDialog(name, token) { var link = location.origin + '/#enroll=' + token, inp = h('input', { id: 'enrLink', readonly: 'readonly', dir: 'ltr', value: link, 'aria-label': 'קישור הצטרפות' });
    dialog('קישור הצטרפות עבור ' + name, [h('p', { class: 'muted', text: 'שלחו את הקישור לאדם בערוץ שלכם (לא במייל ציבורי). הוא חד-פעמי, תקף 24 שעות, ולא יוצג שוב. ' + (C.cf ? 'המשתמש יבחר PIN אישי בן 4 ספרות.' : 'המשתמש יקבל קוד גישה ויגדיר אפליקציית אימות בטלפון.') }), inp], function () { inp.select(); try { navigator.clipboard.writeText(link); } catch (e) {} toast('הקישור הועתק'); return true; }, 'העתקת הקישור'); }
  D.access = { title: 'משתמשים ואישורי גישה', forms: [], lists: [
    { h: 'בקשות גישה ממתינות', m: 'gw:pending', a: function () { return {}; }, empty: 'אין בקשות ממתינות.', row: function (r) { return [r.name, (r.email ? 'אימייל ' + r.email : 'טלפון ' + r.phone) + ' · ' + fmtD(r.created_at)]; },
      click: function (r, reload) { var role = h('select', { id: 'acRole' }, [['commander', 'מפקד'], ['viewer', 'צפייה בלבד'], ['admin', 'מנהל']].map(function (o) { return h('option', { value: o[0], text: o[1] }); })), cs = h('select', { id: 'acCourse' }, S.courses.map(function (c) { return h('option', { value: c.id, text: c.name }); })),
        sc = h('select', { id: 'acScope' }, [h('option', { value: '', text: 'כל הקורס' }), h('option', { value: 'team', text: 'צוות מסוים' }), h('option', { value: 'department', text: 'מחלקה מסוימת' })]), un = h('select', { id: 'acUnit' }), unW = field('יחידה', un);
        function fillUnits() { un.replaceChildren(); unW.hidden = !sc.value; if (!sc.value) return; api('courses.org', { courseId: cs.value }).then(function (o) { if (!o.ok) return; (sc.value === 'team' ? o.data.teams : o.data.departments || []).forEach(function (x) { un.append(h('option', { value: x.id, text: x.name })); }); }); }
        sc.onchange = fillUnits; cs.onchange = fillUnits; unW.hidden = true;
        var dlg = dialog('אישור גישה: ' + r.name, [h('p', { class: 'muted', text: 'האישור חד-פעמי. ההרשאות נאכפות בשרת לפי תפקיד, קורס ויחידה.' }), field('תפקיד', role), field('קורס', cs), field('היקף', sc), unW], function (msg) { var grant = { role: role.value, courseIds: role.value === 'admin' ? ['*'] : [cs.value], unitIds: [] };
          if (role.value === 'commander' && sc.value) grant.scope = { type: sc.value, id: un.value };
          return api('gw:approve', { requestId: r.id, grant: grant }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast('המשתמש אושר'); reload(); if (x.enrollToken) enrollLinkDialog(r.name, x.enrollToken); }); }, 'אישור');
        var rj = h('button', { class: 'secondary', id: 'acReject', type: 'button', text: 'דחיית הבקשה', onclick: function () { api('gw:reject', { requestId: r.id }).then(function (x) { if (!x.ok) { toast(msgOf(x), 'err'); return; } dlg.close(); toast('הבקשה נדחתה'); reload(); }); } });
        dlg.querySelector('.btns').append(rj); } },
    { h: 'משתמשים רשומים', m: 'gw:users', a: function () { return {}; }, empty: 'אין משתמשים.', row: function (u) { return [u.name, (ROLE_HE[u.role] || u.role) + ' · ' + u.phone + (u.active ? '' : ' · מושבת') + (u.locked ? ' · נעול זמנית' : ''), status(u.active ? 'פעיל' : 'מושבת', !u.active)]; },
      click: function (u, reload) { var dg = dialog('ניהול משתמש: ' + u.name, [h('p', { class: 'muted', text: (ROLE_HE[u.role] || u.role) + ' · קורסים: ' + ((u.courseIds || []).join(', ') || '—') })], function (msg) { return api('gw:set-active', { targetUserId: u.id, active: !u.active }).then(function (x) { if (!x.ok) { msg.textContent = msgOf(x); msg.className = 'msg err'; return false; } toast(u.active ? 'המשתמש הושבת' : 'המשתמש הופעל'); reload(); }); }, u.active ? 'השבתת משתמש' : 'הפעלת משתמש', u.active);
        if (C.cf) dg.querySelector('.btns').append(h('button', { class: 'secondary', id: 'acReset', type: 'button', text: 'איפוס פרטי כניסה (טלפון אבד)', onclick: function () { api('gw:reset', { targetUserId: u.id }).then(function (x) { if (!x.ok) { toast(msgOf(x), 'err'); return; } dg.close(); reload(); enrollLinkDialog(u.name, x.enrollToken); }); } })); } }
  ] };
  if (C.mode === 'server') DOMAINS[2][1].push(['🔑', 'משתמשים ואישורי גישה', 'אישור בקשות, תפקידים והשבתה', 'd/access', true]);

  /* ============ Issue #65: quick task add (persistent +) and repeatable task rows in the meeting editor ============ */
  /* The server (src/Meetings.gs) already accepts up to 50 tasks per save with idempotency (client_key / request_id), optimistic version and scope checks; this is UX only. Tasks always live under a REAL, visible
     meeting. A quick add without a chosen meeting goes to the honest, visible summary "משימות שוטפות" of the signed-in user (created on first use through the normal meetings.save, listed in the meetings list). */
  var ONGOING = 'משימות שוטפות', MAX_TASKS_UI = 50, PRI = [['normal', 'רגילה'], ['low', 'נמוכה'], ['high', 'גבוהה'], ['urgent', 'דחופה']];
  function canCreateTasks() { return !(S.who && S.who.role === 'viewer'); }
  function newKey() { return 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function plusDays(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function ongoingKey() { return 'ongoing-' + String((S.who && S.who.email) || 'me').replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 50); }
  function metaOf(m) { return { subject: m.subject, meeting_at: String(m.meeting_at).slice(0, 16), participants: m.participants || '', summary: m.summary || '', decisions: m.decisions || '' }; }
  function assigneeSelect(id, opts, pre) { var sel = h('select', { id: id }, (opts.assignees || []).map(function (a) { return h('option', { value: a.email, text: a.name || a.email }); })); var me = S.who && S.who.email; sel.value = pre || ((opts.assignees || []).some(function (a) { return a.email === me; }) ? me : ((opts.assignees || [])[0] || {}).email) || ''; return sel; }
  /** Save ONE task through the existing meetings.save. Returns {ok, data|message}. Idempotent: a retry with the same client_key never creates a second task. One automatic retry on CONFLICT (fresh version). */
  function quickSaveTask(task, meetingId, opts) {
    function attempt(retry) {
      var pm = meetingId ? Promise.resolve({ ok: true, data: { id: meetingId } }) : api('meetings.list', CID()).then(function (r) { if (!r.ok) return r; var mine = (r.data || []).filter(function (m) { return m.subject === ONGOING && String(m.author_email).toLowerCase() === String(S.who.email).toLowerCase(); })[0]; return { ok: true, data: mine ? { id: mine.id } : null }; });
      return pm.then(function (p) {
        if (!p.ok) return p;
        if (!p.data) return api('meetings.save', { courseId: S.course.id, data: { request_id: ongoingKey(), subject: ONGOING, meeting_at: opts.now_local, participants: '', summary: 'סיכום אוטומטי להוספה מהירה של משימות שוטפות — נראה ברשימת הישיבות.', decisions: '', tasks: [task] } });
        return api('meetings.get', { id: p.data.id }).then(function (g) {
          if (!g.ok) return g; if (!g.data.can_edit) return { ok: false, message: 'אין הרשאה להוסיף משימה לסיכום הזה (רק כותב הסיכום או מנהל).' };
          var d = Object.assign({ id: g.data.id, expected_version: g.data.version, tasks: [task] }, metaOf(g.data));
          return api('meetings.save', { courseId: S.course.id, data: d }).then(function (r) { return !r.ok && r.code === 'CONFLICT' && !retry ? attempt(true) : r; });
        });
      });
    }
    return attempt(false);
  }
  function openQuickTask(opener) {
    if (!canCreateTasks()) { toast('צפייה בלבד — אי אפשר להוסיף משימה', 'err'); return; }
    var saving = false, dlg = h('dialog', { 'aria-labelledby': 'qtT', class: 'sheet' }), f = h('form', { novalidate: 'true' }), msg = h('div', { role: 'alert' }), added = h('p', { class: 'muted', 'aria-live': 'polite' }), count = 0, key = newKey(), lastTitle = '', ctxTxt = h('p', { class: 'muted', id: 'qtCtxTxt' });
    var title = h('input', { id: 'qtTitle', maxlength: '300', autocomplete: 'off', enterkeyhint: 'done' }), due = h('input', { id: 'qtDue', type: 'date', value: plusDays(7) }), pri = h('select', { id: 'qtPri' }, PRI.map(function (p) { return h('option', { value: p[0], text: p[1] }); })), who = h('select', { id: 'qtWho' }), ctx = h('select', { id: 'qtCtx' });
    var fT = field('כותרת המשימה *', title), fW = field('אחראי', who), fD = field('תאריך יעד (נדרש בשרת — ברירת מחדל שבוע)', due), fP = field('עדיפות', pri), fC = field('שיוך לסיכום ישיבה', ctx), opts = null;
    var save = h('button', { class: 'primary', type: 'submit', id: 'qtSave', text: 'שמירה' }), more = h('button', { class: 'secondary', type: 'button', id: 'qtMore', text: 'שמירה והוספת עוד' }), cancel = h('button', { class: 'secondary', type: 'button', text: 'סגירה', onclick: function () { dlg._req(); } });
    f.append(dlgHead(h('h2', { id: 'qtT', text: 'משימה חדשה' }), dlg), fT, fW, fD, fP, fC, ctxTxt, added, msg, h('div', { class: 'btns' }, [save, more, cancel])); dlg.append(f); document.body.append(dlg); dlgKit(dlg, f, { get disabled() { return saving; } });
    // Loading disables submission, not dismissal. Only an actual in-flight write locks dismissal.
    // A fast tap must not submit before the assignee/context options arrive.
    save.disabled = true; more.disabled = true; ctxTxt.textContent = 'טוען אפשרויות שיוך…';
    function setCtxTxt() { ctxTxt.textContent = ctx.value ? 'המשימה תישמר בסיכום הנבחר.' : 'המשימה תישמר תחת הסיכום "' + ONGOING + '" שלך (נוצר אוטומטית בפעם הראשונה ונראה ברשימת הישיבות).'; }
    Promise.all([api('meetings.options', CID()), api('meetings.list', CID())]).then(function (r) {
      if (!dlg.isConnected || !dlg.open) return;
      if (!r[0].ok) { msg.textContent = msgOf(r[0]); msg.className = 'msg err'; return; } opts = r[0].data;
      var tmp = assigneeSelect('x', opts), tv = tmp.value; who.replaceChildren.apply(who, [].slice.call(tmp.children)); who.value = tv;
      ctx.replaceChildren(h('option', { value: '', text: ONGOING + ' (ברירת מחדל)' })); (r[1].ok ? r[1].data : []).filter(function (m) { return String(m.author_email).toLowerCase() === String((S.who || {}).email).toLowerCase() && m.subject !== ONGOING; }).slice(0, 20).forEach(function (m) { ctx.append(h('option', { value: m.id, text: m.subject + ' · ' + fmtD(m.meeting_at) })); }); setCtxTxt(); save.disabled = false; more.disabled = false;
    });
    ctx.addEventListener('change', setCtxTxt);
    function submit(addMore) {
      if (save.disabled) return;
      clearErr(f); msg.textContent = ''; msg.className = ''; var t = title.value.trim(); if (!t) { fieldErr(fT, 'יש להזין כותרת.'); title.focus(); return; } if (!opts) { msg.textContent = 'הנתונים עדיין נטענים — נסו שוב.'; msg.className = 'msg err'; return; }
      if (!due.value) { fieldErr(fD, 'יש לבחור תאריך יעד.'); return; } if (t !== lastTitle) { key = newKey(); lastTitle = t; }     // same draft retried (e.g. after an error) keeps its key: the server never creates a second task
      saving = true; busy(save, true, 'שמירה'); more.disabled = true;
      quickSaveTask({ client_key: key, title: t, assignee_email: who.value, due_date: due.value, due_time: '', priority: pri.value, notes: '' }, ctx.value || '', opts).then(function (r) {
        saving = false; busy(save, false, 'שמירה'); more.disabled = false;
        if (!r.ok) { msg.textContent = msgOf(r) + ' הטיוטה נשמרה — אפשר לנסות שוב.'; msg.className = 'msg err'; return; }     // nothing is shown as saved until the server confirmed it
        count++; key = newKey(); lastTitle = ''; if (S.reloadTasks) S.reloadTasks();
        if (addMore) { title.value = ''; dlg._clean(); added.textContent = 'נשמרו ' + count + ' משימות. אפשר להוסיף עוד.'; title.focus(); toast('המשימה נשמרה'); } else { dlg.close(); toast(count > 1 ? 'נשמרו ' + count + ' משימות' : 'המשימה נשמרה'); }
      });
    }
    f.addEventListener('submit', function (e) { e.preventDefault(); submit(false); }); more.addEventListener('click', function () { submit(true); });
    dlg.addEventListener('close', function () { dlg.remove(); if (opener && opener.focus && document.contains(opener)) opener.focus(); }); dlg.showModal(); title.focus();
  }

  /* ---- meeting editor (new + edit): summary fields + repeatable task rows with a sticky "+ הוסף משימה" ---- */
  function MeetingEditor() {
    var editId = S.meetingEdit || null; S.meetingEdit = null; var holder = h('div', {}, skeleton(2)), reqId = rid();
    mount('more', [h('button', { class: 'back', type: 'button', onclick: function () { go('d/meetings'); }, text: '→ חזרה' }), h('h1', { class: 'page', text: editId ? 'עריכת סיכום ישיבה' : 'סיכום ישיבה חדש' }), holder], 'סיכום ישיבה');
    Promise.all([api('meetings.options', CID()), editId ? api('meetings.get', { id: editId }) : Promise.resolve({ ok: true, data: null })]).then(function (r) {
      if (!r[0].ok || !r[1].ok) { holder.replaceChildren(errBox(r[0].ok ? r[1] : r[0], function () { MeetingEditor(); })); return; } build(r[0].data, r[1].data);
    });
    function build(o, ex) {
      var version = ex ? ex.version : null, rows = [], f = h('form', { novalidate: 'true' }), msg = h('div', { role: 'alert' });
      var subj = h('input', { id: 'mtSubject', value: ex ? ex.subject : '' }), at = h('input', { id: 'mtAt', type: 'datetime-local', value: ex ? String(ex.meeting_at).slice(0, 16) : o.now_local }), part = h('input', { id: 'mtParts', value: ex ? ex.participants || '' : '' }), sum = h('textarea', { id: 'mtSummary' }), dec = h('textarea', { id: 'mtDec' }); sum.value = ex ? ex.summary || '' : ''; dec.value = ex ? ex.decisions || '' : '';
      var fS = field('נושא הישיבה *', subj), fA = field('תאריך ושעה *', at), list = h('div', { id: 'mtTasks', role: 'list' }), head = h('h2', { id: 'mtH', text: 'משימות' }), hint = h('p', { class: 'muted', text: 'לחיצה על Enter בכותרת משימה מוסיפה משימה נוספת. עד ' + MAX_TASKS_UI + ' משימות; משימה חדשה ללא כותרת לא תישמר.' });
      var add = h('button', { class: 'primary', type: 'button', id: 'mtAdd', text: '+ הוסף משימה', onclick: function () { addRow(null, true); } }), bar = h('div', { class: 'stickybar' }, [add]);
      var save = h('button', { class: 'primary', type: 'submit', id: 'mtSave', text: 'שמירת סיכום' });
      f.append(fS, fA, field('משתתפים', part), field('עיקרי הדברים', sum), field('קווים מנחים', dec), head, hint, list, bar, msg, h('div', { class: 'btns' }, [save, h('button', { class: 'secondary', type: 'button', text: 'ביטול', onclick: function () { go('d/meetings'); } })])); holder.replaceChildren(f);
      if (!ex) {   // continuity between meetings: the still-open tasks of earlier meetings are shown (read + one-click done) — never copied, so nothing is duplicated and each keeps its source meeting
        var prev = h('section', { id: 'mtPrev', class: 'mv-sec', hidden: '' });
        api('tasks.list', { courseId: S.course.id, opts: {} }).then(function (r) { if (!r.ok) return; var op = (r.data.tasks || []).filter(function (t) { return t.status === 'open' || t.status === 'in_progress' || t.status === 'waiting'; }).slice(0, 12); if (!op.length) return; prev.hidden = false;
          prev.replaceChildren(h('h2', { text: 'משימות פתוחות מישיבות קודמות (' + op.length + ')' }), h('p', { class: 'muted', text: 'לידיעה בלבד — המשימות נשארות בישיבת המקור ולא יועתקו לסיכום החדש.' }));
          op.forEach(function (t) { var row = h('div', { class: 'card', 'data-tid': t.id }); var btn = canCreateTasks() && t.can_complete !== false ? h('button', { class: 'secondary', type: 'button', text: 'סימון כבוצעה', onclick: function (e) { var b = e.currentTarget; busy(b, true); api('tasks.setStatus', { id: t.id, status: 'completed', note: '', expected_version: t.version }).then(function (x) { busy(b, false); if (!x.ok) { toast(x.code === 'CONFLICT' ? 'המשימה עודכנה בינתיים — רעננו' : msgOf(x), 'err'); return; } row.remove(); toast('המשימה סומנה כבוצעה'); }); } }) : null; row.append(h('div', {}, [h('h3', { text: t.title }), h('p', { text: (t.assignee_name || t.assignee_email || '') + (t.due_date ? ' · יעד ' + fmtD(t.due_date) : '') + ' · ' + (t.meeting_subject || '') })]), btn || h('span')); prev.append(row); }); });
        f.insertBefore(prev, head);
      }
      function visible() { return rows.filter(function (x) { return !x.removed; }); }
      function renumber() { var v = visible(); head.textContent = 'משימות (' + v.length + ')'; v.forEach(function (x, i) { x.legend.textContent = 'משימה ' + (i + 1); x.up.setAttribute('aria-label', 'העברת משימה ' + (i + 1) + ' למעלה'); x.down.setAttribute('aria-label', 'העברת משימה ' + (i + 1) + ' למטה'); x.rm.setAttribute('aria-label', 'הסרת משימה ' + (i + 1)); x.up.disabled = i === 0; x.down.disabled = i === v.length - 1; }); add.disabled = v.length >= MAX_TASKS_UI; }
      function addRow(ex2, focus, after) {
        if (visible().length >= MAX_TASKS_UI) { toast('מקסימום ' + MAX_TASKS_UI + ' משימות בסיכום', 'err'); return; }
        var n = rows.length, locked = ex2 && !(ex2.can && ex2.can.edit), x = { ex: ex2, key: ex2 ? '' : newKey(), removed: false }, legend = h('legend', { text: 'משימה' });
        var ti = h('input', { id: 'mtT' + n, class: 'mtTitle', maxlength: '300', value: ex2 ? ex2.title : '', 'aria-label': 'כותרת משימה', placeholder: 'כותרת המשימה', autocomplete: 'off', disabled: locked ? '' : null, enterkeyhint: 'next' }), as = assigneeSelect('mtW' + n, o, ex2 ? ex2.assignee_email : null), du = h('input', { id: 'mtD' + n, type: 'date', value: ex2 ? ex2.due_date : plusDays(7), 'aria-label': 'תאריך יעד' }), pr = h('select', { id: 'mtP' + n, 'aria-label': 'עדיפות' }, PRI.map(function (p) { return h('option', { value: p[0], text: p[1] }); })); pr.value = ex2 ? ex2.priority : 'normal';
        if (locked) { as.disabled = du.disabled = pr.disabled = true; }
        if (ex2 && as.value !== ex2.assignee_email) as.append(h('option', { value: ex2.assignee_email, text: ex2.assignee_name || ex2.assignee_email })), as.value = ex2.assignee_email;
        var up = h('button', { type: 'button', class: 'secondary ic', text: '↑', onclick: function () { move(x, -1); } }), down = h('button', { type: 'button', class: 'secondary ic', text: '↓', onclick: function () { move(x, 1); } }), rm = h('button', { type: 'button', class: 'secondary ic', text: '✕', onclick: function () { x.removed = true; x.el.hidden = true; renumber(); add.focus(); } });
        if (locked) { up.hidden = down.hidden = rm.hidden = true; }
        var el = h('fieldset', { class: 'taskrow', role: 'listitem' }, [legend, ti, h('div', { class: 'trow2' }, [as, du, pr]), h('div', { class: 'trow3' }, [up, down, rm]), locked ? h('p', { class: 'muted', text: 'משימה ' + (ex2.status_label || '') + ' — לא ניתנת לעריכה כאן.' }) : null]);
        Object.assign(x, { el: el, legend: legend, ti: ti, as: as, du: du, pr: pr, up: up, down: down, rm: rm, locked: locked }); rows.splice(after ? rows.indexOf(after) + 1 : rows.length, 0, x);
        if (after) after.el.after(el); else list.append(el); renumber();
        ti.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addRow(null, true, x); } });
        if (focus) { ti.focus(); el.scrollIntoView({ block: 'center' }); }
      }
      function move(x, dir) { var v = visible(), i = v.indexOf(x), y = v[i + dir]; if (!y) return; if (dir < 0) y.el.before(x.el); else y.el.after(x.el); var a = rows.indexOf(x), b = rows.indexOf(y); rows[a] = y; rows[b] = x; renumber(); (dir < 0 ? x.up : x.down).focus(); }
      if (ex) ex.tasks.filter(function (t) { return t.status !== 'cancelled'; }).forEach(function (t) { addRow(t, false); }); else addRow(null, false); renumber();
      f.addEventListener('submit', function (e) { e.preventDefault(); clearErr(f); msg.textContent = ''; msg.className = ''; var bad = false;
        if (!subj.value.trim()) { fieldErr(fS, 'יש להזין נושא.'); bad = true; } if (!at.value) { fieldErr(fA, 'יש לבחור תאריך ושעה.'); bad = true; }
        var tasks = [], dropped = 0; rows.forEach(function (x) {
          if (x.removed) { if (x.ex) tasks.push({ id: x.ex.id, remove: true }); return; } if (x.locked) return;
          var t = x.ti.value.trim(); if (!x.ex && !t) { dropped++; return; }
          if (!t) { fieldErr(x.el, 'יש להזין כותרת למשימה.'); bad = true; return; } if (!x.du.value) { fieldErr(x.el, 'יש לבחור תאריך יעד.'); bad = true; return; }
          var tk = { title: t, assignee_email: x.as.value, due_date: x.du.value, due_time: x.ex ? x.ex.due_time || '' : '', priority: x.pr.value, notes: x.ex ? x.ex.notes || '' : '' }; if (x.ex) tk.id = x.ex.id; else tk.client_key = x.key; tasks.push(tk); });
        if (bad) { var first = f.querySelector('.field.err input,.field.err textarea,.field.err select,fieldset.err input'); if (first) first.focus(); return; }
        var data = { subject: subj.value.trim(), meeting_at: at.value, participants: part.value.trim(), summary: sum.value, decisions: dec.value, tasks: tasks }; if (ex) { data.id = ex.id; data.expected_version = version; } else data.request_id = reqId;
        busy(save, true, 'שמירת סיכום'); add.disabled = true;
        api('meetings.save', { courseId: S.course.id, data: data }).then(function (r) {
          busy(save, false, 'שמירת סיכום'); renumber();
          if (!r.ok) {   // nothing is claimed as saved; every entered row stays on screen
            if (r.code === 'CONFLICT' && ex) { msg.className = 'msg err'; msg.textContent = 'הסיכום עודכן בינתיים על ידי משתמש אחר. הטיוטה שלכם נשמרה במסך. '; msg.append(h('button', { type: 'button', class: 'secondary', id: 'mtReload', text: 'טעינת הגרסה העדכנית (הטיוטה נשמרת)', onclick: function () { api('meetings.get', { id: ex.id }).then(function (g) { if (!g.ok) return; version = g.data.version; msg.className = 'msg'; msg.textContent = 'נטענה גרסה עדכנית — בדקו את הנתונים ושמרו שוב.'; }); } })); return; }
            msg.textContent = msgOf(r) + ' הטיוטה נשמרה — אפשר לנסות שוב.'; msg.className = 'msg err'; return; }
          toast((r.data && r.data.replayed) ? 'הסיכום כבר נשמר' : 'הסיכום נשמר' + (tasks.filter(function (t) { return !t.remove; }).length ? ' · ' + tasks.filter(function (t) { return !t.remove; }).length + ' משימות' : '')); go('d/meetings'); });
      });
    }
  }
