-- Review only. Run on an authorized copy. No user records or function bodies.
begin transaction read only;
select n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity,pg_get_userbyid(c.relowner) as owner
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','musubu_category','auth') and c.relname in ('places','shops','tour_regions','users','editors','publications');
select schemaname,tablename,policyname,roles,cmd,permissive,qual,with_check from pg_policies
where schemaname in ('public','musubu_category') and tablename in ('places','shops','tour_regions','editors','publications');
select r,relname,attname,op,has_table_privilege(r,c.oid,op) as whole_table,
 has_column_privilege(r,c.oid,attnum,op) as effective
from pg_class c join pg_attribute a on a.attrelid=c.oid
cross join unnest(array['anon','authenticated']) r cross join unnest(array['select','insert','update']) op
where c.oid in ('public.places'::regclass,'public.shops'::regclass) and attnum>0 and not attisdropped;
select n.nspname,p.oid::regprocedure,p.prosecdef,p.proconfig,r.rolname,r.rolcanlogin,r.rolbypassrls,
 has_function_privilege('anon',p.oid,'execute') as anon_exec,has_function_privilege('authenticated',p.oid,'execute') as member_exec,
 exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where a.grantee=0 and privilege_type='EXECUTE') as public_exec
from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner
where n.nspname in ('public','musubu_category','musubu_private') and (p.prosecdef or p.proname in ('edit_shop_category','edit_place_category','approved_shop_directory'));
select defaclrole::regrole,defaclnamespace::regnamespace,defaclobjtype,defaclacl from pg_default_acl;
select tgrelid::regclass,tgname,tgenabled,tgfoid::regprocedure from pg_trigger
where tgrelid in ('public.places'::regclass,'public.shops'::regclass) and not tgisinternal;
rollback;
