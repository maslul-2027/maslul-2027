/* MASLUL 2027 — "הזנה" tab: the data-entry centre.
   It only LINKS to the entry screens that already exist (D.<domain>.forms — the same API, models, permissions and verification as before); nothing is copied.
   An entry is shown only if it exists in the domain table, the account may write (viewers get a read-only explanation) and the form is not admin-only for this account.
   "Recent" is kept in memory for this page session only (route ids, never data; no browser storage). */
  var EH_RECENT = [];
  var EH_ITEMS = [
    /* group entry — many soldiers, one screen */
    { id: 'nav-g', kind: 'g', dom: 'nav', re: /קבוצתית/, icon: '🧭', name: 'ניווט', desc: 'ציונים לכמה חניכים ברצף' },
    { id: 'fit-g', kind: 'g', dom: 'fitness', re: /קבוצתית/, icon: '🏃', name: 'כש״ג', desc: 'הזנת תוצאות לכל המשתתפים' },
    { id: 'exam-g', kind: 'g', dom: 'exams', re: /קבוצתית/, icon: '📝', name: 'מבחנים עיוניים', desc: 'מועד א׳ / ב׳ / ג׳' },
    { id: 'mk-g', kind: 'g', dom: 'mk', re: /אירוע קליעה חדש/, icon: '🎯', name: 'קליעה', desc: 'פתיחת אירוע והזנת ציונים' },
    { id: 'qual-g', kind: 'g', dom: 'qual', re: /קבוצתי/, icon: '🎖', name: 'עדכון הסמכות', desc: 'עדכון הסמכה לכמה חניכים' },
    { id: 'att-g', kind: 'g', dom: 'attendance', event: true, re: /אירוע נוכחות חדש/, name: 'נוכחות — אירוע חדש', desc: 'פתיחת אירוע וסימון חסרים' },
    { id: 'mar-g', kind: 'g', dom: 'marches', event: true, re: /מסע חדש/, name: 'מסע חדש', desc: 'פתיחת מסע ורשימת משתתפים' },
    /* personal entry — one soldier / one event */
    { id: 'att-p', kind: 'p', dom: 'attendance', list: true, name: 'נוכחות — תיקון אישי', desc: 'בחרו אירוע קיים ומשתתף לעדכון' },
    { id: 'fit-p', kind: 'p', dom: 'fitness', re: /בודד/, icon: '🏃', name: 'כש״ג', desc: 'מבחן אחד לחניך' },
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
    var types=h('div',{class:'eh-type-grid',role:'group','aria-label':'סוג הזנה'},[gb,pb]);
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
    nodes.push(h('div', { class: 'btns' }, [h('button', { class: 'secondary', type: 'button', id: 'ehMore', text: 'לתובנות, לדוחות ולטופס הקליטה', onclick: function () { go('more'); } })]));
    mount('entry', nodes, 'הזנה');
  }
  window.EntryHub = EntryHub;
