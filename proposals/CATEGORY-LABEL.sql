-- Custom category name for 「기타」 places: allow one more key, details.label, on the wiki edit history.
-- NOT APPLIED until the owner approves. Apply before deploying the p11 client.
-- Scope: replaces the check function only. No table, column, policy, grant or existing row changes.
-- label: 1–20 characters, no '#', '<', '>' or control characters, not blank. All other rules are as in PLACE-TYPE.sql.
-- Rollback: first clear or keep rows that use the key (select id from public.place_edits where details ? 'label'),
-- then run the function definition from PLACE-TYPE.sql again.

create or replace function public.place_edit_details_ok(d jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select d is null or (
    jsonb_typeof(d) = 'object'
    and octet_length(d::text) <= 2000
    and not exists (
      select 1 from jsonb_each(d) e
      where e.key not in ('fee','hours','stay','closed','phone','menu','price','payments','label')
         or (e.key in ('closed','payments') and (jsonb_typeof(e.value) <> 'array' or jsonb_array_length(e.value) > 8
               or exists (select 1 from jsonb_array_elements(e.value) x where jsonb_typeof(x) <> 'string'
                 or x #>> '{}' not in ('mon','tue','wed','thu','fri','sat','sun','holiday','irregular','cash','card','paypay','ic','qr','other'))))
         or (e.key not in ('closed','payments') and (jsonb_typeof(e.value) <> 'string' or char_length(e.value #>> '{}') > 200))
         or (e.key = 'phone' and (e.value #>> '{}') !~ '^[0-9+() -]{6,20}$')
         or (e.key = 'label' and ((e.value #>> '{}') !~ '^[^#<>[:cntrl:]]{1,20}$' or btrim(e.value #>> '{}') = ''))
    )
  )
$$;
