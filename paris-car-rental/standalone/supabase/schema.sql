-- 巴黎车行 · 租车管理 —— 数据库初始化（在 Supabase 的 SQL Editor 里整段运行一次即可，可以重复运行）

-- 1) 员工名单：只有名单里的登录账号才能看和改数据
create table if not exists public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.staff enable row level security;  -- 不建任何策略：网页端完全不能读写这张表

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where user_id = auth.uid());
$$;
revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- 2) 数据：车辆 / 租单 / 罚单 都放在这一张表里
create table if not exists public.docs (
  coll text not null check (coll in ('vehicles', 'rentals', 'fines')),
  id text not null check (length(id) between 1 and 64),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (coll, id)
);
alter table public.docs enable row level security;
drop policy if exists docs_staff on public.docs;
create policy docs_staff on public.docs for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

-- 3) 罚单照片：私有存储，只有员工能上传和查看
insert into storage.buckets (id, name, public, file_size_limit)
values ('fines', 'fines', false, 10485760)
on conflict (id) do update set public = false;
drop policy if exists fines_staff on storage.objects;
create policy fines_staff on storage.objects for all to authenticated
  using (bucket_id = 'fines' and public.is_staff())
  with check (bucket_id = 'fines' and public.is_staff());

-- 4) 同事改了数据，其他人的页面马上跟着更新
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; when undefined_object then null; end $$;

-- 5) 开通员工：先在 Authentication → Users 里用「Add user」建好账号，再运行下面这一句，
--    把现有的所有登录账号加入员工名单（以后新加了账号，再运行一次）：
-- insert into public.staff (user_id) select id from auth.users on conflict do nothing;
