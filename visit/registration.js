import {officialMatch,officialFeed} from './official.js';
import {sites} from './catalog.js';
const norm=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLowerCase();
const fields={
 hours:['운영시간','営業時間','Hours'],closed:['정기 휴무','定休日','Closed days'],
 fee:['입장료','入場料','Admission'],website:['공식 홈페이지','公式サイト','Official site'],
 phone:['전화','電話','Phone'],parking:['주차','駐車場','Parking']
};
const local=(lang,options)=>options[{ko:0,ja:1,en:2}[lang]??0];
const safeUrl=value=>/^https?:\/\//i.test(value||'')?value:'';

// A similar name alone is never enough. The user decides which facts to reuse.
export function matchVisit({name,address,point,region},rows,lang){
 if(!norm(name)||!point||!Number.isFinite(point.lat)||!Number.isFinite(point.lng))return null;
 const matches=rows.filter(p=>{
  if(p.region!==region||p.status!=='approved'||p.is_example||p.is_demo||p.is_test)return false;
  if(![p.name,...Object.values(p.translations||{}).map(v=>v?.name)].some(n=>norm(n)===norm(name)))return false;
  const site=p.kind==='official'?sites[p.id]:null;
  if(norm(address)&&![p.address,p.address_original,site?.address].some(a=>norm(a)===norm(address)))return false;
  if(p.latitude==null||p.longitude==null)return false;
  const distance=Math.hypot(point.lat-p.latitude,(point.lng-p.longitude)*Math.cos(point.lat*Math.PI/180))*111320;
  return distance<=(norm(address)?60:20);
 });
 if(matches.length!==1)return null;
 const p=matches[0],s=(p.kind==='official'&&sites[p.id])||{},schedule=s.schedule;
 const t=(...labels)=>local(lang,labels);
 let hours=p.business_hours;
 if(schedule?.mode==='always')hours=t('24시간','24時間','24 hours');
 if(schedule?.mode==='scheduled')hours=schedule.rules.map(r=>
  (r.months?r.months.join(',')+t('월 ','月 ',' (months) '):'')+r.open+'–'+r.close).join(' / ');
 const days=schedule?.closedWeekdays?.map(d=>new Intl.DateTimeFormat(lang,{weekday:'long',timeZone:'UTC'}).format(Date.UTC(2024,0,7+d)));
 const scope=s.scope?.[lang];
 const scoped=value=>value&&scope?scope+' · '+value:value;
 const fee=s.fee?.amount===0?t('무료','無料','Free'):Number.isFinite(s.fee?.amount)?s.fee.amount+' '+s.fee.currency:'';
 const values={...p.visit_details,address:p.address||s.address,category:p.category,
  hours:scoped(hours)||p.visit_details?.hours,closed:days?.join(', ')||p.visit_details?.closed,
  fee:scoped(fee)||p.visit_details?.fee,website:safeUrl(p.external_url||p.visit_details?.website),
  phone:p.phone||p.visit_details?.phone,parking:s.parking?.[lang]||p.visit_details?.parking};
 return {values,sources:s.sources||[],name:p.name};
}

export function install(enabled){
 const $=id=>document.getElementById(id),X=window.MUSUBU_EXPLORE,I=window.MUSUBU_I18N;
 const t=(...labels)=>local(I.lang,labels);
 const make=(tag,text='')=>{const n=document.createElement(tag);n.textContent=text;return n;};
 const box=make('details'),title=make('summary'),intro=make('p'),source=make('div'),msg=make('p');
 box.id='visitEntry';source.className='visit-candidates';
 box.append(title,intro,source);document.querySelector('label[for=placeTip]').before(box);
 const inputs={},labels={};
 for(const id of Object.keys(fields)){
  const label=make('label'),input=make('input');
  label.htmlFor=input.id='visit-'+id;input.maxLength=200;
  labels[id]=label;inputs[id]=input;box.append(label,input);
 }
 const copy=make('button');copy.type='button';copy.hidden=enabled;msg.setAttribute('role','status');box.append(copy,msg);
 const values=()=>Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,n.value.trim()]).filter(([,v])=>v));
 const lines=data=>Object.keys(fields).filter(k=>data[k]).map(k=>local(I.lang,fields[k])+' · '+data[k]).join('\n');
 copy.onclick=()=>{
  const tip=$('placeTip'),addition=lines(values());
  if(!addition||tip.value.includes(addition))return;
  const next=[tip.value,addition].filter(Boolean).join('\n');
  if(next.length>tip.maxLength){msg.textContent=t('팁 300자 이내로 줄여 주세요.','ヒントは300文字以内です。','Shorten the tip to 300 characters.');return;}
  tip.value=next;tip.dispatchEvent(new Event('input',{bubbles:true}));msg.textContent=t('팁에 추가했습니다.','ヒントに追加しました。','Added to tip.');
 };
 let officialRows,loading=false;
 function refresh(){
  title.textContent=t('방문정보 확인','訪問情報の確認','Check visitor information');
  intro.textContent=enabled?t('확인한 정보만 입력하세요.','確認済みの情報のみ入力してください。','Enter confirmed information only.'):
   t('입력 후 팁에 추가해야 저장됩니다.','ヒントに追加した内容のみ保存されます。','Only information added to the tip will be saved.');
  copy.textContent=t('팁에 추가','ヒントに追加','Add to tip');
  for(const k of Object.keys(fields)){
   labels[k].textContent=local(I.lang,fields[k]);inputs[k].placeholder=t('미확인','未確認','Unknown');
  }
  source.replaceChildren();
  const query={name:$('placeName').value,address:$('placeAddress').value,point:X.registration.point,
    region:window.MUSUBU_REGION.current};
  let found=matchVisit(query,[...X.places,...window.MUSUBU_SHOPS],I.lang);
  if(!found&&box.open&&window.MUSUBU_MAP_CONFIG?.officialVisitFeed===true&&query.point&&norm(query.name)&&norm(query.address)){
   if(!loading){
    loading=true;
    officialFeed().then(rows=>{officialRows=rows;refresh();});
   }
   found=officialMatch(query,officialRows);
  }
  if(!found){source.textContent=t('일치하는 자료 없음 · 직접 입력','一致する情報なし · 手動入力','No unique match · enter manually');return;}
  const summary=t('자료 확인 · ','候補あり · ','Match · ')+found.name;
  title.textContent+=' · '+summary;
  const references=make('details');
  references.append(make('summary',t('자료 출처','参照元','Sources')+(found.official?'':' · MUSUBU')));
  if(found.sources.length)source.append(references);
  else source.append(make('small',t('자료 출처','参照元','Source')+' · MUSUBU'));
  for(const ref of found.sources){
   const a=make('a',new URL(ref.url).hostname+' · '+ref.checked);
   a.href=ref.url;a.target='_blank';a.rel='noopener noreferrer';references.append(a,make('br'));
  }
  for(const [key,value] of Object.entries(found.values)){
   const control=inputs[key]||({address:$('placeAddress'),category:$('placeCategory')})[key];
   if(!control||!value||value===control.value||value.length>control.maxLength&&control.maxLength>0)continue;
   const option=key==='category'&&[...control.options].find(o=>o.value===value);
   if(key==='category'&&!option)continue;
   const use=make('button'),text=make('span');
   text.append(make('strong',labels[key]?.textContent||I.t(key==='category'?'mapCategory':'mapAddress')),make('span',option?option.textContent:value));
   use.append(text,make('b',t('적용','適用','Use')));
   use.type='button';
   use.onclick=()=>{
    if(control.value&&!confirm(t('입력값을 바꿀까요?','入力を変更しますか？','Replace your entry?')))return;
    control.value=value;control.dispatchEvent(new Event('input',{bubbles:true}));control.dispatchEvent(new Event('change',{bubbles:true}));use.remove();
   };
   source.append(use);
  }
 }
 for(const event of ['musubu:draft-location','musubu:languagechange','musubu:places-loaded'])document.addEventListener(event,refresh);
 for(const id of ['placeName','placeAddress','placeCategory'])$(id).addEventListener('input',refresh);
 box.addEventListener('toggle',refresh);
 $('recommendForm').addEventListener('reset',()=>{msg.textContent='';box.open=false;queueMicrotask(refresh);});
 if(enabled)document.addEventListener('musubu:place-detail',e=>{
  $('submittedVisit')?.remove();
  const info=lines(e.detail.place.visit_details||{});
  if(!info)return;
  const note=make('p',t('등록자 제공','投稿者提供','Submitted information')+'\n'+info);
  note.id='submittedVisit';note.style.cssText='white-space:pre-line;overflow-wrap:anywhere';
  $('placeDialog').querySelector('.p2-meta')?.after(note);
 });
 refresh();return {values};
}
