// External links only: no routing API, geolocation, login or secret.
export function mapLinks({region,name,address,lat,lng}){
  if(!['nonsan','fukuoka'].includes(region))return [];
  const valid=Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180&&!(lat===0&&lng===0);
  const text=[name,address].filter(v=>typeof v==='string'&&v.trim()).join(' ').trim();
  const destination=valid?lat+','+lng:text;
  if(!destination)return [];
  const enc=encodeURIComponent;
  const results=[{kind:'google',url:'https://www.google.com/maps/dir/?api=1&destination='+enc(destination)}];
  if(region==='nonsan'){
    if(valid)results.push({kind:'naverApp',url:'nmap://route/car?dlat='+enc(lat)+'&dlng='+enc(lng)+'&dname='+enc(name||address||destination)+'&appname='+enc('https://musubu-afk.github.io')});
    results.push({kind:'naverWeb',url:'https://map.naver.com/p/search/'+enc(text||destination)});
  }
  return results;
}
