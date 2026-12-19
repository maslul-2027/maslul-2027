'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const RK = require('./lib/reportkit_node.js');
const window = {};
new Function('window','RK',fs.readFileSync(path.join(__dirname,'../native/insight.js'),'utf8'))(window,RK);
const I = window.__insight, ok = data => ({ok:true,data});
const metric = v => ({by_results:v,by_soldier:99});
const R = {
  'dash.overview':ok({active_soldiers:30,completeness:{soldiers:30,navigation:{with_data:20,missing:10},fitness:{with_data:27,missing:3,suppressed:true},marksmanship:{with_data:5,missing:25},exams:{with_data:0,missing:30},attendance:{with_data:30,missing:0},readiness:{with_data:26,missing:4}}}),
  'dash.groups':ok([{id:'PRIVATE-ID-1',name:'מחלקה סינתטית א׳',soldiers:10,soldier_name:'PRIVATE-NAME',navigation:metric(84.24),fitness:{suppressed:true,by_results:92},marksmanship:metric(0),attendance:93},{id:'PRIVATE-ID-2',name:'PRIVATE-SMALL',soldiers:3,navigation:metric(99),attendance:99},{suppressed:true,name:'PRIVATE-HIDDEN',soldiers:10,navigation:metric(99)}]),
  'nav.summary':ok({count:20,mean_display:'84.2',note:'נתוני הדגמה בלבד'}), 'nav.groups':ok({course:{soldiers:30,soldiers_with_results:20},operational:[{name:'PRIVATE-OPERATIONAL'}]}),
  'fitness.summary':ok({count:10,mean_display:'81.5',by_component:{}}),
  'fitness.completion':ok({counts:{soldiers:30,complete:10,incomplete:20}}),
  'analytics.insights':ok({items:[{title:'מגמת דוגמה',text:'נמצאה מגמה מתועדת בנתוני ההדגמה',n:10,source:['synthetic'],caveat:'אין להסיק סיבתיות'}]})
};
const m = I.courseModel(R,{course:'קורס סינתטי בלבד',now:'2026-12-19T12:00:00Z'});
assert.equal(m.sectionCount,2);
assert.deepEqual(m.comparison,[['מחלקה סינתטית א׳',10,84.2,null,0,'93%'],['קבוצות מוסתרות',null,null,null,null,null]]);
assert.equal(m.coverage.find(x=>x.label==='ניווט').pct,67);
assert.equal(m.coverage.find(x=>x.label==='כש״ג').pct,null);
assert.equal(m.coverage.find(x=>x.label==='כשירות').pct,null);
assert.equal(m.coverage.find(x=>x.label==='מבחנים עיוניים').pct,0);
assert.equal(m.coverage.find(x=>x.label==='נוכחות').pct,100);
assert.ok(!JSON.stringify(m).includes('PRIVATE-'));
console.log('PASS: group projection, suppressions, zero vs missing, coverage and distinct domain count');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(),'course-review-'));fs.mkdirSync(out,{recursive:true});
const p=path.join(out,'course-review.pdf'), x=path.join(out,'course-review.xlsx');
fs.writeFileSync(p,Buffer.from(I.coursePdf(m,'all')));fs.writeFileSync(x,Buffer.from(I.courseXlsx(m,'all')));
const t=cp.execFileSync('pdftotext',['-layout',p,'-'],{encoding:'utf8'});
for(const word of ['שורה תחתונה','השוואת מחלקות','כיסוי נתונים']) assert.ok(t.includes(word),word);
assert.ok(!t.includes('PRIVATE-'));
const py=cp.execFileSync('python3',['-c',`import openpyxl,sys
w=openpyxl.load_workbook(sys.argv[1]);assert 'השוואת מחלקות' in w.sheetnames and 'כיסוי נתונים' in w.sheetnames
s=w['השוואת מחלקות'];assert s['C2'].value==84.2 and s['D2'].value in (None,'') and s['E2'].value==0
assert not any('PRIVATE-' in str(c.value) for s in w for row in s for c in row)
print('PASS: PDF and Excel use identical, safe group figures')`,x],{encoding:'utf8'});
console.log(py.trim(),out);
