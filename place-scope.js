// PHASE 05 — what the public pages show of the approved places, without touching the database.
// explore.js passes every loaded row through here once per load; nothing is written back or stored.
(function(){
 // §13 Out of the Fukuoka presentation scope: kept in the database (reviews, story, audio), not listed,
 // mapped or recommended. Matched by id AND region so no other row can be hidden by mistake.
 const hidden=[{id:'15450b80-c5a8-404f-9a23-3fd57acedae0',region:'fukuoka'}];
 // §12 Local names for resident rows that were registered in Korean only. Only names that are the place's
 // own official name (operator / city / store page) are listed; the original name and text are never
 // replaced, and a row that already has a translation keeps it. Rows not listed stay in their original language.
 const local={
  // Same place as the official 大濠公園 entry (visit/catalog.js).
  '94380cb2-9874-4524-b5c5-b719cb13ebfa':{ja:'大濠公園',en:'Ohori Park'},
  // JR Kyushu station name (routes/transit-names.js uses the same).
  'b83d5804-a0b9-4632-b2b9-86804b996a6c':{ja:'博多駅',en:'Hakata Station'},
  // Fukuoka City's name for the national historic site.
  '0c42e25e-819e-413b-8459-33ddea9d4964':{ja:'福岡城跡',en:'Fukuoka Castle Ruins'},
  // The store's own names (Pokémon Center official store list; Starbucks Japan store page).
  '62b84ee7-5274-4188-ab5d-d5943f4fceb7':{ja:'ポケモンセンターフクオカ',en:'Pokémon Center Fukuoka'},
  'fbe0054d-c6cb-42fc-8fef-ccec94b1aeca':{ja:'スターバックス コーヒー 福岡大濠公園店',en:'Starbucks Coffee Fukuoka Ohori Park'}
 };
 const isHidden=p=>!!p&&hidden.some(h=>h.id===p.id&&h.region===p.region);
 // The Yufuin festival banner (travel-banners.js) stays in the data; the Fukuoka home page does not show it.
 const hiddenBanners=[{id:'yufuin',region:'fukuoka'}];
 const showBanner=b=>!b||!hiddenBanners.some(h=>h.id===b.id&&h.region===b.region);
 function apply(rows){
  const kept=(Array.isArray(rows)?rows:[]).filter(p=>!isHidden(p));
  for(const p of kept){
   const names=local[p.id];if(!names)continue;
   const t=p.translations&&typeof p.translations==='object'?p.translations:{};
   const add={};
   for(const [l,name] of Object.entries(names))if(l!==p.language&&!t[l]?.name)add[l]={...(t[l]||{}),name};
   if(Object.keys(add).length)p.translations={...t,...add};
  }
  return kept;
 }
 window.MUSUBU_PLACE_SCOPE=Object.freeze({apply,isHidden,showBanner});
})();
