-- A replacement must identify the exact published PDF that was reviewed.
alter table public.gp_submissions
  add column submission_kind text not null default 'legacy'
    check (submission_kind in ('legacy','new','replace')),
  add column target_base_sha text
    check (target_base_sha is null or target_base_sha ~ '^[0-9a-f]{40}$'),
  add constraint gp_submission_revision_kind check (
    submission_kind='legacy' or
    (submission_kind='new' and target_base_sha is null) or
    (submission_kind='replace' and target_base_sha is not null)
  );
