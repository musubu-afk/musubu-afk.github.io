// PHASE 07-A §9: registered-photo draft and commit. The server decides every permission; the draft only offers what
// place_photo_list allows, and nothing is reported as removed unless the server call succeeded.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=f=>fs.readFileSync(new URL('../'+f,import.meta.url),'utf8');
function load(config={}){
  const listeners={};const document={addEventListener:(n,f)=>(listeners[n]=f)};
  const window={MUSUBU_MAP_CONFIG:config};
  vm.runInNewContext(read('place-photos.js'),{window,document,URL:{revokeObjectURL(){}},CustomEvent:class{},crypto:{randomUUID:()=>'u'}});
  return {P:window.MUSUBU_PLACE_PHOTOS,listeners};
}
const server={enabled:true,can_add:true,can_cover:true,photos:[
  {id:'a',url:'https://x/a.jpg',is_cover:true,protected:false,mine:true,can_remove:true,can_request:false},
  {id:'b',url:'https://x/b.jpg',is_cover:false,protected:false,mine:false,can_remove:false,can_request:true},
  {id:'c',url:'assets/c.jpg',is_cover:false,protected:true,mine:false,can_remove:false,can_request:false},
  {id:'d',url:'https://x/d.jpg',is_cover:false,protected:false,mine:false,can_remove:false,can_request:true,requested:true}]};
function backend(fail={}){
  const calls=[];let n=0;
  const step=(op,...a)=>{calls.push([op,...a]);if(fail[op])throw new Error(op+'_failed');};
  return {calls,uid:async()=>'user-1',uuid:()=>'f'+(++n),
    remove:async id=>step('remove',id),request:async(id,r)=>step('request',id,r),
    upload:async(path)=>step('upload',path),add:async(pid,path)=>{step('add',pid,path);return {id:'new-'+n};},
    setCover:async id=>step('setCover',id)};
}

test('the feature is off unless the site flag is set', () => {
  assert.equal(load().P.enabled(),false);
  assert.equal(load({placePhotoEditing:false}).P.enabled(),false);
  assert.equal(load({placePhotoEditing:true}).P.enabled(),true);
  const {listeners}=load();
  assert.ok(listeners['musubu:wiki-open'],'the editor section is filled from the wiki-open event');
});

test('X follows the server permission: delete own, request others, never official; undo restores', () => {
  const d=load().P.createDraft(server);
  const key=id=>d.items.find(i=>i.id===id).key;
  assert.equal(d.toggle(key('a')),true);assert.equal(d.items[0].state,'remove');
  assert.equal(d.coverKey(),null,'a photo that will be removed is not shown as cover');
  assert.equal(d.toggle(key('b')),false,'a removal request needs a reason');
  assert.equal(d.toggle(key('b'),'초상권 문제'),true);assert.equal(d.items[1].state,'request');
  assert.equal(d.toggle(key('c'),'reason'),false,'official photos are protected');assert.equal(d.items[2].state,'kept');
  assert.equal(d.toggle(key('d'),'again'),false,'a photo already requested cannot be requested twice');
  assert.equal(d.changes(),2);
  d.toggle(key('a'));d.toggle(key('b'));
  assert.equal(d.changes(),0);assert.deepEqual(d.items.map(i=>i.state),['kept','kept','kept','kept']);
  assert.equal(d.coverKey(),key('a'));
  assert.equal(d.setCover(key('c')),false,'an official photo is not made the cover by members');
});

test('adding respects the per-place maximum and discard drops unsaved photos', () => {
  const d=load().P.createDraft(server,{max:6});
  const r=d.add([{blob:'1'},{blob:'2'},{blob:'3'}]);
  assert.deepEqual({...r},{added:2,dropped:1});
  assert.equal(d.active().length,6);
  d.reset();
  assert.equal(d.items.length,4);assert.equal(d.changes(),0);
  assert.equal(load().P.createDraft({...server,max:5}).max,5,'the server limit is used when given');
});

test('commit order: removals, requests, uploads, then cover; a failed upload keeps the rest', async () => {
  const {P}=load();const d=P.createDraft(server);
  d.toggle(d.items[0].key);d.toggle(d.items[1].key,'사유입니다');d.add([{blob:'x'},{blob:'y'}]);
  d.setCover(d.items.at(-1).key);
  const b=backend();const r=await P.commit(d,b,'pid-1');
  assert.deepEqual(b.calls.map(c=>c[0]),['remove','request','upload','add','upload','add','setCover']);
  assert.match(b.calls[2][1],/^places\/pid-1\/user-1\/f\d+\.jpg$/,'uploads go into the uploader’s own folder');
  assert.equal(r.failed.length,0);assert.equal(r.done.length,5);
  const d2=P.createDraft(server);d2.add([{blob:'x'}]);
  const r2=await P.commit(d2,backend({upload:true}),'pid-1');
  assert.equal(r2.done.length,0);assert.equal(r2.failed[0].op,'upload');
});

test('a refused removal is reported as failed, never as done', async () => {
  const {P}=load();const d=P.createDraft(server);d.toggle(d.items[0].key);
  const r=await P.commit(d,backend({remove:true}),'pid');
  assert.equal(r.done.length,0);assert.equal(r.failed[0].op,'remove');
});

test('an upload without a signed-in user is not attempted', async () => {
  const {P}=load();const d=P.createDraft(server);d.add([{blob:'x'}]);
  const b=backend();b.uid=async()=>null;
  const r=await P.commit(d,b,'pid');
  assert.equal(b.calls.length,0);assert.equal(r.failed[0].error,'sign_in_required');
});

test('the editor loads after community.js and the photo section precedes the name field', () => {
  const html=read('index.html');
  assert.ok(html.indexOf('place-photos.js')>html.indexOf('community.js'));
  const c=read('community.js');
  assert.ok(c.indexOf('id="wikiPhotos"')<c.indexOf('id="wikiName"'));
  assert.match(read('.github/release/runtime.txt'),/^place-photos\.js$/m);
});
