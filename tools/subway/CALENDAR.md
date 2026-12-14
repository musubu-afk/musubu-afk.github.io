# 일본 운행일 검증

2026-12-14 JST. 한국은 [Asia/Seoul 규칙](../../routes/nonsan-day.js), 일본은 Asia/Tokyo를 사용한다. 날짜별 시간은 UTC+9로 계산하고 운영사별로 운행일을 선택한다.

- [내각부 공휴일 CSV](https://www8.cao.go.jp/chosei/shukujitsu/syukujitsu.csv)와 지하철 데이터 2026~2027년 35일을 대조했다. 보유 달력 마지막 날은 2027-11-23이다. 2026-05-06과 2027-03-22는 대체휴일, 2026-09-22는 국민의 휴일이다. [dayType](../../routes/fukuoka-subway.js)은 일반 일요일과 공휴일을 구분한 뒤 양쪽에 휴일 시간표를 적용한다. 토요일과 평일은 별도다.
- 공항선·하코자키선은 2026-04-01, 나나쿠마선은 2026-11-21 시행 자료다. 시행 전과 확인된 종료일 밖 구간은 배제한다. 자정 직후에는 전날 24시 이후 운행편도 전날 기준으로 검토한다. [2026년 오봉 공지](https://subway.city.fukuoka.lg.jp/topics/detail.php?id=2322)에 따라 8월 13~15일은 휴일표다. [7월 15일](https://subway.city.fukuoka.lg.jp/topics/detail.php?id=2300)·[11월 8일](https://subway.city.fukuoka.lg.jp/topics/detail.php?id=2351)의 임시열차는 정규표에서 제외하고 경고한다. 연말연시 12월 29일~1월 3일과 미확인 오봉은 평상시 표의 참고 경로만 허용하고 코스 도착을 확정하지 않는다.
- [나기사호와 다자이후](../rail/CONNECTIONS.md)는 각각 GTFS calendar와 calendar_dates에 따른다. 나기사호 2026-12-30~2027-01-03은 주말 및 추가 휴일이 합쳐진 휴일표다. 다자이후 지원차에는 별도 휴무가 있다. 양 피드 모두 2027-03-31 이후에는 갱신이 필요하다.
- [공항 무료 연결버스](https://www.fukuoka-airport.jp/access/bus2.html)는 국내선 출발 45개, 국제선 출발 41개 안내 시각이 있다. 07:00~18:59는 5~6분 간격으로만 표시하며 계산상 최대 6분 대기가 첫 저녁 게시 시각을 넘지 않게 한다. 탑승 10분과 터미널 이동 3분은 추정치다. 밤 막차 뒤 다음날 첫차를 구분한다. 셔틀 선형은 그리지 않는다.

변경 공지 확인 후 적용일·시행 구간·종료일·평소와 다른 운행일을 기록하고 전날 심야와 휴일 다음날을 재검사한다. 검증 명령은 `node --test tests/fukuoka-subway.test.mjs tests/airport-shuttle.test.mjs routes/bus-gtfs.test.mjs routes/transit-integration.test.mjs`이다.
