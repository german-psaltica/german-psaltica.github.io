-- Index foreign keys and evaluate auth identity once per statement in RLS.
create index gp_audit_actor_idx on public.gp_audit(actor_id);
create index gp_audit_submission_idx on public.gp_audit(submission_id);
create index gp_submissions_reviewer_idx on public.gp_submissions(reviewer_id);
alter policy gp_members_self_or_editor on public.gp_members
using (user_id=(select auth.uid()) or (select gp_private.gp_role())='editor');
alter policy gp_submission_self_or_editor on public.gp_submissions
using ((select gp_private.gp_role()) is not null and (owner_id=(select auth.uid()) or (select gp_private.gp_role())='editor'));
alter policy gp_staging_read on storage.objects
using (bucket_id='gp-staging' and (select gp_private.gp_role()) is not null
  and exists(select 1 from public.gp_submissions s where s.id::text=(storage.foldername(name))[2]
    and s.owner_id::text=(storage.foldername(name))[1]
    and (s.owner_id=(select auth.uid()) or (select gp_private.gp_role())='editor')));
alter policy gp_staging_insert on storage.objects
with check (bucket_id='gp-staging' and (select gp_private.gp_role()) is not null
  and array_length(storage.foldername(name),1)=2
  and (storage.foldername(name))[1]=(select auth.uid())::text
  and storage.filename(name) in ('score.pdf','recording-1.mp3','recording-2.mp3','recording-3.mp3','recording-4.mp3','recording-5.mp3')
  and exists(select 1 from public.gp_submissions s where s.id::text=(storage.foldername(name))[2]
    and s.owner_id=(select auth.uid()) and s.state='draft'));
