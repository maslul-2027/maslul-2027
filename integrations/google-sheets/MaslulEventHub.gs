/**
 * MASLUL 2027 — Google Sheets event-hub PoC ONLY.
 * BOUND to the TEST master spreadsheet. Not deployed, not production-approved.
 * No military/personnel data. Uses NO authentication tokens or app PINs.
 *
 * Integration status: Local Sheets event creation and synthetic shooting ledger
 * only. Cloudflare/D1 sync must be implemented independently, reviewed and
 * authorized. Treat all calculated Sheet grades as drafts.
 */
function maslulSetting_(key) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value) throw new Error('Missing required TEST Script Property: ' + key);
  return value;
}

const MASLUL_TEST = Object.freeze({
  masterId: maslulSetting_('MASLUL_MASTER_ID'),
  eventsFolderId: maslulSetting_('MASLUL_EVENTS_FOLDER_ID'),
  templates: {
    'ניווט': maslulSetting_('MASLUL_NAV_TEMPLATE_ID'),
    'מבחן': maslulSetting_('MASLUL_EXAM_TEMPLATE_ID'),
    'יום קליעה': maslulSetting_('MASLUL_SHOOT_TEMPLATE_ID')
  },
  registries: { 'ניווט': 'ניווטים', 'מבחן': 'מבחנים', 'יום קליעה': 'ימי קליעה' },
  metadataTabs: { 'ניווט': 'אירוע', 'מבחן': 'מבחן', 'יום קליעה': 'יום קליעה' }
});

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('MASLUL TEST')
    .addItem('עבד בקשות לפתיחת אירוע', 'maslulProcessRequests')
    .addItem('רענן היסטוריית קליעה', 'maslulRefreshShootingJournal')
    .addToUi();
}

function maslulAssertSynthetic_() {
  const master = SpreadsheetApp.openById(MASLUL_TEST.masterId);
  const dir = DriveApp.getFolderById(MASLUL_TEST.eventsFolderId);
  if (!master.getName().includes('TEST') || !dir.getName().includes('TEST')) {
    throw new Error('BLOCKED: TEST-only harness. Real data is prohibited.');
  }
  return { master: master, folder: dir };
}

/**
 * Optional one-time installer; must be deliberately executed by an authorized
 * Google account. Trigger execution runs as its creator and therefore is NOT
 * reliable individual user attribution. Do not enable with real data or
 * anyone-with-link edit rights absent a separate security decision.
 */
function maslulInstallTest() {
  maslulAssertSynthetic_();
  const names = ScriptApp.getProjectTriggers().map(function (t) {
    return t.getHandlerFunction();
  });
  if (names.indexOf('maslulProcessRequests') < 0) {
    ScriptApp.newTrigger('maslulProcessRequests').timeBased().everyMinutes(5).create();
  }
  if (names.indexOf('maslulRefreshShootingJournal') < 0) {
    ScriptApp.newTrigger('maslulRefreshShootingJournal').timeBased().everyHours(1).create();
  }
  const master = SpreadsheetApp.openById(MASLUL_TEST.masterId);
  const req = master.getSheetByName('פתיחת אירוע');
  if (req) req.hideColumns(7); // technical UUID is never human-entered.
}

function maslulProcessRequests() {
  const env = maslulAssertSynthetic_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return;
  try {
    const queue = env.master.getSheetByName('פתיחת אירוע');
    if (!queue) throw new Error('Missing request queue');
    const props = PropertiesService.getScriptProperties();
    const last = Math.min(queue.getLastRow(), 120);
    if (last < 2) return;
    const values = queue.getRange(2, 1, last - 1, 7).getValues();
    values.forEach(function (row, idx) {
      const rowNumber = idx + 2;
      const type = String(row[0] || '').trim();
      const name = String(row[1] || '').trim();
      if (!type && !name) return;
      if (String(row[3]) === 'נוצר') return;
      if (!Object.prototype.hasOwnProperty.call(MASLUL_TEST.templates, type)) {
        queue.getRange(rowNumber, 4).setValue('שגיאה');
        queue.getRange(rowNumber, 6).setValue('יש לבחור מקצוע מהרשימה');
        return;
      }
      if (!name || name.length > 80) {
        queue.getRange(rowNumber, 4).setValue('שגיאה');
        queue.getRange(rowNumber, 6).setValue('שם אירוע נדרש, עד 80 תווים');
        return;
      }
      const date = row[2];
      if (!(date instanceof Date) || isNaN(date.getTime())) {
        queue.getRange(rowNumber, 4).setValue('שגיאה');
        queue.getRange(rowNumber, 6).setValue('יש להזין תאריך תקין');
        return;
      }
      try {
        let uuid = String(row[6] || '');
        if (!uuid) {
          uuid = Utilities.getUuid();
          queue.getRange(rowNumber, 7).setValue(uuid);
        }
        const key = 'maslul:test:created:' + uuid;
        let fileId = props.getProperty(key);
        if (!fileId) {
          const source = DriveApp.getFileById(MASLUL_TEST.templates[type]);
          const copy = source.makeCopy('אירוע — ' + type + ' — ' + name + ' | TEST', env.folder);
          fileId = copy.getId();
          // A crash between copy and this property still needs manual
          // orphan reconciliation; this is a PoC, not production idempotency.
          props.setProperty(key, fileId);
        }
        const fileUrl = 'https://docs.google.com/spreadsheets/d/' + fileId + '/edit';
        const eventFile = SpreadsheetApp.openById(fileId);
        const meta = eventFile.getSheetByName(MASLUL_TEST.metadataTabs[type]);
        if (!meta) throw new Error('The copied event lacks its metadata tab');
        meta.getRange('B3').setValue(name);
        meta.getRange(type === 'מבחן' ? 'B5' : 'B4').setValue(date)
          .setNumberFormat('dd/mm/yyyy');
        meta.getRange('A22').setValue('חזרה למרכז');
        meta.getRange('B22').setFormula('=HYPERLINK("https://docs.google.com/spreadsheets/d/' +
          MASLUL_TEST.masterId + '/edit","פתח מרכז")');

        maslulAppendRegistry_(env.master, type, name, date, fileUrl, uuid);
        queue.getRange(rowNumber, 4).setValue('נוצר');
        queue.getRange(rowNumber, 5).setFormula('=HYPERLINK("' + fileUrl + '","פתח אירוע")');
        queue.getRange(rowNumber, 6).setValue('TEST — טיוטה; טרם סונכרן ל-MASLUL');
      } catch (error) {
        queue.getRange(rowNumber, 4).setValue('שגיאה');
        queue.getRange(rowNumber, 6).setValue(String(error.message || error).slice(0, 180));
      }
    });
  } finally { lock.releaseLock(); }
}

function maslulAppendRegistry_(master, type, name, date, url, uuid) {
  const sheet = master.getSheetByName(MASLUL_TEST.registries[type]);
  if (!sheet) throw new Error('Missing registry for ' + type);
  // A UUID note prevents a duplicate registry row after retry.
  const key = 'MASLUL_TEST_UUID:' + uuid;
  const last = Math.max(sheet.getLastRow(), 4);
  const notes = sheet.getRange(4, 1, last - 3, 1).getNotes();
  if (notes.some(function (r) { return r[0] === key; })) return;
  const names = sheet.getRange(4, 1, last - 3, 1).getValues().map(function (r) { return r[0]; });
  const firstTemplate = names.indexOf('תבנית');
  const at = firstTemplate < 0 ? last + 1 : firstTemplate + 4;
  sheet.insertRowsBefore(at, 1);
  const label = '=HYPERLINK("' + url + '","פתח אירוע")';
  let values;
  if (type === 'ניווט') {
    values = [name, date, '', 'טיוטה', label, 'TEST — סינתטי'];
  } else if (type === 'מבחן') {
    values = [name, '', 'מועדים בתוך הקובץ', 'טיוטה', label, 'TEST — סינתטי'];
  } else {
    values = [name, date, 'טיוטה', 'בסיכום האירוע', label, 'TEST — סינתטי'];
  }
  sheet.getRange(at, 1, 1, 6).setValues([values]);
  sheet.getRange(at, 5).setFormula(label);
  sheet.getRange(at, 1).setNote(key);
  if (type !== 'מבחן') sheet.getRange(at, 2).setNumberFormat('dd/mm/yyyy');
}

/**
 * Read all TEST shooting-event workbooks and rebuild the single system ledger
 * used by the central 'היסטוריית קליעה' query.
 * No edits to event scores and no Cloudflare writes.
 */
function maslulRefreshShootingJournal() {
  const env = maslulAssertSynthetic_();
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return;
  try {
    const journal = env.master.getSheetByName('יומן ירי (מערכתי)');
    if (!journal) throw new Error('Missing shooting journal');
    const rows = [];
    const files = env.folder.getFilesByType(MimeType.GOOGLE_SHEETS);
    while (files.hasNext()) {
      const file = files.next();
      const title = file.getName();
      if (!title.includes('יום קליעה') || title.startsWith('תבנית')) continue;
      const spreadsheet = SpreadsheetApp.openById(file.getId());
      const metadata = spreadsheet.getSheetByName('יום קליעה');
      const participants = spreadsheet.getSheetByName('משתתפים');
      if (!metadata || !participants) continue;
      // Do not call a scheduled or draft range session a completed firing day.
      if (String(metadata.getRange('B8').getDisplayValue()).trim() !== 'הושלם') continue;
      const date = metadata.getRange('B4').getValue();
      if (!(date instanceof Date) || isNaN(date.getTime())) continue;
      const last = Math.min(participants.getLastRow(), 1000);
      if (last < 2) continue;
      const data = participants.getRange(2, 1, last - 1, 10).getValues();
      data.forEach(function (r) {
        const name = String(r[0] || '').trim();
        if (!name) return;
        const scope = [r[1], r[2]].filter(Boolean).join(' / ');
        const participated = String(r[3] || '');
        const score = typeof r[7] === 'number' && isFinite(r[7]) ? r[7] : '';
        rows.push([name, scope, date, participated, score, file.getUrl(), 'TEST סינתטי']);
      });
    }
    const clearCount = Math.max(0, journal.getLastRow() - 1);
    if (clearCount > 0) journal.getRange(2, 1, clearCount, 7).clearContent();
    if (rows.length) {
      journal.getRange(2, 1, rows.length, 7).setValues(rows);
      journal.getRange(2, 3, rows.length, 1).setNumberFormat('dd/mm/yyyy');
    }
    env.master.getSheetByName('היסטוריית קליעה').getRange('G2')
      .setValue('סנכרון TEST מקומי: ' + new Date().toISOString());
  } finally { lock.releaseLock(); }
}
