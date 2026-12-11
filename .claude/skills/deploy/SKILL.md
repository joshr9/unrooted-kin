---
name: deploy
description: Ship Unrooted Kin to production (unrootedkin.com). Use when the user says "deploy", "deploy live", "ship it", "push it live" or similar.
---

# Deploy Unrooted Kin

Production is Vercel's git integration: **a push to `origin/main` deploys unrootedkin.com**.
No `vercel deploy` needed. Work happens on a feature branch that `main` fast-forwards to.
The user saying "deploy" is the go-ahead to commit and push; don't ask again.

## Steps

1. **Checks** (stop and report on failure):
   ```bash
   npm test && npm run typecheck && npm run build
   ```
   The chunk-size warning from the build is normal.
2. **Commit** uncommitted work on the current branch. Short summary line, a why-paragraph
   if needed, and the Co-Authored-By trailer.
3. **Push** the branch, then fast-forward main from it:
   ```bash
   git push -q origin HEAD && git push -q origin HEAD:main
   ```
   If the main push is rejected (not a fast-forward), stop and ask; never force-push main.
4. **Wait for the deploy**. The newest row of `vercel ls --environment production` is the new one:
   ```bash
   vercel inspect <deployment-url> | grep -i status   # poll every 5s until ● Ready (≈15–40s)
   ```
   `vercel inspect` also lists the aliases: unrootedkin.com and www.unrootedkin.com.
5. **Report** in one or two lines: the commit, Ready, and live at https://unrootedkin.com.
   Don't take screenshots of the live site (the user wants to save tokens).

## Notes
- Supabase env vars live in Vercel; never add the service-role key to a `VITE_` var.
- Database migrations (`supabase/migrations/`) are **not** applied by this deploy. If the
  change includes a new migration, tell the user it needs applying separately.
