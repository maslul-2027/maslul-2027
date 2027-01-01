/* MASLUL 2027 — "הזנה" tab: the data-entry centre.
   It only LINKS to the entry screens that already exist (D.<domain>.forms — the same API, models, permissions and verification as before); nothing is copied.
   An entry is shown only if it exists in the domain table, the account may write (viewers get a read-only explanation) and the form is not admin-only for this account.
   "Recent" is kept in memory for this page session only (route ids, never data; no browser storage). */
  var EH_RECENT = [];
  var EH_ITEMS = [
    /* group entry — many soldiers, one screen */
    { id: 'nav-g', kind: 'g', dom: 'nav', re: /קבוצתית/, icon: '🧭', name: 'ניווט', desc: 'ציונים לכמה חניכים ברצף' },
    { id: 'maslul-fit-g', kind: 'g', dom: 'fitness', re: /בוחן מסלול — הזנה קבוצתית/, icon: '🏃', name: 'בוחן מסלול', desc: 'הזנת זמן וציון לכל המשתתפים' },
    { id: 'fit-g', kind: 'g', dom: 'fitness', re: /הזנה קבוצתית — כש״ג/, icon: '🏃', name: 'כש״ג', desc: 'הזנת תוצאות לכל המשתתפים' },
    { id: 'exam-g', kind: 'g', dom: 'exams', re: /קבוצתית/, icon: '📝', name: 'מבחנים עיוניים', desc: 'מועד א׳ / ב׳ / ג׳' },
    { id: 'mk-g', kind: 'g', dom: 'mk', re: /אירוע קליעה חדש/, icon: '🎯', name: 'קליעה', desc: 'פתיחת אירוע והזנת ציונים' },
    { id: 'qual-g', kind: 'g', dom: 'qual', re: /קבוצתי/, icon: '🎖', name: 'עדכון הסמכות', desc: 'עדכון הסמכה לכמה חניכים' },
    { id: 'att-g', kind: 'g', dom: 'attendance', event: true, re: /אירוע נוכחות חדש/, name: 'נוכחות — אירוע חדש', desc: 'פתיחת אירוע וסימון חסרים' },
    { id: 'mar-g', kind: 'g', dom: 'marches', event: true, re: /מסע חדש/, name: 'מסע חדש', desc: 'פתיחת מסע ורשימת משתתפים' },
    /* personal entry — one soldier / one event */
    { id: 'att-p', kind: 'p', dom: 'attendance', list: true, name: 'נוכחות — תיקון אישי', desc: 'בחרו אירוע קיים ומשתתף לעדכון' },
    { id: 'maslul-fit-p', kind: 'p', dom: 'fitness', re: /בוחן מסלול/, icon: '🏃', name: 'בוחן מסלול', desc: 'זמן וציון ידני' },
    { id: 'fit-p', kind: 'p', dom: 'fitness', re: /הזנת כש״ג — חניך בודד/, icon: '🏃', name: 'כש״ג', desc: 'מבחן אחד לחניך' },
    { id: 'nav-p', kind: 'p', dom: 'nav', re: /בודדת/, icon: '🧭', name: 'ניווט', desc: 'תוצאה אחת לחניך' },
    { id: 'exam-p', kind: 'p', dom: 'exams', re: /הזנת מועד/, icon: '📝', name: 'מבחן עיוני', desc: 'מועד אחד לחניך' },
    { id: 'mar-p', kind: 'p', dom: 'marches', list: true, name: 'מסעות — עדכון משתתף', desc: 'בחרו מסע קיים ועדכנו השתתפות' },
  ];
  function ehResolve(it) {
    var d = D[it.dom]; if (!d) return null;
    if (it.list) return d.lists && d.lists.length ? -1 : null;
    if (!d.forms) return null;
    for (var i = 0; i < d.forms.length; i++) { var f = d.forms[i]; if (it.re.test(f.t || '') && !(f.admin && !isAdmin()) && (it.kind === 'g' && !it.event ? !!f.screen : !f.screen)) return i; }
    return null;
  }
  function ehRoute(it, idx) { return 'd/' + it.dom + (it.list ? '' : '/' + idx); }
  function ehOpen(it, idx) { EH_RECENT = [it.id].concat(EH_RECENT.filter(function (x) { return x !== it.id; })).slice(0, 4); go(ehRoute(it, idx)); }
  function EntryHub() {
    var viewer = C.mode === 'server' && C.role === 'viewer';
    var items = viewer ? [] : EH_ITEMS.map(function (it) { var idx = ehResolve(it); return idx === null ? null : { it: it, idx: idx }; }).filter(Boolean);
    var nodes = [sectionHead('הזנות', 'בחרו פעולה קבוצתית או עדכון אישי')];
    if (viewer) { nodes.push(emptyBox('לחשבון צפייה אין הרשאת הזנה. אפשר לצפות בכרטיסי הלוחמים ובתובנות.')); mount('entry', nodes, 'הזנה'); return; }
    if (!items.length) { nodes.push(emptyBox('אין כרגע פעולות הזנה זמינות לחשבון זה.')); mount('entry', nodes, 'הזנה'); return; }
    var chosen='', search=h('input',{type:'search',id:'ehSearch',placeholder:'חיפוש בתחום שנבחר', 'aria-label':'חיפוש פעולות הזנה',autocomplete:'off'});
    var noMatch=h('p',{class:'muted',id:'ehNoMatch',role:'status',hidden:true,text:'לא נמצאה פעולה מתאימה.'});
    var searchWrap=h('div',{class:'eh-search eh-step',id:'ehSearchWrap',hidden:true},[field('חיפוש תחום',search),noMatch]);
    function tile(x, cls) { return h('button', { class: 'eh-tile ' + cls, type: 'button', id: 'eh_' + x.it.id, 'data-entry': x.it.id, onclick: function () { ehOpen(x.it, x.idx); } }, [h('span', { class: 'eh-ic', 'aria-hidden': 'true' }, [uiIcon(x.it.dom)]), h('span', { class: 'eh-tx' }, [h('strong', { text: x.it.name }), h('small', { text: x.it.desc })]), h('span', { class: 'arrow', 'aria-hidden': 'true', text: '←' })]); }
    var g=items.filter(function(x){return x.it.kind==='g';}),p=items.filter(function(x){return x.it.kind==='p';}),groups={
      g:h('section',{'aria-labelledby':'ehGH',class:'eh-sec',hidden:true},[h('h2',{id:'ehGH',class:'eh-h',text:'הזנה קבוצתית'}),h('div',{class:'eh-grid'},g.map(function(x){return tile(x,'eh-g');}))]),
      p:h('section',{'aria-labelledby':'ehPH',class:'eh-sec',hidden:true},[h('h2',{id:'ehPH',class:'eh-h',text:'הזנה אישית'}),h('div',{class:'eh-list'},p.map(function(x){return tile(x,'eh-p');}))])
    };
    function kindButton(kind,id,title,sub,icon,available){return h('button',{class:'eh-type',id:id,type:'button',disabled:!available,'aria-pressed':'false',onclick:function(){choose(kind);}},[h('span',{class:'eh-type-icon','aria-hidden':'true'},[uiIcon(icon)]),h('span',{class:'eh-type-text'},[h('strong',{text:title}),h('small',{text:sub})])]);}
    var gb=kindButton('g','ehTypeGroup','קבוצתית','אירוע או תוצאות למספר חניכים','people',g.length),pb=kindButton('p','ehTypePersonal','אישית','חניך אחד או תיקון השתתפות','entry',p.length);
    function destination(id,title,sub,icon,route){return h('button',{class:'eh-type',id:id,type:'button',onclick:function(){go(route);}},[h('span',{class:'eh-type-icon','aria-hidden':'true'},[uiIcon(icon)]),h('span',{class:'eh-type-text'},[h('strong',{text:title}),h('small',{text:sub})])]);}
    var types=h('div',{class:'eh-type-grid eh-four',role:'group','aria-label':'פעולות הזנה'},[gb,pb,completionAllowed()?destination('ehCompletion','השלמות','בדיקת נתונים חסרים','entry','completion'):null,destination('ehMore','תובנות','תרשימים ודוחות','insight','more')].filter(Boolean));
    var recWrap=h('section',{'aria-labelledby':'ehRecH',class:'eh-sec',hidden:true},[h('h2',{id:'ehRecH',class:'eh-h',text:'נפתחו לאחרונה'}),h('div',{class:'eh-chips',id:'ehRecentList'})]);
    nodes.push(types,searchWrap,recWrap,groups.g,groups.p);
    function choose(kind){
      chosen=kind;gb.setAttribute('aria-pressed',String(kind==='g'));pb.setAttribute('aria-pressed',String(kind==='p'));
      gb.classList.toggle('active',kind==='g');pb.classList.toggle('active',kind==='p');
      search.value='';searchWrap.hidden=false;
      var recent=EH_RECENT.map(function(id){return items.find(function(x){return x.it.id===id&&x.it.kind===kind;});}).filter(Boolean);
      recWrap.querySelector('#ehRecentList').replaceChildren.apply(recWrap.querySelector('#ehRecentList'),recent.map(function(x){return h('button',{class:'chip',type:'button','data-recent':x.it.id,text:x.it.name,onclick:function(){ehOpen(x.it,x.idx);}});}));
      recWrap.hidden=!recent.length;paint();
    }
    function norm(q) { return String(q || '').toLowerCase().replace(/[״׳\u0022\u0027–־-]/g, '').trim(); }
    function paint(){
      var words=norm(search.value).split(/\s+/).filter(Boolean),count=0;
      items.forEach(function(x){var label=norm(x.it.name+' '+x.it.desc+' '+(x.it.dom==='fitness'?'כושר כשג':x.it.dom==='marches'?'מסע מסעות':'')),yes=x.it.kind===chosen&&words.every(function(w){return label.includes(w);});var btn=groups[x.it.kind].querySelector('#eh_'+x.it.id);if(btn)btn.hidden=!yes;if(yes)count++;});
      groups.g.hidden=chosen!=='g'||!count;groups.p.hidden=chosen!=='p'||!count;
      noMatch.hidden=!chosen||count>0;
      recWrap.hidden=!chosen||!!words.length||!recWrap.querySelector('[data-recent]');
    }
    search.addEventListener('input',paint);
    mount('entry', nodes, 'הזנה');
  }
  window.EntryHub = EntryHub;

  /* Operational queue only. The server remains the authority for course and
     soldier scope, score rules, attendance, and qualification writes. */
  function completionAllowed() {
    return !!S.who && (S.who.role === 'admin' || S.who.role === 'commander') && C.role !== 'viewer';
  }
  function completionGroupCounts(c) {
    var total = Number.isInteger(c.soldiers) && c.soldiers >= 5 ? c.soldiers : null;
    var safe = function (n) { return Number.isInteger(n) && (n === 0 || n >= 5); };
    var split = total !== null && safe(c.complete) && safe(c.incomplete) && c.complete + c.incomplete === total;
    return { total: total === null ? '—' : total, complete: split ? c.complete : '—', incomplete: split ? c.incomplete : '—' };
  }
  function CompletionQueue(kind) {
    var tabs = {fitness:'כש״ג',qual:'הסמכות',attendance:'נוכחות',marches:'מסעות'};
    if (!completionAllowed()) { mount('entry',[sectionHead('רשימת השלמות',null),emptyBox('מסך תפעולי זה זמין רק למפקדים ולמנהלים מורשים.')],'השלמות'); return; }
    var cid=S.course.id, seq=0, rows=[], limit=40, current=null;
    var eventMode=kind==='attendance'||kind==='marches', march=kind==='marches';
    var search=h('input',{type:'search',id:'completionSearch',placeholder:'חיפוש לפי שם או צוות',autocomplete:'off'});
    var body=h('div',{id:'completionRows','aria-live':'polite'});
    var statusBox=h('p',{id:'completionStatus',role:'status',class:'muted'});
    var eventSel=h('select',{id:'completionEvent',disabled:true},[h('option',{value:'',text:'בחרו אירוע…'})]);
    var control=h('div',{class:'completion-actions'},[
      h('button',{type:'button',class:'secondary',id:'completionDomain',text:'פתיחת תחום '+tabs[kind],onclick:function(){go('d/'+kind);}}),
      h('button',{type:'button',class:'secondary',id:'completionRefresh',text:'רענון',onclick:function(){load();}})]);
    var root=h('section',{id:'completionQueue'},[
      sectionHead('רשימת השלמות','ניהול אישי לפי תחום ההרשאה שלך'),
      h('div',{class:'completion-tabs',role:'group','aria-label':'תחום השלמה'},Object.keys(tabs).map(function(k){return h('button',{type:'button',class:'secondary'+(k===kind?' active':''),'aria-pressed':String(k===kind),'data-completion-tab':k,text:tabs[k],onclick:function(){go('completion/'+k);}});})),
      h('p',{class:'muted',text:eventMode?'היעדרויות שתועדו באירוע. הרשימה אינה קביעה שנדרשת השלמה או שהשלמה טרם בוצעה.':kind==='fitness'?'פערים ברשומה האחרונה כפי שזוהו בשרת. חיווי ניקוד חסום אינו ציון נכשל.':'שיוכים פעילים שטרם הושלמו; פטורים שאושרו והסמכות מושבתות אינם מופיעים.'}),
      control,eventMode?field('אירוע',eventSel):null,field('חיפוש חניך',search),statusBox,body]);
    mount('entry',[h('button',{type:'button',class:'back',text:'→ חזרה להזנה',onclick:function(){go('entry');}}),root],'השלמות');
    function live(n){return root.isConnected&&S.course&&S.course.id===cid&&n===seq;}
    function call(method,extra){return api(method,Object.assign({courseId:cid},extra||{}),'fresh').then(function(r){if(!r.ok)throw r;return r.data;});}
    function list(v){if(!Array.isArray(v))throw {message:'התקבלה רשימה לא תקינה.'};return v;}
    function fail(e,n){if(!live(n))return;rows=[];statusBox.textContent='לא ניתן לאמת את הרשימה.';body.replaceChildren(errBox(e,load));}
    function rosterMap(v){var map=Object.create(null);list(v).forEach(function(s){if(s.active===true&&s.record_status!=='cancelled')map[s.id]=s;});return map;}
    function mapRow(r,s,title,detail,action){return {sid:r.soldier_id,title:title,name:s.full_name,group:[s.department_name,s.team_name].filter(Boolean).join(' · '),detail:detail,action:action};}
    function paint(){
      var q=search.value.trim().toLowerCase(),filtered=rows.filter(function(r){return (r.name+' '+r.group+' '+r.title+' '+r.detail).toLowerCase().includes(q);});
      statusBox.textContent=filtered.length+' רשומות'+(q?' תואמות לחיפוש':'')+' · בתחום ההרשאה שלך';
      body.replaceChildren();
      if(eventMode&&current)body.append(h('button',{type:'button',class:'secondary',id:'completionParticipants',text:'פתיחת רשימת משתתפים / תיקון',onclick:function(){participantEditor(kind,current,readEvent);}}));
      if(!filtered.length){body.append(emptyBox(q?'אין תוצאות לחיפוש.':eventMode?'לא תועדו היעדרויות ברשומות הפעילות בתחום ההרשאה שלך.':'לא נמצאו פערי השלמה ברשומות הפעילות.'));return;}
      filtered.slice(0,limit).forEach(function(r){
        body.append(h('article',{class:'card completion-row','data-completion-sid':r.sid},[
          h('div',{class:'completion-copy'},[h('strong',{text:r.name}),h('small',{class:'muted',text:r.group}),h('b',{text:r.title}),h('p',{class:'muted',text:r.detail})]),
          h('div',{class:'completion-actions'},[h('button',{type:'button',class:'secondary',text:'כרטיס חניך',onclick:function(){go('soldier/'+r.sid);}}),r.action?h('button',{type:'button',class:'secondary',text:'עדכון הסמכה',onclick:r.action}):null])]));
      });
      if(filtered.length>limit)body.append(h('button',{type:'button',class:'secondary',text:'הצגת רשומות נוספות',onclick:function(){limit+=40;paint();}}));
    }
    search.addEventListener('input',function(){limit=40;if(statusBox.dataset.ready==='true')paint();});
    function begin(){var n=++seq;statusBox.dataset.ready='false';statusBox.textContent='טוען נתונים…';body.replaceChildren(skeleton(2));rows=[];limit=40;return n;}
    function done(r,n){if(!live(n))return;rows=r;statusBox.dataset.ready='true';paint();}
    function readEvent(){
      var n=begin(),id=eventSel.value;current=events.find(function(e){return e.id===id;})||null;
      if(!current){statusBox.textContent='בחרו אירוע להצגת ההיעדרויות.';body.replaceChildren();return;}
      Promise.all([call('soldiers.list',{opts:{active:true}}),march?call('marches.list',{opts:{marchId:id,includeRoster:true}}):call('attendance.roll',{eventId:id})]).then(function(v){
        if(!live(n))return;var map=rosterMap(v[0]),raw=march?(list(v[1]).find(function(e){return e.id===id;})||{}).roster:v[1];
        done(list(raw).filter(function(r){return r.present===false&&map[r.soldier_id]&&(march||r.record_status==='active');}).map(function(r){return mapRow(r,map[r.soldier_id],'היעדרות מתועדת',r.absence_approved?'היעדרות מאושרת':'');}),n);
      }).catch(function(e){fail(e,n);});
    }
    var events=[];
    eventSel.addEventListener('change',readEvent);
    function load(){
      var n=begin();
      if(eventMode){
        var old=eventSel.value;eventSel.disabled=true;
        call(march?'marches.list':'attendance.events',{opts:{}}).then(function(v){
          if(!live(n))return;events=list(v).filter(function(e){return e.record_status!=='cancelled';});
          eventSel.replaceChildren(h('option',{value:'',text:'בחרו אירוע…'}));
          events.forEach(function(e){eventSel.append(h('option',{value:e.id,text:fmtD(march?e.march_date:e.event_date)+' · '+(march?e.location:e.type_name)}));});
          eventSel.disabled=!events.length;if(events.some(function(e){return e.id===old;}))eventSel.value=old;
          if(eventSel.value)readEvent();else{statusBox.textContent=events.length?'בחרו אירוע להצגת ההיעדרויות.':'אין אירועים פעילים זמינים.';body.replaceChildren();}
        }).catch(function(e){fail(e,n);});return;
      }
      var reads=[call('soldiers.list',{opts:{active:true}}),call(kind==='fitness'?'fitness.completion':'qual.assignments',{opts:{}})];
      if(kind==='qual')reads.push(call('qual.list'));
      Promise.all(reads).then(function(v){
        if(!live(n))return;var map=rosterMap(v[0]);
        if(kind==='fitness'){
          done(list(v[1].rows).filter(function(r){return r.complete===false&&map[r.soldier_id];}).map(function(r){return mapRow(r,map[r.soldier_id],r.no_results?'ללא תוצאה':('מבחן אחרון '+fmtD(r.last_test_date)),list(r.gaps).map(function(g){return g.label+' — '+g.text;}).join(' · '));}),n);
        }else{
          var active=Object.create(null);list(v[2]).forEach(function(q){if(q.active===true)active[q.id]=q;});
          var editor=D.qual.lists.find(function(l){return l.m==='qual.assignments';});
          done(list(v[1]).filter(function(r){return map[r.soldier_id]&&active[r.qualification_id]&&r.record_status==='active'&&!r.excluded&&r.exclusion_status!=='approved'&&(r.status==='pending'||r.status==='in_progress');}).map(function(r){var q=active[r.qualification_id];return mapRow(r,map[r.soldier_id],q.name,[r.status_label||r.status,q.target_date?'יעד '+fmtD(q.target_date):'',r.exclusion_status==='requested'?'בקשת פטור ממתינה':''].filter(Boolean).join(' · '),editor&&editor.click?function(){editor.click(r,load);}:null);}),n);
        }
      }).catch(function(e){fail(e,n);});
    }
    load();
  }
