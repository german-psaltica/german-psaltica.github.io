# German Psaltica editorial portal

The public GitHub Pages site remains independent of Supabase. Only the editorial portal uses Supabase Auth, a private staging bucket and a restricted backend. No private information is sent to the public catalogue.

## Sign-in
Approved email addresses only. The editor pre-creates each approved account, and the portal requests a passwordless email code with account creation disabled. Before activating, configure custom SMTP, disable unrestricted signup, and set the site's allowed redirects. Free Supabase's default email delivery is not suitable for external contributors.

## Separation of credentials

- Existing `GP_PUBLISH_TOKEN`: stays in the trusted private notations repository's GitHub Actions secret.
- Portal submission credential: only the private submissions repository; contents and pull requests read/write.
- Editor dispatch credential: only the private notations repository; Actions write, no contents write.
- Service role credential: only available inside the Supabase Edge Function; never in frontend code.
- The frontend has only the project's public/publishable API key. Roles and file access are enforced server-side.

A portal submission is a GitHub pull request referencing a private submission UUID, which the editor can audit against verified email membership in Supabase. Public commits contain document metadata but not private email addresses or review notes.

## Submitting and updating scores

Choose a new score or search for an existing score to update. The second option keeps its repository path and public URL, copies existing catalogue metadata into the form, and records the reviewed source PDF hash. The trusted workflow rejects stale updates and prevents new submissions from replacing existing files. The private guard manifest is never published. Audio remains optional and must be submitted with the updated score to bind it to the new PDF hash.

An editor checks the submitted file and approves it. The protected workflow records the exact approved revision in Git history, updates the public catalogue and waits for deployment. No account email or private submission notes are published.

## Editor catalogue management

Only an enabled editor can inspect the immutable PDF and metadata hashes and confirm a move/rename, metadata-only change, or removal. Each confirmed action creates a private PR containing a reviewed command, then dispatches the existing trusted workflow. Both the source PDF and metadata revision must match and a move must not overwrite an existing destination. No file is reuploaded; moves reuse existing Git blobs and preserve sidecar metadata and recordings, while metadata-only edits keep the PDF bytes and any matching recordings. Removal deletes only the selected PDF and sidecar from the current public library, preserving history in Git. A move changes its public URL. The workflow rejects mixed command/file submissions. Publication is serialized with normal uploads and the portal checks deployment status automatically while the submissions view is open.

## Operation

The portal uses the Free Supabase project, restricted membership, custom SMTP, server-only repository-scoped GitHub credentials and the existing GitHub Pages deployment. Keep unrestricted signup disabled and renew repository-scoped credentials before expiry. Validate both an actual new submission and a replacement before relying on the portal for routine publication.
