// Surveyed public TAGO nodes, 2026-12-12. Destination direction is verified by route order.
// Source https://www.data.go.kr/data/15098529/openapi.do
// Coordinates belong to the stop IDs, never to the Google Maps result.
// 420 stop IDs and direction from https://tagobus.com/route/34060/TSB290000153
// 420 coordinates from the Ministry's 2026-11-09 CSV: https://www.data.go.kr/data/15067528/fileData.do
export const nonsanBusSegments=[
  {
    "line": "307",
    "routeId": "TSB290000072",
    "board": {
      "id": "TSB290000347",
      "name": "시외버스터미널",
      "lat": 36.203748,
      "lng": 127.088969
    },
    "alight": {
      "id": "TSB290000586",
      "name": "신풍리",
      "lat": 36.188667,
      "lng": 127.174923
    }
  },
  {
    "line": "419",
    "routeId": "TSB290000151",
    "board": {
      "id": "TSB290000875",
      "name": "건양대학교.와야리",
      "lat": 36.180729,
      "lng": 127.111406
    },
    "alight": {
      "id": "TSB290000880",
      "name": "탑정호",
      "lat": 36.177102,
      "lng": 127.1593501
    }
  },
  {
    "line": "402",
    "routeId": "TSB290000106",
    "board": {
      "id": "TSB290001311",
      "name": "논산역",
      "lat": 36.207833,
      "lng": 127.0918631
    },
    "alight": {
      "id": "TSB290000725",
      "name": "두월1리",
      "lat": 36.164103,
      "lng": 127.139787
    }
  },
  {
    "line": "402",
    "routeId": "TSB290000106",
    "board": {
      "id": "TSB290000722",
      "name": "관촉1동",
      "lat": 36.189251,
      "lng": 127.1162981
    },
    "alight": {
      "id": "TSB290000725",
      "name": "두월1리",
      "lat": 36.164103,
      "lng": 127.139787
    }
  },
  {
    "line": "420",
    "routeId": "TSB290000153",
    "board": {
      "id": "TSB290000810",
      "name": "강청1리",
      "lat": 36.145215,
      "lng": 127.1697721
    },
    "alight": {
      "id": "TSB290000817",
      "name": "종연3리",
      "lat": 36.173277,
      "lng": 127.1453101
    }
  },
  {
    "line": "420",
    "routeId": "TSB290000153",
    "board": {
      "id": "TSB290000816",
      "name": "종연리",
      "lat": 36.169017,
      "lng": 127.147406
    },
    "alight": {
      "id": "TSB290000817",
      "name": "종연3리",
      "lat": 36.173277,
      "lng": 127.1453101
    }
  }
];
