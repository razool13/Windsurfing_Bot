-- Shared cookbook: one closed group. Run once in the Supabase SQL editor, then set the first admin:
--   insert into public.app_setup(admin_email) values ('you@example.com');

create table public.app_setup (
  only_row boolean primary key default true check (only_row),
  admin_email text not null
);

create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 60),
  role text not null default 'member' check (role in ('admin', 'member')),
  active boolean not null default true,
  scan_quota int not null default 30 check (scan_quota between 0 and 1000),
  joined_at timestamptz not null default now()
);
create unique index one_admin on public.members (role) where role = 'admin';

create table public.invites (
  code text primary key,
  created_by uuid references public.members(user_id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  revoked_at timestamptz
);

-- Ingredients and steps are always read and saved with their recipe, so they live inside it.
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.members(user_id) on delete set null,
  owner_name text not null default '',
  title text not null check (length(btrim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  category text not null check (category in ('בקר', 'טלה', 'עוף', 'דגים', 'ירקות', 'לחם', 'קינוח', 'אחר')),
  ground boolean not null default false,
  servings text not null default '' check (length(servings) <= 100),
  photo_path text,
  ingredients jsonb not null default '[]' check (jsonb_typeof(ingredients) = 'array' and length(ingredients::text) <= 100000),
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and length(steps::text) <= 200000),
  notes text not null default '' check (length(notes) <= 20000),
  source text not null default '' check (length(source) <= 500),
  based_on_text text check (length(based_on_text) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cooks (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  user_id uuid references public.members(user_id) on delete set null,
  user_name text not null default '',
  rating int not null check (rating between 1 and 5),
  note text not null default '' check (length(note) <= 5000),
  photo_path text,
  created_at timestamptz not null default now()
);
create index on public.cooks (recipe_id);

create table public.scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.members(user_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  image_paths text[] not null,
  result jsonb,
  error text,
  created_at timestamptz not null default now()
);
create index on public.scans (user_id, created_at);

-- ---------------------------------------------------------------- helpers

create function public.is_member() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = auth.uid() and active) $$;

create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members where user_id = auth.uid() and active and role = 'admin') $$;

-- The author always comes from the login, never from the request.
create function public.stamp_recipe() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' then
    new.owner_id := auth.uid();
    new.owner_name := coalesce((select display_name from public.members where user_id = auth.uid()), '');
    new.created_at := now();
  else
    new.owner_id := old.owner_id; new.owner_name := old.owner_name; new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger stamp before insert or update on public.recipes for each row execute function public.stamp_recipe();

create function public.stamp_cook() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;
  new.user_id := auth.uid();
  new.user_name := coalesce((select display_name from public.members where user_id = auth.uid()), '');
  new.created_at := now();
  return new;
end $$;
create trigger stamp before insert on public.cooks for each row execute function public.stamp_cook();

-- Scans that used up quota this calendar month. A pending scan older than 5 minutes died and is not counted.
create function public.scans_used(p_user uuid) returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.scans
  where user_id = p_user
    and created_at >= date_trunc('month', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem'
    and (status = 'done' or (status = 'pending' and created_at > now() - interval '5 minutes')) $$;

-- ---------------------------------------------------------------- actions

create function public.my_membership() returns json language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select json_build_object('state', case when active then 'active' else 'removed' end, 'user_id', user_id,
        'display_name', display_name, 'role', role, 'scan_quota', scan_quota, 'scans_used', public.scans_used(user_id))
     from public.members where user_id = auth.uid()),
    json_build_object('state', 'none')) $$;

create function public.claim_admin(p_name text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.members where role = 'admin') or not exists (
    select 1 from auth.users u join public.app_setup s on lower(btrim(s.admin_email)) = lower(u.email)
    where u.id = auth.uid() and u.email_confirmed_at is not null
  ) then raise exception 'not_allowed'; end if;
  insert into public.members(user_id, display_name, role) values (auth.uid(), btrim(p_name), 'admin');
end $$;

create function public.redeem_invite(p_code text, p_name text) returns void language plpgsql security definer set search_path = '' as $$
declare was_active boolean;
begin
  if auth.uid() is null then raise exception 'not_allowed'; end if;
  select active into was_active from public.members where user_id = auth.uid();
  if was_active then return; end if;
  if was_active = false then raise exception 'removed'; end if;
  if not exists (select 1 from public.invites where code = p_code and revoked_at is null and expires_at > now())
    then raise exception 'invalid_invite'; end if;
  if length(btrim(coalesce(p_name, ''))) not between 1 and 60 then raise exception 'name_required'; end if;
  insert into public.members(user_id, display_name) values (auth.uid(), btrim(p_name)) on conflict do nothing;
end $$;

create function public.create_invite() returns text language plpgsql security definer set search_path = '' as $$
declare c text := replace(gen_random_uuid()::text, '-', '');
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  insert into public.invites(code, created_by) values (c, auth.uid());
  return c;
end $$;

create function public.revoke_invite(p_code text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  update public.invites set revoked_at = now() where code = p_code and revoked_at is null;
end $$;

create function public.set_member_active(p_user uuid, p_active boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() or p_user = auth.uid() then raise exception 'not_allowed'; end if;
  update public.members set active = p_active where user_id = p_user;
end $$;

create function public.set_scan_quota(p_user uuid, p_quota int) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  update public.members set scan_quota = p_quota where user_id = p_user;
end $$;

create function public.begin_scan(p_paths text[]) returns uuid language plpgsql security definer set search_path = '' as $$
declare quota int; new_id uuid;
begin
  -- The row lock makes simultaneous scans by one member wait for each other.
  select scan_quota into quota from public.members where user_id = auth.uid() and active for update;
  if quota is null then raise exception 'not_member'; end if;
  if coalesce(cardinality(p_paths), 0) not between 1 and 6 or exists (
    select 1 from unnest(p_paths) p where p is null or p !~ ('^' || auth.uid()::text || '/[0-9A-Za-z-]+\.jpg$')
  ) then raise exception 'bad_images'; end if;
  if public.scans_used(auth.uid()) >= quota then raise exception 'quota'; end if;
  insert into public.scans(user_id, image_paths) values (auth.uid(), p_paths) returning id into new_id;
  return new_id;
end $$;

-- Clears the content but keeps the row, so the quota stays honest. A scan still being read is left alone.
create function public.discard_scan(p_id uuid) returns void language sql security definer set search_path = '' as $$
  update public.scans set image_paths = '{}', result = null 
  where id = p_id and user_id = auth.uid() and (status <> 'pending' or created_at < now() - interval '5 minutes') $$;

-- ---------------------------------------------------------------- who may do what

alter table public.app_setup enable row level security;
alter table public.members enable row level security;
alter table public.invites enable row level security;
alter table public.recipes enable row level security;
alter table public.cooks enable row level security;
alter table public.scans enable row level security;

revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on public.members, public.invites, public.scans to authenticated;
grant select, insert, update, delete on public.recipes to authenticated;
grant select, insert, delete on public.cooks to authenticated;
grant select, update on public.scans to service_role;
grant execute on function public.is_member(), public.is_admin(), public.my_membership(), public.claim_admin(text),
  public.redeem_invite(text, text), public.create_invite(), public.revoke_invite(text), public.set_member_active(uuid, boolean),
  public.set_scan_quota(uuid, int), public.begin_scan(text[]), public.discard_scan(uuid) to authenticated;

create policy read on public.members for select to authenticated using ((select public.is_member()));
create policy read on public.invites for select to authenticated using ((select public.is_admin()));
create policy read on public.scans for select to authenticated using (user_id = (select auth.uid()) and (select public.is_member()));

create policy read on public.recipes for select to authenticated using ((select public.is_member()));
create policy add on public.recipes for insert to authenticated with check ((select public.is_member()));
create policy edit on public.recipes for update to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_member())) with check (owner_id = (select auth.uid()));
create policy remove on public.recipes for delete to authenticated
  using ((owner_id = (select auth.uid()) and (select public.is_member())) or (select public.is_admin()));

create policy read on public.cooks for select to authenticated using ((select public.is_member()));
create policy add on public.cooks for insert to authenticated with check ((select public.is_member()));
create policy remove on public.cooks for delete to authenticated
  using ((user_id = (select auth.uid()) and (select public.is_member())) or (select public.is_admin()));

-- ---------------------------------------------------------------- files (private; every path starts with the uploader's id)

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types) values
  ('photos', 'photos', false, 5242880, array['image/jpeg']),
  ('scans', 'scans', false, 5242880, array['image/jpeg']);

create policy "cookbook read" on storage.objects for select to authenticated using (
  (select public.is_member()) and (bucket_id = 'photos' or (bucket_id = 'scans' and (storage.foldername(name))[1] = (select auth.uid())::text)));
create policy "cookbook add" on storage.objects for insert to authenticated with check (
  (select public.is_member()) and bucket_id in ('photos', 'scans') and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "cookbook remove" on storage.objects for delete to authenticated using (
  ((select public.is_member()) and bucket_id in ('photos', 'scans') and (storage.foldername(name))[1] = (select auth.uid())::text)
  or ((select public.is_admin()) and bucket_id = 'photos'));
