// Operator-side only. No discovery, database writes, automatic publication or API key in Pages.
import {officialMatch} from '../visit/official.js';
export async function inspectExisting(query,{key,contentId,url,rightsConfirmed,request=fetch}){
 if(!key||rightsConfirmed!==true||query.region!=='nonsan'||!/^\d+$/.test(contentId))return null;
 async function get(method,extra={}){
  const endpoint=new URL('https://apis.data.go.kr/B551011/KorService2/'+method);
  endpoint.search=new URLSearchParams({serviceKey:key,MobileOS:'ETC',MobileApp:'MUSUBU',_type:'json',contentId,...extra});
  const result=await request(endpoint,{redirect:'error',signal:AbortSignal.timeout(4500)});
  if(!result.ok)return null;
  const rows=(await result.json())?.response?.body?.items?.item;
  return Array.isArray(rows)&&rows.length===1&&String(rows[0]?.contentid)===String(contentId)?rows[0]:null;
 }
 try{
  const p=await get('detailCommon2');
  if(!p?.mapx||!p.mapy||!p.contenttypeid)return null;
  const record={region:query.region,name:p.title,address:p.addr1,latitude:Number(p.mapy),longitude:Number(p.mapx),
   checked:new Date().toISOString().slice(0,10),url,reviewed:true};
  if(!officialMatch(query,[{...record,phone:'match'}]))return null;
  const contentTypeId=String(p.contenttypeid);
  const info=await get('detailIntro2',{contentTypeId});
  if(!info||String(info.contenttypeid)!==contentTypeId)return null;
  const suffix=({12:'',14:'culture',38:'shop',39:'food'})[contentTypeId];
  if(suffix===undefined)return null;
  const facts={...record,website:p.homepage,phone:p.tel||info['infocenter'+suffix],
   hours:info['usetime'+suffix]||info['opentime'+suffix],closed:info['restdate'+suffix],
   parking:info['parking'+suffix],fee:contentTypeId==='14'?info.usefee:undefined};
  const match=officialMatch(query,[facts]);
  return match?{...record,...match.values,reviewed:false,provider:'한국관광공사 TourAPI',contentId}:null;
 }catch{return null;} // Never forward a request URL or provider error containing a key.
}
