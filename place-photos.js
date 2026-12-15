// PHASE 07-A §9 — registered-photo management inside 「장소 정보 수정」.
// Off unless MUSUBU_MAP_CONFIG.placePhotoEditing === true AND the server switch (musubu_photos.settings.enabled) is on;
// see proposals/PHASE07-PHOTOS.md. Every permission is decided by the server (auth.uid()); the browser only shows what
// place_photo_list says the signed-in user may do, and reloads that list after saving, so nothing is shown as removed
// unless the server removed it. Review photos (review-photos.js) are a separate feature and are not touched.
(function(){
const MAX_EDGE=1600,MAX_BYTES=1048576,ACCEPT=['image/jpeg','image/png','image/webp'];
const words={
 title:['등록 사진','登録写真','Photos'],cover:['대표','カバー','Cover'],makeCover:['대표로','カバーにする','Set as cover'],
 official:['공식 사진','公式写真','Official photo'],add:['사진 추가','写真を追加','Add photos'],
 remove:['사진 삭제','写真を削除','Remove photo'],request:['삭제 요청','削除を依頼','Request removal'],undo:['되돌리기','元に戻す','Undo'],
 removing:['삭제 예정','削除予定','Will be removed'],requesting:['삭제 요청 예정','削除依頼予定','Removal will be requested'],
 requested:['삭제 요청됨','削除依頼済み','Removal requested'],added:['추가 예정','追加予定','Will be added'],
 save:['사진 변경 저장','写真の変更を保存','Save photo changes'],discard:['변경 취소','変更を取り消す','Discard changes'],
 saving:['사진 저장 중… {n}/{total}','写真を保存中… {n}/{total}','Saving photos… {n}/{total}'],
 saved:['사진 변경을 저장했어요.','写真の変更を保存しました。','Photo changes saved.'],
 partial:['일부 변경을 저장하지 못했어요. 남아 있는 사진은 그대로예요.','一部の変更を保存できませんでした。残っている写真はそのままです。','Some changes could not be saved. The remaining photos are unchanged.'],
 failed:['사진을 저장하지 못했어요. 기존 사진은 그대로예요.','写真を保存できませんでした。既存の写真はそのままです。','Photos could not be saved. Existing photos are unchanged.'],
 signIn:['사진 추가·삭제는 Google 계정으로 로그인한 회원만 할 수 있어요.','写真の追加・削除はGoogleアカウントでログインした会員のみ可能です。','Sign in with Google to add or remove photos.'],
 off:['사진 추가·삭제는 아직 열리지 않았어요.','写真の追加・削除はまだご利用いただけません。','Adding and removing photos is not open yet.'],
 limit:['사진은 장소당 {n}장까지예요.','写真は1か所につき{n}枚までです。','Up to {n} photos per place.'],
 type:['JPEG·PNG·WebP 사진만 올릴 수 있어요.','JPEG・PNG・WebPの写真のみ追加できます。','Only JPEG, PNG or WebP photos can be added.'],
 tooBig:['사진을 1MB 이하로 줄이지 못했어요.','写真を1MB以下にできませんでした。','The photo could not be reduced to 1 MB.'],
 reason:['삭제를 요청하는 이유(2자 이상)','削除を依頼する理由（2文字以上）','Why should it be removed? (2+ characters)'],
 note:['다른 사람의 사진은 삭제 요청만 할 수 있고, 관리자가 검토해요. 공식 사진은 지울 수 없어요. 후기 사진은 후기에서 관리해요.','他の人の写真は削除依頼のみ可能で、管理者が確認します。公式写真は削除できません。口コミ写真は口コミで管理します。','You can only request removal of other people’s photos; a moderator reviews it. Official photos cannot be removed. Review photos are managed in reviews.'],
 loadFailed:['사진 목록을 불러오지 못했어요.','写真一覧を読み込めませんでした。','Could not load photos.'],
 empty:['등록된 사진이 없어요.','登録された写真はありません。','No photos yet.']
};
// White icons with a shadow, no backdrop: visible on light and dark photos (static markup only).
const ICON_X='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/></svg>';
const ICON_UNDO='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M9 7H4V2M4.6 7A8 8 0 1 1 4 12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const lang=()=>({ko:0,ja:1,en:2})[window.MUSUBU_I18N?.lang]??0;
const w=(k,vars={})=>words[k][lang()].replace(/\{(\w+)\}/g,(_,v)=>String(vars[v]??''));
const enabled=()=>window.MUSUBU_MAP_CONFIG?.placePhotoEditing===true;

// ---- Draft: pure state, no DOM or network (tests/place-photos.test.mjs) ----
function createDraft(server,{max=Number(server?.max)||8}={}){
 let seq=0;const make=x=>({key:'s'+x.id,id:x.id,url:x.url,cover:!!x.is_cover,protected:!!x.protected,mine:!!x.mine,
  canRemove:!!x.can_remove,canRequest:!!x.can_request&&!x.requested,requested:!!x.requested,state:'kept'});
 const d={items:(server?.photos||[]).map(make),canAdd:!!server?.can_add,canCover:!!server?.can_cover,enabled:!!server?.enabled,max,
  initialCover:(server?.photos||[]).find(x=>x.is_cover)?.id||null};
 d.active=()=>d.items.filter(i=>i.state!=='remove'&&i.state!=='gone');
 d.coverKey=()=>d.items.find(i=>i.cover&&i.state!=='remove')?.key||null;
 // X: a new photo disappears; an own photo is marked for removal; someone else's is marked for a removal request;
 // pressing it again restores. Protected photos never change.
 d.toggle=(key,reason='')=>{
  const i=d.items.find(x=>x.key===key);if(!i||i.protected)return false;
  if(i.state==='new'){d.items=d.items.filter(x=>x!==i);if(i.preview&&typeof URL!=='undefined')URL.revokeObjectURL?.(i.preview);return true;}
  if(i.state==='remove'||i.state==='request'){i.state='kept';i.reason='';return true;}
  if(i.canRemove){i.state='remove';return true;}// the cover flag stays so undo restores it; coverKey() skips removed photos and the server promotes the next one
  if(i.canRequest){if(String(reason).trim().length<2)return false;i.state='request';i.reason=String(reason).trim().slice(0,300);return true;}
  return false;
 };
 d.setCover=key=>{const t=d.items.find(x=>x.key===key);if(!d.canCover||!t||t.state==='remove'||t.protected)return false;d.items.forEach(x=>x.cover=x===t);return true;};
 d.add=blobs=>{const room=d.max-d.active().length;const taken=blobs.slice(0,Math.max(0,room));
  for(const b of taken)d.items.push({key:'n'+(++seq),blob:b.blob||b,preview:b.preview||'',url:b.preview||'',state:'new',cover:false,canRemove:true});
  return {added:taken.length,dropped:blobs.length-taken.length};};
 d.changes=()=>d.items.filter(i=>i.state!=='kept').length+(d.coverKey()!==(d.initialCover?'s'+d.initialCover:null)&&d.coverKey()?1:0);
 d.reset=()=>{d.items=d.items.filter(i=>i.state!=='new');d.items.forEach(i=>{i.state='kept';i.reason='';i.cover=i.id===d.initialCover;});};
 return d;
}
// Apply a draft in a safe order: removals (to make room) → requests → uploads → cover. Each step reports on its own;
// a failure never undoes what the server already did, and the caller reloads the server list afterwards.
async function commit(d,backend,pid,onProgress=()=>{}){
 const steps=[...d.items.filter(i=>i.state==='remove').map(i=>({op:'remove',i})),...d.items.filter(i=>i.state==='request').map(i=>({op:'request',i})),
  ...d.items.filter(i=>i.state==='new').map(i=>({op:'upload',i}))];
 const coverKey=d.coverKey(),coverChanged=coverKey&&coverKey!==(d.initialCover?'s'+d.initialCover:null);
 const total=steps.length+(coverChanged?1:0),done=[],failed=[];let n=0;
 const uid=steps.some(s=>s.op==='upload')?await backend.uid():null;
 for(const {op,i} of steps){
  onProgress(++n,total);
  try{
   if(op==='remove')await backend.remove(i.id);
   else if(op==='request')await backend.request(i.id,i.reason);
   else{
    if(!uid)throw new Error('sign_in_required');
    const path='places/'+pid+'/'+uid+'/'+backend.uuid()+'.jpg';
    await backend.upload(path,i.blob);
    const r=await backend.add(pid,path);i.id=r.id;
   }
   done.push({op,key:i.key});
  }catch(error){failed.push({op,key:i.key,error:String(error?.message||error)});}
 }
 if(coverChanged){
  onProgress(++n,total);const c=d.items.find(i=>i.key===coverKey);
  try{if(!c.id)throw new Error('cover_not_saved');await backend.setCover(c.id);done.push({op:'cover',key:c.key});}
  catch(error){failed.push({op:'cover',key:coverKey,error:String(error?.message||error)});}
 }
 return {done,failed,total};
}
function supabaseBackend(db){
 const call=async(fn,args)=>{const {data,error}=await db.rpc(fn,args);if(error)throw error;return data;};
 return {
  list:pid=>call('place_photo_list',{pid}),
  uid:async()=>(await db.auth.getUser())?.data?.user?.id||null,
  uuid:()=>crypto.randomUUID(),
  upload:async(path,blob)=>{const {error}=await db.storage.from('place-photos').upload(path,blob,{contentType:'image/jpeg',upsert:false});if(error)throw error;},
  add:(pid,path)=>call('place_photo_add',{pid,object_path:path}),
  remove:photo=>call('place_photo_remove',{photo}),
  request:(photo,reason)=>call('place_photo_request_removal',{photo,reason}),
  setCover:photo=>call('place_photo_set_cover',{photo})
 };
}
// Re-encode to JPEG (the bucket accepts only JPEG ≤ 1 MB): long edge ≤ 1600 px, lower quality, then size, until it fits.
async function prepare(file){
 if(!ACCEPT.includes(file.type))throw new Error('type');
 const bitmap=await createImageBitmap(file);let scale=Math.min(1,MAX_EDGE/Math.max(bitmap.width,bitmap.height));
 for(let attempt=0;attempt<6;attempt++){
  const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  for(const q of [0.85,0.72,0.6]){
   const blob=await new Promise(r=>canvas.toBlob(r,'image/jpeg',q));
   if(blob&&blob.size<=MAX_BYTES){bitmap.close?.();return {blob,preview:URL.createObjectURL(blob)};}
  }
  scale*=0.75;
 }
 bitmap.close?.();throw new Error('size');
}

// ---- UI ----
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
function readOnly(section,row){
 const urls=[...new Set([row.image_url,...(Array.isArray(row.photos)?row.photos:[])].filter(x=>typeof x==='string'&&/^(https?:\/\/|assets\/)/.test(x)))];
 const grid=el('div','pp-grid');
 urls.forEach((u,i)=>{const t=el('figure','pp-tile');const img=el('img');img.src=u;img.alt='';img.loading='lazy';t.append(img);if(i===0)t.append(el('span','pp-badge',w('cover')));grid.append(t);});
 section.append(el('h3','pp-title',w('title')),urls.length?grid:el('p','pp-empty',w('empty')),el('p','pp-note',w('off')));
}
async function mount(section,row){
 section.hidden=false;section.replaceChildren();
 if(!enabled()||row.is_example||row.is_demo){readOnly(section,row);return;}
 const db=window.MUSUBU_ACCOUNT?.db;if(!db){readOnly(section,row);return;}
 const backend=supabaseBackend(db),status=el('p','pp-status');status.setAttribute('role','status');
 let d;
 try{d=createDraft(await backend.list(row.id));}catch{section.append(el('h3','pp-title',w('title')),el('p','pp-status',w('loadFailed')));readOnly(section,row);return;}
 if(!d.enabled){readOnly(section,row);return;}
 const grid=el('div','pp-grid'),bar=el('div','pp-actions'),count=el('span','pp-count'),progress=el('progress','pp-progress');progress.hidden=true;
 const save=el('button','pp-save',w('save')),discard=el('button','pp-discard',w('discard'));save.type=discard.type='button';
 const input=el('input');input.type='file';input.accept=ACCEPT.join(',');input.multiple=true;input.hidden=true;
 const addTile=el('label','pp-tile pp-add');addTile.append(el('span','pp-plus','+'),el('span',null,w('add')),input);
 const draw=()=>{
  grid.replaceChildren();
  for(const i of d.items){
   const t=el('figure','pp-tile');t.dataset.state=i.state;const img=el('img');img.src=i.preview||i.url;img.alt='';img.loading='lazy';t.append(img);
   if(i.cover&&i.state!=='remove')t.append(el('span','pp-badge',w('cover')));
   if(i.protected)t.append(el('span','pp-badge pp-lock',w('official')));
   const flag={remove:'removing',request:'requesting',new:'added'}[i.state]||(i.requested?'requested':null);if(flag)t.append(el('span','pp-flag',w(flag)));
   const label=i.state==='remove'||i.state==='request'?w('undo'):i.state==='new'||i.canRemove?w('remove'):i.canRequest?w('request'):null;
   if(label&&!i.protected){const x=el('button','pp-x');x.innerHTML=i.state==='remove'||i.state==='request'?ICON_UNDO:ICON_X;x.type='button';x.setAttribute('aria-label',label);x.title=label;
    x.onclick=()=>{let reason='';if(i.state==='kept'&&!i.canRemove&&i.canRequest){reason=window.prompt(w('reason'))||'';if(reason.trim().length<2)return;}d.toggle(i.key,reason);draw();};t.append(x);}
   if(d.canCover&&!i.cover&&i.state!=='remove'&&i.state!=='request'&&!i.protected){const c=el('button','pp-cover',w('makeCover'));c.type='button';c.onclick=()=>{d.setCover(i.key);draw();};t.append(c);}
   grid.append(t);
  }
  if(d.canAdd&&d.active().length<d.max)grid.append(addTile);
  count.textContent=d.active().length+' / '+d.max;
  const changed=d.changes()>0;save.disabled=!changed;discard.disabled=!changed;
 };
 input.onchange=async()=>{
  const files=[...input.files];input.value='';const ready=[];
  for(const f of files){try{ready.push(await prepare(f));}catch(e){status.textContent=w(e.message==='type'?'type':'tooBig');}}
  const r=d.add(ready);if(r.dropped)status.textContent=w('limit',{n:d.max});draw();
 };
 discard.onclick=()=>{d.reset();status.textContent='';draw();};
 save.onclick=async()=>{
  save.disabled=discard.disabled=true;progress.hidden=false;
  const result=await commit(d,backend,row.id,(n,total)=>{progress.max=total;progress.value=n;status.textContent=w('saving',{n,total});});
  progress.hidden=true;
  status.textContent=!result.failed.length?w('saved'):result.done.length?w('partial'):w('failed');
  // The server list is the truth: reload it, and refresh places so lists, map and home show the new cover.
  try{d=createDraft(await backend.list(row.id));}catch{}
  draw();
  if(result.done.length){try{await window.MUSUBU_EXPLORE?.load?.();}catch{}document.dispatchEvent(new CustomEvent('musubu:place-photos',{detail:{id:row.id}}));}
 };
 bar.append(count,discard,save);
 section.append(el('h3','pp-title',w('title')),grid,bar,progress,status);
 if(!d.canAdd&&!window.MUSUBU_ACCOUNT?.account)section.append(el('p','pp-note',w('signIn')));
 section.append(el('p','pp-note',w('note')));
 draw();
}
// Gallery: with the feature on, the detail view shows every active photo (cover first), not only places.image_url.
async function gallery(place){
 if(!enabled()||!place||place.is_example||place.is_demo||place.shop_id)return;
 const db=window.MUSUBU_ACCOUNT?.db||window.MUSUBU_EXPLORE?.db;if(!db)return;
 try{const list=await supabaseBackend(db).list(place.id);if(!list?.enabled)return;
  const urls=(list.photos||[]).map(x=>x.url);if(!urls.length)return;
  place.photos=urls;document.dispatchEvent(new CustomEvent('musubu:place-photos',{detail:{id:place.id}}));}catch{}
}
document.addEventListener('musubu:wiki-open',e=>{const {type,row,section}=e.detail||{};if(type!=='place'||!section||!row)return;mount(section,row);});
document.addEventListener('musubu:place-detail',e=>gallery(e.detail?.place));
window.MUSUBU_PLACE_PHOTOS=Object.freeze({createDraft,commit,supabaseBackend,enabled});
})();
