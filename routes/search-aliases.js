// Multilingual names of well-known Fukuoka trip endpoints that are neither registered MUSUBU places
// nor journey stations (those already match in every language through place-names.js / service.js).
// An alias only turns what the visitor typed into the Japanese name the address search knows,
// so "후쿠오카타워" finds what "福岡タワー" finds. Results, coordinates and categories always come
// from the provider response; nothing here is shown as a result.
// `names` are spellings published by the place or the city (see `source`); `typed` are common
// spellings without an official source, accepted only as input.
export const searchAliases=[
  {region:'fukuoka',query:'福岡タワー',names:['후쿠오카 타워','福岡タワー','Fukuoka Tower'],
    source:'https://www.fukuokatower.co.jp/guide/pamphlet.php'},
  {region:'fukuoka',query:'九州産業大学',names:['九州産業大学','Kyushu Sangyo University'],typed:['규슈산업대학교','규슈산업대학','규슈 산업대학'],
    source:'https://www.kyusan-u.ac.jp/guide/summary/access.html'},
  {region:'fukuoka',query:'天神',names:['텐진','덴진','天神','Tenjin'],
    source:'https://gofukuoka.jp/ko/'}
];
const norm=s=>String(s??'').normalize('NFKC').toLocaleLowerCase().replace(/[\s・·.()（）-]/g,'');
// Whole-name match only: "텐진" maps to 天神, "텐진 호르몬" stays as typed.
export function providerQuery(text,region){
  const q=norm(text);
  if(!q)return text;
  const hit=searchAliases.find(a=>a.region===region&&[...a.names,...(a.typed||[])].some(n=>norm(n)===q));
  return hit?hit.query:text;
}
