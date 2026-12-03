# Vienna Waits for You

A shared list for a semester in Vienna. Anyone with the link can add an activity
and say they're in. Static site on GitHub Pages, data in a free Supabase
(Postgres) project.

```
index.html    the page
styles.css    all the styling
app.js        the logic
config.js     your two Supabase values — the only file you need to edit
schema.sql    paste into Supabase once
```

Feedback, issues and pull requests: [CONTRIBUTING.md](CONTRIBUTING.md).

## 1. Make the database

1. Sign up at [supabase.com](https://supabase.com) and create a new project
   (free tier is plenty — pick the EU Central region, it's closest).
2. In the left sidebar open **SQL Editor** → **New query**.
3. Paste the whole of `schema.sql`, press **Run**. It creates the three tables,
   the access rules, and switches on live updates.

## 2. Point the site at it

Already done for this project — `config.js` holds the values. For reference:

1. In Supabase, go to **Project Settings → Data API** for the **Project URL**.
2. **Project Settings → API Keys** for the client key — either the newer
   `sb_publishable_…` key or the legacy `anon` JWT works. Never the
   `service_role` / secret key; it bypasses every access rule and this file is
   served to every visitor.
3. Both go in `config.js`:

   ```js
   window.VIENNA_CONFIG = {
     supabaseUrl: "https://abcdefgh.supabase.co",
     supabaseAnonKey: "sb_publishable_…",
   };
   ```

## 3. Put it on GitHub Pages

```bash
git init -b main
git add -A
git commit -m "Vienna waits for you"
git remote add origin git@github.com:YOUR_USERNAME/vienna-waits-for-you.git
git push -u origin main
```

Then in the repo on GitHub: **Settings → Pages**, set **Source** to
"Deploy from a branch", branch `main`, folder `/ (root)`, and save. A minute
later it's live at `https://YOUR_USERNAME.github.io/vienna-waits-for-you/`.

Send that link to the group. No sign-up, no app — they type their name once and
it's remembered in their own browser.

## Feedback and ideas

Three ways in, in order of how little they cost the person using them:

1. **The page itself.** A **Something to say?** link in the footer opens a short
   form — what's wrong or what they'd like, name optional — and writes it to a
   `feedback` table. No account, no email, nothing to install. If the database
   is unreachable it hands the text over to the GitHub issue form instead of
   losing it.
2. **GitHub issues.** Two short forms under *New issue*: "Something's broken"
   and "An idea". The chooser also links back to the page for anyone without an
   account.
3. **A pull request.** See [CONTRIBUTING.md](CONTRIBUTING.md).

The `feedback` table is **write-only for the public**: anyone can insert, nobody
can read it back. People say franker things when the group can't read along, and
it means the form can't be used to leak what others wrote. Read the entries in
Supabase → **Table editor → feedback**, where your own login grants access.

Its block sits at the end of `schema.sql`. If you set the database up before
this existed, paste just that last block into the SQL editor — it's safe to
re-run the whole file too.

## How it works

- **activities** — one row per idea: title, optional note, category, who added it.
- **interests** — one row per person per activity. "I'm in" inserts a row,
  clicking again deletes it.
- **feedback** — one row per note sent through the footer form. Insert-only for
  visitors; read it in the Supabase table editor.
- Supabase Realtime pushes changes, so everyone's page updates within a second
  or two without refreshing.

## Things worth knowing

**The list is public.** The anon key sits in `config.js`, which is served to
every visitor — that's normal and the key alone grants only what the policies in
`schema.sql` allow. But those policies deliberately let anyone read and write, so
treat the list as public: anyone who gets the URL can see it and add to it.
Fine for café recommendations, not for anything private.

**Names aren't verified.** Someone could type your name. It's a friend group,
not a bank.

**Entries are permanent.** There's no delete policy on `activities`, so nobody
can remove an entry through the page — and the page shows no Remove button, to
match. Tidy up typos and duplicates in the Supabase table editor. To let people
remove their own entries instead, add the policy back and restore the button in
`app.js`:

```sql
create policy activities_delete on activities for delete to anon using (true);
grant delete on public.activities to anon;
```

Dropping someone from an activity still works: `interests` keeps its delete
policy, which is what the "I'm in" toggle uses.

**If it gets spammed,** go to Supabase → **Authentication → Policies** and drop
the `anon` insert policies; the list stays readable but goes frozen until you put
them back.
