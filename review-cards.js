(() => {
'use strict';
const I=window.MUSUBU_I18N, db=()=>window.MUSUBU_EXPLORE.db;
const label=(ko,ja,en)=>I.lang==='ja'?ja:I.lang==='en'?en:ko;
const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=null)el.textContent=text;return el;};
function button(text,action){const b=make('button','',text);b.type='button';b.onclick=action;return b;}
// On-device only. Cache the public body revision, never account or location data.
const translations=new Map(),capabilities=new Map();
function sourceLanguage(text,hint){
 if(/[가-힣]/u.test(text))return 'ko';
 if(/[ぁ-ヿ]/u.test(text))return 'ja';
 if(/[A-Za-z]/.test(text)&&!/[一-龯]/u.test(text))return 'en';
 return hint;
}
async function translateBody(text,sourceLanguage,targetLanguage){
 const options={sourceLanguage,targetLanguage};
 const engine=window.Translator;
 if(!engine)throw Error('unavailable');
 const model=await engine.create(options);
 try{
  const result=await model.translate(text);
  if(!result?.trim())throw Error('empty');
  return result;
 }finally{model.destroy?.();}
}
// PHASE 07-A: one translation control for review bodies and community place text.
// 1) The browser's on-device Translator API (Chrome desktop) when it exists — nothing leaves the device.
// 2) Otherwise "원문 선택" selects the text for the device's own Translate menu (iOS/Android selection menu,
//    Samsung Internet page translation), and "외부 번역" opens Google Translate in a new tab only after the
//    person confirms that this one text will be sent there. Nothing is sent automatically, and no key,
//    server or paid API is involved. Ratings, author, photos and dates are never touched.
function externalTranslate(text,source,target){
 const ok=window.confirm(label('이 글(후기 원문)만 Google 번역 새 탭으로 보냅니다. 개인정보가 있다면 보내지 마세요. 계속할까요?',
  'この文章（原文）だけを新しいタブの Google 翻訳に送ります。個人情報が含まれる場合は送信しないでください。続けますか？',
  'Only this text will be sent to Google Translate in a new tab. Do not continue if it contains personal information. Continue?'));
 if(!ok)return false;
 const url='https://translate.google.com/?sl='+encodeURIComponent(source)+'&tl='+encodeURIComponent(target==='ko'?'ko':target)+'&op=translate&text='+encodeURIComponent(text.slice(0,1500));
 window.open(url,'_blank','noopener,noreferrer');return true;
}
function attachTranslation({text,source,target=I.lang,body,foot,key}){
 if(!text||!source||source===target||![source,target].every(l=>['ko','ja','en'].includes(l)))return null;
 const note=make('small');note.setAttribute('role','status');
 const show=label('번역 보기','翻訳を見る','Translate');
 const controls=make('div','review-translation');controls.dataset.source=source;controls.dataset.target=target;
 const select=button(label('원문 선택','原文を選択','Select original'),()=>{
  const selection=window.getSelection(),range=document.createRange();
  range.selectNodeContents(body);selection.removeAllRanges();selection.addRange(range);
  note.textContent=label('선택한 글을 기기 메뉴의 ‘번역’으로 볼 수 있어요(지원 기기).','選択した文章を端末メニューの「翻訳」で表示できます（対応端末）。','Use “Translate” in your device menu for the selected text (where supported).');
 });
 select.className='review-select-original';
 const external=button(label('외부 번역','外部翻訳','Translate externally'),()=>{if(externalTranslate(text,source,target))note.textContent=label('Google 번역을 새 탭에서 열었어요.','Google 翻訳を新しいタブで開きました。','Opened Google Translate in a new tab.');});
 external.className='review-translate-external';
 let translated=false;
 const toggle=button(show,async()=>{
  if(toggle.disabled)return;
  if(translated){
   body.textContent=text;body.lang=source;translated=false;toggle.textContent=show;note.textContent='';return;
  }
  toggle.disabled=true;note.textContent=label('번역 중…','翻訳中…','Translating…');
  let entry=translations.get(key);
  try{
   if(!entry||entry.text!==text){
    if(translations.size>=100)translations.delete(translations.keys().next().value);
    entry={text,task:translateBody(text,source,target)};translations.set(key,entry);
   }
   const result=await entry.task;
   if(I.lang!==target||translations.get(key)!==entry){note.textContent='';return;}
   body.textContent=result;body.lang=target;translated=true;
   note.textContent=label('기기 내 기계 번역','端末内の機械翻訳','On-device machine translation');
   toggle.textContent=label('원문 보기','原文を見る','Show original');
  }catch{
   if(translations.get(key)===entry)translations.delete(key);
   toggle.remove();controls.append(select,external);
   note.textContent=label('이 브라우저에서 번역하지 못했어요. 원문을 표시합니다.','このブラウザでは翻訳できませんでした。原文を表示しています。','Could not translate in this browser. Showing the original.');
  }finally{toggle.disabled=false;}
 });
 controls.append(note);foot.append(controls);
 const unsupported=()=>{
  controls.append(select,external);
  note.textContent=label('이 브라우저는 기기 내 번역을 지원하지 않아요.','このブラウザは端末内翻訳に対応していません。','This browser has no built-in translation.');
 };
 const engine=window.Translator;
 if(!engine?.availability||!engine.create){unsupported();return controls;}
 const pair=source+'-'+target;
 if(!capabilities.has(pair))capabilities.set(pair,Promise.race([Promise.resolve().then(()=>engine.availability({sourceLanguage:source,targetLanguage:target})),new Promise((_,fail)=>setTimeout(()=>fail(new Error('availability timeout')),3000))]));
 capabilities.get(pair).then(status=>{
  if(!['available','downloadable','downloading'].includes(status))return unsupported();
  if(status!=='available')note.textContent=label('처음 한 번 번역 모델을 내려받아요.','初回のみ翻訳モデルをダウンロードします。','The translation model downloads once.');
  controls.prepend(toggle);
  if(status!=='available')capabilities.delete(pair);
 }).catch(()=>{capabilities.delete(pair);unsupported();});
 return controls;
}
// A review MUSUBU has translated (place-scope.js) opens in the page language; the original stays one tap away.
function savedTranslation(text,source,body,foot){
 const target=I.lang,result=source===target?null:window.MUSUBU_PLACE_SCOPE?.review?.(text,target);
 if(!result)return null;
 const controls=make('div','review-translation'),note=make('small','',label('MUSUBU 번역','MUSUBU による翻訳','Translated by MUSUBU'));
 controls.dataset.source=source;controls.dataset.target=target;
 let original=false;
 const paint=()=>{
  body.textContent=original?text:result;body.lang=original?source:target;
  toggle.textContent=original?label('번역 보기','翻訳を見る','Show translation'):label('원문 보기','原文を見る','Show original');
  toggle.setAttribute('aria-pressed',String(original));
 };
 const toggle=button('',()=>{original=!original;paint();});
 paint();controls.append(note,toggle);foot.append(controls);
 return controls;
}
function translationControls(row,kind,body,foot){
 const text=row.review_text;
 const saved=savedTranslation(text,sourceLanguage(text||'',row.language),body,foot);
 if(saved)return saved;
 return attachTranslation({text,source:sourceLanguage(text||'',row.language),body,foot,key:JSON.stringify([kind,row.id,sourceLanguage(text||'',row.language),I.lang])});
}
const key='musubu.review.credential.v1';
let owners=null;
function stored(){try{return localStorage.getItem(key)||'';}catch{return '';}}
function withLegacyCredential(query){
 const credential=stored();
 return credential?query.setHeader('x-review-credential',credential):query;
}
function mine(){
 const account=window.MUSUBU_ACCOUNT;
 if(!stored()&&!account?.account)return Promise.resolve(new Set());
 const client=account?.account?account.db:db();
 if(!owners)owners=Promise.resolve(withLegacyCredential(client.rpc('my_review_ids'))).then(({data,error})=>{
  if(error)throw error;return new Set(data.map(r=>r.kind+'/'+r.review_id));
 }).catch(()=>{owners=null;return new Set();});
 return owners;
}
window.addEventListener('storage',e=>{if(e.key===key)owners=null;});
function changed(){owners=null;document.dispatchEvent(new Event('musubu:review-changed'));}
document.addEventListener('musubu:account-change',changed);
function modal(title){
 const d=make('dialog','visitor-review-dialog'),heading=make('h3','',title);
 const close=button(I.t('mapClose'),()=>d.close());d.append(heading,close);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});return d;
}
async function history(row,kind){
 const d=modal(I.t('history')),out=make('div');d.append(out);d.showModal();
 try{
  const place=kind==='place_reviews';
  const versions=await db().from(place?'place_review_edits':'shop_review_history').select('rating,review_text,created_at').eq('review_id',row.id).order('id',{ascending:false});
  if(versions.error)throw versions.error;
  let items=versions.data;
  if(place){const first=await db().from('place_reviews').select('rating,review_text,created_at').eq('id',row.id).single();if(first.error)throw first.error;items=[...items,first.data];}
  else items=[row,...items];
  for(const v of items){const item=make('section');item.append(make('strong','',Number(v.rating).toFixed(1)+' ★'),make('p','',v.review_text));out.append(item);}
 }catch{out.textContent=I.t('reviewsError');}
}
function edit(row,kind){
 const d=modal(I.t('editReview')),f=make('form'),rating=make('select'),body=make('textarea'),msg=make('p'),save=make('button','',I.t('editReview'));
 for(let i=1;i<=5;i++)rating.add(new Option('★ '+i,i));rating.value=row.rating;rating.setAttribute('aria-label',I.t('rating'));
 body.value=row.review_text;body.required=true;body.minLength=2;body.maxLength=kind==='reviews'?500:1000;body.setAttribute('aria-label',label('방문 후기','訪問の感想','Visit review'));
 save.type='submit';msg.setAttribute('role','status');f.append(rating,body,save,msg);d.append(f);
 const pick=window.MUSUBU_REVIEW_PHOTOS.picker(save,row.photo_paths||[]);
 f.onsubmit=async e=>{e.preventDefault();if(f.inert)return;f.inert=true;d.querySelector('button').disabled=true;
  try{const account=window.MUSUBU_ACCOUNT;await account.ensure();const photos=await pick.paths();const {error}=await withLegacyCredential(account.db.rpc('revise_visitor_review',{k:kind,rid:row.id,old_text:row.review_text,old_rating:row.rating,old_photos:row.photo_paths||[],body:body.value,stars:Number(rating.value),photos,lang:I.lang}));
   if(error)throw error;translations.clear();d.close();changed();
  }catch(e){msg.textContent=I.t(e.code==='musubu_auth_required'?'accountAuthError':e.message?.includes('version_conflict')?'editConflict':'mapSaveError');}finally{f.inert=false;d.querySelector('button').disabled=false;}
 };
 d.oncancel=e=>{if(f.inert)e.preventDefault();};d.onclose=()=>pick.clear();d.showModal();
}
function card(row,kind){
 const c=make('article','visitor-review-card');c.dataset.reviewId=row.id;
 const head=make('header'),score=make('strong'),date=make('time');date.dateTime=row.created_at;date.textContent=new Intl.DateTimeFormat(I.locale,{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Seoul'}).format(new Date(row.created_at));
 score.append(make('span','','★'.repeat(row.rating)),document.createTextNode(' '+Number(row.rating).toFixed(1)));head.append(score,date);c.append(head);
 const content=make('div','visitor-review-content');
 const body=make('p','visitor-review-body',row.review_text);if(row.language)body.lang=row.language;
 content.append(body);
 if(row.photo_paths?.length)content.append(window.MUSUBU_REVIEW_PHOTOS.gallery(row));
 const foot=make('footer'),actions=make('div'),source=make('details'),summary=make('summary','',label('방문자 후기','訪問者のクチコミ','Visitor review'));
 source.append(summary,button(I.t('history'),()=>history(row,kind)));
 const remove=button(I.t('deleteReview'),()=>window.MUSUBU_COMMUNITY.requestReviewDelete(row,kind));actions.append(remove);
 mine().then(ids=>{if(ids.has(kind+'/'+row.id))actions.prepend(button(I.t('editReview'),()=>edit(row,kind)));});
 translationControls(row,kind,body,foot);
 foot.append(source,actions);c.append(content,foot);return c;
}
const pageSize=2, listState=new WeakMap();
const filters=['all','photo','text'];
const listLabels={
 ko:['후기 유형','전체','사진 후기','일반 후기','선택한 유형의 후기가 없습니다.','후기 더보기'],
 ja:['クチコミの種類','すべて','写真付き','写真なし','この種類のクチコミはありません。','クチコミをもっと見る'],
 en:['Review type','All','With photos','Text only','No reviews of this type.','Show more reviews'],
 'zh-CN':['评论类型','全部','带照片','仅文字','暂无此类评论。','查看更多评论'],
 'zh-TW':['評論類型','全部','附照片','純文字','沒有這類評論。','查看更多評論']
};
function list(host,rows,kind,scope){
 const previous=listState.get(host);
 host.replaceChildren();
 const same=previous?.scope===scope&&previous?.kind===kind;
 const state={scope,kind,filter:same?previous.filter:'all',limit:same?previous.limit:pageSize};
 listState.set(host,state);
 if(!rows.length){host.append(make('p','review-empty',I.t('emptyReviews')));return;}
 const sorted=[...rows].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
 const [groupLabel,...labels]=listLabels[I.lang]||listLabels.en;
 const toolbar=make('div','visitor-review-filters');
 toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label',groupLabel);
 const track=make('div','visitor-review-track');
 const empty=make('p','review-empty',labels[3]);empty.setAttribute('role','status');
 let matching=[];
 const more=button(labels[4],()=>{
  const start=track.children.length;
  if(listState.get(host)!==state||start>=matching.length)return;
  state.limit+=pageSize;
  appendFrom(start);
  const next=track.children[start];
  next.tabIndex=-1;
  next.focus();
 });
 more.className='visitor-review-more';
 function appendFrom(start){
  track.append(...matching.slice(start,state.limit).map(row=>card(row,kind)));
  more.hidden=track.children.length>=matching.length;
 }
 const choices=filters.map((filter,index)=>button(labels[index],()=>{
  if(state.filter===filter)return;
  state.filter=filter;state.limit=pageSize;render();
 }));
 function render(){
  choices.forEach((choice,index)=>choice.setAttribute('aria-pressed',String(filters[index]===state.filter)));
  matching=state.filter==='all'?sorted:sorted.filter(row=>Boolean(row.photo_paths?.length)===(state.filter==='photo'));
  empty.hidden=matching.length>0;
  track.replaceChildren();appendFrom(0);
 }
 toolbar.append(...choices);host.append(toolbar,track,empty,more);render();
}
window.MUSUBU_REVIEW_CARDS={changed,list,attachTranslation,sourceLanguage};
})();
