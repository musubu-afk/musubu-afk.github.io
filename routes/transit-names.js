// Names shown by MUSUBU for Fukuoka rail. Korean names only where an operator publishes them:
// 福岡市交通局 Korean route map (https://subway.city.fukuoka.lg.jp/kor/route/deta/map.pdf, checked 2026-12-09)
// for the subway, JR 筑肥線 / 鹿児島本線 and 西鉄貝塚線 / 天神大牟田線 names it shows; JR九州 Korean station page for 博多.
// A station with no published Korean name: a Korean reading of its Japanese name (국립국어원 외래어 표기법, 일본어) is
// shown with the Japanese name and marked as a reading, never as an official name (railStation(...).reading).
export const KO_SOURCE='https://subway.city.fukuoka.lg.jp/kor/route/deta/map.pdf';
export const SUBWAY_LINES={
  airport:{ko:'공항선',ja:'空港線',en:'Airport Line'},
  hakozaki:{ko:'하코자키선',ja:'箱崎線',en:'Hakozaki Line'},
  nanakuma:{ko:'나나쿠마선',ja:'七隈線',en:'Nanakuma Line'}
};
// Same order as routes/data/fukuoka-subway.json stations (tests check ja/en against it).
export const SUBWAY_STATIONS=[
  ['姪浜','메이노하마'],['室見','무로미'],['藤崎','후지사키'],['西新','니시진'],['唐人町','도진마치'],['大濠公園','오호리 공원'],
  ['赤坂','아카사카'],['天神','덴진'],['中洲川端','나카스카와바타'],['祇園','기온'],['博多','하카타'],['東比恵','히가시히에'],
  ['福岡空港','후쿠오카 공항'],['呉服町','고후쿠마치'],['千代県庁口','지요켄초구치'],['馬出九大病院前','마이다시 큐다이뵤인마에'],
  ['箱崎宮前','하코자키 미야마에'],['箱崎九大前','하코자키 큐다이마에'],['貝塚','가이즈카'],['櫛田神社前','구시다 신사'],
  ['天神南','덴진미나미'],['渡辺通','와타나베도리'],['薬院','야쿠인'],['薬院大通','야쿠인오도리'],['桜坂','사쿠라자카'],
  ['六本松','롯폰마쓰'],['別府','베후'],['茶山','자야마'],['金山','가나야마'],['七隈','나나쿠마'],['福大前','후쿠오카 대학'],
  ['梅林','우메바야시'],['野芥','노케'],['賀茂','가모'],['次郎丸','지로마루'],['橋本','하시모토']
].map(([ja,ko])=>({ja,ko}));
const SUBWAY_BY_JA=new Map(SUBWAY_STATIONS.map(s=>[s.ja,s]));
// 国土数値情報 N02 line names → official line names.
export const RAIL_LINES={
  '鹿児島線':{ja:'鹿児島本線',ko:'가고시마본선',en:'Kagoshima Main Line'},
  '筑肥線':{ja:'筑肥線',ko:'지쿠히선',en:'Chikuhi Line'},
  '香椎線':{ja:'香椎線',ko:null,en:'Kashii Line'},
  '篠栗線':{ja:'篠栗線',ko:null,en:'Sasaguri Line'},
  '筑豊線':{ja:'筑豊本線',ko:null,en:'Chikuho Main Line'},
  '天神大牟田線':{ja:'天神大牟田線',ko:'덴진 오무타선',en:'Tenjin Omuta Line'},
  '貝塚線':{ja:'貝塚線',ko:'가이즈카선',en:'Kaizuka Line'},
  '太宰府線':{ja:'太宰府線',ko:null,en:'Dazaifu Line'}
};
const RAIL_KO={
  'JR九州':{'博多':'하카타','姪浜':'메이노하마','下山門':'시모야마토','今宿':'이마주쿠','九大学研都市':'규다이갓켄토시','周船寺':'스센지','波多江':'하타에','糸島高校前':'이토시마코코마에'},
  '西鉄':{'貝塚':'가이즈카','名島':'나지마','西鉄千早':'니시테쓰치하야','香椎宮前':'가시이미야마에','西鉄香椎':'니시테쓰카시이','香椎花園前':'가시이카엔마에','唐の原':'도노하루','和白':'와지로','三苫':'미토마','西鉄新宮':'니시테쓰신구'}
};
// Korean readings (not official) of the JR九州 / 西鉄 stations in routes/data/fukuoka-rail-stations.json that have
// no operator-published Korean name. Long vowels are not marked, つ is 쓰, word-initial voiceless consonants are plain.
const RAIL_READING={
  'JR九州':{'けやき台':'게야키다이','ししぶ':'시시부','九産大前':'규산다이마에','二日市':'후쓰카이치','伊賀':'이가','千早':'지하야','千鳥':'지도리',
    '南福岡':'미나미후쿠오카','原田':'하루다','原町':'하루마치','古賀':'고가','吉塚':'요시즈카','和白':'와지로','土井':'도이','城戸南蔵院前':'기도난조인마에',
    '基山':'기야마','大野城':'오노조','天拝山':'덴파이잔','奈多':'나타','宇美':'우미','弥生が丘':'야요이가오카','新原':'신바루','新宮中央':'신구추오',
    '春日':'가스가','東福間':'히가시후쿠마','東郷':'도고','柚須':'유스','水城':'미즈키','海ノ中道':'우미노나카미치','福工大前':'훗코다이마에','福間':'후쿠마',
    '竹下':'다케시타','笹原':'사사바루','筑前山家':'지쿠젠야마에','筑前山手':'지쿠젠야마테','箱崎':'하코자키','篠栗':'사사구리','舞松原':'마이마쓰바라',
    '西戸崎':'사이토자키','都府楼南':'도후로미나미','酒殿':'사카도','長者原':'조자바루','門松':'가도마쓰','雁ノ巣':'간노스','須恵':'스에','須恵中央':'스에추오',
    '香椎':'가시이','香椎神宮':'가시이진구'},
  '西鉄':{'三国が丘':'미쿠니가오카','三沢':'미쓰사와','下大利':'시모오리','井尻':'이지리','大保':'오호','大橋':'오하시','太宰府':'다자이후',
    '春日原':'가스가바루','朝倉街道':'아사쿠라가이도','桜並木':'사쿠라나미키','桜台':'사쿠라다이','津古':'쓰코','白木原':'시라키바루','筑紫':'지쿠시',
    '紫':'무라사키','薬院':'야쿠인','西鉄二日市':'니시테쓰후쓰카이치','西鉄五条':'니시테쓰고조','西鉄平尾':'니시테쓰히라오','西鉄福岡（天神）':'니시테쓰후쿠오카(덴진)',
    '都府楼前':'도후로마에','雑餉隈':'잣쇼노쿠마','高宮':'다카미야'}
};
export const RAIL_READINGS=RAIL_READING;
const station=(ja,ko,en,lang)=>lang==='ko'?(ko?ko+'역('+ja+'駅)':ja+'駅'):lang==='en'?(en||ja+' Sta.'):ja+'駅';
// "기온역(祇園駅)" / "祇園駅" / "Gion".
export function subwayStation(ja,lang,en){return station(ja,SUBWAY_BY_JA.get(ja)?.ko,en,lang);}
export function subwayLine(id,lang){const l=SUBWAY_LINES[id];if(!l)return '';return lang==='ko'?'지하철 '+l.ko+'('+l.ja+')':lang==='en'?'Subway '+l.en:'地下鉄'+l.ja;}
export function railLine(n02,lang){const l=RAIL_LINES[n02];if(!l)return n02;return lang==='ko'?(l.ko?l.ko+'('+l.ja+')':l.ja):lang==='en'?l.en:l.ja;}
export function railStation(s,lang){const ja=s.name.replace(/駅$/,''),official=RAIL_KO[s.operator]?.[ja];
  if(lang==='ko'&&!official&&RAIL_READING[s.operator]?.[ja])return station(ja,RAIL_READING[s.operator][ja],null,lang)+'*';
  return station(ja,official,null,lang);}
// True when the Korean name shown is a MUSUBU reading (marked with * and explained under the list).
export function railReading(s){const ja=s.name.replace(/駅$/,'');return !RAIL_KO[s.operator]?.[ja]&&!!RAIL_READING[s.operator]?.[ja];}
const SHUTTLE={ko:['무료 셔틀버스','국제선','국내선'],ja:['無料連絡バス','国際線','国内線'],en:['Free shuttle bus','International','Domestic']};
// One name per moving leg, used by step titles, the route line and map labels.
export function rideName(leg,lang,t){
  if(leg.mode==='shuttle'){
    const [name,intl,dom]=SHUTTLE[lang]||SHUTTLE.ja;
    return leg.from?name+' ('+(leg.from==='international'?intl+' → '+dom:dom+' → '+intl)+')':name;
  }
  if(leg.mode==='rail'&&leg.lines?.every(l=>SUBWAY_LINES[l]))return subwayLines(leg.lines,lang);
  if(leg.mode==='walk')return t('walk');
  return [t(leg.mode),leg.label?.split(/[（(]/)[0].trim()].filter(Boolean).join(' ');
}
// Short form for the route line: "무료 셔틀버스 → 지하철 공항선(空港線) → 도보".
export function subwayLines(lines,lang){
  const ls=lines.map(l=>SUBWAY_LINES[l]);
  return lang==='ko'?'지하철 '+ls.map(l=>l.ko+'('+l.ja+')').join(' → '):lang==='en'?'Subway '+ls.map(l=>l.en).join(' → '):'地下鉄'+ls.map(l=>l.ja).join('→');
}
const codeOf=text=>typeof text==='string'?text.match(/\(([A-Z]\d{2})\)\s*$/)?.[1]:null;
// Subway legs of a result in the screen language (Korean names + Japanese, or Japanese/English official names).
// English names come from the timetable data (relabel); Korean and Japanese from the table above. No search is repeated.
export function localizeSubway(route,lang){
  if(!route||lang==='en')return route;
  const st=i=>SUBWAY_STATIONS[i];
  const named=(i,old)=>{const s=st(i);if(!s)return old;const c=codeOf(old);return subwayStation(s.ja,lang)+(c?' '+c:'');};
  const legs=(route.legs||[]).map(leg=>{
    if(leg.mode==='rail'&&Number.isInteger(leg.boardStation)&&leg.lines?.every(l=>SUBWAY_LINES[l])){
      const head=SUBWAY_BY_JA.get(leg.headsignJa);
      return {...leg,label:subwayLines(leg.lines,lang),board:named(leg.boardStation,leg.board),alight:named(leg.alightStation,leg.alight),
        stopNames:Array.isArray(leg.stopStations)&&leg.stopStations.every(i=>st(i))?leg.stopStations.map(i=>subwayStation(st(i).ja,lang)):leg.stopNames,
        headsign:head?(lang==='ko'?head.ko+'('+head.ja+')':head.ja):leg.headsignJa??leg.headsign};
    }
    if(leg.role==='transfer'&&Number.isInteger(leg.station)&&st(leg.station))return {...leg,transferAt:subwayStation(st(leg.station).ja,lang)};
    return leg;
  });
  return {...route,legs,...(route.alternatives?{alternatives:route.alternatives.map(a=>localizeSubway(a,lang))}:{})};
}
