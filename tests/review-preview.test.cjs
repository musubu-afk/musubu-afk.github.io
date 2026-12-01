// In-memory fixtures never reach the public review database.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('review-cards.js','utf8');
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.classList={add:name=>this.className+=' '+name};}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 addEventListener(){} focus(){this.focused=true;}
 setAttribute(name,value){this[name]=value;}
}
const win=new Element();
win.MUSUBU_I18N={t:k=>k,locale:'ko',lang:'ko'};
win.MUSUBU_REVIEW_PHOTOS={gallery:r=>new Element('gallery'+r.photo_paths.length)};
const doc=new Element();
doc.createElement=t=>new Element(t);
doc.createTextNode=t=>Object.assign(new Element('text'),{textContent:t});
const ctx={window:win,document:doc,Intl,Date,localStorage:{getItem:()=>null}};
vm.createContext(ctx);vm.runInContext(source,ctx);
const host=new Element();
const rows=Array.from({length:8},(_,i)=>({
 id:String(i),rating:4,created_at:new Date(Date.UTC(2026,10,i+1)).toISOString(),
 review_text:'First line\nSecond line',photo_paths:Array(i%4).fill('photo')
}));
const render=(list=rows,scope='first')=>win.MUSUBU_REVIEW_CARDS.list(host,list,'reviews',scope);
const [track,more,filter]=[()=>host.children[1],()=>host.children[3],i=>host.children[0].children[i].onclick()];
const count=()=>track().children.length;
const ids=()=>track().children.map(n=>n.dataset.reviewId);
render([]);assert.equal(host.children[0].textContent,'emptyReviews');
for(let n=1;n<=3;n++){render(rows.slice(0,n));assert.equal(count(),Math.min(n,2));assert.equal(more().hidden,n<3);}
render();assert.deepEqual(ids(),['7','6']);
assert.deepEqual(track().children[0].children[1].children.map(n=>n.tag),['gallery3','p']);
assert.equal(track().children[0].children[1].children[1].textContent,'First line\nSecond line');
more().onclick();assert.deepEqual(ids(),['7','6','5','4']);assert(track().children[2].focused);
assert.deepEqual(track().children[3].children[1].children.map(n=>n.tag),['p']);
render();assert.equal(count(),4);
filter(1);assert.deepEqual(ids(),['7','6']);more().onclick();assert.deepEqual(ids(),['7','6','5','3']);
filter(2);assert.deepEqual(ids(),['4','0']);assert.equal(more().hidden,true);
render(rows.filter(r=>r.photo_paths.length));assert.equal(count(),0);assert.equal(host.children[2].hidden,false);
render(rows,'second');assert.equal(count(),2);assert.equal(host.children[0].children[0]['aria-pressed'],'true');
const app=fs.readFileSync('app.js','utf8');
const handler=app.slice(app.indexOf('function imageError(event)'),app.indexOf("$('detailImage').onerror"));
const imgCtx={fallback:'assets/shop-placeholder.svg'};vm.createContext(imgCtx);vm.runInContext(handler,imgCtx);
const img={dataset:{fallback:'assets/nearby-stay.svg'},onerror:()=>{},src:'missing.jpg'};
imgCtx.imageError({currentTarget:img});assert.equal(img.src,'assets/nearby-stay.svg');assert.equal(img.onerror,null);
console.log('PASS: latest-first review lists, incremental expansion, original text, and image fallback.');
