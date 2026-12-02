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
3. Paste the whole of `schema.sql`, press **Run**. It creates two tables,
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

## How it works

- **activities** — one row per idea: title, optional note, category, who added it.
- **interests** — one row per person per activity. "I'm in" inserts a row,
  clicking again deletes it.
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

**Anyone can delete.** The page only shows a Remove button on entries matching
your own name, but the database policy allows any delete, so a determined person
with the URL could remove others' entries. To lock that down, drop the
`activities_delete` policy in Supabase:

```sql
drop policy activities_delete on activities;
```

**If it gets spammed,** go to Supabase → **Authentication → Policies** and drop
the `anon` insert policies; the list stays readable but goes frozen until you put
them back.
