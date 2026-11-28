-- Supabase 대시보드 > SQL Editor 에 통째로 붙여 넣고 Run 하세요.
create table if not exists public.users (
  nick text primary key,
  created_at timestamptz not null default now()
);
create table if not exists public.checks (
  nick text not null references public.users(nick) on delete cascade,
  h text not null,
  updated_at timestamptz not null default now(),
  primary key (nick, h)
);
alter table public.users  enable row level security;
alter table public.checks enable row level security;

-- 닉네임만으로 쓰는 방식: 공개(anon) 키로 읽기/쓰기 허용. users 는 삭제·수정 불가.
create policy "users read"    on public.users  for select to anon using (true);
create policy "users insert"  on public.users  for insert to anon with check (char_length(nick) between 2 and 12);
create policy "checks read"   on public.checks for select to anon using (true);
create policy "checks insert" on public.checks for insert to anon with check (true);
create policy "checks update" on public.checks for update to anon using (true) with check (true);
create policy "checks delete" on public.checks for delete to anon using (true);
