// Keep Leaflet markers and selection. Load vector background only when the map is visible.
function musubuFallbackMap(map,base){
let started=false,disposed=false,layer,gl,failed=false,staticMode=false,staticImage,pendingImage,staticTimer;
const I=window.MUSUBU_I18N,credits=window.MUSUBU_MAP_CONFIG.routeAttribution;
const note=document.createElement('p');note.className='notice';document.getElementById('mapTileStatus').after(note);
function label(){note.textContent=({ko:'지도 지명은 선택한 언어를 우선 표시합니다. 번역이 없는 지명은 현지어 또는 로마자로 표시됩니다.',ja:'地名は選択した言語を優先します。翻訳がない地名は現地語またはローマ字で表示されます。',en:'Map labels prefer your selected language. Names without a translation appear in the local language or Latin script.'})[I.lang]||'Map labels use available translations.';if(failed)note.textContent=({ko:'다국어 지도를 불러오지 못해 기본 지도를 표시합니다.',ja:'多言語地図を読み込めないため、標準地図を表示しています。',en:'Multilingual map unavailable. Showing the standard map.'})[I.lang]||'Standard map';}
function localize(){label();if(!gl?.getStyle()?.layers)return;const lang=I.lang.startsWith('zh')?'zh':I.lang;for(const l of gl.getStyle().layers){if(l.type==='symbol'&&JSON.stringify(l.layout?.['text-field']||'').includes('name'))gl.setLayoutProperty(l.id,'text-field',['coalesce',['get','name:'+lang],['get','name:latin'],['get','name']]);}}
function script(src){return new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=no;document.head.append(s);});}
function staticRefresh(){if(disposed||!staticMode)return;clearTimeout(staticTimer);staticTimer=setTimeout(()=>{if(disposed)return;const size=map.getSize();if(size.x<1||size.y<1)return;const center=map.getCenter(),bounds=map.getBounds(),lang=I.lang.startsWith('zh')?'zh':I.lang;const params=new URLSearchParams({style:'osm-bright',width:String(Math.min(1200,Math.round(size.x))),height:String(Math.min(1200,Math.round(size.y))),center:'lonlat:'+center.lng+','+center.lat,zoom:String(map.getZoom()),lang,apiKey:'6acea95f9bee41778d0e85fc7818102c'});if(pendingImage)map.removeLayer(pendingImage);const next=L.imageOverlay('https://maps.geoapify.com/v1/staticmap?'+params,bounds,{interactive:false,opacity:0,attribution:credits});pendingImage=next;next.on('load',()=>{if(pendingImage!==next)return;if(staticImage)map.removeLayer(staticImage);staticImage=next;pendingImage=null;next.setOpacity(1);failed=false;label();}).on('error',()=>{if(pendingImage!==next)return;map.removeLayer(next);pendingImage=null;failed=true;label();});next.addTo(map);},250);}
function fallback(){if(disposed||staticMode)return;staticMode=true;gl=null;if(layer&&map.hasLayer(layer)){try{map.removeLayer(layer);}catch{}}if(!map.hasLayer(base))base.addTo(map);map.on('moveend resize',staticRefresh);staticRefresh();}
const observer=new IntersectionObserver(async entries=>{if(disposed||started||!entries.some(e=>e.isIntersecting))return;started=true;observer.disconnect();try{
 const probe=document.createElement('canvas'),context=probe.getContext('webgl2');if(!context){fallback();return;}context.getExtension('WEBGL_lose_context')?.loseContext();
 const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/maplibre-gl@5.5.0/dist/maplibre-gl.css';document.head.append(css);
 if(!window.maplibregl)await script('https://unpkg.com/maplibre-gl@5.5.0/dist/maplibre-gl.js');if(!window.L?.maplibreGL)await script('vendor/leaflet-maplibre-gl.js');if(disposed)return;
 layer=L.maplibreGL({style:'https://maps.geoapify.com/v1/styles/osm-bright/style.json?apiKey=6acea95f9bee41778d0e85fc7818102c',interactive:false,attribution:credits,attributionControl:{customAttribution:credits}});layer.addTo(map);
 gl=layer.getMaplibreMap();gl.on('style.load',localize);gl.on('load',()=>{if(!disposed&&!failed){localize();map.removeLayer(base);}});gl.on('error',fallback);localize();
}catch(error){console.warn('Multilingual map initialization:',error.message);fallback();}}, {threshold:0.01});observer.observe(map.getContainer());const onLanguage=()=>{if(!disposed){localize();staticRefresh();}};document.addEventListener('musubu:languagechange',onLanguage);label();
return ()=>{disposed=true;observer.disconnect();clearTimeout(staticTimer);map.off('moveend resize',staticRefresh);document.removeEventListener('musubu:languagechange',onLanguage);for(const item of [layer,staticImage,pendingImage])if(item&&map.hasLayer(item))map.removeLayer(item);note.remove();};
}

// Load the official SDK only when a visitor actually opens the map.
window.MUSUBU_LOCALIZE_MAP=(map,base)=>{
 const container=map.getContainer();let controller;
 import('./main-regional-map.js?v=20261205-controls').then(module=>{
   controller=module.mountRegionalMap(map,base,()=>musubuFallbackMap(map,base));
 }).catch(()=>{controller=musubuFallbackMap(map,base);});
};
