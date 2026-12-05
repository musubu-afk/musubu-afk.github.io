import {openViewer} from './viewer.js?v=20261205-controls';
import {labels} from './labels.js?v=20261205-controls';
const params=new URLSearchParams(location.search),region=params.get('mapcheck');
if(['nonsan','fukuoka'].includes(region)){
  const start=()=>{
    const lang=params.get('lang')==='ja'?'ja':'ko',t=labels(lang),c=window.MUSUBU_MAP_CONFIG.regions[region];
    const info=document.createElement('div'),status=document.createElement('p');status.className='map-check-status';status.setAttribute('role','status');status.textContent=lang==='ja'?'地図の接続を確認中…':'지도 연결 확인 중…';info.append(status);
    const note=document.createElement('p');note.textContent=lang==='ja'?'ルート検索なしで地図のみを確認します。':'경로 검색 없이 실제 지도 표시만 확인합니다. 기존 경로 API는 호출하지 않습니다.';info.append(note);
    const name=region==='nonsan'?'NAVER Maps · '+(lang==='ja'?'論山':'논산'):'Google Maps · '+(lang==='ja'?'福岡':'후쿠오카');
    openViewer({point:{lat:c.latitude,lng:c.longitude,name},region,lang,t,content:info,onMapStatus:({actual,state,reason})=>{status.dataset.state=state;status.textContent=state==='ready'?(lang==='ja'?'地図接続成功: ':'지도 연결 성공: ')+(actual==='naver'?'NAVER Maps':'Google Maps'):(lang==='ja'?'代替地図または接続失敗: ':'신규 지도 연결 미완료: ')+actual+(reason?' ('+reason+')':'');},onClose:()=>{const u=new URL(location.href);u.searchParams.delete('mapcheck');history.replaceState(null,'',u);}});
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
}
