/* Vienna Bucket List — shared list backed by Supabase.
 *
 * No accounts: each person types a name once, stored in their own browser.
 * Rows are world-readable and world-writable by design (see schema.sql),
 * which is what lets the page work from a static host with no login.
 */

(() => {
  "use strict";

  /* The kinds normally come from the `categories` table so anyone can add one
   * without a deploy. This list is only a standby for the moment between
   * pushing a new version of the site and running the new schema.sql: the
   * dropdown still works, and the add/rename controls stay out of sight. */
  const FALLBACK_CATEGORIES = [
    ["kaffeehaus", "Kaffeehaus"],
    ["essen", "Food"],
    ["heuriger", "Heuriger & wine"],
    ["museum", "Museum & gallery"],
    ["konzert", "Music & opera"],
    ["nightlife", "Nightlife"],
    ["draussen", "Outdoors"],
    ["ausflug", "Day trip"],
    ["markt", "Markets & shops"],
    ["sonstiges", "Something else"],
  ];
  const DEFAULT_CATEGORY = "sonstiges";

  const NAME_KEY = "vienna.bucketlist.name";
  const SORT_KEY = "vienna.bucketlist.sort";
  const FILTER_KEY = "vienna.bucketlist.filter";

  const el = {
    status: document.getElementById("status"),
    addForm: document.getElementById("addForm"),
    titleInput: document.getElementById("titleInput"),
    catInput: document.getElementById("catInput"),
    noteInput: document.getElementById("noteInput"),
    addBtn: document.getElementById("addBtn"),
    items: document.getElementById("items"),
    empty: document.getElementById("empty"),
    count: document.getElementById("count"),
    sortInput: document.getElementById("sortInput"),
    filterInput: document.getElementById("filterInput"),
    nameBtn: document.getElementById("nameBtn"),
    nameModal: document.getElementById("nameModal"),
    nameForm: document.getElementById("nameForm"),
    nameInput: document.getElementById("nameInput"),
    nameCancel: document.getElementById("nameCancel"),
    refreshBtn: document.getElementById("refreshBtn"),
    liveDot: document.getElementById("liveDot"),
    kindsBtn: document.getElementById("kindsBtn"),
    kindsModal: document.getElementById("kindsModal"),
    kindsList: document.getElementById("kindsList"),
    kindsStatus: document.getElementById("kindsStatus"),
    kindsClose: document.getElementById("kindsClose"),
    kindForm: document.getElementById("kindForm"),
    kindInput: document.getElementById("kindInput"),
    kindAddBtn: document.getElementById("kindAddBtn"),
  };

  /** @type {{categories: any[], activities: any[], interests: any[], comments: any[]}} */
  const state = { categories: [], activities: [], interests: [], comments: [] };

  /* Which optional tables this database actually has. Both start out assumed
   * present and are switched off if a read comes back "no such table", so an
   * un-migrated database degrades to the old page instead of breaking. */
  const has = { categories: true, comments: true };

  let me = "";
  let db = null;
  const busy = new Set();          // activities with an interest write in flight
  const openThreads = new Set();   // activities whose comments are expanded
  const drafts = new Map();        // activity id -> half-typed comment
  const posting = new Set();       // activities with a comment write in flight
  let loaded = false;              // has a first read come back yet?
  let wantFilter = "all";          // filter to re-apply once the kinds load
  let optionsKey = "";             // signature of the kinds in the dropdowns

  // ---------------------------------------------------------------- store

  function readStore(key) {
    try { return window.localStorage.getItem(key); } catch { return null; }
  }
  function writeStore(key, value) {
    try { window.localStorage.setItem(key, value); } catch { /* private mode */ }
  }

  // --------------------------------------------------------------- status

  function showStatus(node, isError) {
    el.status.replaceChildren(node);
    el.status.classList.toggle("is-error", Boolean(isError));
    el.status.hidden = false;
  }
  function clearStatus() {
    el.status.hidden = true;
    el.status.replaceChildren();
  }

  function setupNotice() {
    const frag = document.createDocumentFragment();
    const p = document.createElement("p");
    p.style.margin = "0";
    const strong = document.createElement("strong");
    strong.textContent = "Not connected to a database yet.";
    p.append(strong, " Two things to do, then this page works for everyone:");
    const ol = document.createElement("ol");
    [
      ["Run ", "schema.sql", " in your Supabase project's SQL editor."],
      ["Put the project URL and the anon public key into ", "config.js", "."],
    ].forEach((parts) => {
      const li = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = parts[1];
      li.append(parts[0], code, parts[2]);
      ol.append(li);
    });
    frag.append(p, ol);
    return frag;
  }

  function errorNotice(message) {
    const p = document.createElement("p");
    p.style.margin = "0";
    const strong = document.createElement("strong");
    strong.textContent = "Couldn't reach the list. ";
    p.append(strong, message);
    return p;
  }

  function migrationNotice() {
    const missing = [];
    if (!has.categories) missing.push("kinds");
    if (!has.comments) missing.push("comments");
    const p = document.createElement("p");
    p.style.margin = "0";
    const strong = document.createElement("strong");
    strong.textContent = `The ${missing.join(" and ")} table${missing.length > 1 ? "s aren't" : " isn't"} there yet.`;
    const code = document.createElement("code");
    code.textContent = "schema.sql";
    p.append(strong, " Run ", code, " again in the Supabase SQL editor — it's safe to re-run — and this page picks ",
      missing.length > 1 ? "them" : "it", " up on the next refresh. Everything else works meanwhile.");
    return p;
  }

  // ----------------------------------------------------------------- name

  function openNameModal(cancellable) {
    el.nameCancel.hidden = !cancellable;
    el.nameInput.value = me;
    el.nameModal.hidden = false;
    el.nameInput.focus();
    el.nameInput.select();
  }

  function setName(next) {
    me = next.trim().slice(0, 40);
    writeStore(NAME_KEY, me);
    el.nameBtn.textContent = me || "set your name";
    render();
  }

  function isMe(person) {
    return Boolean(me) && person.toLowerCase() === me.toLowerCase();
  }

  // ----------------------------------------------------------------- data

  /* PostgREST reports an absent table either by Postgres' own code or by its
   * own schema-cache code, depending on version — treat both as "not there". */
  function isMissingTable(error) {
    if (!error) return false;
    if (error.code === "42P01" || error.code === "PGRST205") return true;
    return /does not exist|could not find the table/i.test(error.message || "");
  }

  async function load() {
    if (!db) return;

    const reads = [
      db.from("activities").select("id,title,note,category,added_by,created_at"),
      db.from("interests").select("id,activity_id,person,created_at"),
      has.categories
        ? db.from("categories").select("id,slug,label,created_at")
        : Promise.resolve({ data: [], error: null }),
      has.comments
        ? db.from("comments").select("id,activity_id,person,body,created_at")
        : Promise.resolve({ data: [], error: null }),
    ];
    const [acts, ints, cats, coms] = await Promise.all(reads);

    if (acts.error) throw acts.error;
    if (ints.error) throw ints.error;

    // The two newer tables are optional: a database that hasn't had the
    // updated schema.sql run yet still shows the list.
    if (cats.error) {
      if (!isMissingTable(cats.error)) throw cats.error;
      has.categories = false;
    }
    if (coms.error) {
      if (!isMissingTable(coms.error)) throw coms.error;
      has.comments = false;
    }

    state.activities = acts.data || [];
    state.interests = ints.data || [];
    state.categories = (cats.data || []).slice()
      .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
    state.comments = coms.data || [];

    loaded = true;

    if (has.categories && has.comments) clearStatus();
    else showStatus(migrationNotice(), false);

    render();
  }

  async function reload() {
    try {
      await load();
    } catch (err) {
      showStatus(errorNotice(err.message || String(err)), true);
    }
  }

  function interestsFor(activityId) {
    return state.interests.filter((i) => i.activity_id === activityId);
  }

  function commentsFor(activityId) {
    return state.comments
      .filter((c) => c.activity_id === activityId)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  // ------------------------------------------------------------------ kinds

  /** The kinds to show: the table when we have it, the standby list if not. */
  function kinds() {
    if (has.categories && state.categories.length > 0) {
      return state.categories.map((c) => [c.slug, c.label]);
    }
    return FALLBACK_CATEGORIES;
  }

  function categoryLabel(slug) {
    const found = kinds().find(([value]) => value === slug);
    // An activity can outlive the kind it names if a row is removed straight
    // in Supabase; showing the bare slug beats showing nothing.
    return found ? found[1] : slug;
  }

  /** A kind the dropdown can land on by default, even if 'sonstiges' is gone. */
  function defaultCategory() {
    const all = kinds();
    if (all.some(([value]) => value === DEFAULT_CATEGORY)) return DEFAULT_CATEGORY;
    return all.length > 0 ? all[0][0] : DEFAULT_CATEGORY;
  }

  function slugify(label) {
    const base = label
      .toLowerCase()
      .replace(/ß/g, "ss")
      .replace(/&/g, " und ")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "");
    return base || "kind";
  }

  /** A slug no existing kind is using, since the column is unique. */
  function freeSlug(label) {
    const taken = new Set(state.categories.map((c) => c.slug));
    const base = slugify(label);
    if (!taken.has(base)) return base;
    for (let n = 2; n < 200; n += 1) {
      const suffix = `-${n}`;
      const candidate = base.slice(0, 40 - suffix.length).replace(/-+$/, "") + suffix;
      if (!taken.has(candidate)) return candidate;
    }
    return `${base.slice(0, 32)}-${Date.now().toString(36).slice(-6)}`;
  }

  /** Rebuild both dropdowns, keeping what each one had selected. */
  function syncCategoryOptions() {
    const all = kinds();
    const key = all.map((pair) => pair.join("\u0000")).join("\u0001");
    if (key === optionsKey) return;
    optionsKey = key;

    const chosen = el.catInput.value;
    el.catInput.replaceChildren(...all.map(([value, label]) => {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      return opt;
    }));
    el.catInput.value = all.some(([value]) => value === chosen) ? chosen : defaultCategory();

    const everything = document.createElement("option");
    everything.value = "all";
    everything.textContent = "Everything";
    el.filterInput.replaceChildren(everything, ...all.map(([value, label]) => {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      return opt;
    }));
    // wantFilter holds what this person last picked, including a kind that
    // hadn't loaded yet when the page opened.
    el.filterInput.value = all.some(([value]) => value === wantFilter) ? wantFilter : "all";
  }

  function kindsNotice(message, isError) {
    el.kindsStatus.textContent = message;
    el.kindsStatus.classList.toggle("is-error", Boolean(isError));
    el.kindsStatus.hidden = !message;
  }

  function openKindsModal() {
    kindsNotice("");
    el.kindInput.value = "";
    renderKinds();
    el.kindsModal.hidden = false;
    el.kindInput.focus();
  }

  function renderKinds() {
    if (!has.categories) {
      el.kindsList.replaceChildren();
      return;
    }
    el.kindsList.replaceChildren(...state.categories.map((cat) => {
      const row = document.createElement("div");
      row.className = "kind-row";

      const input = document.createElement("input");
      input.type = "text";
      input.maxLength = 40;
      input.value = cat.label;
      input.setAttribute("aria-label", `Name of the “${cat.label}” kind`);

      const save = document.createElement("button");
      save.type = "button";
      save.className = "btn-quiet kind-save";
      save.textContent = "Save";
      save.disabled = true;

      const changed = () => {
        const next = input.value.trim();
        save.disabled = next === "" || next === cat.label;
      };
      input.addEventListener("input", changed);
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        if (!save.disabled) save.click();
      });
      save.addEventListener("click", () => renameKind(cat, input.value.trim(), save));

      const count = document.createElement("span");
      count.className = "kind-count";
      const used = state.activities.filter((a) => a.category === cat.slug).length;
      count.textContent = used === 0 ? "unused" : `${used} ${used === 1 ? "entry" : "entries"}`;

      row.append(input, save, count);
      return row;
    }));
  }

  async function addKind(event) {
    event.preventDefault();
    if (!db || !has.categories) return;

    const label = el.kindInput.value.trim();
    if (!label) return;

    const clash = state.categories
      .find((c) => c.label.trim().toLowerCase() === label.toLowerCase());
    if (clash) {
      kindsNotice(`There's already a kind called “${clash.label}”.`, true);
      return;
    }

    el.kindAddBtn.disabled = true;
    el.kindAddBtn.textContent = "Adding…";
    try {
      const slug = freeSlug(label);
      const { error } = await db.from("categories").insert({ slug, label });
      if (error) throw error;
      el.kindInput.value = "";
      kindsNotice(`Added “${label}”.`, false);
      await load();
      renderKinds();
      el.catInput.value = slug;   // most likely what they're about to file
      el.kindInput.focus();
    } catch (err) {
      kindsNotice(duplicateMessage(err) || `That kind wasn't saved: ${err.message || err}`, true);
    } finally {
      el.kindAddBtn.disabled = false;
      el.kindAddBtn.textContent = "Add";
    }
  }

  async function renameKind(cat, label, saveBtn) {
    if (!db || !has.categories || !label || label === cat.label) return;

    const clash = state.categories.find((c) =>
      c.id !== cat.id && c.label.trim().toLowerCase() === label.toLowerCase());
    if (clash) {
      kindsNotice(`There's already a kind called “${clash.label}”.`, true);
      return;
    }

    saveBtn.disabled = true;
    saveBtn.textContent = "Saving…";
    try {
      const { error } = await db.from("categories").update({ label }).eq("id", cat.id);
      if (error) throw error;
      kindsNotice(`“${cat.label}” is now “${label}”.`, false);
      await load();
      renderKinds();
    } catch (err) {
      kindsNotice(duplicateMessage(err) || `That rename didn't save: ${err.message || err}`, true);
      saveBtn.disabled = false;
    } finally {
      saveBtn.textContent = "Save";
    }
  }

  /* 23505 is the unique index on the label — someone else added or renamed a
   * kind to this name between our check and our write. */
  function duplicateMessage(err) {
    return err && err.code === "23505"
      ? "Someone just used that name for another kind. Try a different one."
      : null;
  }

  // --------------------------------------------------------------- render

  function peopleSentence(names) {
    if (names.length === 0) return null;
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} and ${names[1]}`;
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }

  function shortDate(iso) {
    const when = new Date(iso);
    if (Number.isNaN(when.getTime())) return "";
    return when.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  }

  function buildThread(activity) {
    const list = commentsFor(activity.id);
    const open = openThreads.has(activity.id);

    const wrap = document.createElement("div");
    wrap.className = "thread";

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "btn-quiet thread-toggle";
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.textContent = list.length === 0
      ? (open ? "Hide" : "Say something")
      : `${list.length} ${list.length === 1 ? "comment" : "comments"}`;
    toggle.addEventListener("click", () => {
      if (open) openThreads.delete(activity.id);
      else openThreads.add(activity.id);
      render();
    });
    wrap.append(toggle);

    if (!open) return wrap;

    const panel = document.createElement("div");
    panel.className = "thread-panel";

    list.forEach((comment) => {
      const row = document.createElement("div");
      row.className = "comment";
      if (isMe(comment.person)) row.classList.add("is-mine");

      const head = document.createElement("p");
      head.className = "comment-head";
      const who = document.createElement("b");
      who.textContent = comment.person;
      const when = document.createElement("span");
      when.className = "comment-when";
      when.textContent = shortDate(comment.created_at);
      head.append(who, when);

      const body = document.createElement("p");
      body.className = "comment-body";
      body.textContent = comment.body;

      // No Delete button: comments have no delete policy (see schema.sql).
      row.append(head, body);
      panel.append(row);
    });

    const form = document.createElement("form");
    form.className = "comment-form";
    form.autocomplete = "off";

    const field = document.createElement("textarea");
    field.className = "comment-input";
    field.rows = 2;
    field.maxLength = 600;
    field.placeholder = list.length === 0
      ? "First word on this one…"
      : "Add to the thread…";
    field.setAttribute("aria-label", `Comment on “${activity.title}”`);
    field.value = drafts.get(activity.id) || "";
    field.addEventListener("input", () => {
      if (field.value) drafts.set(activity.id, field.value);
      else drafts.delete(activity.id);
    });
    // Enter sends, Shift+Enter makes a new line.
    field.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        form.requestSubmit();
      }
    });

    const send = document.createElement("button");
    send.type = "submit";
    send.className = "btn-quiet comment-send";
    send.textContent = posting.has(activity.id) ? "Posting…" : "Post";
    send.disabled = posting.has(activity.id) || !db;

    form.append(field, send);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      addComment(activity, field.value.trim());
    });

    panel.append(form);
    wrap.append(panel);
    return wrap;
  }

  function buildEntry(activity) {
    const ints = interestsFor(activity.id);
    const names = ints
      .slice()
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((i) => i.person);
    const mine = names.some((n) => isMe(n));
    const isWorking = busy.has(activity.id);

    const entry = document.createElement("article");
    entry.className = "entry";
    if (isMe(activity.added_by)) entry.classList.add("is-mine");

    const h3 = document.createElement("h3");
    h3.className = "entry-title";
    h3.textContent = activity.title;
    entry.append(h3);

    if (activity.note) {
      const note = document.createElement("p");
      note.className = "entry-note";
      note.textContent = activity.note;
      entry.append(note);
    }

    const meta = document.createElement("p");
    meta.className = "entry-meta";
    const by = document.createElement("span");
    by.textContent = `Added by ${activity.added_by}`;
    meta.append(by);

    const inList = document.createElement("span");
    inList.className = "in-list";
    if (names.length === 0) {
      inList.textContent = "Nobody in yet";
    } else {
      const count = document.createElement("b");
      count.textContent = String(names.length);
      inList.append(count, ` in — ${peopleSentence(names)}`);
    }
    meta.append(inList);

    // No Remove button: the database has no delete policy on activities, so a
    // delete would silently do nothing and the row would reappear on the next
    // refresh. Entries are removed in the Supabase table editor.
    entry.append(meta);

    const side = document.createElement("div");
    side.className = "entry-side";

    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = categoryLabel(activity.category);
    side.append(tag);

    const inBtn = document.createElement("button");
    inBtn.type = "button";
    inBtn.className = "btn-in";
    inBtn.setAttribute("aria-pressed", mine ? "true" : "false");
    inBtn.textContent = isWorking ? "…" : "I'm in";
    inBtn.title = mine ? "Click to drop out" : "Count me in";
    inBtn.disabled = isWorking || !db;
    inBtn.addEventListener("click", () => toggleInterest(activity, mine));
    side.append(inBtn);

    entry.append(side);

    if (has.comments) entry.append(buildThread(activity));

    return entry;
  }

  function render() {
    syncCategoryOptions();
    el.kindsBtn.hidden = !loaded || !has.categories || !db;

    const filter = el.filterInput.value;
    const sort = el.sortInput.value;

    // A comment box being typed in is replaced along with everything else, so
    // note where the caret was and put it back afterwards.
    const active = document.activeElement;
    const focusedThread = active && active.classList.contains("comment-input")
      ? active.closest(".entry")?.dataset.id || null
      : null;
    const caret = focusedThread ? active.selectionStart : 0;

    let rows = state.activities.slice();
    if (filter !== "all") rows = rows.filter((a) => a.category === filter);

    const score = (a) => interestsFor(a.id).length;
    rows.sort((a, b) => {
      if (sort === "popular") {
        const d = score(b) - score(a);
        if (d !== 0) return d;
        return b.created_at.localeCompare(a.created_at);
      }
      if (sort === "newest") return b.created_at.localeCompare(a.created_at);
      if (sort === "oldest") return a.created_at.localeCompare(b.created_at);
      return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
    });

    el.items.replaceChildren(...rows.map((activity) => {
      const entry = buildEntry(activity);
      entry.dataset.id = activity.id;
      return entry;
    }));

    const total = state.activities.length;
    const shown = rows.length;
    el.count.textContent = total === 0
      ? ""
      : shown === total
        ? `${total} ${total === 1 ? "idea" : "ideas"}`
        : `${shown} of ${total}`;

    el.empty.hidden = total !== 0;
    if (total > 0 && shown === 0) {
      el.items.replaceChildren(emptyFilterRow());
    }

    if (focusedThread) {
      const field = el.items
        .querySelector(`.entry[data-id="${focusedThread}"] .comment-input`);
      if (field) {
        field.focus();
        const at = Math.min(caret, field.value.length);
        field.setSelectionRange(at, at);
      }
    }
  }

  function emptyFilterRow() {
    const p = document.createElement("p");
    p.className = "entry-note";
    p.style.padding = "1.35rem 0";
    p.textContent = "Nothing in that category yet. Add the first one above.";
    return p;
  }

  // --------------------------------------------------------------- writes

  async function addActivity(event) {
    event.preventDefault();
    if (!db) return;
    if (!me) { openNameModal(true); return; }

    const title = el.titleInput.value.trim();
    if (!title) return;

    el.addBtn.disabled = true;
    el.addBtn.textContent = "Adding…";
    try {
      const { error } = await db.from("activities").insert({
        title,
        note: el.noteInput.value.trim() || null,
        category: el.catInput.value,
        added_by: me,
      });
      if (error) throw error;
      el.addForm.reset();
      el.catInput.value = defaultCategory();
      await load();
      el.titleInput.focus();
    } catch (err) {
      showStatus(errorNotice(`Your idea wasn't saved: ${err.message || err}`), true);
    } finally {
      el.addBtn.disabled = false;
      el.addBtn.textContent = "Add to the list";
    }
  }

  async function toggleInterest(activity, currentlyIn) {
    if (!db) return;
    if (!me) { openNameModal(true); return; }

    busy.add(activity.id);
    render();
    try {
      if (currentlyIn) {
        const mineRow = interestsFor(activity.id).find((i) => isMe(i.person));
        if (mineRow) {
          const { error } = await db.from("interests").delete().eq("id", mineRow.id);
          if (error) throw error;
        }
      } else {
        const { error } = await db.from("interests")
          .insert({ activity_id: activity.id, person: me });
        // 23505 is the unique constraint: someone with this name is already in.
        if (error && error.code !== "23505") throw error;
      }
      await load();
    } catch (err) {
      showStatus(errorNotice(`That didn't save: ${err.message || err}`), true);
    } finally {
      busy.delete(activity.id);
      render();
    }
  }

  async function addComment(activity, body) {
    if (!db || !has.comments) return;
    if (!me) { openNameModal(true); return; }
    if (!body || posting.has(activity.id)) return;

    posting.add(activity.id);
    render();
    try {
      const { error } = await db.from("comments")
        .insert({ activity_id: activity.id, person: me, body });
      if (error) throw error;
      drafts.delete(activity.id);
      await load();
    } catch (err) {
      showStatus(errorNotice(`Your comment wasn't posted: ${err.message || err}`), true);
    } finally {
      posting.delete(activity.id);
      render();
      const field = el.items
        .querySelector(`.entry[data-id="${activity.id}"] .comment-input`);
      if (field) field.focus();
    }
  }

  // --------------------------------------------------------------- startup

  function restoreControls() {
    const sort = readStore(SORT_KEY);
    if (sort) el.sortInput.value = sort;
    wantFilter = readStore(FILTER_KEY) || "all";
  }

  function wireEvents() {
    el.addForm.addEventListener("submit", addActivity);

    el.sortInput.addEventListener("change", () => {
      writeStore(SORT_KEY, el.sortInput.value);
      render();
    });
    el.filterInput.addEventListener("change", () => {
      wantFilter = el.filterInput.value;
      writeStore(FILTER_KEY, wantFilter);
      render();
    });

    el.nameBtn.addEventListener("click", () => openNameModal(Boolean(me)));
    el.nameCancel.addEventListener("click", () => { el.nameModal.hidden = true; });
    el.nameForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const next = el.nameInput.value.trim();
      if (!next) return;
      setName(next);
      el.nameModal.hidden = true;
    });

    el.kindsBtn.addEventListener("click", openKindsModal);
    el.kindsClose.addEventListener("click", () => { el.kindsModal.hidden = true; });
    el.kindForm.addEventListener("submit", addKind);

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (!el.kindsModal.hidden) el.kindsModal.hidden = true;
      else if (!el.nameModal.hidden && me) el.nameModal.hidden = true;
    });

    el.refreshBtn.addEventListener("click", reload);

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) reload();
    });
  }

  function subscribeLive() {
    if (!db) return;
    const changes = { event: "*", schema: "public" };
    const channel = db.channel("bucketlist")
      .on("postgres_changes", { ...changes, table: "activities" }, reload)
      .on("postgres_changes", { ...changes, table: "interests" }, reload);
    if (has.categories) {
      channel.on("postgres_changes", { ...changes, table: "categories" }, async () => {
        await reload();
        if (!el.kindsModal.hidden) renderKinds();
      });
    }
    if (has.comments) {
      channel.on("postgres_changes", { ...changes, table: "comments" }, reload);
    }
    channel.subscribe((status) => {
      el.liveDot.hidden = status !== "SUBSCRIBED";
    });
  }

  function start() {
    restoreControls();
    wireEvents();

    me = (readStore(NAME_KEY) || "").trim();
    el.nameBtn.textContent = me || "set your name";

    const cfg = window.VIENNA_CONFIG || {};
    const configured =
      typeof cfg.supabaseUrl === "string" &&
      cfg.supabaseUrl.startsWith("https://") &&
      typeof cfg.supabaseAnonKey === "string" &&
      cfg.supabaseAnonKey.length > 20;

    if (!configured || !window.supabase) {
      showStatus(setupNotice(), false);
      el.addBtn.disabled = true;
      render();
      return;
    }

    db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);

    render();
    reload().then(() => {
      subscribeLive();
      if (!me) openNameModal(false);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
