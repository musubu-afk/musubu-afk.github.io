// 2차 집중 프로젝트 B-2: municipal bicycle parking (駐輪場) near route ends, from Fukuoka City official pages only.
// These are parking lots for a person's own bicycle — never a Charichari port (a share bike is returned at a port,
// not here). The pages give the lot positions only as a drawing (設置図), so no coordinate is stored: a lot is
// named as text when a route end is near its station (`anchor`, `radius` in metres), with the page and the date.
// Missing facts stay null and are shown as "not confirmed"; a fee is never shown as ¥0 when unknown.
export const BIKE_PARKING=[
  {id:'hakata-station-street',area:'hakata',
    names:{ja:'博多駅路上駐輪場・博多駅高架下南駐輪場',ko:'하카타역 노상 자전거 주차장·고가 아래 남쪽 자전거 주차장 (博多駅路上駐輪場・博多駅高架下南駐輪場)',en:'Hakata Station street and south under-track bicycle parking (博多駅路上駐輪場・博多駅高架下南駐輪場)'},
    anchor:{lat:33.589995,lng:130.42056},radius:600,
    hours:'24h',capacity:404,capacityNote:'two lots together',feeYen:100,feeUnit:'24h',ticket:{yen:1000,uses:11},mopeds:false,
    position:'drawing',
    source:{label:'福岡市 博多区 博多駅路上駐輪場，博多駅高架下南駐輪場',url:'https://www.city.fukuoka.lg.jp/hakataku/ijikanri/life/hakataku-jitensha/020.html',updated:'2026-04-01'},
    checked:'2026-12-10'},
  {id:'fukuoka-airport-station',area:'airport',
    names:{ja:'福岡空港駅駐輪場（地下鉄4番出入口横）',ko:'후쿠오카공항역 자전거 주차장 (福岡空港駅駐輪場, 지하철 4번 출입구 옆)',en:'Fukuoka Airport Station bicycle parking (福岡空港駅駐輪場, beside subway exit 4)'},
    anchor:{lat:33.598304,lng:130.447073},radius:600,
    hours:'06:00-00:30',capacity:300,feeYen:100,feeUnit:'day',ticket:null,mopeds:null,
    position:'text',
    source:{label:'福岡市 博多区 福岡空港駅駐輪場',url:'https://www.city.fukuoka.lg.jp/hakataku/ijikanri/life/hakataku-jitensha/022.html',updated:'2024-11-01'},
    checked:'2026-12-10'}
];
const R=6371008.8,rad=d=>d*Math.PI/180;
const metres=(a,b)=>{const x=rad(b.lng-a.lng)*Math.cos(rad((a.lat+b.lat)/2)),y=rad(b.lat-a.lat);return Math.hypot(x,y)*R;};
// Lots whose station area contains the point. Text only (no position is claimed).
export function bikeParkingNear(p,lang='ko',lots=BIKE_PARKING){
  if(!Number.isFinite(p?.lat)||!Number.isFinite(p?.lng))return [];
  return lots.filter(l=>metres(p,l.anchor)<=l.radius).map(l=>({...l,name:l.names[lang]||l.names.ja}));
}
