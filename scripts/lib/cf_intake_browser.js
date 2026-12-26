'use strict';
// Genuine clicks in separate authenticated and anonymous browser contexts. All values are invented.
const assert=require('assert/strict');
module.exports=async function checkIntake(browser,admin,base){
  const full='חניך טופס סינתטי א', pn='991234567893', full2='חניך טופס סינתטי ב', pn2='991234567894';
  await admin.goto(base+'/#/soldiers');await admin.waitForSelector('button:has-text("קליטה בקישור")');
  await admin.getByRole('button',{name:'קליטה בקישור',exact:true}).click();
  await admin.waitForSelector('#intakeIssue');assert.match(await admin.locator('#intakeTemplateStatus').innerText(),/חסר מקור מאומת/);
  assert.equal(await admin.locator('#intakeDep').count(),0,'no separate department selector even on legacy fixture');await admin.selectOption('#intakeTeam','');
  await admin.click('#intakeIssue');await admin.waitForSelector('#intakeLink');
  const url=await admin.locator('#intakeLink').inputValue();
  assert.ok(url.startsWith(base+'/intake-form.html#'));assert.equal(url.split('#')[1].length,43);
  const ctx=await browser.newContext({viewport:{width:320,height:844},locale:'he-IL'}), p=await ctx.newPage();
  const ctx2=await browser.newContext({viewport:{width:390,height:844},locale:'he-IL'}), p2=await ctx2.newPage();
  const errors=[];p.on('pageerror',e=>errors.push(e.message));p2.on('pageerror',e=>errors.push(e.message));
  try{
    await p.goto(url);await p.waitForSelector('#intakeForm:not([hidden])');assert.match(await p.locator('#intakeTemplateStatus').innerText(),/חסר מקור מאומת/);
    for(const width of [320,390,414,768]){
      await p.setViewportSize({width,height:844});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no horizontal overflow at '+width);
      const controls=await p.locator('#intakeForm input:not([type=checkbox]),#intakeForm select,#inSubmit').evaluateAll(els=>els.map(e=>e.getBoundingClientRect().height));
      assert.ok(controls.every(x=>x>=44),'mobile controls >=44px');
    }
    await p.fill('#inName',full);await p.fill('#inNumber',pn);await p.selectOption('#inGender','M');await p.fill('#inDate','2026-09-01');assert.equal(await p.locator('#inPakal').count(),0);
    await p.fill('#inContactName','פרטי קשר מומצאים');assert.equal(await p.locator('#inRelation').count(),0);await p.fill('#inProfile_birth_date','2000-01-01');await p.selectOption('#inProfile_uniform_size','M');await p.selectOption('#inProfile_shirt_size','L');await p.selectOption('#inProfile_civil_license','יש');await p.fill('#inContactPhone','0000000000');await p.check('#inSynthetic');
    await p.click('#inSubmit');await p.waitForFunction(()=>document.querySelector('#intakeStatus').textContent.includes('הבקשה התקבלה לבדיקה'));
    assert.equal(await p.locator('#intakeForm').count(),0);assert.equal(new URL(p.url()).hash,'');
    await p2.goto(url);await p2.waitForSelector('#intakeForm:not([hidden])');
    await p2.fill('#inName',full2);await p2.fill('#inNumber',pn2);await p2.selectOption('#inGender','F');await p2.fill('#inContactName','איש קשר סינתטי');await p2.fill('#inContactPhone','0000000001');await p2.check('#inSynthetic');
    await p2.click('#inSubmit');await p2.waitForFunction(()=>document.querySelector('#intakeStatus').textContent.includes('הבקשה התקבלה לבדיקה'));
    assert.equal(new URL(p2.url()).hash,'');
    // Same group link accepts a second person, while a repeated identity is not inserted again.
    await p.goto(url);await p.waitForSelector('#intakeForm:not([hidden])');
    await p.fill('#inName','ניסיון כפול שלא יישמר');await p.fill('#inNumber',pn);await p.selectOption('#inGender','M');await p.fill('#inContactName','איש קשר סינתטי');await p.fill('#inContactPhone','0000000000');await p.check('#inSynthetic');
    await p.click('#inSubmit');await p.waitForFunction(()=>document.querySelector('#intakeStatus').textContent.includes('הבקשה התקבלה לבדיקה'));
    await admin.reload();await admin.waitForSelector('#intakeIssue');
    assert.ok(!(await admin.evaluate(async name=>{let s=await window.appClient.api('soldiers.list',{courseId:window.__app.state.course.id});return s.data.some(x=>x.full_name===name);},full)),'not a soldier before approval');
    await admin.locator('#intakeRequests .card',{hasText:full2}).waitFor();assert.equal(await admin.locator('#intakeRequests .card',{hasText:'ניסיון כפול שלא יישמר'}).count(),0);
    const row=admin.locator('#intakeRequests .card',{hasText:full});await row.waitFor();await row.getByRole('button',{name:'בדיקה ואישור'}).click();
    await admin.waitForSelector('dialog');assert.equal(await admin.locator('dialog input[readonly]').first().inputValue(),full);
    assert.ok((await admin.locator('dialog').innerText()).includes('פרטי קשר מומצאים'));assert.match(await admin.locator('dialog').innerText(),/מידת חולצה: L/);assert.doesNotMatch(await admin.locator('dialog').innerText(),/פק״ל/);
    await admin.selectOption('#intakeReviewTeam',{index:1});
    await admin.getByRole('button',{name:'אישור ויצירת כרטיס',exact:true}).click();
    await admin.waitForURL(/#\/soldier\//);await admin.waitForFunction(name=>document.querySelector('#view').innerText.includes(name),full);
    await admin.reload();await admin.waitForFunction(name=>document.querySelector('#view').innerText.includes(name),full);await admin.waitForSelector('#emBox .em-phone');assert.match(await admin.locator('#emBox .em-phone').innerText(),/000/);await admin.locator('#emBox summary').click();assert.match(await admin.locator('#emBox').innerText(),/2000-01-01/);assert.match(await admin.locator('#emBox').innerText(),/מידת חולצה\s*L/);assert.doesNotMatch(await admin.locator('#view').innerText(),/פק״ל/);await admin.getByRole('button',{name:'עריכת פרטים',exact:true}).click();await admin.waitForSelector('#emProfile_shirt_size');assert.equal(await admin.locator('#emProfile_shirt_size').inputValue(),'L');await admin.selectOption('#emProfile_shirt_size','XL');await admin.getByRole('button',{name:'שמירה',exact:true}).click();await admin.waitForFunction(()=>!document.querySelector('dialog[open]')&&document.querySelector('#emBox')?.textContent.includes('XL'));if(!await admin.locator('#emBox details').getAttribute('open')){if(!await admin.locator('#emBox details').evaluate(el=>el.open))await admin.locator('#emBox summary').click();}assert.match(await admin.locator('#emBox').innerText(),/מידת חולצה\s*XL/);
    assert.equal(await admin.evaluate(async name=>{let s=await window.appClient.api('soldiers.list',{courseId:window.__app.state.course.id});return s.data.filter(x=>x.full_name===name).length;},full),1);
    await admin.goto(base+'/#/intake-admin');await admin.waitForSelector('#intakeIssue');
    const second=admin.locator('#intakeRequests .card',{hasText:full2});await second.waitFor();
    await second.getByRole('button',{name:'בדיקה ואישור'}).click();await admin.waitForSelector('dialog');
    await admin.selectOption('#intakeReviewTeam',{index:2});
    await admin.getByRole('button',{name:'אישור ויצירת כרטיס',exact:true}).click();
    await admin.waitForURL(/#\/soldier\//);await admin.waitForFunction(name=>document.querySelector('#view').innerText.includes(name),full2);
    await admin.reload();await admin.waitForFunction(name=>document.querySelector('#view').innerText.includes(name),full2);
    assert.equal(await admin.evaluate(async name=>{let s=await window.appClient.api('soldiers.list',{courseId:window.__app.state.course.id});return s.data.filter(x=>x.full_name===name).length;},full2),1);
    assert.deepEqual(errors,[]);
  }finally{await ctx.close();await ctx2.close();}
};
