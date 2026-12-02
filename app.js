/* Vienna Bucket List — shared list backed by Supabase.
 *
 * No accounts: each person types a name once, stored in their own browser.
 * Rows are world-readable and world-writable by design (see schema.sql),
 * which is what lets the page work from a static host with no login.
 */

(() => {
  "use strict";

  const CATEGORIES = [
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
  const CATEGORY_LABEL = new Map(CATEGORIES);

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
    feedbackBtn: document.getElementById("feedbackBtn"),
    feedbackModal: document.getElementById("feedbackModal"),
    feedbackForm: document.getElementById("feedbackForm"),
    feedbackKind: document.getElementById("feedbackKind"),
    feedbackMessage: document.getElementById("feedbackMessage"),
    feedbackName: document.getElementById("feedbackName"),
    feedbackCancel: document.getElementById("feedbackCancel"),
    feedbackSend: document.getElementById("feedbackSend"),
  };

  /** @type {{activities: any[], interests: any[]}} */
  const state = { activities: [], interests: [] };
  let me = "";
  let db = null;
  let busy = new Set();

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

  // ----------------------------------------------------------------- data

  async function load() {
    if (!db) return;
    const [acts, ints] = await Promise.all([
      db.from("activities").select("id,title,note,category,added_by,created_at"),
      db.from("interests").select("id,activity_id,person,created_at"),
    ]);
    if (acts.error) throw acts.error;
    if (ints.error) throw ints.error;
    state.activities = acts.data || [];
    state.interests = ints.data || [];
    clearStatus();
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

  // --------------------------------------------------------------- render

  function peopleSentence(names) {
    if (names.length === 0) return null;
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} and ${names[1]}`;
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  }

  function buildEntry(activity) {
    const ints = interestsFor(activity.id);
    const names = ints
      .slice()
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((i) => i.person);
    const mine = me && names.some((n) => n.toLowerCase() === me.toLowerCase());
    const isWorking = busy.has(activity.id);

    const entry = document.createElement("article");
    entry.className = "entry";
    if (me && activity.added_by.toLowerCase() === me.toLowerCase()) {
      entry.classList.add("is-mine");
    }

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
    tag.textContent = CATEGORY_LABEL.get(activity.category) || activity.category;
    side.append(tag);

    const inBtn = document.createElement("button");
    inBtn.type = "button";
    inBtn.className = "btn-in";
    inBtn.setAttribute("aria-pressed", mine ? "true" : "false");
    inBtn.textContent = isWorking ? "…" : "I'm in";
    inBtn.title = mine ? "Click to drop out" : "Count me in";
    inBtn.disabled = isWorking || !db;
    inBtn.addEventListener("click", () => toggleInterest(activity, Boolean(mine)));
    side.append(inBtn);

    entry.append(side);
    return entry;
  }

  function render() {
    const filter = el.filterInput.value;
    const sort = el.sortInput.value;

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

    el.items.replaceChildren(...rows.map(buildEntry));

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
      el.catInput.value = "sonstiges";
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
        const mineRow = interestsFor(activity.id)
          .find((i) => i.person.toLowerCase() === me.toLowerCase());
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

  // -------------------------------------------------------------- feedback

  function openFeedback() {
    // Pre-fill the name they already told us; they can clear it.
    if (!el.feedbackName.value) el.feedbackName.value = me;
    el.feedbackModal.hidden = false;
    el.feedbackMessage.focus();
  }

  function closeFeedback() {
    el.feedbackModal.hidden = true;
  }

  async function sendFeedback(event) {
    event.preventDefault();
    const message = el.feedbackMessage.value.trim();
    if (!message) return;

    // No database (or the feedback table isn't there yet): hand them the
    // GitHub form with what they typed already in it, rather than losing it.
    if (!db) { handOffToGithub(message); return; }

    el.feedbackSend.disabled = true;
    el.feedbackSend.textContent = "Sending…";
    try {
      const { error } = await db.from("feedback").insert({
        kind: el.feedbackKind.value,
        message,
        from_name: el.feedbackName.value.trim() || null,
      });
      if (error) throw error;
      closeFeedback();
      el.feedbackForm.reset();
      el.feedbackKind.value = "other";
      showStatus(thanksNotice(), false);
    } catch (err) {
      showStatus(feedbackFailed(message, err), true);
      closeFeedback();
    } finally {
      el.feedbackSend.disabled = false;
      el.feedbackSend.textContent = "Send it";
    }
  }

  function githubUrlFor(message) {
    const kind = el.feedbackKind.value;
    const template = kind === "idea" ? "idea.yml" : "problem.yml";
    const params = new URLSearchParams({ template });
    // The issue forms both have a field with this id, so the text carries over.
    params.set(kind === "idea" ? "idea" : "what-happened", message);
    return `https://github.com/sophiebegall/vienna-waits-for-you/issues/new?${params}`;
  }

  function handOffToGithub(message) {
    window.open(githubUrlFor(message), "_blank", "noopener");
  }

  function thanksNotice() {
    const p = document.createElement("p");
    p.style.margin = "0";
    const strong = document.createElement("strong");
    strong.textContent = "Thank you — that's saved. ";
    p.append(strong, "Nobody else on the page can read it.");
    return p;
  }

  function feedbackFailed(message, err) {
    const frag = document.createDocumentFragment();
    const p = document.createElement("p");
    p.style.margin = "0 0 0.5rem";
    const strong = document.createElement("strong");
    strong.textContent = "Couldn't save that feedback. ";
    p.append(strong, String(err.message || err));
    const p2 = document.createElement("p");
    p2.style.margin = "0";
    const a = document.createElement("a");
    a.href = githubUrlFor(message);
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Open it as a GitHub issue instead";
    p2.append(a, " — your text is already filled in there.");
    frag.append(p, p2);
    return frag;
  }

  // --------------------------------------------------------------- startup

  function fillSelects() {
    CATEGORIES.forEach(([value, label]) => {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      el.catInput.append(opt);
    });
    el.catInput.value = "sonstiges";

    const all = document.createElement("option");
    all.value = "all";
    all.textContent = "Everything";
    el.filterInput.append(all);
    CATEGORIES.forEach(([value, label]) => {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      el.filterInput.append(opt);
    });
  }

  function restoreControls() {
    const sort = readStore(SORT_KEY);
    if (sort) el.sortInput.value = sort;
    const filter = readStore(FILTER_KEY);
    if (filter) el.filterInput.value = filter;
  }

  function wireEvents() {
    el.addForm.addEventListener("submit", addActivity);

    el.sortInput.addEventListener("change", () => {
      writeStore(SORT_KEY, el.sortInput.value);
      render();
    });
    el.filterInput.addEventListener("change", () => {
      writeStore(FILTER_KEY, el.filterInput.value);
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

    el.refreshBtn.addEventListener("click", reload);

    el.feedbackBtn.addEventListener("click", openFeedback);
    el.feedbackCancel.addEventListener("click", closeFeedback);
    el.feedbackForm.addEventListener("submit", sendFeedback);

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (!el.feedbackModal.hidden) closeFeedback();
      else if (!el.nameModal.hidden && me) el.nameModal.hidden = true;
    });

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) reload();
    });
  }

  function subscribeLive() {
    if (!db) return;
    db.channel("bucketlist")
      .on("postgres_changes", { event: "*", schema: "public", table: "activities" }, reload)
      .on("postgres_changes", { event: "*", schema: "public", table: "interests" }, reload)
      .subscribe((status) => {
        el.liveDot.hidden = status !== "SUBSCRIBED";
      });
  }

  function start() {
    fillSelects();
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
