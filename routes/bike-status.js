// 사용자 검수 1차: the two status words of the place detail's bike lines, from recorded facts only.
// known: bikeParking[placeId] (bike.js). port: a confirmed share port at the place (no such record exists yet).
// lots: confirmed bicycle parking; none:true only when an official source says there is none. Anything else is
// "not confirmed" (Ohori Park: the official access page lists car parking only).
export function bikeVisitStatus(known,inArea){
  return {share:known?.port?'share_port':inArea?'share_area':'share_check',
    park:known?.lots?.length?'park_yes':known?.none===true?'park_none':'park_unknown'};
}
