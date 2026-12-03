const labels = {
  daylight:['일출부터 일몰까지','日の出から日没まで','Sunrise to sunset'],
  hours:['운영시간 및 입장료','開館時間・料金','Hours & admission'],
  today:['오늘 운영시간','本日の開館時間','Today’s hours'], closure:['정기 휴무','定休日','Regular closures'],
  entry:['마지막 입장','最終入場','Last admission'], fee:['입장료','入場料','Admission'],
  feeDetails:['별도 시설 요금','別施設の料金','Separate facility fees'],
  open:['운영 중','営業中','Open'], closed:['운영 종료','営業時間外','Outside opening hours'],
  admissionEnded:['입장 마감','入場受付終了','Admission has ended'],
  always:['상시 개방','常時開放','Open 24 hours'], holiday:['휴무일','休業日','Closed today'],
  unknown:['운영시간 확인 필요','開館時間をご確認ください','Hours unconfirmed'],
  confirm:['방문 전 확인 필요','訪問前にご確認ください','Check before visiting'],
  free:['무료','無料','Free'], noClosure:['연중무휴','年中無休','No regular closing day'],
  tip:['추천 방문시간','おすすめの訪問時間','Suggested visit'],
  outdoorTip:['예보와 일조 시간을 고려한 야외 방문 추천이에요.','予報と日照時間をもとにした屋外見学の目安です。','Suggested for daylight and forecast conditions.'],
  indoorTip:['운영시간과 예보를 고려한 실내 관람 추천이에요.','開館時間と予報をもとにした屋内見学の目安です。','Suggested for indoor visiting hours and forecast conditions.'],
  nightTip:['일몰 후 운영시간에 맞춘 추천이에요.','日没後の営業時間に合わせた目安です。','Suggested for opening hours after sunset.'],
  noSlot:['예보 기간에 추천할 만한 방문시간이 없어요.','予報期間内におすすめできる時間帯がありません。','No suitable visit window in this forecast.'],
  insufficient:['운영시간·체류시간·예보가 확인되면 안내해요.','営業時間・滞在時間・予報がそろうとご案内します。','Available when opening hours, visit duration and forecasts are known.'],
  viewLot:['위치 보기 ↗','地図で見る ↗','View location ↗'],planner:['가는 방법 · 길찾기','行き方・ルート検索','Directions · Plan route'],
  access:['교통·주차 안내','交通・駐車場案内','Transport & parking'], address:['주소','所在地','Address'],
  parking:['주차','駐車場','Parking'], transit:['대중교통','公共交通機関','Public transport'],
  directions:['가는 방법','行き方','Directions'], externalNote:['이용하실 지도에서 출발지와 이동수단을 선택해 주세요.','地図サービスで出発地と移動手段を選んでください。','Choose your starting point and travel mode in the map service.'],
  google:['Google Maps','Google マップ','Google Maps'],naverApp:['네이버 지도 앱','NAVERマップアプリ','NAVER Map app'],naverWeb:['네이버 지도','NAVERマップ','NAVER Map'],
  naverNote:['네이버 지도 웹에서는 장소 검색 후 길찾기를 선택해 주세요.','NAVERマップのウェブ版では場所を検索してから経路案内を選んでください。','On NAVER Map web, select the place and then Directions.'],
  transitCheck:['출발 전 노선과 배차시간을 확인해 주세요.','出発前に路線・運行時刻をご確認ください。','Check routes and schedules before travelling.'],copyAddress:['주소 복사','住所をコピー','Copy address'],copied:['주소 복사됨','住所をコピーしました','Address copied'],
  maps:['아래 지도·길찾기에서 위치를 확인해 주세요.','下の地図・経路案内で場所をご確認ください。','Use the map and directions below to check the location.'],
  duration:['예상 체류시간','滞在時間の目安','Estimated visit duration'], minutes:['분','分',' min'],
  evidence:['방문정보 출처','利用情報の出典','Visitor information sources'],
  weather:['오늘의 날씨','今日の天気','Today’s weather'], loading:['예보 조회 중','予報を取得中','Loading forecast'],
  failed:['날씨 조회 불가','天気を取得できません','Weather unavailable'], noCoords:['등록된 좌표가 없어요.','位置情報が登録されていません。','No location coordinates available.'],
  updated:['현지 예보 시각','現地の予報時刻','Local forecast time'], page:['예보 페이지','予報ページ','Forecast page'],
  sun:['맑음','晴れ','Clear'],moon:['맑은 밤','夜間・晴れ','Clear night'],partly:['구름 조금','晴れ時々曇り','Partly cloudy'],
  cloud:['흐림','曇り','Overcast'],nightCloud:['구름 낀 밤','夜間・曇り','Cloudy night'],fog:['안개','霧','Fog'],
  snow:['눈','雪','Snow'],rain:['비','雨','Rain'],storm:['뇌우','雷雨','Thunderstorm'], skyUnknown:['상태 미확인','天気不明','Condition unavailable']
};
export function translator(lang) {
  const index = {ko:0,ja:1,en:2}[lang] ?? 2;
  return key=>labels[key][index];
}
