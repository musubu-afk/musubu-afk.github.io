// Run from the checkout with node, pg and PostgreSQL 17 binaries in PATH.
// Creates only a disposable Unix socket cluster, never uses an existing database.
import pg from 'pg';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const root=fs.mkdtempSync('/tmp/musubu78-'),dir=root+'/data';
const env={PATH:process.env.PATH,PGHOST:root,PGDATABASE:'postgres',PGUSER:'fixture',LC_ALL:'C'};
const run=(bin,...args)=>execFileSync(bin,args,{env,stdio:['ignore','pipe','inherit']});
const read=f=>fs.readFileSync(f,'utf8');
const stage=id=>read('proposals/DB-'+id+'.sql');
const uid=i=>'00000000-0000-0000-0000-'+String(i).padStart(12,'0');
const connect=async(database='postgres')=>{
 const c=new pg.Client({host:root,user:'fixture',port:5432,database,ssl:false});
 await c.connect();await c.query("set statement_timeout='6s'");return c;
};
let checks=0,started=false;
const eq=(a,b)=>{assert.deepEqual(a,b);checks++};
const deny=async(p,code='42501')=>{await assert.rejects(p,e=>e.code===code);checks++};
const scalar=async(c,s,args)=>(await c.query(s,args)).rows.map(x=>Object.values(x)[0])[0];
const role=async(c,i)=>c.query(`reset role;set role ${i?'authenticated':'anon'}; set test.uid='${i?uid(i):''}';set test.guest='${i===1}'`);
const edit=(c,i,from,to,version=0)=>scalar(c,'select public.edit_place_category($1,$2,$3,$4)',[uid(i),from,to,version]);
const merchant=(c,id,from,to,version=0)=>scalar(c,'select public.edit_shop_category($1,$2,$3,$4)',[id,from,to,version]);
const listings=async c=>(await c.query('select public.approved_shop_directory() as row')).rows.map(r=>r.row);
try{
 run('initdb','-U','fixture','-D',dir,'-E','UTF8','-A','trust','--no-locale');
 run('pg_ctl','-D',dir,'-l',root+'/server.log','-o',"-k "+root+" -c listen_addresses='' -c jit=off", 'start');started=true;
 const db=await connect(),q=(s,a)=>db.query(s,a);
 const migration=read('supabase/migrations/20261201045446_bind_community_rewards_to_auth_users.sql');
 await q(`create role service_role;create role anon;create role authenticated;
 create schema auth;create schema musubu_private;
 create table auth.users(id uuid primary key,is_anonymous boolean);
 insert into auth.users values ('${uid(1)}',true),('${uid(2)}',false),('${uid(3)}',false);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql as $$select jsonb_build_object('is_anonymous',current_setting('test.guest',true)::boolean)$$;
 grant usage on schema auth to authenticated;
 create table public.tour_regions(id text primary key,bounds jsonb);
 insert into public.tour_regions values ('nonsan','[[36,127],[37,128]]');
 create table public.places(id uuid primary key default gen_random_uuid(),kind text default 'resident',author_id uuid,
 category text,story_key text,status text default 'approved',is_example boolean default false,name text default 'example',
 region text default 'nonsan',latitude float8 default 36.18,longitude float8 default 127.15,address text,
 reason text,tip text,language text,address_original text,pin_color text,image_url text,created_at timestamptz default now());
 create table public.shops(shop_id text primary key,is_demo boolean,category text,name text default 'fixture',
 address text default 'road',region text default 'nonsan',business_hours text,phone text,description text,products jsonb,
 external_url text,accommodation_type text);
 insert into public.shops(shop_id,is_demo,category) values ('shop',false,'meal'),('demo',true,'meal'),('unknown',false,'meal');
 insert into public.places(id,author_id,kind,status,category,is_example,name) values
 ('${uid(1)}','${uid(1)}','resident','approved','walk',false,'local'),
 ('${uid(2)}',null,'official','approved','walk',false,'official'),
 ('${uid(3)}','${uid(1)}','resident','pending','walk',false,'pending'),
 ('${uid(4)}','${uid(1)}','resident','approved','walk',true,'example'),
 ('${uid(5)}','${uid(1)}','resident','approved','walk',false,'시험용');
 update public.places set created_at=now()-interval '1 day';
 alter table public.places enable row level security;
 alter table public.places force row level security;
 alter table public.shops enable row level security;
 alter table public.tour_regions enable row level security;
 create policy public_regions on public.tour_regions for select to authenticated using(true);
 create policy public_places on public.places for select to anon using(status='approved');
 grant select(id,status,category) on public.places to anon;
 ${migration.slice(migration.indexOf('create or replace function musubu_private.check_place_submission'),migration.indexOf('grant insert(id,place_id,rating'))}
 create trigger fixture_check before insert on public.places for each row execute function musubu_private.check_place_submission();
 alter default privileges in schema public grant execute on functions to anon,authenticated;`);
 const backup=(label)=>{
  run('pg_dump','-Fc','-f',root+'/'+label,'postgres');run('createdb',label);
  run('pg_restore','-e','-d',label,root+'/'+label);
 };
 backup('before78');
 await q(read('proposals/preflight.sql'));
 await q('grant select on public.places to anon');
 await deny(q(stage('A')),'P0001');await q('rollback; revoke select on public.places from anon');
 await q(stage('A'));
 eq(await scalar(db,"select count(*)::int from pg_proc p join pg_roles r on r.oid=p.proowner where p.pronamespace='musubu_category'::regnamespace and p.prosecdef and not r.rolcanlogin and not r.rolbypassrls and r.rolname='musubu_editor_api' and p.proconfig is not null"),3);
 await role(db,3);await q("insert into public.places(id,name,category) values ($1,'old form','meal')",[uid(9)]);
 await q("reset role");
 await q(`insert into musubu_category.editors values ('${uid(1)}',true,true),('${uid(2)}',true,true)`);
 for(const i of [0,1]){
  await role(db,i);
  await deny(edit(db,1,'walk','meal'));await deny(listings(db));await deny(merchant(db,'shop','meal','gift'));
  await deny(q('select * from musubu_category.editors'));
  await deny(q('select category_version from public.places'));
 }
 await q('reset role');await q(stage('B'));
 await role(db,0);await deny(edit(db,1,'walk','meal'));
 await role(db,1);
 eq(await edit(db,1,'walk',null),true);
 eq(await edit(db,1,'walk','invalid'),false);
 eq(await edit(db,1,'walk','meal'),true);
 eq(await edit(db,1,'walk','stay'),false);
 for(const i of [2,3,4,5])eq(await edit(db,i,'walk','rest'),false);
 await deny(q("update public.places set category='walk'"));
 await deny(q('update public.places set author_id=null'));
 await deny(q('insert into musubu_category.editors default values'));
 await deny(q('update musubu_category.publications set approved=true'));
 await role(db,3);
 eq(await edit(db,1,'meal','walk',1),false);eq(await edit(db,2,'walk','meal'),false);
 await role(db,2);eq(await edit(db,2,'walk','rest'),true);
 await q('reset role');
 eq((await q('select category,category_manual from public.places order by id limit 3')).rows.map(Object.values),[['meal',true],['rest',true],['walk',false]]);
 const other=await connect();
 await role(db,1);await role(other,1);
 await q('begin');eq(await edit(db,1,'meal','stay',1),true);
 const waiting=edit(other,1,'meal','gift',1);
 await new Promise(resolve=>setTimeout(resolve,120));
 eq(await scalar(db,'select cardinality(pg_blocking_pids($1))',[other.processID]),1);
 await q('commit');eq(await waiting,false);
 eq(await edit(db,1,'stay','meal',2),true);
 eq(await edit(other,1,'meal','gift',1),false);
 await other.end();await q('reset role');
 console.log('PASS A/B including two sessions, blocked stale writer and ABA',checks);
 await q(stage('E'));
 await role(db,1);
 const insert=v=>q("insert into public.places(name,category,visit_details) values ('new','meal',$1)",[JSON.stringify(v)]);
 for(const v of [{fee:0},{x:'foo'},{phone:'0'.repeat(201)},[],{phone:null},{hours:['1']}])await deny(insert(v),'23514');
 await insert({});await insert({fee:'0',hours:'manual',closed:'day',website:'https://example.invalid',phone:'1',parking:'lot'});
 await deny(q("update public.places set visit_details='{}'"));
 await deny(q("insert into public.places(author_id) values(null)"));
 await q("reset role;update public.places set visit_details='{\"hours\":\"private\"}' where status='pending'");
 eq(await scalar(db,"select count(*)::int from public.places where name='new' and author_id=$1",[uid(1)]),2);
 for(const i of [0,1]){
  await role(db,i);eq(await scalar(db,"select count(*)::int from public.places where visit_details->>'hours'='private'"),0);
  eq(await scalar(db,"select count(*)::int from public.places where visit_details->>'hours'='manual'"),1);
 }
 await role(db,0);await deny(q("insert into public.places(visit_details) values('{}')"));
 await q('reset role');await q('grant select on public.shops to anon');
 await deny(q(stage('C')),'P0001');await q('rollback;revoke select on public.shops from anon');
 await q(stage('C'));await role(db,0);eq(await listings(db),[]);
 await q(`reset role;insert into musubu_category.publications(shop_id,reviewed_name,reviewed_address,reviewed_region,reviewed_category,latitude,longitude,approved)
 values ('shop','fixture','road','nonsan','meal',36.2,127.2,true),('demo','fixture','road','nonsan','meal',36.2,127.2,true);
 update public.shops set phone='private',products='[{"name":"private"}]';set role anon`);
 eq((await listings(db)).map(r=>r.shop_id),['shop']);eq(JSON.stringify(await listings(db)).includes('private'),false);
 await deny(q('select * from musubu_category.publications'));await deny(merchant(db,'shop','meal','gift'));
 await role(db,2);await deny(merchant(db,'shop','meal','gift'));
 for(const [field,initial,changed] of [['name','fixture','other'],['address','road','other'],['region','nonsan','other'],['category','meal','gift']]){
  await q(`reset role;update public.shops set ${field}='${changed}' where shop_id='shop';set role anon`);
  eq(await listings(db),[]);await q(`reset role;update public.shops set ${field}='${initial}' where shop_id='shop'`);
 }
 await q("update musubu_category.publications set latitude=30;set role anon");eq(await listings(db),[]);
 await q("reset role;update musubu_category.publications set latitude=36.2;update public.places set name='fixture',address='road' where kind='official';set role anon");
 eq(await listings(db),[]);await q("reset role;update public.places set name='official' where kind='official'");
 await q(stage('D'));
 for(const [actor,id,expected,next,ok] of [[2,'unknown','meal','gift',false],[1,'shop','meal','gift',false],[3,'shop','meal',null,false],[2,'demo','meal','gift',false],[2,'shop','meal','photo',false],[2,'shop','meal',null,true],[2,'shop','meal','gift',true],[2,'shop','meal','stay',false]]){
  await role(db,actor);eq(await merchant(db,id,expected,next,id==='shop'?2:0),ok);
 }
 await deny(q("update public.shops set category='meal'"));
 eq((await listings(db))[0].category,'gift');
 await q('reset role;update musubu_category.publications set approved=false');await role(db,2);
 eq(await listings(db),[]);eq(await merchant(db,'shop','gift','stay',3),false);
 await q('reset role');backup('after78');
 await q(read('proposals/rollback.sql'));await role(db,2);
 await deny(edit(db,1,'meal','walk',3));await deny(merchant(db,'shop','gift','meal',3));await deny(insert({}));
 await role(db,0);await deny(listings(db));await deny(q('select visit_details from public.places'));
 await q('reset role');
 for(const c of [db,await connect('after78')]){
  eq(await scalar(c,"select category from public.shops where shop_id='shop'"),'gift');
  eq(await scalar(c,"select count(*)::int from public.places where visit_details->>'hours'='manual'"),1);
  eq(await scalar(c,"select count(*)::int from public.places where author_id=$1",[uid(1)]),6);
  await c.end();
 }
 const old=await connect('before78');
 eq(await scalar(old,"select count(*)::int from public.places"),5);
 eq(await scalar(old,"select count(*)::int from information_schema.columns where table_name='places' and column_name='visit_details'"),0);
 await old.end();
 console.log('PASS B/E independent of C/D, direct privilege checks, revocation and two restores. Assertions:',checks);
}finally{
 if(started)run('pg_ctl','-D',dir,'-m','fast','stop');
 fs.rmSync(root,{recursive:true,force:true});
}
