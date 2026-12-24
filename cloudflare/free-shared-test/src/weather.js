// Optional public-city weather model adapter. No user/location/course information, cookies or forwarded headers leave the Worker.
// Only fixed public cities, NOT geo-location, coordinates from users, bases or queried places. Not a safety/operations tool.
// Provider: https://open-meteo.com/en/docs ; non-commercial conditions: https://open-meteo.com/en/terms
const CITIES=Object.freeze({telaviv:{name:'תל אביב',lat:32.08,lon:34.78},jerusalem:{name:'ירושלים',lat:31.78,lon:35.22},haifa:{name:'חיפה',lat:32.79,lon:34.99},beersheva:{name:'באר שבע',lat:31.25,lon:34.79}});
const TTL=15*60*1000, MAX_STALE=60*60*1000, memory=new Map(), flights=new Map();
const valid=(x,min,max)=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
export async function publicWeather(city, fetcher=fetch, now=Date.now()){
  if(!Object.prototype.hasOwnProperty.call(CITIES,city))return {available:false,invalid:true};
  const loc=CITIES[city], old=memory.get(city);
  if(old&&now-old.fetchedAt<TTL)return {...old,stale:false};
  if(flights.has(city))return flights.get(city);
  const run=(async function(){
    const u=new URL('https://api.open-meteo.com/v1/forecast');
    u.searchParams.set('latitude',String(loc.lat));u.searchParams.set('longitude',String(loc.lon));
    u.searchParams.set('current','temperature_2m,weather_code,is_day');u.searchParams.set('timezone','Asia/Jerusalem');u.searchParams.set('forecast_days','1');
    try{
      const r=await fetcher(u.toString(),{method:'GET',redirect:'error',signal:AbortSignal.timeout(4000)});
      if(!r.ok)throw Error('source');
      const j=await r.json(), c=j.current;
      if(!c||!valid(c.temperature_2m,-60,70)||!Number.isInteger(c.weather_code)||!valid(c.weather_code,0,99)||![0,1].includes(c.is_day)||typeof c.time!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(c.time)||j.current_units?.temperature_2m!=='°C')throw Error('data');
      const out={available:true,city:loc.name,temperature:Math.round(c.temperature_2m),code:c.weather_code,isDay:c.is_day===1,modelTime:c.time,fetchedAt:now,source:'Open-Meteo'};
      memory.set(city,out);return {...out,stale:false};
    }catch(e){return old&&now-old.fetchedAt<MAX_STALE?{...old,stale:true}:{available:false,city:loc.name,source:'Open-Meteo'};}
  })();
  flights.set(city,run);try{return await run;}finally{flights.delete(city);}
}
