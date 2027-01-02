'use strict';
(function(){
  var $=function(id){return document.getElementById(id);}, form=$('intakeForm'), status=$('intakeStatus'), msg=$('inMsg'), btn=$('inSubmit'), token=location.hash.slice(1), pending=false;
  function show(el,t,c){el.textContent=t;el.className=c||'';}
  function request(path,body){return fetch('/intake/'+path,{method:'POST',credentials:'omit',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(function(r){return r.json();}).catch(function(){return{ok:false,code:'NETWORK',message:'אין תשובה מהשרת. אפשר לנסות שוב.'};});}
  function check(){
    show(status,'בודקים את תוקף הקישור…','card');form.hidden=true;
    if(!/^[A-Za-z0-9_-]{43}$/.test(token)){show(status,'הקישור אינו תקף. בקשו מהמנהל קישור חדש.','card err');return;}
    request('check',{token:token}).then(function(r){if(r.ok){status.hidden=true;form.hidden=false;$('inName').focus();return;}
      show(status,r.message||'הקישור אינו תקף.','card err');
      if(r.code==='NETWORK'){var retry=document.createElement('button');retry.type='button';retry.className='secondary';retry.textContent='בדיקה חוזרת';retry.onclick=check;status.append(retry);}
    });
  }
  form.addEventListener('submit',function(e){
    e.preventDefault();if(pending)return;
    var n=$('inContactName').value.trim(), ph=$('inContactPhone').value.trim(), profile={};
    if(!n||!ph){show(msg,'יש למלא שם ומספר טלפון של איש קשר לחירום.','message err');return;}
    [["national_id","תעודת זהות","text",12],["birth_date","תאריך לידה","date",10],["phone","טלפון אישי","tel",30],["address","כתובת","text",200],["mother_name","שם האם","text",100],["mother_phone","טלפון האם","tel",30],["father_name","שם האב","text",100],["father_phone","טלפון האב","tel",30],["civil_license","רישיון נהיגה אזרחי","select",50],["uniform_size","מידת מדים","select",30],["shirt_size","מידת חולצה","select",30],["discharge_date","תאריך שחרור","date",10]].forEach(function(f){var v=$('inProfile_'+f[0]).value.trim();if(v)profile[f[0]]=v;});
    var data={full_name:$('inName').value,personal_number:$('inNumber').value,gender:$('inGender').value,enlistment_date:$('inDate').value,contact:{name:n,phone:ph,profile:profile}};
    pending=true;btn.disabled=true;btn.textContent='שולחים…';show(msg,'','message');
    request('submit',{token:token,synthetic:$('inSynthetic').checked,data:data}).then(function(r){
      pending=false;btn.disabled=false;btn.textContent='שליחת בקשת קליטה';
      if(!r.ok){show(msg,r.code==='NETWORK'?'לא התקבל אישור מהשרת. נסו שוב עם אותם הפרטים — לא תיווצר בקשה כפולה.':r.message||'השליחה נכשלה.','message err');return;}
      if(r.submitted!==true){show(msg,'לא התקבל אישור שמירה. נסו שוב.','message err');return;}
      form.reset();form.remove();status.hidden=false;show(status,'הבקשה התקבלה לבדיקה. פרטים כפולים לא יוצרים כרטיס נוסף. אין צורך למלא שוב.','card success');token='';history.replaceState(null,'',location.pathname);
    });
  });
  check();
})();
