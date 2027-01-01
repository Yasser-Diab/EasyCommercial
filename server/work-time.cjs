// Accumulate each employee's connected intervals once across all devices.
// The client already pings every 120s while visible. Skip gaps after sleep.
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function clock(ms){
  const [date,time]=fmt.format(new Date(ms)).split(', ');
  const [hour,minute,second]=time.split(':').map(Number);
  return {day:date,second:hour*3600+minute*60+second};
}
const key=id=>'employee_time_v1:'+Number(id);
function previous(db,id){
  const value=db.get('SELECT value FROM app_settings WHERE key=?',[key(id)])?.value;
  if(value)try{return JSON.parse(value);}catch{}
}
function tick(state,ms,legacy=0){
  const {day,second}=clock(ms),gap=state?Math.floor(ms/1000)-state.at:0;
  const elapsed=gap>0&&gap<=180?gap:0;
  return {day,at:Math.floor(ms/1000),today:state?.day===day?state.today+elapsed:Math.min(second,elapsed),
    total:(state?.total??Math.max(0,legacy))+elapsed};
}
function update(db,id,ms=Date.now()){
  const state=previous(db,id);
  const legacy=state?0:db.get("SELECT MAX(0,strftime('%s',last_seen_at)-strftime('%s',current_session_started_at)) seconds FROM users WHERE id=?",[id])?.seconds;
  const next=tick(state,ms,Number(legacy)||0);
  db.run("INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP",[key(id),JSON.stringify(next)]);
}
function read(db,id,ms=Date.now()){
  const state=previous(db,id);
  if(!state)return null;
  return {...state,today:state.day===clock(ms).day?state.today:0,now:Math.floor(ms/1000)};
}
module.exports={tick,read,update};
