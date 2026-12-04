// Keep required Leaflet basemap credits visible. Native provider logos are never changed.
(function(){
'use strict';
function collect(layers){
  const items=[...new Set(layers.map(layer=>layer.getAttribution?.()).filter(Boolean))];
  return items.filter((item,i)=>!items.some((other,j)=>i!==j&&other.includes(item)));
}
function mount(map,language){
  const L=window.L,control=L.control({position:'bottomright'});
  let root,credits,button,detail,links,heading,pinned=false,hovered=false;
  const words=()=>({ja:['地図データの提供元','地図・著作権情報'],en:['Map data sources','Map & copyright information'],ko:['지도 데이터 출처','지도 및 저작권 정보']})[language()]||['Map data sources','Map & copyright information'];
  function labels(){const w=words();button.setAttribute('aria-label',w[0]);button.title=w[0];heading.textContent=w[1];}
  function update(){const layers=[];map.eachLayer(layer=>layers.push(layer));let items=collect(layers);const canonical=window.MUSUBU_MAP_CONFIG||{};if(items.some(x=>x.includes('geoapify.com')))items=items.filter(x=>x!==canonical.attribution);const html=items.join(' · ');credits.innerHTML=html;links.innerHTML=html;root.hidden=!html;}
  function show(on){detail.hidden=!on;button.setAttribute('aria-expanded',String(on));}
  function outside(e){if(!root.contains(e.target)){pinned=false;show(false);}}
  control.onAdd=()=>{
    root=L.DomUtil.create('div','journey-map-credits main-map-credits');
    credits=L.DomUtil.create('span','journey-map-credit-line',root);
    button=L.DomUtil.create('button','journey-map-credit-toggle',root);button.type='button';button.textContent='ⓘ';button.setAttribute('aria-expanded','false');
    detail=L.DomUtil.create('section','journey-map-credit-detail',root);detail.hidden=true;
    heading=L.DomUtil.create('strong','',detail);links=L.DomUtil.create('div','journey-map-credit-links',detail);
    L.DomEvent.disableClickPropagation(root);L.DomEvent.disableScrollPropagation(root);
    root.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hovered=true;show(true);}});
    root.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'){hovered=false;if(!pinned&&!root.contains(document.activeElement))show(false);}});
    root.addEventListener('focusin',()=>show(true));
    root.addEventListener('focusout',e=>{if(!pinned&&!hovered&&!root.contains(e.relatedTarget))show(false);});
    button.addEventListener('click',()=>{pinned=!pinned;show(pinned);});
    root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();pinned=false;show(false);}});
    document.addEventListener('pointerdown',outside);
    document.addEventListener('musubu:languagechange',labels);
    map.on('layeradd layerremove',update);labels();update();return root;
  };
  control.onRemove=()=>{map.off('layeradd layerremove',update);document.removeEventListener('pointerdown',outside);document.removeEventListener('musubu:languagechange',labels);};
  return control.addTo(map);
}
window.MUSUBU_MAP_CREDITS={mount,collect};
})();
