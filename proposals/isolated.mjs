import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const a='00000000-0000-0000-0000-000000000001',b=a.slice(0,-1)+'2',c=a.slice(0,-1)+'3';
await db.exec(`create role anon;create role authenticated;create schema auth;
create table auth.users(id uuid primary key,is_anonymous boolean);
insert into auth.users values ('${a}',true),('${b}',false),('${c}',false);
create function auth.uid() returns uuid language sql as $$ select current_setting('test.uid',true)::uuid $$;
create table public.places(id uuid primary key,kind text,author_id uuid,category text,story_key text,status text,is_example boolean);
alter table public.places enable row level security;
insert into public.places values ('${a}','resident','${a}','walk',null,'approved',false),('${b}','official',null,'walk','donam','approved',false),('${c}','resident','${a}','walk',null,'pending',false);`);
await db.exec(fs.readFileSync('proposals/category.sql','utf8'));
await db.exec(`insert into musubu_category.editors values ('${a}'),('${b}');set role authenticated`);
const check=async (uid,id,expected,replacement,ok)=>{
 await db.exec(`set test.uid='${uid}'`);
 assert.equal((await db.query('select public.edit_place_category($1,$2,$3) ok',[id,expected,replacement])).rows[0].ok,ok);
};
await check(a,a,'walk',null,true);await check(c,a,'walk','meal',false);
await check(a,a,'walk','invalid',false);await check(a,a,'walk','meal',true);
await check(a,a,'walk','stay',false);await check(a,c,'walk','other',false);
await check(a,b,'walk','rest',false);await check(c,b,'walk','rest',false);
await check(b,b,'walk','rest',true);
await assert.rejects(db.exec("update public.places set category='walk'"),/permission denied/);
await db.exec('reset role;set role anon');
await assert.rejects(db.query('select public.edit_place_category($1,$2,$3)',[a,'meal','rest']),/permission denied/);
await db.exec('reset role');
assert.deepEqual((await db.query('select category,category_manual from public.places order by id')).rows.map(r=>[r.category,r.category_manual]),[['meal',true],['rest',true],['walk',false]]);
console.log('PASS 12 local checks including author, anonymous editor, official editor, stale updates, grants and RLS');
await db.exec(`create table public.tour_regions(id text primary key,bounds jsonb);
insert into public.tour_regions values ('nonsan','[[36,127],[37,128]]');
create table public.shops(shop_id text primary key,is_demo boolean,category text,name text default 'fixture',
 address text default 'road',region text default 'nonsan',business_hours text,phone text,description text,
 products jsonb,external_url text,accommodation_type text);
alter table public.shops enable row level security;
insert into public.shops(shop_id,is_demo,category) values ('shop',false,'meal'),('demo',true,'meal'),('unknown',false,'meal');`);
await db.exec(fs.readFileSync('proposals/shop-and-visit.sql','utf8'));
await db.exec(`insert into musubu_category.publications(shop_id,reviewed_name,reviewed_address,reviewed_region,latitude,longitude,approved)
 values ('shop','fixture','road','nonsan',36.2,127.2,true),('demo','fixture','road','nonsan',36.2,127.2,true);
 set role anon;`);
const published=async()=> (await db.query('select * from public.approved_shop_directory()')).rows.map(r=>Object.values(r)[0].shop_id);
assert.deepEqual(await published(),['shop']);
await assert.rejects(db.query('select * from musubu_category.publications'),/permission denied/);
await db.exec("reset role;update public.shops set name='changed' where shop_id='shop';set role anon");
assert.deepEqual(await published(),[]);
await db.exec("reset role;update public.shops set name='fixture' where shop_id='shop';set role authenticated");
console.log('PASS public projection, demo exclusion, hidden registry, identity mismatch');
for(const [actor,id,expected,next,ok] of [[b,'unknown','meal','gift',false],[a,'shop','meal','gift',false],[c,'shop','meal',null,false],[b,'demo','meal','gift',false],[b,'shop','meal','photo',false],[b,'shop','meal',null,true],[b,'shop','meal','gift',true],[b,'shop','meal','stay',false]]){
 await db.exec(`set test.uid='${actor}'`);
 assert.equal((await db.query('select public.edit_shop_category($1,$2,$3) ok',[id,expected,next])).rows[0].ok,ok);
}
await assert.rejects(db.exec("update public.shops set category='meal'"),/permission denied/);
for(const [v,ok] of [[{},true],[{fee:'0'},true],[{fee:0},false],[{x:'foo'},false],[{phone:'0'.repeat(201)},false],[[],false]]){
 assert.equal((await db.query('select public.valid_visit_details($1) ok',[JSON.stringify(v)])).rows[0].ok,ok);
}
console.log('PASS 15 shop, grant and validation cases');
await db.exec('reset role');
await db.exec(`update musubu_category.publications set approved=false;
 create policy insert_fixture on public.places for insert to authenticated with check (status='pending');
 grant insert(status) on public.places to authenticated;
 set role authenticated`);
assert.deepEqual(await published(),[]);
assert.equal((await db.query("select public.edit_shop_category('shop','gift','stay') ok")).rows[0].ok,false);
await assert.rejects(db.exec("insert into public.places(status,visit_details) values('approved','{}')"),/row-level security/);
await db.exec("reset role;alter table public.places alter column id set default gen_random_uuid();set role authenticated");
await db.exec(`insert into public.places(status,visit_details) values ('pending','{"hours":"manual"}')`);
await assert.rejects(db.exec("update public.places set visit_details='{}'"),/permission denied/);
await db.exec('reset role');
console.log('PASS 4 denial checks including withdrawn approval and pending-only insert policy');
await db.exec(fs.readFileSync('proposals/rollback.sql','utf8'));
await db.exec('set role authenticated');
await assert.rejects(db.query('select public.edit_place_category($1,$2,$3)',[a,'meal','walk']),/permission denied/);
await assert.rejects(db.query('select public.edit_shop_category($1,$2,$3)',['shop','gift','meal']),/permission denied/);
await db.exec('reset role');
assert.equal((await db.query("select category from public.shops where shop_id='shop'")).rows[0].category,'gift');
assert.equal((await db.query("select visit_details->>'hours' value from public.places where visit_details is not null")).rows[0].value,'manual');
await db.exec("set role authenticated");
await assert.rejects(db.exec("insert into public.places(status,visit_details) values ('pending','{}')"),/permission denied/);
console.log('PASS 5 rollback checks');
await db.exec('set role anon');
await assert.rejects(published(),/permission denied/);
console.log('PASS directory disabled after rollback');
await db.close();
