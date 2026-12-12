// Parking fees are independent of admission fees. Never infer a specific lot's fee
// or accessibility from a site-level claim. Sources are exposed in Visitor information sources.
const w=(ko,ja,en)=>({ko,ja,en});
const ref=(url,fields)=>({url,fields,checked:'2026-12-04'});
const lot=(name,address,fee='unknown',extra={})=>({name,address,fee,...extra});
const province=id=>'https://tour.chungnam.go.kr/prog/trsrcn/kor/sub02_01_02/view.do?trsrcnNo='+id;
const tap='https://www.nonsan.go.kr/tapjeong/html/sub02/0202.html';
const sunshine='https://nlms.nonsan.go.kr/sunshine/html/sub04/0406.html';
const data={
 '96403b1b-e074-412f-8f9a-eb3cc8864b97':{
  availability:'yes',fee:'unknown',accessible:'mobility',
  lots:[
   // WGS84 points inside official parking parcels, computed from VWorld cadastral geometry (EPSG:5186).
   lot(w('북문2주차장','北門第2駐車場','North Gate lot 2'),'충청남도 논산시 부적면 신풍리 824','unknown',{lat:36.18630559,lng:127.15365746,pnu:'4423035027108240000',detailsUrl:tap,carAccess:true}),
   lot(w('남문주차장','南門駐車場','South Gate lot'),'충청남도 논산시 가야곡면 종연리 148-4','unknown',{lat:36.17662631,lng:127.15863297,pnu:'4423040029101480004',detailsUrl:tap})
  ],
  note:w('교통약자 전용 주차장은 북문 쪽에 별도 안내되어 있습니다. 개별 요금은 관리사무실에 확인하세요.','移動に配慮が必要な方専用の駐車場は北門側に別途案内されています。各駐車場の料金は管理事務所へご確認ください。','A separate mobility-priority parking area is listed near the north entrance. Confirm individual lot fees with the management office.'),
  sources:[ref('https://landdesign.kr/',['parkingLots:coordinates']),ref(tap,['parkingLots','accessible:mobility']),ref(province(351),['parking:availability'])]
 },
 '5b0d517c-6abd-44be-bc44-9dbfcd0a25a3':{
  availability:'yes',fee:'free',accessible:'conflict',
  note:w('한국관광공사 무장애 안내에는 장애인 주차구역 2면이 기재되어 있으나 다른 안내와 상이해 방문 전 확인이 필요합니다.','韓国観光公社のバリアフリー案内には障がい者用区画2台分の記載がありますが、別の案内と異なるため事前にご確認ください。','One KTO accessibility guide lists two accessible spaces, but another differs. Confirm before visiting.'),
  sources:[ref('https://access.visitkorea.or.kr/ms/detail.do?cotId=7d53be1b-821e-44c6-bfac-344be7c2fa81',['parking:accessible']),ref('https://korean.visitkorea.or.kr/detail/ms_detail.do?cotid=8fcd31dd-d434-4cbf-9597-c0d843250d83',['parking:accessible:conflict']),ref('https://kor.clubrichtour.co.kr/bbs/board.php?bo_table=datagokr_Kor&device=mobile&wr_id=2874',['parking:fee:KTO-republished'])]
 },
 'eabd6699-3528-42f6-865a-fb583cab7a2e':{availability:'yes',fee:'free',sources:[ref(province(369),['parking:fee'])]},
 '2887ef08-b1a8-4ac4-94fc-c4e742d22337':{
  availability:'yes',fee:'free',lots:[
   lot(w('제1주차장','第1駐車場','Lot 1'),null,'free',{location:w('밀리터리체험관 정문','ミリタリー体験館正門','Military experience center entrance')}),
   lot(w('제2주차장','第2駐車場','Lot 2'),null,'free',{location:w('선샤인스튜디오 매표소 앞','サンシャインスタジオ券売所前','Sunshine Studio ticket office')}),
   lot(w('제3주차장','第3駐車場','Lot 3'),null,'free',{location:w('1950 낭만스튜디오 부근','1950浪漫スタジオ付近','Near the 1950 Romantic Studio')}),
   lot(w('제4주차장','第4駐車場','Lot 4'),null,'free',{location:w('제3주차장 아래쪽','第3駐車場の下側','Below lot 3')})
  ],sources:[ref(sunshine,['parking:fee','parkingLots:location'])]
 },
 '312e55ba-196c-4bc1-ad86-5f5bc5328cf3':{
  availability:'yes',fee:'unknown',accessible:'conflict',
  note:w('무장애 관광 안내 간 장애인 전용 주차구역 정보가 달라 방문 전 확인하세요.','バリアフリー案内の障がい者用区画の情報が一致しないため、事前にご確認ください。','Accessibility guides disagree about dedicated parking. Confirm before visiting.'),
  sources:[ref('https://access.visitkorea.or.kr/ms/detail.do?cotId=762e3ac7-eb0b-408b-bde0-2e3c417672de',['parking:accessible']),ref('https://korean.visitkorea.or.kr/detail/ms_detail.do?cotid=eb03bccd-6494-44b4-b766-c15727caf2dc',['parking:accessible:conflict'])]
 },
 'd6d73807-2a85-43d4-b148-72ad484f0d36':{availability:'yes',fee:'unknown',sources:[ref(province(343),['parking:availability'])]},
 'ae611a9c-ec22-4fd6-8d3d-5e89fe473b58':{availability:'no',fee:'unknown',note:w('충남관광 기본정보 기준 전용 주차시설 없음. 인근 주차는 방문 전 확인하세요.','忠清南道の観光案内では専用駐車場なし。周辺の駐車場は事前にご確認ください。','The provincial guide lists no dedicated parking. Check nearby options before visiting.'),sources:[ref(province(364),['parking:availability'])]},
 'ff718453-06a2-494b-930c-23d4b6a68e6a':{availability:'yes',fee:'unknown',sources:[ref(province(372),['parking:availability'])]},
 'ceb3134d-f2f8-4203-b3ac-4df8a935edd0':{
  availability:'yes',fee:'paid',accessible:'yes',
  lots:[
   // Official access page: the only official lot is on the north side. Its marker on the official access map
   // matches OSM way 180240810 (amenity=parking, fee=yes); lat/lng is that polygon's centroid, checked 2026-12-06.
   lot(w('오호리공원 유료주차장','大濠公園有料駐車場','Ohori Park paid parking'),'福岡県福岡市中央区大濠公園1','paid',{lat:33.5894868,lng:130.3764215,osmWay:180240810,carAccess:true,
    location:w('공원 북쪽','公園北側','North side of the park'),
    hours:w(['5~9월 05:00~23:00','10~4월 07:00~23:00','영업시간 외 입출고 불가'],['5月〜9月 5:00〜23:00','10月〜4月 7:00〜23:00','営業時間外の入出庫不可'],['May–Sep 05:00–23:00','Oct–Apr 07:00–23:00','No entry or exit outside these hours']),
    capacity:w('승용차 104대','普通車104台','104 cars'),
    detailsUrl:'https://www.ohorikouen.jp/access/index.html',accessible:'yes',feeDetail:w(['승용차 첫 2시간 220엔','이후 30분당 170엔'],['普通車 最初2時間220円','以降30分毎170円'],['Cars: ¥220 for first 2 hours','Then ¥170 per 30 min'])})],
  sources:[ref('https://www.ohorikouen.jp/access/index.html',['parking:fee','parkingLots','parkingLots:location','parkingLots:hours','parkingLots:capacity']),ref('https://www.openstreetmap.org/way/180240810',['parkingLots:coordinates']),ref('https://search.ipos-land.jp/p/detailp.aspx?id=M29029351',['parking:accessible','parkingLots:address'])]
 },
 '15450b80-c5a8-404f-9a23-3fd57acedae0':{
  availability:'yes',fee:'paid',nearby:true,
  lots:[lot(w('타임즈 유후인역 앞','タイムズ由布院駅前','Times Yufuin Station'),'大分県由布市湯布院町川北6','paid',{detailsUrl:'https://times-info.net/P44-oita/C213/park-detail-BUK0041155/',feeDetail:w('평일 30분 200엔 · 토·일·공휴일 20분 200엔','平日30分200円・土日祝20分200円','Weekdays ¥200/30 min; weekends/holidays ¥200/20 min')})],
  note:w('유후인 일대의 민간 주차장 예시입니다. 시설별 요금이 다릅니다.','由布院周辺の民間駐車場の一例です。料金は施設ごとに異なります。','Example of a private lot near Yufuin Station. Fees vary by facility.'),
  sources:[ref('https://times-info.net/P44-oita/C213/park-detail-BUK0041155/',['parkingLots:fee','parkingLots:address'])]
 }
};
export function parkingProfile(id){return data[id]||null;}
export function parkingSummary(info){
 const keys=[];
 if(info.availability==='no')keys.push('parkingNone');
 else if(info.fee==='free')keys.push('parkingFreeExists');
 else if(info.fee==='paid')keys.push(info.nearby?'parkingNearbyPaid':'parkingPaidExists');
 else keys.push('parkingAvailable');
 if(info.accessible==='yes')keys.push('parkingAccessible');
 else if(info.accessible==='mobility')keys.push('parkingMobility');
 return keys;
}
export function lotFeeKey(lot){return lot.fee==='free'?'parkingFree':lot.fee==='paid'?'parkingPaid':null;}


// Structured parking facts are shared by the visit panel and both types of map card.
export function parkingFacts(lot,t,lang){
  const fee=lotFeeKey(lot);
  return [
    [t('parkingFeeFact'),lot.feeDetail?.[lang]||(fee?t(fee):null)],
    [t('parkingHoursFact'),lot.hours?.[lang]],
    [t('parkingCapacityFact'),lot.capacity?.[lang]],
    [t('parkingFacilitiesFact'),lot.accessible==='yes'?t('parkingAccessible'):null]
  ].filter(([,value])=>value).map(([label,value])=>({label,lines:[value].flat()}));
}
