-- Private editorial portal. The public website never queries these tables.
create table public.gp_members (
  email text primary key check (email = lower(trim(email)) and length(email) between 3 and 254),
  user_id uuid unique references auth.users(id) on delete set null,
  role text not null check (role in ('contributor','editor')),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.gp_submissions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  state text not null default 'draft' check (state in ('draft','submitting','submitted','approving','publishing','published','rejected','failed')),
  target_path text not null check (length(target_path) between 5 and 500),
  metadata jsonb not null default '{}' check (jsonb_typeof(metadata)='object'),
  note text not null default '' check (length(note)<=2000),
  rights_confirmed boolean not null default false,
  pdf_required boolean not null default true,
  github_pr integer,
  github_head text check (github_head is null or github_head ~ '^[0-9a-f]{40}$'),
  reviewer_id uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text,
  failure text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index gp_submissions_owner_idx on public.gp_submissions(owner_id,created_at desc);
create index gp_submissions_state_idx on public.gp_submissions(state,created_at);
create table public.gp_audit (
  id bigint generated always as identity primary key,
  submission_id uuid references public.gp_submissions(id),
  actor_id uuid references auth.users(id),
  action text not null,
  event_at timestamptz not null default now(),
  detail jsonb not null default '{}'
);

alter table public.gp_members enable row level security;
alter table public.gp_submissions enable row level security;
alter table public.gp_audit enable row level security;
revoke all on public.gp_members,public.gp_submissions,public.gp_audit from public,anon,authenticated;
grant all on public.gp_members,public.gp_submissions,public.gp_audit to service_role;
grant usage,select on sequence public.gp_audit_id_seq to service_role;
grant select on public.gp_submissions to authenticated;
grant select on public.gp_members to authenticated;
grant select on public.gp_audit to authenticated;

create schema if not exists gp_private;
revoke all on schema gp_private from public;
grant usage on schema gp_private to authenticated, service_role;
create or replace function gp_private.gp_role() returns text
language sql stable security definer set search_path = ''
as $$
  select m.role from public.gp_members m where m.user_id=auth.uid() and m.enabled limit 1
$$;
revoke all on function gp_private.gp_role() from public;
grant execute on function gp_private.gp_role() to authenticated, service_role;
create policy gp_members_self_or_editor on public.gp_members for select to authenticated
using (user_id=auth.uid() or (select gp_private.gp_role())='editor');
create policy gp_submission_self_or_editor on public.gp_submissions for select to authenticated
using ((select gp_private.gp_role()) is not null and (owner_id=auth.uid() or (select gp_private.gp_role())='editor'));
create policy gp_audit_editors on public.gp_audit for select to authenticated
using ((select gp_private.gp_role())='editor');

-- A staged file is always private, owned by an enabled member and tied to a draft.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('gp-staging','gp-staging',false,10485760,array['application/pdf','audio/mpeg'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['application/pdf','audio/mpeg'];

create policy gp_staging_read on storage.objects for select to authenticated
using (
  bucket_id='gp-staging' and (select gp_private.gp_role()) is not null
  and exists(select 1 from public.gp_submissions s where s.id::text=(storage.foldername(name))[2]
    and s.owner_id::text=(storage.foldername(name))[1]
    and (s.owner_id=auth.uid() or (select gp_private.gp_role())='editor'))
);
create policy gp_staging_insert on storage.objects for insert to authenticated
with check (
  bucket_id='gp-staging' and (select gp_private.gp_role()) is not null
  and array_length(storage.foldername(name),1)=2
  and (storage.foldername(name))[1]=auth.uid()::text
  and storage.filename(name) in ('score.pdf','recording-1.mp3','recording-2.mp3','recording-3.mp3','recording-4.mp3','recording-5.mp3')
  and exists(select 1 from public.gp_submissions s where s.id::text=(storage.foldername(name))[2]
       and s.owner_id=auth.uid() and s.state='draft')
);
-- No direct UPDATE or DELETE policies. Submitted bytes are immutable to contributors.
