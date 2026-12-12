// Registered locations, for local checks only. A nearby stop is not a verified walk.
const station = {lat:36.207272, lng:127.0925};
const hall = {lat:36.181808, lng:127.11054};
const bridge = {lat:36.1839972, lng:127.1568266};
export const checks = [
  ['station-bridge',station,bridge],
  ['hall-bridge',hall,bridge],
  ['station-gaetaesa',station,{lat:36.24278,lng:127.23028}],
  ['station-gwanchoksa',station,{lat:36.18832,lng:127.11315}],
  ['station-donam',station,{lat:36.2093,lng:127.1805}],
  ['station-sunshine',station,{lat:36.10237,lng:127.10653}],
  ['station-ssanggyesa',station,{lat:36.105491,lng:127.205845}],
  ['hall-gaetaesa',hall,{lat:36.24278,lng:127.23028}]
];
