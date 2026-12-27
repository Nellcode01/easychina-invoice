-- À exécuter une fois dans Supabase > SQL Editor
create table members(user_id uuid primary key references auth.users);
create table docs(id uuid primary key, data jsonb not null, version int not null default 1);
create table journal(n bigserial primary key, doc_id uuid, user_id uuid, at timestamptz default now(), old jsonb, new jsonb);
alter table members enable row level security;
alter table docs enable row level security;
alter table journal enable row level security;
create function is_member() returns boolean language sql security definer set search_path=public as
$$ select exists(select 1 from members where user_id=auth.uid()) $$;
create policy r on docs for select using (is_member());
create policy i on docs for insert with check (is_member());
create policy u on docs for update using (is_member()) with check (is_member());
create policy j on journal for select using (is_member());
create function log_doc() returns trigger language plpgsql security definer set search_path=public as
$$ begin insert into journal(doc_id,user_id,old,new) values(new.id,auth.uid(),case when tg_op='UPDATE' then old.data end,new.data); return new; end $$;
create trigger t after insert or update on docs for each row execute function log_doc();
-- Après avoir créé chaque collaborateur (Authentication > Users) :
-- insert into members select id from auth.users where email='collegue@exemple.com';
