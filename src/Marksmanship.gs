/**
 * Marksmanship (קליעה) — multiple tests per soldier. Regular score and YLM (ירי לאחר מאמץ) are SEPARATE measures:
 * YLM never enters the regular marksmanship score/average. There is NO "hits out of rounds" field (spec).
 * ASSUMPTIONS (to confirm, see DECISIONS_NEEDED): scores are numeric 0–100 (the specification does not define the scale); weapon type is free text (no list approved).
 */
const Marksmanship = {
  /* Event metadata is course-scoped and immutable. Only its creator or an admin may reopen it.
     Existing result rows remain compatible; dates are derived from scored, active records. */
  eventView_(e, ctx) { return { id: e.id, name: e.name, event_date: Util.cellToIsoDate(e.event_date), notes: e.notes || '', own: String(e.created_by).toLowerCase() === ctx.email }; },
  event_(ctx, courseId, eventId) {
    const e = Db.get('MarksmanshipEvents', Util.str(eventId));
    if (!e || e.course_id !== courseId || (ctx.role !== ROLES.ADMIN && String(e.created_by).toLowerCase() !== ctx.email)) throw new AppError('NOT_FOUND', 'אירוע הקליעה לא נמצא.');
    return e;
  },
  events(ctx, courseId) {
    Records.guardCourse_(ctx, 'result.read', courseId);
    return Db.where('MarksmanshipEvents', function (e) { return e.course_id === courseId && (ctx.role === ROLES.ADMIN || String(e.created_by).toLowerCase() === ctx.email); }).map(function (e) { return Marksmanship.eventView_(e, ctx); }).sort(function (a, b) { return String(b.event_date).localeCompare(String(a.event_date)) || a.name.localeCompare(b.name); });
  },
  createEvent(ctx, courseId, data) {
    Records.guardCourse_(ctx, 'result.create', courseId);
    data = data || {}; ['name', 'event_date', 'notes', 'request_id'].forEach(function (k) { Soldiers.scalar_(data[k], k); });
    const req = Util.str(data.request_id), name = Util.str(data.name), date = Util.isoDate(Util.cellToIsoDate(data.event_date), 'תאריך האירוע'), notes = Mods.note_(data.notes, 500);
    if (!req || !name || name.length > 120) throw new AppError('VALIDATION', 'יש להזין שם אירוע תקין (עד 120 תווים).');
    return Locks.run(function () {
      Records.guardCourse_(ctx, 'result.create', courseId);
      const old = Db.where('MarksmanshipEvents', function (e) { return e.course_id === courseId && e.request_id === req; })[0];
      if (old) { if (String(old.created_by).toLowerCase() !== ctx.email) throw new AppError('VALIDATION', 'מזהה הבקשה כבר בשימוש.'); return { record: Marksmanship.eventView_(old, ctx), duplicate: true }; }
      const row = { id: Util.uuid(), course_id: courseId, name: name, event_date: date, notes: notes, request_id: req, created_at: Util.nowIso(), created_by: ctx.email };
      Db.insert('MarksmanshipEvents', row); Audit.log(ctx, { courseId: courseId, action: 'CREATE', table: 'MarksmanshipEvents', recordId: row.id, after: row });
      return { record: Marksmanship.eventView_(row, ctx), duplicate: false };
    });
  },
  createScore(ctx, courseId, data) {
    data = data || {}; Soldiers.scalar_(data.event_id, 'event_id'); if (!Util.str(data.event_id)) return Records.create(ctx, 'MarksmanshipTests', courseId, data); // legacy import/API compatibility
    return Locks.run(function () {
      Records.guardCourse_(ctx, 'result.create', courseId);
      const ev = Marksmanship.event_(ctx, courseId, data.event_id);
      return Records.create(ctx, 'MarksmanshipTests', courseId, Object.assign({}, data, { event_id: ev.id }));
    });
  },
  recordType: {
    editable: ['soldier_id', 'test_date', 'weapon_type', 'distance_m', 'examiner_score', 'weapon_zeroed', 'ylm_score', 'notes'],
    prepare(courseId, data, existing) {
      const s = Mods.availableSoldier_(courseId, data.soldier_id);
      const eventId = Util.str(data.event_id);
      if (eventId) {
        const e = Db.get('MarksmanshipEvents', eventId);
        if (!e || e.course_id !== courseId) throw new AppError('NOT_FOUND', 'אירוע הקליעה לא נמצא.');
        const score = Util.numOrNull(data.examiner_score, 'ציון המטווח');
        if (score === null || score < 0 || score > 100) throw new AppError('VALIDATION', 'יש להזין ציון מטווח בין 0 ל-100.');
        const dup = Db.where('MarksmanshipTests', function (r) { return r.event_id === eventId && r.soldier_id === s.id && r.record_status === RECORD_STATUS.ACTIVE && (!existing || r.id !== existing.id); })[0];
        if (dup) throw new AppError('VALIDATION', 'כבר נשמר ציון לחניך באירוע הזה. אפשר לעדכן את הרשומה הקיימת.');
        return { soldier_id: s.id, event_id: e.id, event_name: e.name, test_date: Util.cellToIsoDate(e.event_date), examiner_score: score, weapon_type: '', distance_m: '', weapon_zeroed: '', ylm_score: '', test_kind: 'regular', notes: Mods.note_(data.notes) };
      }
      const date = Util.isoDate(Util.cellToIsoDate(data.test_date), 'תאריך קליעה');
      Soldiers.scalar_(data.weapon_type, 'weapon_type'); const weapon = Util.str(data.weapon_type);
      if (!weapon || weapon.length > 50) throw new AppError('VALIDATION', 'סוג נשק חובה (עד 50 תווים).');
      const dist = Util.numOrNull(data.distance_m, 'מרחק ירי');
      if (dist === null || dist <= 0 || dist > 2000) throw new AppError('VALIDATION', 'מרחק ירי חייב להיות מספר חיובי במטרים.');
      const sc = function (v, l) { const n = Util.numOrNull(v, l); if (n !== null && (n < 0 || n > 100)) throw new AppError('VALIDATION', l + ' חייב להיות בין 0 ל-100.'); return n; };
      const ex = sc(data.examiner_score, 'ציון המטווח'), ylm = sc(data.ylm_score, 'ציון יל״מ');
      if (ex === null && ylm === null) throw new AppError('VALIDATION', 'יש להזין ציון מטווח.');
      const zeroed = Mods.bool_(data.weapon_zeroed, 'הנשק מאופס');
      return { soldier_id: s.id, test_date: date, weapon_type: weapon, distance_m: dist, examiner_score: ex === null ? '' : ex, weapon_zeroed: zeroed, ylm_score: ylm === null ? '' : ylm,
        notes: Mods.note_(data.notes), test_kind: ex !== null && ylm !== null ? 'both' : (ex !== null ? 'regular' : 'ylm') };
    }
  },

  view_(r) { return { event_id: r.event_id || '', event_name: r.event_name || '', test_date: Util.cellToIsoDate(r.test_date), weapon_type: r.weapon_type, distance_m: r.distance_m === '' || r.distance_m === null || r.distance_m === undefined ? null : Number(r.distance_m), examiner_score: r.examiner_score === '' ? null : Number(r.examiner_score),
    weapon_zeroed: Util.isTrue(r.weapon_zeroed), ylm_score: r.ylm_score === '' ? null : Number(r.ylm_score), notes: r.notes || '', test_kind: r.test_kind }; },
  list(ctx, courseId, opts) { opts = opts || {}; Soldiers.scalar_(opts.eventId, 'eventId'); const rows = Mods.history(ctx, 'MarksmanshipTests', courseId, opts, 'test_date', function (r) { return Marksmanship.view_(r); }); return opts.eventId ? rows.filter(function (r) { return r.event_id === Util.str(opts.eventId); }) : rows; },

  /** The two measures are averaged separately. Rows MUST come from Snapshot. */
  aggregate_(rows) {
    const regular = Snapshot.mean_(rows, 'examiner_score'), ylm = Snapshot.mean_(rows, 'ylm_score');
    const sorted = rows.slice().sort(function (a, b) { return Util.cellToIsoDate(a.test_date) < Util.cellToIsoDate(b.test_date) ? -1 : 1; });
    const withEx = sorted.filter(function (r) { return Calc.hasScore(r.examiner_score); });
    const scored = sorted.filter(function (r) { return Calc.hasScore(r.examiner_score) || Calc.hasScore(r.ylm_score); });
    return { last_range_date: scored.length ? Util.cellToIsoDate(scored[scored.length - 1].test_date) : null, count: rows.length, regular: { count: withEx.length, mean: regular, mean_display: Util.display1(regular), last: withEx.length ? Calc.validNumber(withEx[withEx.length - 1].examiner_score) : null },
      ylm: { count: rows.filter(function (r) { return Calc.hasScore(r.ylm_score); }).length, mean: ylm, mean_display: Util.display1(ylm) },
      zeroed_last: sorted.length ? Util.isTrue(sorted[sorted.length - 1].weapon_zeroed) : null, note: rows.length ? '' : 'אין מספיק נתונים' };
  },
  summary(ctx, courseId, soldierId) { Records.guardCourse_(ctx, 'result.read', courseId); const rows = Snapshot.rows(ctx, 'MarksmanshipTests', courseId, { soldierId: Util.str(soldierId) }); return Util.str(soldierId) ? Marksmanship.aggregate_(rows) : Analytics.groupMarksmanship_(rows, Snapshot.soldiers(ctx, courseId, {}).length); }
};
