(() => {
'use strict';
// Browser-only key. SDK domain restriction is configured in Kakao Developers.
const JS_KEY='ece3da54e7dc5a6eb001cbc3fddcddf9';
const SDK='https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js';
const INTEGRITY='sha384-v6JKY3z4FUkWq21oZDHZe74YvuPk/WUrVLrDHTBojHXClOSa3iXy7sCXPY1jkFbj';
const FALLBACK=['https://t1.kakaocdn.net/kakao_js_sdk/2.8.1/kakao.min.js','sha384-OL+ylM/iuPLtW5U3XcvLSGhE8JzReKDank5InqlHGWPhb4140/yrBw0bg0y7+C9J'];
const copy={
 ko:{title:'장소 공유하기',close:'닫기',kakao:'카카오톡',line:'LINE',instagram:'Instagram',instagramHint:'Instagram을 누르면 링크가 복사되고 DM이 열려요. 대화창에 붙여 넣어 주세요.',copy:'링크 복사',copied:'장소 링크가 복사됐어요.',manual:'링크를 직접 복사해 주세요.',loading:'카카오톡 연결 중…',error:'카카오톡 연결에 실패했어요. 다시 시도해 주세요.',visit:'장소 바로가기',nonsan:'논산',fukuoka:'후쿠오카',place:'관광 이야기',shop:'지역 가맹점'},
 ja:{title:'場所を共有',close:'閉じる',kakao:'カカオトーク',line:'LINE',instagram:'Instagram',instagramHint:'Instagramを押すとリンクがコピーされ、DMが開きます。トークに貼り付けてください。',copy:'リンクをコピー',copied:'リンクをコピーしました。',manual:'リンクを手動でコピーしてください。',loading:'カカオトークに接続中…',error:'接続できませんでした。もう一度お試しください。',visit:'場所を見る',nonsan:'論山',fukuoka:'福岡',place:'観光ストーリー',shop:'地域のお店'},
 en:{title:'Share place',close:'Close',kakao:'KakaoTalk',line:'LINE',instagram:'Instagram',instagramHint:'Instagram copies the link and opens your messages. Paste it into a chat.',copy:'Copy link',copied:'Place link copied.',manual:'Copy the link manually.',loading:'Connecting to KakaoTalk…',error:'Could not connect to KakaoTalk. Please try again.',visit:'View place',nonsan:'Nonsan',fukuoka:'Fukuoka',place:'Travel stories',shop:'Local shop'}
};
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n;};
let sdkPromise=null,dialog=null;
function problem(code){const e=Error(code);e.shareStage=code;return e;}
// SDK modules can be exposed only after init. Never test Share before initialization.
function hasCore(){const k=window.Kakao;return typeof k?.init==='function'&&typeof k?.isInitialized==='function';}
function initialize(){
 const k=window.Kakao;
 if(!hasCore())throw problem('SDK_API');
 try{if(!k.isInitialized())k.init(JS_KEY);if(!k.isInitialized())throw Error('not initialized');}catch{throw problem('SDK_INIT');}
 if(typeof k.Share?.sendDefault!=='function')throw problem('SDK_API');
 return k;
}
function load(src,integrity){
 return new Promise((resolve,reject)=>{
  const script=el('script');script.src=src;script.integrity=integrity;script.crossOrigin='anonymous';script.async=true;script.referrerPolicy='strict-origin-when-cross-origin';
  let settled=false;const timer=setTimeout(()=>finish(problem('SDK_TIMEOUT')),10000);
  function finish(error){if(settled)return;settled=true;clearTimeout(timer);script.onload=script.onerror=null;if(error){script.remove();reject(error);}else resolve();}
  script.onerror=()=>finish(problem('SDK_LOAD'));script.onload=()=>finish();document.head.append(script);
 });
}
function sdk(){
 if(sdkPromise)return sdkPromise;
 sdkPromise=(async()=>{
  if(!hasCore()){
   try{await load(SDK,INTEGRITY);if(!hasCore())throw problem('SDK_API');}
   catch(e){console.warn('[MUSUBU Kakao]',e.shareStage);if(!hasCore())await load(...FALLBACK);}
  }
  return initialize();
 })().catch(e=>{sdkPromise=null;throw e;});return sdkPromise;
}
const diagnostics={
 ko:{SDK_LOAD:'카카오 SDK 로딩에 실패했어요.',SDK_TIMEOUT:'카카오 연결 시간이 초과됐어요.',SDK_API:'카카오 공유 모듈을 준비하지 못했어요.',SDK_INIT:'카카오 초기화에 실패했어요. 도메인과 JavaScript 키를 확인해 주세요.',SHARE:'카카오톡 공유창을 열지 못했어요. 팝업 차단이나 브라우저 설정을 확인해 주세요.',SYSTEM:'휴대폰 공유창으로 보내기'},
 ja:{SDK_LOAD:'カカオSDKを読み込めません。',SDK_TIMEOUT:'接続がタイムアウトしました。',SDK_API:'共有モジュールを準備できません。',SDK_INIT:'初期化に失敗しました。',SHARE:'共有画面を開けません。ブラウザの設定をご確認ください。',SYSTEM:'端末の共有メニュー'},
 en:{SDK_LOAD:'Could not load Kakao SDK.',SDK_TIMEOUT:'Kakao connection timed out.',SDK_API:'Kakao sharing module unavailable.',SDK_INIT:'Kakao initialization failed. Check the domain and key.',SHARE:'Could not open KakaoTalk sharing. Check browser settings.',SYSTEM:'Use device sharing'}
};
function errorCode(e,stage){if(e?.shareStage&&/^SDK_(LOAD|TIMEOUT|API|INIT)$/.test(e.shareStage))return e.shareStage;const c=e?.code??e?.errorCode;return c!=null&&/^-?\d{1,6}$/.test(String(c))?String(c):stage;}
function subtitle(p,l){return 'MUSUBU · '+(l[p.region]||p.region)+' '+l[p.shop?'shop':'place'];}
function photoCredit(p){const ph=p.photo;if(!ph)return '';const l=p.lang;return (ph.reference?(l==='ja'?'参考写真 · ':l==='en'?'Reference photo · ':'참고 사진 · '):'')+ph.author+' · '+ph.license;}
function payload(p,l){
 const link={mobileWebUrl:p.url,webUrl:p.url};
 if(p.photo?.url&&p.photo.width>=200&&p.photo.height>=200){
  return {objectType:'feed',content:{title:p.name.slice(0,80),description:subtitle(p,l)+'\n'+photoCredit(p),imageUrl:p.photo.url,imageWidth:p.photo.width,imageHeight:p.photo.height,link},buttonTitle:l.visit};
 }
 return {objectType:'text',text:(p.name+'\n'+subtitle(p,l)).slice(0,200),link,buttonTitle:l.visit};
}
// Prepare before the click so the SDK retains the user's direct activation.
function preparePhoto(p){
 if(!p.photo?.url)return Promise.resolve();
 return new Promise(resolve=>{
  const img=new Image();let done=false;
  const finish=ok=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;if(ok&&img.naturalWidth>=200&&img.naturalHeight>=200){p.photo.width=img.naturalWidth;p.photo.height=img.naturalHeight;}resolve();};
  const timer=setTimeout(()=>finish(false),3500);
  img.onload=()=>finish(true);img.onerror=()=>finish(false);img.src=p.photo.url;
  if(img.complete&&img.naturalWidth)finish(true);
 });
}
function preview(p){
 const wrap=el('span','musubu-share-thumb'),pin=glyph('pin');wrap.append(pin);
 const src=p.preview||p.photo?.url;if(!src)return wrap;
 const img=el('img','musubu-share-thumb-img');img.alt='';img.decoding='async';img.hidden=true;
 img.onload=()=>{if(img.naturalWidth>0){img.hidden=false;pin.hidden=true;}};
 img.onerror=()=>{img.hidden=true;pin.hidden=false;};wrap.append(img);img.src=src;
 if(img.complete&&img.naturalWidth){img.hidden=false;pin.hidden=true;}
 return wrap;
}
function lineUrl(p){return 'https://social-plugins.line.me/lineit/share?url='+encodeURIComponent(p.url)+'&text='+encodeURIComponent(p.name+' · MUSUBU');}
const shapes={kakao:'<path d="M16 4C8.4 4 2 8.5 2 14.1c0 3.6 2.5 6.8 6.3 8.6L7 28l6.3-4.2c.9.1 1.8.2 2.7.2 7.6 0 14-4.5 14-10S23.6 4 16 4Z" fill="#332019"/><text x="16" y="17" text-anchor="middle" font-size="7.8" font-weight="bold" fill="#FEE500">TALK</text>',line:'<path d="M16 4C8.4 4 3 8.6 3 14.4c0 5.4 4.7 9.6 11.1 10.5l.8 3.6c.2 1 1 .8 1.7.3C25 23 29 19.4 29 14.4 29 8.6 23.6 4 16 4Z" fill="white"/><text x="16" y="18" text-anchor="middle" font-size="8" font-weight="bold" fill="#06C755">LINE</text>',instagram:'<path d="M27 5 4 14.5l8.6 3.4M27 5l-7.5 22-6.9-9.1M27 5 12.6 17.9v7.6l3.7-4.1" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',copy:'<path d="M13 20l-2 2a5 5 0 0 1-7-7l5-5a5 5 0 0 1 7 0M19 12l2-2a5 5 0 0 1 7 7l-5 5a5 5 0 0 1-7 0M12 20l8-8" transform="translate(0 -1)" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',pin:'<path d="M26 13c0 7-10 15-10 15S6 20 6 13a10 10 0 1 1 20 0Z" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="16" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="2.4"/>'};
function glyph(kind){const b=el('span','musubu-share-icon '+kind);b.setAttribute('aria-hidden','true');b.innerHTML='<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg">'+shapes[kind]+'</svg>';return b;}
async function copyLink(url,d){
 if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(url);return true;}catch{}}
 if(!d.open)return false;const input=el('textarea');input.value=url;input.readOnly=true;input.style.cssText='position:fixed;left:-9999px;top:0';d.append(input);input.select();let ok=false;try{ok=document.execCommand('copy');}catch{}input.remove();return ok;
}
// Instagram has no web address that receives a shared link, so the link is copied and the person's messages open.
const INSTAGRAM='https://www.instagram.com/direct/inbox/';
function open(p){
 if(dialog?.open)dialog.close();
 const l=copy[p.lang]||copy.ko,d=el('dialog','musubu-share-dialog');dialog=d;d.setAttribute('aria-label',l.title);
 const head=el('header','musubu-share-head'),close=el('button','musubu-share-close','×');close.type='button';close.setAttribute('aria-label',l.close);close.onclick=()=>d.close();head.append(el('h2','',l.title),close);
 const info=el('div','musubu-share-info'),infoText=el('div');infoText.append(el('strong','',p.name),el('small','',subtitle(p,l)));info.append(preview(p),infoText);
 const actions=el('div','musubu-share-actions'),status=el('p','musubu-share-status');status.setAttribute('role','status');
 const manual=el('input','musubu-share-manual');manual.value=p.url;manual.readOnly=true;manual.hidden=true;manual.setAttribute('aria-label',l.copy);manual.onclick=()=>manual.select();
 const k=el('button','musubu-share-option'),line=el('a','musubu-share-option'),g=el('a','musubu-share-option'),c=el('button','musubu-share-copy');k.type=c.type='button';
 k.append(glyph('kakao'),el('span','',l.kakao));line.append(glyph('line'),el('span','',l.line));g.append(glyph('instagram'),el('span','',l.instagram));g.href=INSTAGRAM;g.target='_blank';g.rel='noopener noreferrer';c.append(glyph('copy'),el('span','',l.copy));line.href=lineUrl(p);line.target='_blank';line.rel='noopener noreferrer';
 let ready=false,busy=false;const diag=diagnostics[p.lang]||diagnostics.ko;const photoReady=preparePhoto(p);
 const fallback=el('button','musubu-share-option',diag.SYSTEM);fallback.type='button';fallback.style.cssText='display:none;min-height:36px;width:100%;font-size:12px;text-decoration:underline';
 fallback.onclick=()=>{if(navigator.share){try{navigator.share({title:p.name,text:p.name,url:p.url}).catch(e=>{if(e.name!=='AbortError')status.textContent=l.error;});}catch{status.textContent=l.error;}}};
 function showError(e,stage){if(!d.open)return;const code=errorCode(e,stage);status.textContent=(diag[code]||diag[stage]||l.error)+' ('+code+')';fallback.style.display=typeof navigator.share==='function'?'flex':'none';console.warn('[MUSUBU Kakao]',code);}
 function prepare(){if(busy)return;busy=true;k.disabled=true;fallback.style.display='none';status.textContent=l.loading;Promise.all([sdk(),photoReady]).then(()=>{ready=true;if(d.open)status.textContent='';}).catch(e=>{ready=false;showError(e,'SDK_LOAD');}).finally(()=>{busy=false;if(d.open)k.disabled=false;});}
 k.onclick=()=>{if(!ready){prepare();return;}try{status.textContent='';fallback.style.display='none';const result=initialize().Share.sendDefault(payload(p,l));result?.catch?.(e=>showError(e,'SHARE'));}catch(e){showError(e,'SHARE');}};
 // One copy routine: the Instagram link opens by itself while the same click copies the address.
 const copyNow=async()=>{const ok=await copyLink(p.url,d);if(!d.open)return;status.textContent=ok?l.copied:l.manual;fallback.style.display='none';manual.hidden=ok;if(!ok){manual.focus();manual.select();}};
 c.onclick=copyNow;g.onclick=()=>{copyNow();};
 if(p.region==='fukuoka')actions.append(line,k,g);else actions.append(k,line,g);
 d.append(head,info,actions,el('p','musubu-share-hint',l.instagramHint),c,status,fallback,manual);document.body.append(d);
 d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}});
 d.addEventListener('close',()=>{d.remove();if(dialog===d){dialog=null;p.trigger?.focus({preventScroll:true});}},{once:true});
 d.showModal();prepare();
}
window.MUSUBU_SHARE={open};
})();