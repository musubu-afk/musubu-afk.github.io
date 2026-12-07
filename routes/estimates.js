import {fukuokaTaxiArea,insideRing} from './taxi-areas.js?v=fukuoka-access2';
const model='https://toyota.jp/pages/contents/yaris/001_p_001/pdf/yaris_spec_202611.pdf';
const rates={
  KR:{price:1854.67,date:'2026-11',fuel:'https://www.opinet.co.kr/user/dopttot/doptTotSelect.do?TERM=M&sta_dt=202611&end_dt=202611&OIL_CD_B027=Y',
    taxi:'https://eunjin.nonsan.go.kr/kor/html/sub05/050705.html',bounds:[127.04,36.10,127.22,36.23],base:4000,initial:1300,step:89,nightEnd:4,premium:1.3},
  JP:{price:170,date:'2026-11-02',fuel:'https://nenryo-teigakuhikisage.go.jp/current_graph.pdf',
    // Upper fare (上限運賃) of the Fukuoka city block; operators may charge down to 570 yen / 302 m.
    taxi:'https://www.taxi-fukcty.or.jp/charge/',notice:'https://wwwtb.mlit.go.jp/kyushu/content/000374925.pdf',area:fukuokaTaxiArea,base:600,initial:1100,step:287,nightEnd:5,premium:1.2}
};
export function estimates(q,r){
  if(q.mode!=='car'||!Number.isFinite(r.distanceM))return {};
  const a=rates[q.country];if(!a)return {};
  const fuelCost=Math.round(r.distanceM/1000/20.2*a.price);
  // The whole route must stay inside the official fare area (JP) or the verified local rectangle (KR).
  const within=a.area?p=>insideRing(a.area,p):([x,y])=>{const [west,south,east,north]=a.bounds;return x>=west&&x<=east&&y>=south&&y<=north;};
  const local=r.geometry?.length&&r.geometry.every(within);
  let taxiFare;
  if(local){
    const hour=new Date(Date.parse(q.departureTime)+9*3600000).getUTCHours();
    const distanceFare=a.base+Math.ceil(Math.max(0,r.distanceM-a.initial)/a.step)*100;
    const gross=distanceFare*(hour>=22||hour<a.nightEnd?a.premium:1);
    taxiFare=Math.round(q.country==='JP'&&gross>9000?9000+(gross-9000)*0.9:gross);
  }
  const {area,...basis}=a;
  return {fuelCost,taxiFare,basis:{...basis,model}};
}
