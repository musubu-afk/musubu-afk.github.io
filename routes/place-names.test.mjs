import test from 'node:test';
import assert from 'node:assert/strict';
import {placeAliases,matchesQuery} from './place-names.js';

const ohori={name:'오호리공원',story_key:'ohori',translations:{ja:{name:'大濠公園'}}};
const regionLocales={en:{ohoriTitle:'Ohori Park'},ko:{},ja:{}};

test('registered places are searchable in Korean, Japanese and English', () => {
  const aliases=placeAliases(ohori,{regionLocales});
  assert.deepEqual(aliases,['오호리공원','大濠公園','Ohori Park']);
  const choice={name:'大濠公園',address:'',aliases};
  for(const q of ['大濠公園','오호리공원','ohori park','Ohori'])assert.ok(matchesQuery(choice,q),q);
  assert.ok(!matchesQuery(choice,'天神'));
});

test('content locale names are included and empty values ignored', () => {
  const bench={name:'오호리공원의 조용한 벤치',translations:{ja:{name:'大濠公園の静かなベンチ'},en:null}};
  const content={'오호리공원의 조용한 벤치':{en:{name:'A Quiet Bench in Ohori Park'},ja:{}}};
  assert.deepEqual(placeAliases(bench,{content}),['오호리공원의 조용한 벤치','大濠公園の静かなベンチ','A Quiet Bench in Ohori Park']);
});

test('stations keep matching through their names', () => {
  assert.ok(matchesQuery({name:'博多駅',names:['하카타역','博多駅','Hakata Station']},'hakata station'));
});
