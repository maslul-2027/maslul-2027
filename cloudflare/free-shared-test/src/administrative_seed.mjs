// Neutral, fictional administrative fixture only. No results, scores, operational
// examples, account credentials, assessments or real names/identifiers are loaded.
export function administrativeSeed() {
  const rows=[], add=(t,j)=>rows.push({t,j});
  const course_id='fixture-admin-course', created_at='2026-12-20T08:00:00.000Z', created_by='fixture@example.test';
  add('Courses',{id:course_id,name:'קורס לדוגמה · סינתטי',start_date:'2026-12-20',status:'active',created_at,created_by,cloned_from:''});
  const first=['אביב','נועה','אור','דנה','טל','יובל','שחר','עמית','רוני','גל','מיקה','אייל'];
  const last=['לביא','אלון','סער','גפן','ניצן'];
  for(let d=0;d<2;d++){
    const department_id='fixture-dep-'+(d+1);
    add('Departments',{id:department_id,course_id,name:'קבוצה '+(d+1),sort_order:d+1,active:true,created_at,created_by});
    for(let t=0;t<2;t++){
      const team_id='fixture-team-'+(d*2+t+1);
      add('Teams',{id:team_id,course_id,department_id,name:'צוות '+(d*2+t+1),sort_order:d*2+t+1,active:true,created_at,created_by});
      for(let i=0;i<15;i++){
        const n=(d*2+t)*15+i;
        add('Soldiers',{id:'fixture-person-'+(n+1),course_id,department_id,team_id,
          full_name:first[n%first.length]+' '+last[Math.floor(n/first.length)],personal_number:String(99000001+n),
          gender:n%2===0?'M':'F',enlistment_date:'',active:true,record_status:'active',
          pakal:'',sociometric_third:'',commander_note:'',pzm_value:'',pzm_flag:'',
          created_at,created_by,updated_at:created_at,updated_by:created_by});
      }
    }
  }
  return {rows,tables:['Courses','Departments','Teams','Soldiers']};
}
