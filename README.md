# Odisha Prep

Angular student and admin apps, Supabase SQL and Razorpay test functions.
The step-01 through step-16.2 tags reconstruct the saved project snapshots.
Commit dates indicate the import. They do not represent original development times.
The discarded admin ID experiment is excluded. The latest version uses approved email accounts.

## Local development

- Copy the existing local projects/student/src/app/supabase.config.ts into the same path here.
  For a fresh setup copy supabase.config.example.ts to supabase.config.ts and fill in the project URL and publishable key only.
- Install dependencies with npm ci. Run npm run start:student and npm run start:admin in two terminals.
- Verify with npm run test:student, npm run test:admin, npm run build:student and npm run build:admin.

## Backend

The database folder contains the original numbered setup SQL, plus a diagnostic query.
Do not rerun setup SQL on your existing project. 03_approve_admin.sql uses a placeholder.
Use Razorpay test mode only. Store RAZORPAY_TEST_KEY_ID and RAZORPAY_TEST_KEY_SECRET
in Supabase Edge Function Secrets. Keep razorpay-test and razorpay-test-check deployed.
For an existing installation at migration 16, apply database/17_razorpay_only.sql
and deploy both apps. Confirm the verified test order appears in both history views.
Migration 17 disables the old payment RPCs while retaining records and access grants.
For a fresh database skip legacy scripts 11 through 13 and verify_webhook.sql.
After retiring old deployments, disable the old provider's webhook, retire the deployed
cashfree-test and cashfree-test-webhook functions and remove their dedicated secrets
only after checking for other consumers. Keep the Razorpay and Supabase secrets.
Neither live collection nor automatic Razorpay webhook recovery is enabled here.
Source control does not restore deployed functions, user uploads, database contents or secrets.

## Workflow

Start a feature with git switch -c feature/name. Check git status and git diff before staging specific files.
Review git diff --cached before committing. Use git log --oneline --decorate to see saved versions.
Create an inspection branch from a tag with git switch -c inspect-16 step-16.2.
Install the correct dependencies and use a separate test backend when running older versions.
No GitHub remote is configured. Keep the repository private.
