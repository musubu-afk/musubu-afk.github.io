# 후쿠오카 교통자료 사용 범위

2026-12-14 JST · [운행일](../subway/CALENDAR.md) · [검증 경로](../transit/FINAL.md)

## 시간표를 계산하는 구간

- [후쿠오카시 今宿姪浜線 なぎさ号](https://gtfs-data.jp/search?target_feed=fukuokacity*ImajukuMeinohamaLine) GTFS-JP, 福岡市 제공·株式会社姪浜タクシー 운행, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [시 공지와 운임표](https://www.city.fukuoka.lg.jp/jutaku-toshi/chiikikotsu/machi/imajuku-meinohama.html). 버전 20260223, 2025-04-01~2027-03-31. 정류장 ID 38개·이름 20개·34편·정차 658건·형상 4개를 가공했다. 차등운임은 구역별 성인 160/260/360엔, 어린이 110/160/210엔이다. PR #53의 전수 대조 기록을 계승하고 이번에는 현행 ZIP으로 산출물 일치, 안내지 일부 시각과 구역별 요금을 검사했다. 658건을 안내지와 다시 수작업 대조한 횟수로 보고하지 않는다.
- [버스 검색](../../routes/bus-gtfs.js)은 정류장별 시간, 방향, 예외일, 구역, 형상을 사용한다. [지하철 연결](../../routes/bus-route.js)은 姪浜駅北口(S20)와 姪浜역 사이 양방향만 허용한다. 약 110m 떨어진 지점의 보행 추정·역내 이동과 여유 60초를 반영한다. 운행일 불일치, 특별 운행 미확인, 환승시간 부족은 제외한다. 버스와 지하철 운임은 각 1회 더하고 미상인 값이 있으면 합계를 비운다. 승하차 간 공식 형상을 자른다. 실시간 운행·횡단보도·정류장 접근성은 현장 확인이 필요하다.
- [다자이후시 まほろば号](https://gtfs-data.jp/search?target_feed=dazaifucity*DazaifuCityCommunityBus) GTFS-JP, 福岡県太宰府市 제공, CC BY 4.0. 버전 20260211, 2025-09-29~2027-03-31. 지역 지원차 3개 노선의 46개 정류장·21편·290건을 가공했다. [시 안내 1](https://www.city.dazaifu.lg.jp/site/communitybus/17643.html) · [2](https://www.city.dazaifu.lg.jp/site/communitybus/17644.html) · [3](https://www.city.dazaifu.lg.jp/site/communitybus/17642.html). 일반 이용 가능, 정원 9명. [참고 조회](../../routes/dazaifu.js)는 양 끝 250m 이내의 승하차 가능한 정류장과 당일 순방향 시각, 200엔을 표시한다. 텐진 접근, 공석, 도보, 철도 환승과 코스 도착 계산에는 쓰지 않는다.

ZIP 원본은 저장소에서 제외했다. 가공본 안에 출처·버전·체크섬을 남겼다. 새 버전 반영 전 라이선스·운임·예외일·정류장 승하차·형상을 확인한다.

```sh
python3 -I tools/bus/build_gtfs_bus.py imajuku.zip /tmp/imajuku.json
cmp /tmp/imajuku.json routes/data/fukuoka-bus-gtfs.json
python3 -I tools/bus/build_dazaifu.py dazaifu.zip /tmp/dazaifu.json
cmp /tmp/dazaifu.json routes/data/dazaifu.json
node --test routes/bus-gtfs.test.mjs routes/transit-integration.test.mjs
```

## 니시테쓰와 JR

[국토교통성 P11](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-P11-2022.html), CC BY 4.0, 2022년 8월경 후쿠오카시 일대의 직사각 범위를 추출했다. [#53](https://github.com/musubu-afk/musubu-afk.github.io/pull/53)의 가공본과 생성기를 선별 재사용했다. 1,803건·계통명 492개 중 西日本鉄道（株）는 1,197건·435개다. 요청할 때만 양 끝 500m 내 각 3개 이름과 양쪽에 있었던 계통명 최대 5개를 표시한다. 방향·정차 순서·현행 운행·첫차·막차·운임·선형·실시간을 유추하지 않는다. 철도는 기존 [국토교통성 N02](https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N02-2025.html) 역 좌표와 사업자·노선명을 대조한다. 공통 노선도 양쪽에 정차하는 편이 있는지는 별도 확인한다.

[GTFS 데이터 저장소](https://gtfs-data.jp/search)에서 일본 전국 548개·후쿠오카 40개 피드 목록의 공개 조직명과 사업자 이름을 대조했다. [ODPT](https://www.odpt.org/), [BODIK](https://data.bodik.jp/), 지자체와 운영사 공개 검색도 확인했다. 이번 범위에서 주요 JR·니시테쓰 철도와 시내버스의 현행 운행편별 시간표·운임·실시간을 저장소에 재배포할 수 있는 근거를 확보하지 못했다. 별도 계약이나 수집 제한을 우회하지 않았다.

[교통편 안내](../../routes/fukuoka-connections.js)는 한국어·일본어·영어로 다음 역과 공식 확인처를 제시한다. 이름과 방향을 확인하기 위한 정보만 제공한다.

- [규슈산업대 공식 접근 안내](https://www.kyusan-u.ac.jp/guide/summary/access.html)와 [JR 九産大前](https://www.jrkyushu.co.jp/railway/station/1191537_1601.html)·[博多](https://www.jrkyushu.co.jp/railway/station/1191771_1601.html). 가고시마 본선 보통열차 정차 확인, 하카타에서 공항선 환승. 텐진 중앙우체국 앞 출발 대학행에만 대학 안내의 21A·25A·26A를 제시한다. 역방향은 九州産業大学前·九州産業大学南口 승차장 확인이 필요하다.
- [니시테쓰 전철](https://www.nishitetsu.jp/train/) 西鉄福岡(天神)에서 太宰府까지 西鉄二日市 환승 여부를 확인한다. [버스](https://www.nishitetsu.jp/bus/)는 旅人·공항버스와 [후쿠오카 타워](https://www.fukuokatower.co.jp/access/) 관련 정류장을 확인한다.
- [JR ゆふいんの森](https://www.jrkyushu.co.jp/trains/yufuinnomori/)는 전석 지정석이다. 기본 승차권과 지정석 특급권을 구분한다. 고속버스 ゆふいん号도 예약이 필요하다. 가격·공석을 추정하지 않는다.

## NAVITIME

[공개 플랜](https://api-sdk.navitime.co.jp/api/market/)은 RapidAPI Basic 월 500회 hard limit 무료, SBI Trial 500회 무료와 SBI Basic 유료를 구분한다. 월 기준은 구매일이다. [기존 연동 기록](../../routes/OPERATIONS.md)상 RapidAPI 키는 등록된 이력이 있다. 실제 구독 유지·옵션·잔여량·관리자 콘솔은 미확인이다. 신규 가입이나 호출은 하지 않았다.

[기존 Edge](../../supabase/functions/travel-route/providers.js)의 평균 철도·도보 경로에는 환승 수·요금 등이 응답에 있는 범위에서만 들어간다. 버스 및 열차의 예정 시간표 옵션은 확인되지 않았다. 평균 이동시간으로 탑승·도착시각을 채우지 않는다. [약관](https://api-sdk.navitime.co.jp/api/specs/description/rapid_tou.html)과 기존 제한에 따라 응답 저장·캐시·번역·지도 선형 사용을 추가하지 않았다. 기존 공식 목적지 대조, 31일 400회·24시간 32회·분당 8회·방문자 24시간 6회 등 한도를 유지했다. 후쿠오카 자체 대중교통 검색에서 NAVITIME을 호출하지 않는다.
