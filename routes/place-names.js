// Names of one registered place in every supported language, so a journey search
// finds it whichever language the visitor types in (e.g. 大濠公園 / 오호리공원 / Ohori Park).
// Sources mirror MUSUBU_EXPLORE.view: the stored name, its translations, content
// locales and story titles. The displayed name still follows the current UI language.
export function placeAliases(place,{content={},regionLocales={}}={}){
  const names=[place.name,...Object.values(place.translations||{}).map(v=>v?.name),
    ...Object.values(content[place.name]||{}).map(v=>v?.name),
    ...(place.story_key?Object.values(regionLocales).map(r=>r?.[place.story_key+'Title']):[])];
  return [...new Set(names.filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim()))];
}
export function matchesQuery(choice,query){
  const q=query.trim().toLocaleLowerCase();
  return [choice.name,choice.address,...(choice.names||[]),...(choice.aliases||[])].some(v=>v?.toLocaleLowerCase().includes(q));
}
