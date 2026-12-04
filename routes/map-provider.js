// The routing provider and the basemap provider are separate.
export function chooseJourneyMap(region,routeProvider,config={}){
  // Google Routes content may not be rendered on a non-Google map.
  if(routeProvider==='google')return 'google';
  if(!config.regionalJourneyMaps)return 'leaflet';
  if(routeProvider&&!['ors','fossgis','tago'].includes(routeProvider))return 'leaflet';
  if(region==='fukuoka')return 'google';
  if(region==='nonsan'&&String(config.naverClientId||'').trim())return 'naver';
  return 'leaflet';
}
export function canFallback(routeProvider){return routeProvider!=='google';}
