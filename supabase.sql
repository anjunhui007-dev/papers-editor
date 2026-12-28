-- Run once in the SQL editor of your own Supabase project to enable optional sync.
create table public.papers_workspaces (
 user_id uuid primary key references auth.users(id) on delete cascade,
 documents jsonb not null default '[]'::jsonb check (jsonb_typeof(documents)='array'),
 revision bigint not null default 1 check (revision>0),
 updated_at timestamptz not null default now()
);
alter table public.papers_workspaces enable row level security;
revoke all on public.papers_workspaces from anon, public;
grant select, insert, update on public.papers_workspaces to authenticated;
create policy papers_workspace_select on public.papers_workspaces for select to authenticated using ((select auth.uid())=user_id);
create policy papers_workspace_insert on public.papers_workspaces for insert to authenticated with check ((select auth.uid())=user_id);
create policy papers_workspace_update on public.papers_workspaces for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
