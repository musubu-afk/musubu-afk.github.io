// Availability in the visit panel requires a recorded facility or an explicit absence.
export function bikeVisitStatus(known,verifiedPort=null){
  return {share:verifiedPort||known?.port?'shareYes':known?.noPort===true?'shareNo':null,
    park:known?.lots?.length?'bicycleParkingYes':known?.none===true?'bicycleParkingNo':null};
}
