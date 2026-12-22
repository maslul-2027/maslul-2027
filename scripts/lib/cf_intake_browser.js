'use strict';
// Genuine clicks in separate authenticated and anonymous browser contexts. All values are invented.
const assert=require('assert/strict');
module.exports=async function checkIntake(browser,admin,base){
  const full='חניך טופס סינתטי', pn='991234567893';
  await admin.goto(base+'/#/soldiers');await admin.waitForSelector('button:has-text("קליטה בקישור")');
  await admin.getByRole('button',{name:'קליטה בקישור',exact:true}).click();
  await admin.waitForSelector('#intakeDep');
  await admin.selectOption('#intakeDep',{index:1});await admin.selectOption('#intakeTeam',{index:1});
  await admin.click('#intakeIssue');await admin.waitForSelector('#intakeLink');
  const url=await admin.locator('#intakeLink').inputValue();
  assert.ok(url.startsWith(base+'/intake-form.html#'));assert.equal(url.split('#')[1].length,43);
  const ctx=await browser.newContext({viewport:{width:320,height:844},locale:'he-IL'}), p=await ctx.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  try{
    await p.goto(url);await p.waitForSelector('#intakeForm:not([hidden])');
    for(const width of [320,390,414,768]){
      await p.setViewportSize({width,height:844});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow at '+width);
      const controls=await p.locator('#intakeForm input:not([type=checkbox]),#intakeForm select,#inSubmit').evaluateAll(els=>els.map(e=>e.getBoundingClientRect().height));
      assert.ok(controls.every(x=>x>=44),'mobile controls >=44px');
    }
    await p.fill('#inName',full);await p.fill('#inNumber',pn);await p.selectOption('#inGender','M');await p.fill('#inDate','2026-09-01');await p.fill('#inPakal','דוגמה');
    await p.fill('#inContactName','פרטי קשר מומצאים');await p.fill('#inRelation','קרוב');await p.fill('#inContactPhone','0000000000');await p.check('#inSynthetic');
    await p.click('#inSubmit');await p.waitForFunction(()=>document.querySelector('#intakeStatus').textContent.includes('הבקשה התקבלה בהצלחה'));
    assert.equal(await p.locator('#intakeForm').count(),0);assert.equal(new URL(p.url()).hash,'');
    await p.goto(url);await p.waitForFunction(()=>document.querySelector('#intakeStatus').textContent.includes('הקישור אינו תקף'));
    assert.equal(await p.locator('#intakeForm').isVisible(),false);
    await admin.reload();await admin.waitForSelector('#intakeIssue');
    assert.ok(!(await admin.evaluate(async name=>{let s=await window.appClient.api('soldiers.list',{courseId:window.__app.state.course.id});return s.data.some(x=>x.full_name===name);},full)),'not a soldier before approval');
    const row=admin.locator('#intakeRequests .card',{hasText:full});await row.waitFor();await row.getByRole('button',{name:'בדיקה ואישור'}).click();
    await admin.waitForSelector('dialog');assert.equal(await admin.locator('dialog input[readonly]').first().inputValue(),full);
    assert.ok((await admin.locator('dialog').innerText()).includes('פרטי קשר מומצאים'));
    await admin.getByRole('button',{name:'אישור ויצירת כרטיס',exact:true}).click();
    await admin.waitForURL(/#\/soldier\//);await admin.waitForFunction(name=>document.querySelector('#view').innerText.includes(name),full);
    await admin.reload();await admin.waitForFunction(name=>document.querySelector('#view').innerText.includes(name),full);
    assert.equal(await admin.evaluate(async name=>{let s=await window.appClient.api('soldiers.list',{courseId:window.__app.state.course.id});return s.data.filter(x=>x.full_name===name).length;},full),1);
    assert.deepEqual(errors,[]);
  }finally{await ctx.close();}
};
