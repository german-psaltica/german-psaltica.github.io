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

## Deployment checklist (not yet activated)

1. Create a Free Supabase project in an EU region, apply migration, configure email OTP with a sender/SMTP provider.
2. Seed the first editor and verify the editor's approved email account.
3. Deploy the backend and configure its two separate repository-scoped GitHub credentials securely.
4. Extend the trusted publication workflow to validate the metadata and recording manifest against immutable PDF hashes, then test against a private staging submission.
5. Configure the front-end's Supabase URL and publishable key. Only then link the portal from the public site.
6. Test contributor read/write restrictions, editor publication, rejected submissions, expired sessions, and no public leakage.
