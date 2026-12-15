// Offline contract only. No host import, credentials, network calls or production flag.
import {publicCopy,shareDraft} from '../community.js';
export function prepareSubmission(plan,ctx,{confirmed=false,account,owner,description}={}) {
  if (!confirmed || !account?.id || account.is_anonymous!==false || owner!==account.id) throw Error('ownership');
  const draft=shareDraft(plan,{title:plan.name,description});
  if (!draft || draft.stops.length!==plan.items.filter(i=>i.type==='visit').length) throw Error('invalid');
  const {course}=publicCopy(draft,ctx);
  if(course.stops.length!==draft.stops.length) throw Error('unavailable');
  return {payload:course};
}
export const sharing=Object.freeze({enabled:false,list:async()=>[],publish:async()=>{throw Error('disabled');}});
