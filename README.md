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

## 1. Make the database

1. Sign up at [supabase.com](https://supabase.com) and create a new project
   (free tier is plenty — pick the EU Central region, it's closest).
2. In the left sidebar open **SQL Editor** → **New query**.
3. Paste the whole of `schema.sql`, press **Run**. It creates the four tables,
   the access rules, and switches on live updates.

The file is safe to re-run. **If you already had an earlier version of this
site, run it again** — that's what adds the `categories` and `comments` tables.
Until you do, the page says so at the top and works as it did before: the list,
the kinds dropdown and "I'm in" all keep going, just without comments or the
add/rename controls.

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

## How it works

- **activities** — one row per idea: title, optional note, category, who added it.
- **interests** — one row per person per activity. "I'm in" inserts a row,
  clicking again deletes it.
- **comments** — one row per remark on an activity. The thread sits under each
  entry, collapsed until you open it. Enter posts, Shift+Enter makes a new line.
- **categories** — the kinds of thing in the dropdown and the filter. Anyone can
  add one or rename one from **Add or rename** next to "Kind of thing", so the
  list isn't frozen into the code.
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

**Renaming a kind is safe; removing one isn't.** An activity stores its kind by
slug, so a rename only changes the label and every entry filed under it follows
along. There's deliberately no way to delete a kind from the page: its activities
would be left pointing at nothing and would show a bare slug instead of a label.
If you really must remove one, re-point its activities in the Supabase table
editor first.

**Anyone can rename any kind.** With no logins there's nothing to scope an edit
to, so the rename control is open to everyone with the link, like the rest of
the list. Renames are quiet — if someone changes a label, the only trace is the
new name.

**Comments are permanent too,** for the same reason as entries: a delete policy
without logins would let anyone delete anyone else's comment. There's no Delete
button to match.

**If it gets spammed,** go to Supabase → **Authentication → Policies** and drop
the `anon` insert policies; the list stays readable but goes frozen until you put
them back.
