# Pitching in

This is a small static page for a friend group. There's no build step, no test
suite and no review process to speak of — so the bar for contributing is low on
purpose. Pick whichever of these costs you the least effort.

## Just say something (no account, 10 seconds)

Open the page and click **Something to say?** in the footer. Type what's wrong
or what you'd like, hit send, done. Your name is optional. Nobody else on the
page can read what you write — only Sophie, in the Supabase table editor.

That's the preferred route for anything you'd otherwise not bother reporting.

## Open an issue (GitHub account)

[New issue](https://github.com/sophiebegall/vienna-waits-for-you/issues/new/choose)
— two short forms, "Something's broken" and "An idea". Both are three fields
and only one is required.

One thing worth keeping straight: **ideas for things to do in Vienna go on the
list itself**, not here. The issue tracker is for the page — the thing you're
clicking — not its contents.

## Change the code

The whole site is five files and no tooling:

```
index.html    the page
styles.css    all the styling
app.js        the logic
config.js     the two Supabase values
schema.sql    the database, pasted into Supabase once
```

To work on it:

```bash
git clone https://github.com/sophiebegall/vienna-waits-for-you.git
cd vienna-waits-for-you
python3 -m http.server 8000
```

Then open <http://localhost:8000>. It talks to the real shared database, so
anything you add while testing shows up for everyone — use an obvious throwaway
title and tell Sophie if you leave a mess (entries can only be removed in the
Supabase table editor).

Then a normal pull request. No need to ask first. Things that make a change easy
to say yes to:

- **Keep it dependency-free.** Supabase from a CDN is the only third-party
  thing on the page; please keep it the only one.
- **Match what's there.** Plain DOM calls, no framework, `textContent` rather
  than `innerHTML` for anything a person typed.
- **Both themes.** The page follows the system light/dark setting. Check your
  change in both, and use the CSS variables at the top of `styles.css` rather
  than fresh hex values.
- **Keyboard and screen readers.** Buttons are `<button>`, inputs have labels.
- **Never put the Supabase `service_role` key in `config.js`.** It's served to
  every visitor. The publishable key is the only one that belongs there.

If a change needs a new table or policy, put it in `schema.sql` as a re-runnable
block (`create table if not exists`, `drop policy if exists` first) and say so in
the pull request, since it has to be pasted into Supabase by hand.

## What happens to feedback

Sophie reads the `feedback` table and turns anything actionable into an issue.
There's no SLA — it's a semester project, not a product.
