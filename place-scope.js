// PHASE 05 — what the public pages show of the approved places, without touching the database.
// explore.js passes every loaded row through here once per load; nothing is written back or stored.
(function(){
 // §13 Out of the Fukuoka presentation scope: kept in the database (reviews, story, audio), not listed,
 // mapped or recommended. Matched by id AND region so no other row can be hidden by mistake.
 const hidden=[{id:'15450b80-c5a8-404f-9a23-3fd57acedae0',region:'fukuoka'}];
 // PHASE 05 §12 / PHASE 07-A §5 — display translations for approved rows, kept in memory only.
 // name: [text, basis]  basis 'official' = the operator's / city's own name (source in the comment);
 //                      'translation' / 'transliteration' = MUSUBU wording, shown with a small note.
 // reason / tip: MUSUBU translations of the writer's own text, keeping its meaning and tone.
 // The original name and text are never replaced, and a row that already has a translation keeps it.
 const O='official',T='translation',R='transliteration';
 const local={
  // Same place as the official 大濠公園 entry (visit/catalog.js).
  '94380cb2-9874-4524-b5c5-b719cb13ebfa':{ja:{name:['大濠公園',O],reason:'散歩しやすく、休める場所がたくさんあります。'},en:{name:['Ohori Park',O],reason:'Great for a walk, with lots of places to rest.'}},
  // JR Kyushu station name (routes/transit-names.js uses the same).
  'b83d5804-a0b9-4632-b2b9-86804b996a6c':{ja:{name:['博多駅',O],reason:'駅としてだけでなく福岡市の中心地で、さまざまなショッピングや食事の施設もそろっています。'},en:{name:['Hakata Station',O],reason:'More than a station — it is the heart of Fukuoka City, with plenty of shopping and dining.'}},
  // Fukuoka City's name for the national historic site (fukuokajyo.com).
  '0c42e25e-819e-413b-8459-33ddea9d4964':{ja:{name:['福岡城跡',O],reason:'福岡の歴史を感じられます。'},en:{name:['Fukuoka Castle Ruins',O],reason:'A place to feel the history of Fukuoka.'}},
  // The stores' own names (Pokémon Center official store page; Starbucks Japan store page detail-962).
  '62b84ee7-5274-4188-ab5d-d5943f4fceb7':{ja:{name:['ポケモンセンターフクオカ',O],reason:'ポケモンが好きなら、観光の途中に立ち寄るのがおすすめです。'},en:{name:['Pokémon Center Fukuoka',O],reason:'If you like Pokémon, it is a great stop during your sightseeing.'}},
  'fbe0054d-c6cb-42fc-8fef-ccec94b1aeca':{ja:{name:['スターバックス コーヒー 福岡大濠公園店',O],reason:'散歩しながら飲むコーヒーを買えます。'},en:{name:['Starbucks Coffee Fukuoka Ohori Park',O],reason:'You can pick up a coffee to drink on your walk.'}},
  // 美松コーヒー本店 — VISIT FUKUOKA (Fukuoka Prefecture official guide) lists “Mimatsu Coffee | 美松コーヒー本店”.
  'b7a5732b-ad82-4cba-8585-36a4eebcb756':{ja:{name:['美松コーヒー本店',O],reason:'自家焙煎で、コーヒーがおいしいです。'},en:{name:['Mimatsu Coffee (main store)',O],reason:'They roast their own beans, so the coffee is delicious.'}},
  // Sign on the registered photo and Kyushu Sangyo University's dormitory page: 九州産業大学 立花寮 (no English name published).
  'a0819a73-da19-4409-91b0-e0cb853ee2fe':{ja:{name:['九州産業大学 立花寮',O],reason:'暖房が暖かく、お湯もよく出て、ご飯がおいしいです。'},en:{name:['Kyushu Sangyo University Tachibana Dormitory',T],reason:'The heating is warm, there is plenty of hot water, and the meals are good.'}},
  // 星乃珈琲店 is the chain's Japanese name (hoshinocoffee.com); the row itself is written HOSHINO COFFEE.
  'e52f94c9-6f37-4873-96d7-b47dc01986c9':{ja:{name:['星乃珈琲店',O],reason:'星乃珈琲店、雰囲気のいいカフェ。'},en:{name:['Hoshino Coffee',O],reason:'Hoshino Coffee — a café with a nice atmosphere.'}},
  // Written in Japanese by its author. 博多一幸舎 is the chain's name (ikkousha.com); ko/en are MUSUBU readings.
  '73c792f6-8c34-4d69-9349-f9bef42413a6':{ko:{name:['하카타 잇코샤',R],reason:'회전율이 좋아서 부담 없이 맛있는 돈코츠 라멘을 먹을 수 있어요. 돈코츠 라멘 말고도 시오 돈코츠 라멘이나 한입 교자 같은 단품 메뉴도 많아요🍜'},en:{name:['Hakata Ikkousha',R],reason:'Quick turnover, so you can casually enjoy a tasty tonkotsu ramen. Besides tonkotsu there are plenty of extras such as salt tonkotsu ramen and bite-size gyoza 🍜'}},
  // 肉ちゃんうどん 博多駅南店: the sign on the registered photo and Japanese restaurant listings.
  '7be6eb2a-dcdb-4cd1-bf0b-856baaff2fa6':{ja:{name:['肉ちゃんうどん 博多駅南店',O],reason:'北九州・小倉の郷土料理「小倉肉うどん（どきどきうどん）」の専門店です。濃いしょうゆベースのつゆに、大きめの角切りにした国産牛（ほほ肉やすじ肉など）をたっぷりのせ、お好みで刻みしょうがを加えて、ピリッとさっぱり味わうのが特徴です。'},en:{name:['Nikuchan Udon, Hakata-eki Minami',R],reason:'A specialist in Kokura-style beef udon (“dokidoki udon”), a local dish of the Kokura area in Kitakyushu. A rich soy-based broth is piled with large cubes of Japanese beef (cheek, tendon and more), and you can add chopped ginger to taste for a sharp, clean finish.'}},
  // The row is named only “이자카야” (izakaya): a common noun, translated as such; the shop itself is unidentified.
  'd681ab9c-2adf-481b-a2b2-6c33a7fa7685':{ja:{name:['居酒屋',T],reason:'史上最高においしいお店です。絶対また行きます！！'},en:{name:['Izakaya',T],reason:'The best food spot ever — I am definitely going back!!'}},
  // Konyang University (건양대학교) campus building; no Japanese or English building name is published.
  'fc41a01a-e5c2-4bc6-a7cc-86ccfeb8b286':{ja:{name:['建陽大学 キョンサンハックァン講堂',R],reason:'ピザとハンバーガーがおいしかったです。',tip:'ほかの人に取られる前に、早めに取りに行きましょう。'},en:{name:['Konyang University Gyeongsang Hall Auditorium',R],reason:'The pizza and burgers were great.',tip:'Grab yours quickly before everyone else does.'}},
  // Nonsan official sites: the Japanese text already exists in the database; English is MUSUBU's translation of it
  // (names in Revised Romanization, as used by the Korea Tourism Organization).
  'ff718453-06a2-494b-930c-23d4b6a68e6a':{en:{name:['Tomb of King Gyeon Hwon',T],reason:'Said to be the tomb of Gyeon Hwon, founder of Later Baekje. Legend has it that he was buried here, following his last wish to rest where he could see his beloved Wansan (today’s Jeonju).'}},
  '2887ef08-b1a8-4ac4-94fc-c4e742d22337':{en:{name:['Sunshine Land',T],reason:'Home to the filming sets of the drama “Mr. Sunshine”, recreating the streets of Hanseong in the Korean Empire of the early 1900s. The 1950 Studio, recreating streets just after the Korean War, is here too.'}},
  'eabd6699-3528-42f6-865a-fb583cab7a2e':{en:{name:['Onbit Natural Recreation Forest',T],reason:'An exotic recreation forest where metasequoia woods, a lake and European-style villas come together. Known as a filming location of the drama “Our Beloved Summer”, it has become a popular K-drama spot.'}},
  '312e55ba-196c-4bc1-ad86-5f5bc5328cf3':{en:{name:['Gwanchoksa Temple',T],reason:'Founded under King Gwangjong of Goryeo, Gwanchoksa is home to Korea’s largest stone Buddha, known as “Eunjin Mireuk”. Designated a Treasure in 1963, it became a National Treasure in 2018.'}},
  'd6d73807-2a85-43d4-b148-72ad484f0d36':{en:{name:['Gaetaesa Temple',T],reason:'Built by Wang Geon, founder of Goryeo, to mark the defeat of Later Baekje and the unification of the Later Three Kingdoms. Its name carries the wish to end war and open an age of peace.'}},
  'ae611a9c-ec22-4fd6-8d3d-5e89fe473b58':{en:{name:['Ssanggyesa Temple (Nonsan)',T],reason:'A temple at the foot of Bulmyeongsan in the Daedunsan range. Its main hall, Daeungjeon, is a designated Treasure, famous for its ornate flower-lattice doors.'}}
 };
 // Texts that exist only in a community edit (place_edits), keyed by the exact edited text: a later edit with other
 // words no longer matches and is shown as written, never with an outdated translation.
 const editedText={
  'd681ab9c-2adf-481b-a2b2-6c33a7fa7685':{name:{'이자카야 - Enya':{ja:['居酒屋 Enya',T],en:['Izakaya Enya',T]}}}
 };
 // MUSUBU translations of the visitor reviews registered so far, keyed by the exact review text (closing
 // punctuation ignored). Display only: review_text, rating, author and date stay as they are in the database.
 const reviewText={
  '좋아요':{ja:'いいですね。',en:'Nice.'},
  '좋습니다':{ja:'よかったです。',en:'It was good.'},
  '존맛':{ja:'めちゃくちゃおいしい！',en:'Insanely good!'},
  '맛집':{ja:'ごはんがおいしいです。',en:'Great food.'},
  'Good':{ko:'좋아요',ja:'よかったです。'},
  '관광목적으로 좋네요':{ja:'観光で訪れるのにいいですね。',en:'Good for sightseeing.'},
  '출렁다리는 저녁엔 입장 못하네요.. 시간 확인 바랍니다':{ja:'吊り橋は、夜は入れないんですね…。時間を確認してください。',en:'You cannot enter the suspension bridge in the evening… Please check the hours.'},
  '포켓몬센터 방문했습니다':{ja:'ポケモンセンターに行ってきました。',en:'I visited the Pokémon Center.'},
  '돈코츠 라멘 맛있었습니다':{ja:'豚骨ラーメン、おいしかったです！',en:'The tonkotsu ramen was delicious!'},
  '[실시간 검증 1790664403520] A 브라우저에서 등록한 발표 테스트 후기입니다':{ja:'［リアルタイム検証 1790664403520］ブラウザAから登録した発表用テストのクチコミです。',en:'[Live check 1790664403520] A presentation test review posted from browser A.'},
  '[실시간 검증 1790664403520] 모바일 B 세션에서 등록한 두 번째 테스트 후기입니다':{ja:'［リアルタイム検証 1790664403520］モバイルBのセッションから登録した2件目のテスト用クチコミです。',en:'[Live check 1790664403520] The second test review, posted from mobile session B.'},
  '[다국어 검증 1790728458741] 한국어로 남긴 후기 원문입니다':{ja:'［多言語検証 1790728458741］韓国語で書いたクチコミの原文です。',en:'[Language check 1790728458741] An original review written in Korean.'},
  '[多言語テスト 1790728458741] 日本語で書いたクチコミです':{ko:'[다국어 테스트 1790728458741] 일본어로 쓴 후기입니다.',en:'[Language test 1790728458741] A review written in Japanese.'},
  '[기능 검증 2026-10-29] 가상 숙박시설의 후기 저장·실시간 반영 테스트입니다. 실제 숙박 후기가 아닙니다':{ja:'［機能検証 2026-10-29］架空の宿泊施設で、クチコミの保存とリアルタイム反映を確認するテストです。実際の宿泊の感想ではありません。',en:'[Feature check 2026-10-29] A test of saving and live updates for a fictional stay. Not a real guest review.'}
 };
 const bare=s=>String(s||'').normalize('NFC').trim().replace(/[\s.!。！~]+$/u,'');
 const reviews=new Map(Object.entries(reviewText).map(([k,v])=>[bare(k),v]));
 const review=(text,lang)=>reviews.get(bare(text))?.[lang]||null;
 const isHidden=p=>!!p&&hidden.some(h=>h.id===p.id&&h.region===p.region);
 // The Yufuin festival banner (travel-banners.js) stays in the data; the Fukuoka home page does not show it.
 const hiddenBanners=[{id:'yufuin',region:'fukuoka'}];
 const showBanner=b=>!b||!hiddenBanners.some(h=>h.id===b.id&&h.region===b.region);
 function apply(rows){
  const kept=(Array.isArray(rows)?rows:[]).filter(p=>!isHidden(p));
  for(const p of kept){
   const langs=local[p.id];if(!langs)continue;
   const t=p.translations&&typeof p.translations==='object'?p.translations:{};
   const next={...t};let changed=false;
   for(const [l,fields] of Object.entries(langs)){
    if(l===p.language)continue;
    const row={...(t[l]||{})},basis={...(row.musubu_basis||{})};
    for(const [key,value] of Object.entries(fields)){
     if(row[key])continue; // an existing translation always wins
     const [text,b]=Array.isArray(value)?value:[value,T];
     row[key]=text;basis[key]=b;changed=true;
    }
    if(Object.keys(basis).length)row.musubu_basis=basis;
    next[l]=row;
   }
   if(changed)p.translations=next;
  }
  return kept;
 }
 // What a translated field rests on, for the small note under a title or description.
 // A community edit (p.wiki) replaces the registered text. A field the edit left as it was keeps its translation,
 // an edited text uses its own entry above, and anything else has none.
 const same=(p,key)=>!p.wiki||String(p.wiki[key]||'').trim()===String(p[key]||'').trim();
 const editedEntry=(p,lang,key)=>editedText[p.id]?.[key]?.[String(p.wiki?.[key]||'').trim()]?.[lang]||null;
 const basis=(p,lang,key)=>!p?null:same(p,key)?p.translations?.[lang]?.musubu_basis?.[key]||null:editedEntry(p,lang,key)?.[1]||null;
 // The fields explore.js view() shows instead of the edited text, in the page language.
 function edited(p,lang){
  const out={};if(!p?.wiki)return out;
  for(const key of ['name','reason','tip']){
   if(!String(p.wiki[key]||'').trim())continue;
   const text=same(p,key)?p.translations?.[lang]?.[key]:editedEntry(p,lang,key)?.[0];
   if(text)out[key]=text;
  }
  return out;
 }
 window.MUSUBU_PLACE_SCOPE=Object.freeze({apply,isHidden,showBanner,basis,edited,review});
})();
