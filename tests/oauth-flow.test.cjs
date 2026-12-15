const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('account-auth.js','utf8');
const guest={id:'g',is_anonymous:true},email={id:'e',is_anonymous:false,identities:[{provider:'email'}]};
const google=id=>({id,is_anonymous:false,identities:[{provider:'google'}]});
async function harness(initial){
 let active=initial,stored,callback,state,done,calls=[];
 const auth={
  onAuthStateChange(fn){state=fn;fn('INITIAL_SESSION',{user:initial});},
  getUser:async()=>({data:{user:active}}),
  signInAnonymously:async()=>{throw Error('unexpected guest creation');},
  signOut:async()=>{calls.push('out');return {};},
  signInWithOAuth:async opts=>{calls.push('login');assert.equal(opts.options.queryParams.prompt,'select_account');return {data:{url:'mock'}};},
  linkIdentity:async()=>{calls.push('link');return {data:{url:'mock'}};}
 };
 const db={auth,rpc:async()=>({data:{google:true,kind:active===email?'email':active?.is_anonymous?'guest':'google'}})};
 const window={MUSUBU_EXPLORE:{makeAccountClient:()=>db,readAuthSettings:async()=>({external:{google:true}})},
 MUSUBU_REGION:{current:'nonsan',setRegion(){}},MUSUBU_I18N:{lang:'ko',setLanguage(){}},MUSUBU_UI:{go(){}}};
 const location={origin:'https://example.invalid',href:'https://example.invalid/',assign(){}};
 vm.runInNewContext(source,{window,navigator:{},URL,URLSearchParams,queueMicrotask,Event,CustomEvent,location,
  document:{addEventListener:(name,fn)=>callback=fn,dispatchEvent:e=>{if(e.detail)done=e.detail;}},
  history:{replaceState(){}},sessionStorage:{getItem:()=>stored,setItem:(_,v)=>stored=v,removeItem:()=>stored=null}});
 const A=window.MUSUBU_ACCOUNT;await A.policy();
 return {A,calls,expire(){active=null;},logout(){active=null;state('SIGNED_OUT',null);},
 async finish(user,err=''){active=user;location.href=location.origin+'/?'+err;await callback();assert.equal(stored,null);return done;}};
}
test('first Google link preserves guest ID and only then resumes a reward',async()=>{
 const h=await harness(guest);await h.A.google('link','reward','g');
 assert.deepEqual(h.calls,['link']);assert.equal((await h.finish(google('g'))).rewardId,'reward');
});
test('returning Google login selects an account with no data transfer',async()=>{
 const h=await harness(guest);await h.A.google('login','reward','g');
 assert.deepEqual(h.calls,['login']);const d=await h.finish(google('other'));
 assert.equal(d.outcome,'accountRestored');assert.equal(d.rewardId,null);
});
test('connected account cannot relink and can still sign out',async()=>{
 const h=await harness(google('x'));await assert.rejects(h.A.google('link',null,'x'));
 await h.A.signOut();h.logout();await h.A.google('login',null,undefined);assert.deepEqual(h.calls,['out','login']);
});
test('unlinked email member must retain the same verified identity',async()=>{
 for(const [id,outcome] of [['e','accountLinked'],['other','accountOAuthFailed']]){
  const h=await harness(email);await h.A.google('link',null,'e');assert.equal((await h.finish(google(id))).outcome,outcome);
 }
});
test('OAuth conflict, cancellation and missing provider never resume rewards',async()=>{
 for(const [err,result] of [['error_code=identity_already_exists','accountConflict'],['error=access_denied','accountOAuthFailed'],['','accountOAuthFailed']]){
  const h=await harness(guest);await h.A.google('link','reward','g');const d=await h.finish(guest,err);
  assert.equal(d.outcome,result);assert.equal(d.rewardId,null);
 }
});
test('changed and expired sessions cannot fall through to guest creation or a different user',async()=>{
 const h=await harness(guest);await assert.rejects(h.A.google('link',null,'wrong'));
 h.expire();await assert.rejects(h.A.google('link',null,'g'));assert.deepEqual(h.calls,[]);
});
test('link conflict waits for a fresh explicit login and drops prior rewards',async()=>{
 const h=await harness(guest);
 await h.A.google('link','reward','g');
 assert.equal((await h.finish(guest,'error_code=identity_already_exists')).outcome,'accountConflict');
 assert.deepEqual(h.calls,['link']);
 await h.A.google('login',null,'g');
 assert.deepEqual(h.calls,['link','login']);
 const result=await h.finish(google('member'));
 assert.equal(result.outcome,'accountRestored');assert.equal(result.rewardId,null);
});
test('cancelled callback with missing session keeps implicit wallet entry off',async()=>{
 const h=await harness(guest);await h.A.google('login',null,'g');
 assert.equal((await h.finish(null,'error=access_denied')).outcome,'accountOAuthFailed');
 assert.equal(h.A.walletEntryAllowed,false);
});
