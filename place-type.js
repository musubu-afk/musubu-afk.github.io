// Place type step (관광지 / 가맹점) for the wiki editor, type-specific fields, and the editor-provided visit box.
// Data: place_edits.place_type / category / details (append-only history; the place id never changes).
// 「가맹점」 is a label for places rows that are businesses; they are not shops-table voucher partners.
// details are editor-provided: shown as such, never merged into the official visit catalog or course timing.
(function(root){
'use strict';
const BUSINESS=['meal','dessert','gift','stay'],SPOT=['scenery','walk','photo','rest','local','other'];
const DAYS=['mon','tue','wed','thu','fri','sat','sun','holiday','irregular'];
const PAY={fukuoka:['cash','card','paypay','ic','qr','other'],nonsan:['cash','card','qr','other']};
const STAY=['15','30','60','90','120','180'];
const PRICE={fukuoka:['~1000','1000-2000','2000-3000','3000-5000','5000~'],nonsan:['~10000','10000-20000','20000-30000','30000-50000','50000~']};
const LABEL_MAX=20;
const FIELDS={spot:['fee','hours','stay'],business:['hours','closed','price','menu','payments','phone']};
const words={
 step:['이 장소는 어떤 곳인가요?','この場所はどんな所ですか？','What kind of place is this?'],
 spot:['관광지','観光スポット','Sight'],
 spotDesc:['명소, 공원, 신사, 기숙사 등 방문 장소','名所・公園・神社・寮など訪れる場所','Landmarks, parks, shrines, dorms and other places to visit'],
 business:['가맹점','加盟店','Business'],
 businessDesc:['식당, 카페, 상점 등 영업하는 곳','飲食店・カフェ・お店など営業している所','Restaurants, cafes, shops and other businesses'],
 current:['현재 유형','現在の種類','Current type'],
 next:['다음','次へ','Next'], cancel:['취소','キャンセル','Cancel'], back:['유형 다시 선택','種類を選び直す','Change type'],
 typeLine:['유형: {type}','種類：{type}','Type: {type}'],
 change:['{from} → {to}(으)로 변경됩니다. 사진·후기·수정 이력은 그대로 유지돼요.','{from} → {to} に変更されます。写真・口コミ・編集履歴はそのまま残ります。','This changes {from} → {to}. Photos, reviews and history stay with the place.'],
 confirm:['{from} → {to}(으)로 변경됩니다. 저장할까요?','{from} → {to} に変更します。保存しますか？','Change {from} → {to} and save?'],
 reasonHint:['유형을 바꾸는 이유를 적어 주세요.','種類を変える理由を書いてください。','Please say why the type changes.'],
 category:['분류','分類','Category'],
 otherOption:['기타 (직접 입력)','その他（直接入力）','Other (type your own)'],
 label:['카테고리 이름 직접 입력','カテゴリー名を入力','Name your category'], labelPh:['예: 쇼핑','例：ショッピング','e.g. Shopping'],
 labelHint:['「기타」 대신 #입력한 이름으로 표시돼요. (20자 이내)','「その他」の代わりに #入力した名前 で表示されます。（20文字以内）','Shown as #your text instead of “Other” (20 characters or fewer).'],
 fee:['입장료','入場料','Admission'], feePh:['예: 무료 / 어른 500엔','例：無料／大人500円','e.g. Free / adults ¥500'],
 feePhKo:['예: 무료 / 어른 3,000원','例：無料／大人3,000ウォン','e.g. Free / adults ₩3,000'],
 hoursSpot:['운영시간 (선택)','開園・開館時間（任意）','Opening hours (optional)'], hoursShort:['운영시간','開園・開館時間','Opening hours'],
 hours:['영업시간','営業時間','Business hours'], hoursPh:['예: 17:00–24:00 (L.O. 23:30)','例：17:00–24:00（L.O. 23:30）','e.g. 17:00–24:00 (last order 23:30)'],
 stay:['관람 소요시간','見学の目安時間','Time to spend'], stayNone:['선택 안 함','選択しない','Not set'],
 stayMin:['약 {n}분','約{n}分','About {n} min'], stayHour:['약 {n}시간','約{n}時間','About {n} h'], stayLong:['3시간 이상','3時間以上','3 h or more'],
 closed:['휴무일','定休日','Closed on'],
 mon:['월','月','Mon'],tue:['화','火','Tue'],wed:['수','水','Wed'],thu:['목','木','Thu'],fri:['금','金','Fri'],sat:['토','土','Sat'],sun:['일','日','Sun'],
 holiday:['공휴일','祝日','Holidays'],irregular:['부정기','不定休','Irregular'],
 phone:['전화번호','電話番号','Phone'], phonePh:['예: 092-000-0000','例：092-000-0000','e.g. 092-000-0000'],
 menu:['대표 메뉴·가격','代表メニュー・価格','Signature menu & price'], menuPh:['예: 焼き鳥盛り合わせ 980円','例：焼き鳥盛り合わせ 980円','e.g. Yakitori platter ¥980'],
 price:['가격대 (1인)','価格帯（1人）','Price range (per person)'], priceNone:['선택 안 함','選択しない','Not set'],
 payments:['결제수단','支払い方法','Payment'],
 cash:['현금','現金','Cash'],card:['카드','カード','Card'],paypay:['PayPay','PayPay','PayPay'],ic:['교통계 IC','交通系IC','Transit IC'],qr:['기타 QR 결제','その他QR決済','Other QR pay'],other:['기타','その他','Other'],
 addressPhFk:['예: 福岡市東区香住ヶ丘2-6-25','例：福岡市東区香住ヶ丘2-6-25','e.g. 福岡市東区香住ヶ丘2-6-25'],
 addressPhNs:['예: 충청남도 논산시 ○○로 00','例：忠清南道論山市〇〇路 00','e.g. 00 ○○-ro, Nonsan-si, Chungcheongnam-do'],
 addressHint:['가맹점은 운영시간 확인을 위해 동·번지(예: 香住ヶ丘2-6-25)까지 입력해 주세요. 「후쿠오카시」처럼 시 단위만 쓰면 가게를 찾을 수 없어요.','加盟店は営業時間を確認できるよう、町名・番地（例：香住ヶ丘2-6-25）まで入力してください。「福岡市」だけではお店を特定できません。','For businesses, enter the street and number (e.g. 香住ヶ丘2-6-25) so opening hours can be checked; a city name alone is not enough.'],
 addressHintNs:['가맹점은 운영시간 확인을 위해 도로명과 건물번호까지 입력해 주세요. 「논산시」처럼 시 단위만 쓰면 가게를 찾을 수 없어요.','加盟店は営業時間を確認できるよう、道路名と建物番号まで入力してください。','For businesses, enter the road name and building number; a city name alone is not enough.'],
 visitTitle:['방문 안내 · 작성자 제공','訪問案内・投稿者提供','Visiting · from editors'],
 visitNote:['이용자가 입력한 정보로, 공식 확인 정보가 아니에요. 방문 전에 확인해 주세요.','利用者が入力した情報で、公式に確認された情報ではありません。訪問前にご確認ください。','Entered by users, not officially confirmed. Please check before you go.'],
 historyType:['유형 변경: {from} → {to}','種類の変更：{from} → {to}','Type changed: {from} → {to}'],
 labelUnverified:['작성자가 입력한 분류 · 번역 확인 전','投稿者が入力した分類・翻訳未確認','Category as typed by the author · translation not checked']
};
const langCode=()=>['ko','ja','en'].includes(root.MUSUBU_I18N?.lang)?root.MUSUBU_I18N.lang:'ko';
const lang=()=>({ko:0,ja:1,en:2})[langCode()];
// Korean particle after the type name: 관광지로 / 가맹점으로 (final consonant check on the last syllable).
const ro=word=>{const c=String(word).charCodeAt(String(word).length-1)-0xAC00;return c>=0&&c<11172&&c%28!==0&&c%28!==8?'으로':'로';};
const w=(k,vars={})=>(words[k]?.[lang()]??k).replace(/\{(\w+)\}\(으\)로/g,(_,v)=>String(vars[v]??'')+ro(vars[v]??'')).replace(/\{(\w+)\}/g,(_,v)=>String(vars[v]??''));

// Type of a place or an edit row: explicit place_type, else from category (meal/dessert/gift/stay = 가맹점), else 관광지.
const typeOf=r=>r?.place_type==='business'||r?.place_type==='spot'?r.place_type:BUSINESS.includes(r?.category)?'business':'spot';
// 기타 with a typed name: stored as details.label, shown everywhere in place of 「기타」. The category itself stays 'other'.
const cleanLabel=v=>typeof v==='string'?[...v.replace(/[#<>\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim()].slice(0,LABEL_MAX).join('').trim():'';
const rawLabel=p=>p&&!p.shop_id&&p.category==='other'?cleanLabel(p.details?.label)||null:null;
// Typed 기타 names with one meaning in ko/ja/en: matched in any of the three languages and shown in the visitor's
// language. The stored text is never changed. A name that is not listed here is shown as typed and marked as
// not translated (labelInfo().verified === false, unverifiedLabels()) so it can be checked; it is never guessed.
// Names equal to an existing category reuse that category's words (맛집 / グルメ / Food = mapCategory_meal).
const LABELS={
 station:{ko:'역',ja:'駅',en:'Station',alias:['기차역','전철역','지하철역','철도역','えき','jr駅','鉄道駅','地下鉄駅','電車の駅','trainstation','railwaystation','subwaystation']},
 cafe:{ko:'카페',ja:'カフェ',en:'Cafe',alias:['café','喫茶店','coffeeshop']},
 food:{ko:'맛집',ja:'グルメ',en:'Food',alias:['음식점','식당','飲食店','グルメスポット','restaurant']},
 shopping:{ko:'쇼핑',ja:'ショッピング',en:'Shopping',alias:['買い物','쇼핑몰','ショッピングモール','shoppingmall']},
 park:{ko:'공원',ja:'公園',en:'Park'},
 shrine:{ko:'신사',ja:'神社',en:'Shrine'},
 temple:{ko:'사찰',ja:'寺院',en:'Temple',alias:['절','寺','お寺']},
 museum:{ko:'박물관',ja:'博物館',en:'Museum'},
 artMuseum:{ko:'미술관',ja:'美術館',en:'Art museum'},
 market:{ko:'시장',ja:'市場',en:'Market'},
 hotSpring:{ko:'온천',ja:'温泉',en:'Hot spring',alias:['hotsprings','onsen']},
 airport:{ko:'공항',ja:'空港',en:'Airport'},
 beach:{ko:'해변',ja:'ビーチ',en:'Beach',alias:['해수욕장','海水浴場']},
 university:{ko:'대학교',ja:'大学',en:'University',alias:['대학','캠퍼스','キャンパス','campus']},
 library:{ko:'도서관',ja:'図書館',en:'Library'},
 dormitory:{ko:'기숙사',ja:'寮',en:'Dormitory',alias:['学生寮','dorm']}
};
const labelKey=v=>String(v).normalize('NFKC').toLowerCase().replace(/[\s#'’.\-]/g,'');
const LABEL_INDEX=new Map();
for(const [id,d] of Object.entries(LABELS))for(const a of [d.ko,d.ja,d.en,...(d.alias||[])])LABEL_INDEX.set(labelKey(a),id);
// Several meanings in one name: 駅、ショッピング → 역 · 쇼핑. Every part must be known, or the whole name stays as typed.
const LABEL_SPLIT=/[、,，\/／・·|＋+&＆]/;
const JOIN={ko:' · ',ja:'・',en:' · '};
function labelInfo(p,lang=langCode()){
 const text=rawLabel(p);if(!text)return null;
 const parts=text.split(LABEL_SPLIT).map(x=>x.trim()).filter(Boolean),ids=parts.map(x=>LABEL_INDEX.get(labelKey(x)));
 if(!parts.length||ids.some(id=>!id))return {text,original:text,ids:[],key:'custom:raw:'+labelKey(text),verified:false};
 const uniq=[...new Set(ids)];
 return {text:uniq.map(id=>LABELS[id][lang]||LABELS[id].ko).join(JOIN[lang]||JOIN.ko),original:text,ids:uniq,key:'custom:'+uniq.join('+'),verified:true};
}
const customCategory=p=>labelInfo(p)?.text||null;
// Note for a hashtag whose typed name has no translation yet ('' when there is nothing to note).
const labelNote=p=>{const i=labelInfo(p);return i&&!i.verified?w('labelUnverified'):'';};
// Filter key: the same meaning gives the same chip whatever language the name was typed in.
const categoryKey=p=>labelInfo(p)?.key||null;
// Search words: the typed text plus all three languages of a known meaning.
const categoryWords=p=>{const i=labelInfo(p);return i?[i.original,...i.ids.flatMap(id=>[LABELS[id].ko,LABELS[id].ja,LABELS[id].en])]:[];};
// Typed names without a translation, for review (nothing is sent anywhere).
const unverifiedLabels=list=>(list||[]).map(p=>({id:p.id,info:labelInfo(p)})).filter(x=>x.info&&!x.info.verified).map(x=>({id:x.id,label:x.info.original}));
const categoriesFor=type=>type==='business'?BUSINESS:SPOT;
// Effective type per history row, oldest → newest, starting from the original place row. Edits without
// place_type/category inherit the previous type.
function historyTypes(original,versionsNewestFirst){
 const out=new Map();let prev=typeOf({category:original?.category_original??original?.category,place_type:null});const base=prev;
 for(const v of [...versionsNewestFirst].reverse()){const now=v.place_type||v.category?typeOf(v):prev;out.set(v.id,{from:prev,to:now,changed:now!==prev});prev=now;}
 return {base,rows:out};
}
// Clean editor input into the stored details object (only the chosen type's keys, no empty values).
function cleanDetails(type,raw){
 const d={};for(const k of FIELDS[type]){const v=raw?.[k];
  if(Array.isArray(v)){const list=[...new Set(v.filter(x=>DAYS.includes(x)||Object.values(PAY).flat().includes(x)))].slice(0,8);if(list.length)d[k]=list;}
  else if(typeof v==='string'&&v.trim())d[k]=v.trim().slice(0,200);}
 if(type==='spot'){const label=cleanLabel(raw?.label);if(label)d.label=label;}
 if(d.phone&&!/^[0-9+() -]{6,20}$/.test(d.phone))delete d.phone;
 return Object.keys(d).length?d:null;
}
function priceLabel(v){v=String(v);const won=PRICE.nonsan.includes(v),L=lang();
 const f=n=>won?Number(n).toLocaleString('ko-KR')+(L===1?'ウォン':L===2?' KRW':'원'):(L===2?'¥'+Number(n).toLocaleString('en-US'):Number(n).toLocaleString('ja-JP')+(L===0?'엔':'円'));
 if(v.startsWith('~'))return '~ '+f(v.slice(1));if(v.endsWith('~'))return f(v.slice(0,-1))+' ~';const [a,b]=v.split('-');return f(a)+' – '+f(b);}
function stayLabel(v){const n=Number(v);return n>=180?w('stayLong'):n>=60?w('stayHour',{n:String(n/60).replace(/\.5$/,'.5')}):w('stayMin',{n});}
// Rows for the detail box, ordered for the type: 관광지 = admission first, 가맹점 = hours and price first.
function detailRows(type,d){
 if(!d)return [];const rows=[];
 for(const k of FIELDS[type]){const v=d[k];if(v==null||(Array.isArray(v)&&!v.length))continue;
  const label=w(k==='hours'&&type==='spot'?'hoursShort':k);
  const text=k==='closed'||k==='payments'?v.map(x=>w(x)).join(', '):k==='stay'?stayLabel(v):k==='price'?priceLabel(v):String(v);
  rows.push({key:k,label,text});}
 return rows;
}
const api={typeOf,cleanLabel,customCategory,labelInfo,labelNote,categoryKey,categoryWords,unverifiedLabels,LABELS,LABEL_MAX,categoriesFor,historyTypes,cleanDetails,detailRows,BUSINESS,SPOT,words,w};
if(typeof module!=='undefined')module.exports=api;
if(typeof document==='undefined'){root.MUSUBU_PLACE_TYPE=api;return;}

// ---------- DOM ----------
const $=id=>document.getElementById(id);
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
const region=()=>root.MUSUBU_REGION?.current||'fukuoka';
let state=null; // {row, original:type, chosen:type, details, category}

function ensureStep(){
 let step=$('wikiTypeStep');if(step)return step;
 step=el('div','place-scroll pt-step');step.id='wikiTypeStep';step.hidden=true;
 $('wikiForm').before(step);return step;
}
function drawStep(){
 const step=ensureStep();step.replaceChildren();
 const h=el('h3','pt-title',w('step'));h.id='ptStepTitle';
 const group=el('div','pt-options');group.setAttribute('role','radiogroup');group.setAttribute('aria-labelledby','ptStepTitle');
 for(const type of ['spot','business']){
  const card=el('label','pt-option');const input=el('input');input.type='radio';input.name='ptType';input.value=type;input.checked=state.chosen===type;
  input.onchange=()=>{state.chosen=type;group.querySelectorAll('.pt-option').forEach(c=>c.classList.toggle('is-on',c.querySelector('input').checked));};
  const body=el('span','pt-option-body');const top=el('span','pt-option-top');top.append(el('strong',null,w(type)));
  if(type===state.original)top.append(el('span','pt-current',w('current')));
  body.append(top,el('span','pt-option-desc',w(type+'Desc')));card.append(input,el('span','pt-icon',type==='spot'?'⛩':'🍽'),body);
  card.classList.toggle('is-on',input.checked);group.append(card);}
 const actions=el('div','wiki-actions pt-actions');const cancel=el('button','pt-cancel',w('cancel'));cancel.type='button';
 cancel.onclick=()=>$('wikiEditor').close();
 const next=el('button','submit pt-next',w('next'));next.type='button';next.onclick=()=>showForm();
 actions.append(cancel,next);step.append(h,group,actions);
}
function field(label,input,id){const wrap=el('div','pt-field');const l=el('label',null,label);l.htmlFor=id;input.id=id;wrap.append(l,input);return wrap;}
function text(id,label,value,ph,max=200,type='text'){const i=el('input');i.type=type;i.maxLength=max;i.value=value||'';if(ph)i.placeholder=ph;return field(label,i,id);}
function checks(name,label,options,selected){const fs=el('fieldset','pt-checks');fs.append(el('legend',null,label));const box=el('div','pt-check-list');
 for(const o of options){const l=el('label','pt-check');const c=el('input');c.type='checkbox';c.name=name;c.value=o;c.checked=(selected||[]).includes(o);l.append(c,el('span',null,w(o)));box.append(l);}
 fs.append(box);return fs;}
function select(id,label,options,value,none,fmt){const s=el('select');const z=el('option',null,none);z.value='';s.append(z);
 for(const o of options){const opt=el('option',null,fmt?fmt(o):w('mapCategory_'+o));opt.value=o;s.append(opt);}s.value=options.includes(value)?value:'';return field(label,s,id);}
// Name field that belongs to a category select: visible and required only while 기타 is chosen. Also used by the
// new-place form (explore.js).
function labelField(id,choice,value){
 const wrap=text(id,w('label'),value,w('labelPh'),LABEL_MAX),input=wrap.querySelector('input');wrap.classList.add('pt-label-field');
 wrap.append(el('p','pt-hint pt-label-hint',w('labelHint')));
 const sync=()=>{const on=choice.value==='other';wrap.hidden=!on;input.required=on;};
 input.oninput=()=>input.setCustomValidity('');
 input.oninvalid=()=>input.setCustomValidity(input.value?'':w('label'));
 choice.addEventListener('change',()=>{sync();if(!wrap.hidden)input.focus();});sync();wrap.sync=sync;
 wrap.relabel=()=>{wrap.querySelector('label').textContent=w('label');input.placeholder=w('labelPh');wrap.querySelector('.pt-label-hint').textContent=w('labelHint');};
 return wrap;
}
function drawFields(){
 let box=$('ptFields');if(!box){box=el('div','pt-fields');box.id='ptFields';$('wikiTip').after(box);}
 box.replaceChildren();const type=state.chosen,d=state.details||{},fk=region()!=='nonsan';
 // Category list follows the type; keep the current category when it fits.
 const cats=categoriesFor(type),cat=cats.includes(state.category)?state.category:cats[0];
 const c=el('select');for(const o of cats){const opt=el('option',null,o==='other'?w('otherOption'):root.MUSUBU_I18N?.t('mapCategory_'+o)||o);opt.value=o;c.append(opt);}c.value=cat;
 box.append(field(w('category'),c,'ptCategory'));
 if(type==='spot')box.append(labelField('ptLabel',c,d.label));
 if(type==='spot'){
  box.append(text('ptFee',w('fee'),d.fee,w(fk?'feePh':'feePhKo')),text('ptHoursSpot',w('hoursSpot'),d.hours,'09:00–17:00'),
   select('ptStay',w('stay'),STAY,d.stay,w('stayNone'),stayLabel));
 }else{
  box.append(text('ptHours',w('hours'),d.hours,w('hoursPh')),checks('ptClosed',w('closed'),DAYS,d.closed),
   select('ptPrice',w('price'),PRICE[fk?'fukuoka':'nonsan'],d.price,w('priceNone'),priceLabel),
   text('ptMenu',w('menu'),d.menu,w('menuPh')),checks('ptPay',w('payments'),PAY[fk?'fukuoka':'nonsan'],d.payments),
   text('ptPhone',w('phone'),d.phone,w('phonePh'),20,'tel'));
  $('ptPhone').pattern='[0-9+() \\-]{6,20}';
 }
}
function drawHead(){
 let head=$('ptHead');if(!head){head=el('div','pt-head');head.id='ptHead';$('wikiForm').prepend(head);}
 head.replaceChildren();const line=el('span','pt-type-line',w('typeLine',{type:w(state.chosen)}));
 const back=el('button','pt-back',w('back'));back.type='button';back.onclick=()=>showStep();head.append(line,back);
 let warn=$('ptChange');if(!warn){warn=el('p','pt-change');warn.id='ptChange';warn.setAttribute('role','status');$('wikiNote').after(warn);}
 const changed=state.chosen!==state.original;warn.hidden=!changed;warn.textContent=changed?w('change',{from:w(state.original),to:w(state.chosen)}):'';
 $('wikiNote').placeholder=changed?w('reasonHint'):'';
 // Address: detailed example; businesses need street and number.
 $('wikiAddress').placeholder=w(region()==='nonsan'?'addressPhNs':'addressPhFk');
 let hint=$('ptAddressHint');if(!hint){hint=el('p','pt-hint');hint.id='ptAddressHint';$('wikiAddress').after(hint);}
 hint.hidden=state.chosen!=='business';hint.textContent=w(region()==='nonsan'?'addressHintNs':'addressHint');
}
function showStep(){state&&(state.details=read().details||state.details,state.category=$('ptCategory')?.value||state.category);drawStep();$('wikiTypeStep').hidden=false;$('wikiForm').hidden=true;$('wikiTypeStep').querySelector('input:checked')?.focus();}
function showForm(){$('wikiTypeStep').hidden=true;$('wikiForm').hidden=false;drawHead();drawFields();$('wikiName').focus();}
function readChecks(name){return [...document.querySelectorAll(`#ptFields input[name=${name}]:checked`)].map(i=>i.value);}
function read(){
 if(!state||!$('ptFields'))return {};
 const v=id=>$(id)?.value??'';
 const raw=state.chosen==='spot'?{fee:v('ptFee'),hours:v('ptHoursSpot'),stay:v('ptStay'),label:v('ptCategory')==='other'?v('ptLabel'):''}:{hours:v('ptHours'),closed:readChecks('ptClosed'),price:v('ptPrice'),menu:v('ptMenu'),payments:readChecks('ptPay'),phone:v('ptPhone')};
 return {place_type:state.chosen,category:v('ptCategory')||categoriesFor(state.chosen)[0],details:cleanDetails(state.chosen,raw)};
}
// Called by community.js on submit: the extra columns, and a confirmation when the type changes.
function payload(){return state?read():{};}
function confirmChange(){if(!state||state.chosen===state.original)return true;return root.confirm(w('confirm',{from:w(state.original),to:w(state.chosen)}));}
function open(row,version){
 const v=version||row.wiki||{};
 const original=typeOf(row);
 state={row,original,chosen:version?typeOf({place_type:version.place_type,category:version.category||row.category}):original,
  details:(version?version.details:row.details)||null,category:(version&&version.category)||row.category};
 drawStep();$('wikiTypeStep').hidden=false;$('wikiForm').hidden=true;void v;
}
function close(){state=null;const s=$('wikiTypeStep');if(s)s.hidden=true;const f=$('wikiForm');if(f)f.hidden=false;$('ptFields')?.remove();$('ptHead')?.remove();$('ptChange')?.remove();$('ptAddressHint')?.remove();}

// Detail box: editor-provided visit details for the place's type.
// Hashtag of a typed name with no translation: shown as typed (green as usual); its title says it is not translated.
// The detail chips are redrawn by phase-two.js at several moments, so the note follows every redraw.
function noteTag(){const tag=$('placeDialog')?.querySelector('.p2-chips span'),p=root.MUSUBU_EXPLORE?.selected,note=p&&!p.shop_id?labelNote(p):'';
 if(!tag||tag.title===note||(!note&&!tag.hasAttribute('title')))return;if(note)tag.title=note;else tag.removeAttribute('title');}
let chipWatch=null;
function watchChips(){const box=$('placeDialog')?.querySelector('.p2-chips');if(!box||chipWatch?.box===box)return;chipWatch?.obs.disconnect();
 const obs=new MutationObserver(noteTag);obs.observe(box,{childList:true,subtree:true,characterData:true});chipWatch={box,obs};}
function renderDetail(p){
 watchChips();
 document.querySelectorAll('#placeDialog .pt-visit').forEach(n=>n.remove());
 noteTag();
 if(!p||p.shop_id||p.is_example||p.is_demo)return;
 const rows=detailRows(typeOf(p),p.details);if(!rows.length)return;
 const box=el('section','pt-visit');box.append(el('h3',null,w('visitTitle')));const dl=el('dl');
 for(const r of rows){dl.append(el('dt',null,r.label));const dd=el('dd');
  if(r.key==='phone'){const a=el('a',null,r.text);a.href='tel:'+r.text.replace(/[^0-9+]/g,'');dd.append(a);}else dd.textContent=r.text;dl.append(dd);}
 box.append(dl,el('p','pt-visit-note',w('visitNote')));
 const dialog=$('placeDialog'),anchor=dialog?.querySelector('.visit-info')||dialog?.querySelector('.detail-audio');
 if(anchor)anchor.after(box);
}
document.addEventListener('musubu:wiki-open',e=>{const {type,row,version}=e.detail||{};close();if(type==='place'&&row)open(row,version);});
document.addEventListener('musubu:place-detail',e=>setTimeout(()=>renderDetail(e.detail.place),0));
document.addEventListener('musubu:languagechange',()=>{const dialog=$('placeDialog');if(dialog?.open)setTimeout(()=>renderDetail(root.MUSUBU_EXPLORE?.selected),0);
 if(state){if(!$('wikiTypeStep').hidden)drawStep();else{const keep=read();state.details=keep.details;state.category=keep.category;drawHead();drawFields();}}});
$('wikiEditor')?.addEventListener('close',close);
root.MUSUBU_PLACE_TYPE=Object.freeze({...api,labelField,payload,confirmChange,renderDetail,historyLabel:(from,to)=>w('historyType',{from:w(from),to:w(to)})});
})(typeof window!=='undefined'?window:globalThis);
