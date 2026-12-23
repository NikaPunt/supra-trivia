import { $, api, clock as countdown, deviceId, h, hostHeader, introBlock, mount, questionBlock } from "./common.js";
import { alsoAccept, formatMinutes, isBlank, isSetName, maxPoints, readiness, roundSummary, suggestValues } from "./ready.js";
const me = await hostHeader($("#bar"));

const id = new URLSearchParams(location.search).get("id");
const mods = await api("/api/modules");
const byType = Object.fromEntries(mods.map((m) => [m.type, m]));

let state = { title: "My trivia", settings: { maxGuesses: 3, timeLimit: 180 }, rounds: [{ title: "Round 1", modules: [] }] };
let savedAt = 0; // when the server's copy was last saved; a draft built on an older copy is out of date
if (id) { state = await api(`/api/trivias/${id}`); savedAt = state.updated_at ?? 0; }
state.settings ??= { maxGuesses: 3 };
state.settings.timeLimit ??= 180;

// ---- draft cache ----
// Unsaved work is copied to this browser at once and to the server a few seconds later, so it survives a reload, a crash, or
// opening the trivia on another device. It is only ever a draft: the saved trivia changes when the host hits Save, and Save clears the draft.
// A brand-new trivia has no id on the server yet, so its draft stays in this browser only.
// Drafts are never dropped for being big. If one cannot be stored somewhere, the page says so, so the host can Save or Export JSON.
const DRAFT_KEY = `trivia-draft:${me?.email ?? "?"}:${id ?? "new"}`; // per person, so a shared browser never offers one host's work to another
const UI_ONLY = new Set(["open", "_newSection", "_preview", "_points", "_theme"]); // how the page is showing a question, not part of the trivia
const snap = () => JSON.stringify({ title: state.title, settings: state.settings, rounds: state.rounds }, (k, v) => (UI_ONLY.has(k) ? undefined : v)); // editable parts only
const dirty = () => snap() !== baseline;
/** The "unsaved changes" mark in the save bar, kept current while typing without redrawing the page. */
function dirtyMark() {
  const el = $("#dirty"); if (!el) return;
  const d = dirty();
  el.className = d ? "dirty on" : "dirty";
  el.textContent = d ? "You have unsaved changes." : id ? "All changes are saved." : "This trivia is not saved yet.";
}
let baseline = snap();   // what the server (or a fresh page) has
let saveProblems = []; // what the server said was wrong with the last save, shown on the page and on the questions it is about
let pendingDraft = null; // an unsaved draft found on load, waiting for restore/discard
let serverDraft = false; // whether the server is holding a draft of ours
const readDraft = () => { try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY)); return d && typeof d.state === "string" ? d : null; } catch { return null; } };
const clearLocal = () => { try { localStorage.removeItem(DRAFT_KEY); } catch {} };
let draftTimer, serverTimer, inflight = Promise.resolve(), localFailed = false, serverFailed = "";
const note = () => {
  const el = $("#draftnote"); if (!el) return;
  const msgs = [];
  if (localFailed) msgs.push("This browser has no room to keep a draft");
  if (serverFailed) msgs.push(serverFailed);
  if (msgs.length) { el.className = "warnline"; el.textContent = `${msgs.join(". ")}. Save, or Export JSON, so you don't lose your work.`; }
  else { el.className = "muted"; el.textContent = lastBackup ? `Draft backed up at ${lastBackup}` : ""; }
};
let lastBackup = "";
const clock = () => new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const saveLocal = () => { // base says which saved copy the draft grew from, so a draft is judged by the server's clock, not this device's
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ at: Date.now(), base: savedAt, state: snap() })); localFailed = false; } catch { localFailed = true; }
  note();
};

function pushServer() {
  if (!id || pendingDraft) return inflight;
  const now = snap();
  const job = now === baseline
    ? (serverDraft ? api(`/api/trivias/${id}/draft`, { method: "DELETE" }).then(() => { serverDraft = false; }) : Promise.resolve())
    : api(`/api/trivias/${id}/draft`, { method: "PUT", body: { state: now } }).then(() => { serverDraft = true; serverFailed = ""; lastBackup = clock(); });
  return (inflight = inflight.then(() => job).catch((e) => { serverFailed = e.status === 413 || e.status === 400 ? "This draft is too big to back up to the server" : "Could not back up the draft to the server"; }).then(note));
}
async function clearDraft() { // used by Discard: drops the draft everywhere
  clearTimeout(draftTimer); clearTimeout(serverTimer); clearLocal();
  await inflight;
  if (id) { try { await api(`/api/trivias/${id}/draft`, { method: "DELETE" }); } catch {} serverDraft = false; }
}
function cacheDraft() {
  dirtyMark();
  clearTimeout(draftTimer); clearTimeout(serverTimer);
  if (pendingDraft) return; // do not overwrite the found draft until the host decides
  draftTimer = setTimeout(() => { if (snap() === baseline) { clearLocal(); localFailed = false; note(); } else saveLocal(); }, 800);
  serverTimer = setTimeout(pushServer, 3000);
}
{ // On load, offer back the newest unsaved draft, whether it was cached here or on the server (say, from another device).
  let local = readDraft();
  // A browser draft grown from an older saved copy than the server has now (it was saved from somewhere else since) would overwrite newer work, so it is dropped.
  if (local && id && (local.base !== undefined ? local.base < savedAt : local.at < savedAt)) { clearLocal(); local = null; }
  let remote = null;
  if (id) { try { remote = (await api(`/api/trivias/${id}/draft`)).draft; serverDraft = !!remote; } catch {} }
  const newest = [local, remote].filter(Boolean).sort((x, y) => y.at - x.at)[0];
  if (newest && newest.state !== baseline) pendingDraft = newest;
  else { clearLocal(); if (remote) pushServer(); }
}

// The editor keeps friendly shapes (lists as arrays of raw lines, numbers as typed); toApi() cleans them for the server.
const defaultFor = (f) => (f.kind === "list" || f.kind === "numlist" ? (Array.isArray(f.default) ? [...f.default] : [""]) : (f.default ?? ""));
/** A new question starts in the same section as the one before it, so a run of Hodgepodge needs typing once. */
const blank = (type, previous) => {
  const config = Object.fromEntries(byType[type].fields.map((f) => [f.key, defaultFor(f)]));
  // A confidence question continues the confidence set before it, or starts one called "Confidence Set".
  const section = type === "confidence" ? (previous?.type === "confidence" && previous.section ? previous.section : "Confidence Set")
    : previous?.type === "confidence" ? undefined : previous?.section; // a new question of another type never lands in a confidence set's section
  return { type, open: true, section, maxGuesses: undefined, timeLimit: undefined, config };
};

// ---- sections, and confidence sets (a confidence set is a run of confidence questions with the same section) ----
const canon = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
const secKey = (s) => canon(s).toLowerCase();
/** Looser than secKey: also ignores punctuation and a trailing "s", to spot "Confidence Sets" next to "Confidence Set". */
const nearKey = (s) => secKey(s).replace(/[^\p{L}\p{N}]/gu, "").replace(/s$/, "");
const allMods = () => state.rounds.flatMap((r) => r.modules);
const runKey = (m) => (m.type === "confidence" ? "C:" : "S:") + secKey(m.section);

/** Each section name used anywhere in the trivia, once, as first spelled. */
function sectionNames() {
  const seen = new Map();
  for (const m of allMods()) { const k = secKey(m.section); if (k && !seen.has(k)) seen.set(k, canon(m.section)); }
  return [...seen.values()];
}
/** Groups of section names that differ only by capitals, punctuation or a trailing "s". */
function nearDuplicates() {
  const by = new Map();
  for (const n of sectionNames()) { const k = nearKey(n); if (k) by.set(k, [...(by.get(k) ?? []), n]); }
  return [...by.values()].filter((g) => g.length > 1);
}
/** Runs of neighbouring questions in a round that share a section (and, for confidence, are all confidence questions). */
function runsOf(list) {
  const runs = [];
  list.forEach((m, i) => { const last = runs.at(-1); if (last && runKey(list[last.start]) === runKey(m)) last.end = i; else runs.push({ start: i, end: i }); });
  return runs;
}
const valueCount = (m) => (m.config.poolValues ?? []).map((v) => (typeof v === "number" ? v : String(v).trim() === "" ? NaN : Number(v))).filter(Number.isFinite).length;
/** Where a block sits in its run: how many questions the run has and whether this is the first, which owns the values. */
function runInfo(m) {
  const list = state.rounds.find((r) => r.modules.includes(m))?.modules ?? [m];
  const run = runsOf(list).find((x) => list.indexOf(m) >= x.start && list.indexOf(m) <= x.end);
  const i = list.indexOf(m);
  return { n: run.end - run.start + 1, first: i === run.start, head: list[run.start] };
}
/** The themes of the set this question is in, in order; a blank one is null. */
function setThemes(m) {
  const list = state.rounds.find((r) => r.modules.includes(m))?.modules ?? [m], i = list.indexOf(m);
  const run = runsOf(list).find((x) => i >= x.start && i <= x.end);
  return list.slice(run.start, run.end + 1).map((x) => String(x.config.theme ?? "").trim() || null);
}
/** Every question in a confidence set offers the first question's values, so the values are typed once. */
function syncRuns() {
  for (const r of state.rounds) for (const run of runsOf(r.modules)) {
    const head = r.modules[run.start];
    if (head.type !== "confidence") continue;
    for (let i = run.start + 1; i <= run.end; i++) r.modules[i].config.poolValues = [...(head.config.poolValues ?? [])];
  }
}
function runWarnings(head, n) {
  const v = valueCount(head), out = [];
  if (n === 1) out.push("This set has only one question, so there is nothing to choose between.");
  if (n > v) out.push(`This set has ${n} questions but only ${v} value${v === 1 ? "" : "s"}, so the last ${n - v} cannot bet anything.`);
  if (v > n && n > 1) out.push(`This set has ${v} values but only ${n} questions, so ${v - n} value${v - n === 1 ? "" : "s"} will go unused.`);
  return out;
}

function sectionPicker(m, label, help) {
  const names = sectionNames(), key = secKey(m.section), naming = !!m._newSection;
  const pick = (name) => { m._newSection = false; m.section = name || undefined; renderSoon(); };
  const select = h("select", { "aria-label": "Section", onchange: (e) => { if (e.target.value === "__new") { m._newSection = true; render(); } else pick(e.target.value); } },
    h("option", { value: "", selected: !naming && !key }, "(no section)"),
    names.map((n) => h("option", { value: n, selected: !naming && secKey(n) === key }, n)),
    h("option", { value: "__new", selected: naming }, "New section…"));
  const text = naming ? h("input", { type: "text", maxlength: 60, placeholder: "Hodgepodge", "aria-label": "New section name",
    onchange: (e) => { const v = canon(e.target.value); if (!v) return; pick(names.find((n) => secKey(n) === secKey(v)) ?? v); } }) : null;
  return h("div", {}, labelled(label, help), select, text);
}

function poolValuesRow(m, f) {
  const { n, first, head } = runInfo(m);
  if (!first) return h("div", {}, h("label", {}, f.label), h("p", { class: "muted" }, `Same as the first question in this set: ${(head.config.poolValues ?? []).join(", ")}. Change them there.`));
  const area = h("textarea", { rows: 3, value: (m.config.poolValues ?? []).join("\n"), placeholder: "8\n6\n4\n2",
    oninput: (e) => { m.config.poolValues = e.target.value.split("\n"); }, onchange: () => renderSoon() });
  return h("div", {}, h("label", {}, `${f.label} (one per line)`), area,
    h("p", { class: "muted" }, n > 1 ? `Shared with the other ${n - 1} question${n === 2 ? "" : "s"} in this set.` : "Only this question is in this set so far. Add confidence questions straight after it, with the same section, to extend it."));
}

function cleanConfig(def, config) {
  const out = {};
  for (const f of def.fields) {
    let v = config[f.key];
    if (f.kind === "list") v = (v ?? []).map((s) => String(s).trim()).filter(Boolean);
    else if (f.kind === "numlist") v = (v ?? []).map((s) => (typeof s === "number" ? s : s.trim() === "" ? NaN : Number(s))).filter(Number.isFinite);
    else if (f.kind === "number" || f.kind === "index") v = v === "" || v == null ? undefined : Number(v);
    if (f.optional && (v === "" || v == null)) continue;
    if (v !== undefined) out[f.key] = v;
  }
  return out;
}

function toApi() {
  const s = state.settings;
  return {
    title: state.title,
    settings: { maxGuesses: Number(s.maxGuesses), timeLimit: Number(s.timeLimit ?? 180), ...(s.theme && s.theme.secret?.trim() ? { theme: { secret: s.theme.secret.trim(), hint: s.theme.hint ?? "", formal: s.theme.formal ?? "", bonus: Number(s.theme.bonus ?? 4) } } : {}) },
    rounds: state.rounds.map((r) => ({
      title: r.title,
      modules: r.modules.map((m) => ({
        type: m.type,
        ...(m.section?.trim() ? { section: m.section.trim() } : {}),
        ...(m.maxGuesses === undefined || m.maxGuesses === "" ? {} : { maxGuesses: Number(m.maxGuesses) }),
        ...(m.timeLimit === undefined || m.timeLimit === "" ? {} : { timeLimit: Number(m.timeLimit) }),
        config: cleanConfig(byType[m.type], m.config),
      })),
    })),
  };
}

function load(data) {
  state = { title: data.title ?? "Imported trivia", settings: data.settings ?? { maxGuesses: 3 }, rounds: data.rounds ?? [] };
  if (!state.rounds.length) state.rounds = [{ title: "Round 1", modules: [] }];
  render();
}

// ---- drag and drop ----
let drag = null; // { from: "palette", type } | { from: "card", r, i }
function drop(toRound, toIndex) {
  if (!drag) return;
  const list = state.rounds[toRound].modules;
  let mod;
  if (drag.from === "palette") mod = blank(drag.type, list[(toIndex ?? list.length) - 1]);
  else if (selected.size > 1 && selected.has(state.rounds[drag.r].modules[drag.i])) { // dragging one selected question brings the others along
    drag = null;
    moveSelected(state.rounds[toRound], toIndex);
    return;
  }
  else { mod = state.rounds[drag.r].modules.splice(drag.i, 1)[0]; if (drag.r === toRound && toIndex !== undefined && drag.i < toIndex) toIndex--; }
  list.splice(toIndex ?? list.length, 0, mod);
  const added = drag.from === "palette";
  drag = null;
  render();
  if (added) reveal(mod);
}

// ---- labels: a short label, who sees the box, and an ⓘ that opens the longer help (a tap works on phones, where hover does not) ----

/** Who sees each box, so nobody is surprised by what shows on the phones and the TV. */
const SEEN = {
  question: "Players see this on their phones and on the TV.",
  category: "Players see the category first, before they wager.",
  theme: "Players see this on the slide before the set, and above the question.",
  options: "Players see these options in this order.",
  count: "Players get this many boxes to fill in.",
  catchall: "Players see one extra box below the others.",
  answers: "Only you see these until you reveal the answer.",
  correct: "Only you know which one is right until you reveal the answer.",
  value: "Only you see this until you reveal the answer.",
  funFact: "Players see this when you reveal the answer.",
  maxWager: "Players see this maximum when they wager.",
};

/** A label with an ⓘ that shows the help, and who sees the box, in sentences underneath. Returns [labelRow, helpLine]. */
function labelled(label, help, seen, forId) {
  help = [help, seen].filter(Boolean).join(" ");
  const hint = help ? h("p", { class: "hint", hidden: true }, help) : null;
  const info = help ? h("button", { type: "button", class: "info", title: help, "aria-label": `About: ${label}`, "aria-expanded": "false",
    onclick: (e) => { hint.hidden = !hint.hidden; e.currentTarget.setAttribute("aria-expanded", String(!hint.hidden)); } }, "i") : null;
  return [h("div", { class: "lbl" }, h("label", forId ? { for: forId } : {}, label), info), hint];
}

function fieldInput(m, f) {
  const v = m.config[f.key];
  const on = (fn) => (e) => { m.config[f.key] = fn(e.target.value); };
  const ph = f.placeholder ?? undefined;
  if (f.kind === "textarea") return h("textarea", { rows: 5, value: v ?? "", placeholder: ph, oninput: on((x) => x) });
  if (f.kind === "list" || f.kind === "numlist") return h("textarea", { rows: 3, value: (v ?? []).join("\n"), placeholder: ph, oninput: on((x) => x.split("\n")) });
  if (f.kind === "index") return h("input", { type: "number", min: 1, value: Number(v) + 1, oninput: on((x) => Number(x) - 1) });
  if (f.kind === "number") return h("input", { type: "number", step: "any", value: v ?? "", oninput: on((x) => x) });
  if (f.kind === "select") return h("select", { onchange: on((x) => x) }, h("option", { value: "" }, "(not set)"), f.options.map((o) => h("option", { value: o, selected: o === v }, o)));
  return h("input", { type: "text", value: v ?? "", placeholder: ph, oninput: on((x) => x) });
}

/** Typed answers are matched against this list; these types get "Also accept" suggestions and the Try box. */
const TYPED = new Set(["text_qa", "confidence", "wager", "jeopardy"]);
const optionLines = (m) => (m.config.options ?? []).map((x) => String(x).trim()).filter(Boolean);

/** Multiple choice: pick the right option by clicking it, instead of typing its number. Redrawn in place as the options are typed. */
function correctPicker(m) {
  const box = h("div", { class: "radios", role: "radiogroup", "aria-label": "Correct option" });
  const draw = () => {
    const opts = optionLines(m);
    if (!(Number(m.config.correct) < opts.length)) m.config.correct = 0;
    mount(box, opts.length ? opts.map((o, i) => h("label", { class: "check" },
      h("input", { type: "radio", name: `correct-${uid(m)}`, checked: Number(m.config.correct) === i, onchange: () => { m.config.correct = i; cacheDraft(); } }), ` ${o}`))
      : h("p", { class: "muted" }, "Type the options above first."));
  };
  draw();
  box.redraw = draw;
  return box;
}

/** Other spellings worth accepting, as one-click buttons. Redrawn in place as answers are typed. */
function acceptChips(m) {
  const box = h("div", { class: "chips" });
  const draw = () => {
    const more = alsoAccept(m.config.answers);
    mount(box, more.length ? [h("span", { class: "muted" }, "A team might type the answer one of these ways, which would show as no match. Click one to accept it too: "), more.map((a) => h("button", { type: "button", class: "chipbtn",
      title: "A team could type it this way, and it would show as \"no match\"", onclick: () => {
        m.config.answers = [...(m.config.answers ?? []).filter((x) => String(x).trim()), a]; render();
      } }, `+ ${a}`))] : null);
  };
  draw();
  box.redraw = draw;
  return box;
}

const uids = new WeakMap();
let uidNext = 0;
const uid = (m) => (uids.has(m) ? uids.get(m) : (uids.set(m, ++uidNext), uidNext));

/** With "wager capped by team score" on, a question's own maximum wager is not used, so its box is greyed out. */
const fieldRow = (m, f, extras) => {
  if (m.type === "confidence" && f.key === "poolValues") return poolValuesRow(m, f);
  if (m.type === "multiple_choice" && f.key === "correct") return h("div", {}, labelled("Correct option", "Click the option that is the right answer.", SEEN.correct), extras.picker);
  if (f.kind === "checkbox") {
    const [, hint] = labelled(f.label, f.help ? f.help[0].toUpperCase() + f.help.slice(1) + "." : null, SEEN[f.key]);
    return h("div", {}, h("div", { class: "lbl" }, h("label", { class: "check" }, h("input", { type: "checkbox", checked: !!(m.config[f.key] ?? f.default), onchange: (e) => { m.config[f.key] = e.target.checked; render(); } }),
      ` ${f.label}`), hint ? h("button", { type: "button", class: "info", title: hint.textContent, "aria-label": `About: ${f.label}`, "aria-expanded": "false", onclick: (e) => { hint.hidden = !hint.hidden; e.currentTarget.setAttribute("aria-expanded", String(!hint.hidden)); } }, "i") : null), hint);
  }
  const off = f.key === "maxWager" && !!m.config.capByScore;
  const input = fieldInput(m, f);
  if (off) input.disabled = true;
  // Keep the bits that depend on this box current while typing, without redrawing (a redraw would take the cursor away).
  if (m.type === "multiple_choice" && f.key === "options") input.addEventListener("input", () => extras.picker.redraw());
  if (m.type === "confidence" && f.key === "theme") { input.maxLength = 100; input.addEventListener("change", () => renderSoon()); } // the set's heading counts its themes
  if (f.key === "answers" && extras.chips) input.addEventListener("input", () => extras.chips.redraw());
  return h("div", { class: off ? "off" : "" }, labelled(f.label + (f.kind === "list" ? " (one per line)" : ""), f.help ? f.help[0].toUpperCase() + f.help.slice(1) + "." : null, SEEN[f.key]), input,
    f.key === "answers" ? extras.chips : null,
    off ? h("p", { class: "muted" }, "This maximum is not used, because each team's wager is capped by its score.") : null);
};

// ---- try an answer: how the console would see a guess, using the server's own matching ----
function tryBox(m) {
  const nsome = m.type === "nsome";
  const out = h("p", { class: "muted", role: "status" });
  const field = h("input", { type: "text", maxlength: 600, placeholder: nsome ? "e.g. Paul, John, Ringo" : "Type a guess the way a team might",
    "aria-label": "Try an answer", onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } } });
  async function go() {
    const raw = field.value.trim();
    if (!raw) return;
    const value = nsome ? { items: raw.split(",").map((x) => x.trim()).filter(Boolean) } : { text: raw, bet: 1, wager: 1 };
    try {
      const r = await api("/api/modules/try", { method: "POST", body: { type: m.type, config: cleanConfig(byType[m.type], m.config), value } });
      if (r.error) { out.className = "warnline"; out.textContent = r.error; return; }
      const right = r.points > 0;
      out.className = right ? "okline" : "warnline";
      out.textContent = right
        ? (r.stake ? "The console would show this as looking right." : `The console would show this as looking right, worth ${r.points} of ${r.max} point${r.max === 1 ? "" : "s"}.`)
        : "The console would show this as no match, so you would have to mark it by hand. If it should count, add it to the accepted answers.";
    } catch (e) { out.className = "warnline"; out.textContent = e.message; }
  }
  return h("details", { class: "try" }, h("summary", {}, "Try an answer"),
    h("p", { class: "muted" }, nsome ? "Type a team's list, separated by commas, to see what it would score." : "See whether the console would flag a guess as \"looks right\". Capitals, accents and punctuation never matter."),
    h("div", { class: "row" }, h("span", { class: "grow" }, field), h("button", { type: "button", onclick: go }, "Try")), out);
}

// ---- preview: the question as a phone and the TV will show it ----
function publicOf(m) {
  const c = m.config;
  return { question: String(c.question ?? "").trim() || "(no question yet)", theme: m.type === "confidence" ? String(c.theme ?? "").trim() || undefined : undefined, options: m.type === "multiple_choice" ? optionLines(m) : undefined,
    count: m.type === "nsome" ? Number(c.count || 3) : undefined, catchall: m.type === "nsome" ? !!c.catchall : undefined };
}
function previewBlock(r, i, m) {
  const round = state.rounds[r];
  const list = round.modules;
  let start = i, end = i;
  const key = secKey(m.section);
  if (key) { while (start > 0 && secKey(list[start - 1].section) === key) start--; while (end < list.length - 1 && secKey(list[end + 1].section) === key) end++; }
  const it = { round: round.title, section: canon(m.section) || undefined, pos: { n: i - start + 1, of: end - start + 1 }, public: publicOf(m) };
  const pub = it.public;
  const c = m.config;
  const time = Number(m.timeLimit ?? state.settings.timeLimit);
  /** The question block with the full time beside the round name, as it looks the moment the question opens. */
  const block = () => {
    const b = questionBlock(it, null);
    if (time > 0) b.querySelector(".where")?.append(h("span", { class: "clock" }, countdown(time * 1000)));
    return b;
  };
  const box = (label) => h("input", { type: "text", disabled: true, placeholder: label });
  let input;
  if (m.type === "multiple_choice") input = h("div", { class: "choices" }, pub.options.map((o) => h("button", { disabled: true }, o)));
  else if (m.type === "numeric_closest") input = box("A number");
  else if (m.type === "nsome") input = [h("p", { class: "muted" }, `List ${pub.count} things. You can leave one blank if you are not sure.`),
    Array.from({ length: Math.min(pub.count, 10) }, (_, k) => box(`Answer ${k + 1}`)), pub.catchall ? box("Anything else you are thinking of?") : null];
  else input = box("Your answer");
  const stake = m.type === "confidence" ? h("p", { class: "muted" }, `Plus a confidence value to spend: ${(c.poolValues ?? []).join(", ")}`)
    : m.type === "wager" ? h("p", { class: "muted" }, `Plus a wager from 0 to ${c.capByScore ? "their score" : c.maxWager || 20}`) : null;
  const jeopardy = m.type === "jeopardy" ? h("div", { class: "note" }, h("strong", {}, "First, before the question: "), `teams see only the category "${String(c.category ?? "").trim() || "(none yet)"}" and wager up to ${c.capByScore ? "their score" : c.maxWager || 20}. Then you press Show the question.`) : null;
  // The first question of a set with themes is preceded by a slide, so the preview shows that too.
  const themes = m.type === "confidence" && runInfo(m).first ? setThemes(m) : [];
  const slide = () => introBlock({ round: it.round, section: it.section, intro: { themes, values: (c.poolValues ?? []).filter((v) => String(v).trim() !== "").map(Number).filter(Number.isFinite).sort((x, y) => y - x) } });
  const intro = themes.some(Boolean) ? [h("div", { class: "note" }, h("strong", {}, "First, before the question: "), "teams see the themes of the whole set and the values. Then you press Start the set."),
    h("div", { class: "frames" },
      h("figure", { class: "phonefig" }, h("figcaption", {}, "The slide on a phone"), h("div", { class: "phone" }, slide())),
      h("figure", { class: "tvfig" }, h("figcaption", {}, "The slide on the TV"), h("div", { class: "tvframe" }, h("div", { class: "tv" }, slide())), h("p", { class: "muted fitnote" })))] : null;
  return h("div", { class: "preview" },
    jeopardy, intro,
    h("div", { class: "frames" },
      h("figure", { class: "phonefig" }, h("figcaption", {}, "On a phone"), h("div", { class: "phone" }, block(), stake, input, h("button", { class: "primary", disabled: true }, "Lock in"))),
      h("figure", { class: "tvfig" }, h("figcaption", {}, "On the TV"), h("div", { class: "tvframe" }, h("div", { class: "tv" }, block(),
        pub.options ? h("ol", {}, pub.options.map((o) => h("li", {}, o))) : null,
        pub.count ? h("p", { class: "muted" }, `List ${pub.count} things${pub.catchall ? ", plus anything else you like" : ""}.`) : null,
        h("p", { class: "muted" }, "0/8 locked in"))), h("p", { class: "muted fitnote" }))),
    h("p", { class: "muted" }, "The real TV page shrinks a long question until it fits the screen. Answers and the fun fact appear only at the reveal."));
}

const describeGuesses = (n) => (n === 0 ? "unlimited guesses" : `${n} guess${n === 1 ? "" : "es"}`);
const describeTime = (n) => (n === 0 ? "no timer" : n >= 60 ? `${n} seconds (${+(n / 60).toFixed(1)} minute${n === 60 ? "" : "s"})` : `${n} second${n === 1 ? "" : "s"}`);

/**
 * A per-question setting that starts filled in with the trivia's own default and says so. Typing the default back in
 * simply means "use the default", so the question keeps following it if the default changes later.
 */
function defaulted(m, key, def, { label, help, min, max, describe }) {
  const note = h("p", { class: "muted" });
  const show = () => { note.textContent = m[key] === undefined ? `Defaulted to ${describe(def)}. Change it to give just this question its own.` : `Changed for this question. The trivia default is ${describe(def)}.`; };
  const input = h("input", { type: "number", min, max, value: m[key] ?? def, oninput: (e) => { const v = e.target.value; m[key] = v === "" || Number(v) === def ? undefined : Number(v); show(); } });
  input.addEventListener("change", () => { if (input.value === "") input.value = def; });
  show();
  return h("div", {}, labelled(label, help), input, note);
}

/** The little tags on a folded question: what it is worth, and any time or guess limit of its own. */
function badges(m) {
  const p = maxPoints(m);
  const pts = m.type === "confidence" ? "worth a confidence value" : p === null ? "worth the wager" : `${p} point${p === 1 ? "" : "s"}`;
  const t = m.timeLimit === undefined || m.timeLimit === "" ? null : Number(m.timeLimit) === 0 ? "no timer" : `${m.timeLimit}-second timer`;
  const g = m.maxGuesses === undefined || m.maxGuesses === "" ? null : Number(m.maxGuesses) === 0 ? "unlimited guesses" : `${m.maxGuesses} guess${Number(m.maxGuesses) === 1 ? "" : "es"}`;
  return [m.section ? h("span", { class: "badge" }, m.section) : null, h("span", { class: "badge quiet" }, pts),
    t ? h("span", { class: "badge quiet", title: "This question's own time limit" }, t) : null,
    g ? h("span", { class: "badge quiet", title: "This question's own guess limit" }, g) : null];
}

// ---- removing, with a way back ----
let removed = null; // { kind: "question" | "round", r, i?, item } or { kind: "questions" | "move", items: [{ r, i, item }] } or { kind: "import", old, n } or { kind: "set", items: [{ …, was }], text } or { kind: "edit", was, values, text } or { kind: "copies", items, text }
let undoTimer;
function remember(entry) {
  removed = entry;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { removed = null; $("#undo")?.remove(); }, 10000); // goes quietly: a redraw would take the cursor from whatever is being typed
}
function undoRemove() {
  if (!removed) return;
  if (removed.kind === "round") state.rounds.splice(removed.r, 0, removed.item);
  else if (removed.kind === "import") { state = removed.old; saveProblems = []; }
  else if (removed.kind === "copies") for (const r of state.rounds) r.modules = r.modules.filter((m) => !removed.items.includes(m));
  else if (removed.kind === "edit") {
    for (const { m, section, maxGuesses, timeLimit, config } of removed.was) { Object.assign(m, { section, maxGuesses, timeLimit }); Object.assign(m.config, config); }
    for (const [m, values] of removed.values) m.config.poolValues = values;
  }
  else if (removed.kind === "move" || removed.kind === "set") {
    const back = new Set(removed.items.map((x) => x.item));
    for (const r of state.rounds) r.modules = r.modules.filter((m) => !back.has(m));
    if (removed.added && !removed.added.modules.length) state.rounds = state.rounds.filter((r) => r !== removed.added); // the round made for them
    for (const x of removed.items) (state.rounds.includes(x.round) ? x.round : state.rounds[Math.min(x.r, state.rounds.length - 1)]).modules.splice(x.i, 0, x.item);
    for (const [m, values] of removed.values) if (m.type === "confidence") m.config.poolValues = values; // joining another confidence set replaced them
    if (removed.kind === "set") for (const { item, was } of removed.items) // the kind of question goes back; anything typed since stays
      Object.assign(item, { type: was.type, section: was.section, config: { ...was.config, question: item.config.question, answers: item.config.answers } });
  }
  // Put them back in their old order: each lands where it was, because the ones before it are already back.
  else if (removed.kind === "questions") for (const x of removed.items) state.rounds[Math.min(x.r, state.rounds.length - 1)].modules.splice(x.i, 0, x.item);
  else state.rounds[Math.min(removed.r, state.rounds.length - 1)].modules.splice(removed.i, 0, removed.item);
  removed = null; clearTimeout(undoTimer); render();
}
const undoToast = () => removed ? h("div", { class: "undo", id: "undo", role: "status" },
  h("span", {}, removed.text ? removed.text : removed.kind === "import" ? `The imported trivia replaced your ${removed.n} question${removed.n === 1 ? "" : "s"}.` : removed.kind === "move" ? `Moved ${removed.items.length} question${removed.items.length === 1 ? "" : "s"} to "${removed.to.title}".` : removed.kind === "round" ? `Removed "${removed.item.title}".` : removed.kind === "questions" ? `Removed ${removed.items.length} questions.` : "Removed the question."),
  h("button", { class: "primary", onclick: undoRemove }, "Undo")) : null;

/** After collapsing a long question from its bottom, bring its folded card back into view. */
function scrollToCard(r, i) {
  const c = [...document.querySelectorAll(".round")][r]?.querySelectorAll(".mod")[i];
  if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: "center" });
}

function card(r, i, m) {
  const def = byType[m.type];
  // An open question is dragged by its title row only. Firefox ignores where you click in a text box inside a draggable
  // element and puts the cursor at the end, so nothing draggable may contain the boxes.
  const el = h("div", { class: "mod", draggable: m.open ? null : "true" });
  cardOf.set(el, m);
  el.addEventListener("dragstart", (e) => {
    if (e.target !== el && !e.target.classList?.contains("head")) return;
    drag = { from: "card", r, i }; e.dataTransfer.setData("text/plain", "m"); e.dataTransfer.setDragImage(el, 20, 20); e.stopPropagation();
  });
  el.addEventListener("dragover", (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add("over"); });
  el.addEventListener("dragleave", () => el.classList.remove("over"));
  el.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); drop(r, i); });
  const list = state.rounds[r].modules;
  /** Moves one place and scrolls by as much as the card moved, so the arrow stays under the mouse and pressing it again keeps moving the same question. */
  const move = (d) => (e) => {
    const j = i + d; if (j < 0 || j >= list.length) return;
    const label = e.currentTarget.getAttribute("aria-label"), was = e.currentTarget.getBoundingClientRect().top;
    [list[i], list[j]] = [list[j], list[i]]; render();
    const now = cardFor(m)?.querySelector(`.tools [aria-label="${label}"]`)?.getBoundingClientRect().top;
    if (now !== undefined) window.scrollBy(0, now - was);
  };
  const toggle = () => { m.open = !m.open; render(); };
  const picking = selected.size > 0 && !m.open; // once something is ticked, clicking a folded question ticks it too
  const press = (e) => { if (picking) pickQuestion(m, !selected.has(m), e.shiftKey); else toggle(); };
  const duplicate = () => { const copy = JSON.parse(JSON.stringify(m)); copy.open = true; copy._preview = false; list.splice(i + 1, 0, copy); render(); reveal(copy); };
  const remove = () => { list.splice(i, 1); confirming = null; selected.delete(m); remember({ kind: "question", r, i, item: m }); render(); };
  const q = String(m.config.question ?? "").trim().split("\n")[0];
  const main = def.fields.filter((f) => !f.advanced);
  const more = def.fields.filter((f) => f.advanced);
  const { n, first, head } = runInfo(m);
  const isConf = m.type === "confidence";
  const inRun = n > 1 && (isConf || !!secKey(m.section));
  if (inRun) el.classList.add("inrun");
  const bad = saveProblems.filter((p) => p.round === r && p.question === i);
  if (bad.length) el.classList.add("bad");
  if (selected.has(m)) el.classList.add("picked");
  const named = !isConf && isSetName(m.section, state.rounds); // called a confidence set, but made of ordinary questions
  const bar = first && (isConf || inRun || named)
    ? h("div", { class: "runbar" }, h("strong", {}, isConf ? `Confidence set${secKey(m.section) ? ` · ${canon(m.section)}` : ""}` : canon(m.section)),
        h("span", { class: "muted" }, `${n} question${n === 1 ? "" : "s"}${isConf ? ` · values ${(m.config.poolValues ?? []).join(", ")}` : ""}`),
        isConf ? h("span", { class: "muted" }, ((t) => t.every(Boolean) ? "Teams see the themes on a slide before the first question." : t.some(Boolean) ? `${t.filter(Boolean).length} of ${n} questions have a theme for the slide before the set.` : "No themes yet, so there is no slide before the set.")(setThemes(m))) : null,
        isConf ? runWarnings(head, n).map((w) => h("p", { class: "warnline" }, w)) : null,
        named ? h("p", { class: "warnline" }, n === 1 ? "This is an ordinary question with fixed points. To make a confidence set, tick at least two questions and press Confidence set."
          : "These are ordinary questions with fixed points, so teams cannot spend confidence values on them.") : null,
        named && n > 1 ? h("button", { onclick: () => { selected.clear(); for (const x of list.slice(i, i + n)) selected.add(x); bulk = "set"; render(); } }, "Make them a confidence set") : null)
    : null;
  const extras = {
    picker: m.type === "multiple_choice" && m.open ? correctPicker(m) : null,
    chips: TYPED.has(m.type) && m.open ? acceptChips(m) : null,
  };
  mount(el, bar,
    bad.length ? h("div", { class: "badnote", role: "alert" }, bad.map((p) => h("p", {}, p.detail))) : null,
    h("div", { class: "head", draggable: m.open ? "true" : null }, h("input", { type: "checkbox", class: "pick", checked: selected.has(m), "aria-label": `Select question ${i + 1}`,
      title: "Select this question. Hold Shift to select every question between this one and the last one you ticked.",
      onclick: (e) => pickQuestion(m, e.target.checked, e.shiftKey) }), h("strong", { class: "grow title", role: "button", tabindex: "0", "aria-expanded": picking ? null : m.open ? "true" : "false", "aria-pressed": picking ? String(selected.has(m)) : null,
      title: picking ? "Click to select this question, or press Edit to open it" : m.open ? "Click to collapse this question" : "Click to open this question",
      onclick: press, onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); press(e); } } },
      h("span", { class: "chev", "aria-hidden": "true" }, m.open ? "▾" : "▸"), ` ${i + 1}. ${def.label}`), h("div", { class: "tools" }, h("span", { class: "group" },
      h("button", { class: m.open ? "collapse-btn" : "", onclick: toggle, "aria-expanded": m.open ? "true" : "false" }, m.open ? "▴ Collapse" : "Edit"),
      h("button", { onclick: () => { m._preview = !m._preview; render(); }, "aria-expanded": m._preview ? "true" : "false", title: "See it as a phone and the TV will show it" }, m._preview ? "Hide preview" : "Preview"),
      h("button", { onclick: duplicate, title: "Make a copy just below" }, "Duplicate")), h("span", { class: "group" },
      h("button", { onclick: move(-1), "aria-label": "Move up", title: "Move up" }, "↑"), h("button", { onclick: move(1), "aria-label": "Move down", title: "Move down" }, "↓"),
      confirming === m ? null : h("button", { class: "danger", onclick: () => { confirming = m; render(); cardFor(m)?.querySelector(".confirm button:last-child")?.focus({ preventScroll: true }); }, "aria-label": "Remove this question", title: "Remove this question" }, "✕"))),
      confirming === m ? h("div", { class: "confirm", role: "alertdialog", "aria-label": "Remove this question?" },
        h("span", {}, "Remove this question?"),
        h("button", { class: "danger solid", onclick: remove }, "Yes, remove it"),
        h("button", { onclick: () => { confirming = null; render(); cardFor(m)?.querySelector(".tools .danger")?.focus({ preventScroll: true }); } }, "Keep it")) : null),
    m.open ? [
      isConf ? sectionPicker(m, "Confidence set", "Confidence questions in a row with the same section share one list of values, and each team spends each value once.") : null,
      main.map((f) => fieldRow(m, f, extras)),
      TYPED.has(m.type) || m.type === "nsome" ? tryBox(m) : null,
      h("details", { class: "more" }, h("summary", {}, "More options"),
        isConf ? null : sectionPicker(m, "Section", "Groups questions under a heading, like Hodgepodge or Three Actors and a Year. Questions in a row with the same section are numbered 1/6, 2/6 and so on."),
        more.map((f) => fieldRow(m, f, extras)),
        defaulted(m, "maxGuesses", Number(state.settings.maxGuesses), { label: "Guesses for this question", help: "0 means unlimited (up to 20). Changing an answer uses a guess.", min: 0, max: 50, describe: describeGuesses }),
        defaulted(m, "timeLimit", Number(state.settings.timeLimit), { label: "Time limit in seconds", help: "0 means no timer: the question stays open until you close it.", min: 0, max: 3600, describe: describeTime })),
      h("button", { class: "collapsebar", onclick: () => { m.open = false; render(); scrollToCard(r, i); } }, "▴ Collapse this question"),
    ] : h("div", { class: "sum", onclick: press }, h("span", {}, q || "(no question yet)"), badges(m)),
    m._preview ? previewBlock(r, i, m) : null);
  return el;
}

// ---- info cards: what a good question looks like ----
const TIPS = [
  "Write the question as one block of text, the way it will be read out. End with the ask on its own line, like \"Which Asian country is this?\"",
  "Aim for an answer most people recognise once they hear it, reached by connecting two ideas. If a tester says \"never heard of it\", change it.",
  "Give two angles in the text: a clever one for the enthusiasts, then a broader one so everyone has a foothold.",
  "Skip raw dates and numbers unless they can be worked out from what you give.",
  "Read it aloud. If you stumble, the room will. Put the question word at the start or the end.",
  "Under Answer, add other spellings or just the surname, one per line, so a right answer is never marked wrong.",
];
const EXAMPLES = [
  {
    type: "Question and answer",
    q: "Its national flag is the only one in the world that is not a four-sided rectangle. Located in the Himalayas, it is home to Mount Everest.\n\nWhich Asian country is this?",
    a: "Nepal",
    why: "A famous answer, two angles, and the last line says exactly what to type.",
  },
  {
    type: "Question and answer",
    q: "In the 1830s a doctor sold this table-top item in pill form as a cure for indigestion. A tomato-and-vinegar version later made it famous.\n\nWhat condiment is this?",
    a: "Ketchup\ncatsup",
    why: "A surprising story, a famous answer, and the other spelling is accepted.",
  },
  {
    type: "Multiple choice",
    q: "Which of these South American countries has no coastline?",
    a: "Peru, Bolivia, Chile, Ecuador. Correct: Bolivia",
    why: "Constrained options give the table something to debate.",
  },
  {
    type: "Closest number (a good tie-breaker)",
    q: "The year Hong Kong returned to China, Deep Blue beat Kasparov, and Titanic reached cinemas.\n\nWhat year was it?",
    a: "1997",
    why: "Players can work it out from the clues, so it is not just recall. The closest guess wins.",
  },
  {
    type: "Confidence set",
    q: "What is the capital of Australia?",
    a: "Canberra\nPool: 8, 6, 4, 2 across four questions",
    why: "Each player spends each value once, on the question they feel surest about.",
  },
  {
    type: "N-some (list several)",
    q: "Name three of the four Beatles.",
    a: "John Lennon\nPaul McCartney\nGeorge Harrison\nRingo Starr\nPlayers list 3 things. Each right one is worth 1 point, and getting all three earns 2 more, so a team can score 5.",
    why: "Each right item scores and getting them all earns a bonus. Accept more answers than you ask for when there are several right ones. The optional catch-all box lets a team add one more idea for you to judge by hand.",
  },
  {
    type: "Final Jeopardy",
    q: "Category: Inventors\n\nBorn in Edinburgh in 1847, he was awarded the first US patent for the telephone in 1876.\n\nWho is he?",
    a: "Alexander Graham Bell\nBell",
    why: "Players see only the category and wager first; you show the question afterwards. The wager shows how sure a team is of the subject.",
  },
  {
    type: "Final wager (non-Jeopardy)",
    q: "He is the only person to have served as both US president and Chief Justice.\n\nWho is he?",
    a: "William Howard Taft\nTaft",
    why: "Players see the question and send an answer and a wager together, up to the maximum. Right wins it, wrong loses it.",
  },
];

function helpCards() {
  return [
    h("details", { class: "card help", open: true },
      h("summary", {}, h("strong", {}, "What makes a good question")),
      h("ul", {}, TIPS.map((t) => h("li", {}, t))),
      h("p", {}, h("a", { href: "https://github.com/NikaPunt/supra-trivia/blob/main/docs/GUIDELINES.md", target: "_blank", rel: "noopener" }, "Read the full question-writing guidelines"))),
    h("details", { class: "card help", open: true },
      h("summary", {}, h("strong", {}, "Examples of each type")),
      EXAMPLES.map((e) => h("div", { class: "example" },
        h("div", { class: "eyebrow" }, e.type),
        h("p", { class: "eq" }, e.q),
        h("p", { class: "ea" }, h("strong", {}, "Answer: "), e.a),
        h("p", { class: "muted" }, e.why)))),
  ];
}

function themeCard() {
  const s = state.settings;
  const on = !!s.theme;
  return h("div", { class: "card theme-card" }, h("h2", {}, "Overall theme"),
    h("label", {}, h("input", { type: "checkbox", style: "width:auto", checked: on, onchange: (e) => { s.theme = e.target.checked ? { secret: "", hint: "", formal: "", bonus: 4 } : undefined; render(); } }), " This trivia has a secret theme that links the questions"),
    on ? h("div", {},
      labelled("The theme", "Keep it short, because you grade the guesses against it. A guess that matches it word for word is approved by itself when the theme goes public.", "Only you see this until the theme goes public."),
      h("input", { value: s.theme.secret, maxlength: 200, oninput: (e) => { s.theme.secret = e.target.value; } }),
      labelled("Hint", "Every phone shows it under \"Don't forget the secret theme!\" until the theme goes public."),
      h("input", { value: s.theme.hint ?? "", maxlength: 300, oninput: (e) => { s.theme.hint = e.target.value; } }),
      labelled("Explanation", "The phones and the TV show it once the theme goes public."),
      h("textarea", { rows: 3, maxlength: 600, oninput: (e) => { s.theme.formal = e.target.value; } }, s.theme.formal ?? ""),
      labelled("Points for finding it", "The same for every team, however early it guessed. Bonuses stay hidden from every scoreboard until the theme goes public."),
      h("input", { type: "number", min: 0.5, max: 1000, step: 0.5, value: s.theme.bonus ?? 4, oninput: (e) => { s.theme.bonus = e.target.value; } }),
      h("p", { class: "muted" }, state.rounds.length > 1
        ? `Teams guess whenever they like and you approve the guesses. It goes public when round 2 ("${state.rounds[1].title}") starts, when every team has found it, or when you reveal it.`
        : "Teams guess whenever they like and you approve the guesses. With only one round it goes public at the end of the game, unless every team finds it or you reveal it sooner.")) : null);
}

/** Section names that look like typos of each other, with a button to make them all one spelling. */
function typoCard() {
  const groups = nearDuplicates();
  if (!groups.length) return null;
  const unify = (names, to) => { for (const m of allMods()) if (names.some((n) => secKey(n) === secKey(m.section))) m.section = to; render(); };
  return h("div", { class: "card typo" }, h("strong", {}, "These section names look like the same one"),
    groups.map((g) => h("div", { class: "row" }, h("span", { class: "grow" }, g.map((n) => `“${n}”`).join(" and ")),
      g.map((n) => h("button", { onclick: () => unify(g, n) }, `Use “${n}” everywhere`)))));
}

function draftBanner() {
  if (!pendingDraft) return null;
  const d = pendingDraft;
  return h("div", { class: "card typo" }, h("strong", {}, `You have unsaved changes from ${new Date(d.at).toLocaleString()}`),
    h("p", { class: "muted" }, "They were backed up as a draft but never saved to the trivia itself."),
    h("div", { class: "row" },
      h("button", { class: "primary", onclick: () => { state = JSON.parse(d.state); pendingDraft = null; render(); cacheDraft(); } }, "Restore them"),
      h("button", { onclick: () => { pendingDraft = null; clearDraft(); render(); } }, "Discard")));
}

// ---- selecting several questions at once ----
const selected = new Set(); // question objects; not part of the trivia, so selecting never counts as a change
let anchor = null; // the question ticked last, where a Shift-click range starts
let bulk = null; // which bulk action's form is open: "move" | "points" | "set" | "guesses" | "time" | "section" | "remove"
let confirming = null; // the question whose ✕ was pressed and is waiting for "Yes, remove it"

/** Ticks or unticks a question; with Shift, every question from the last one ticked to this one, across rounds too. */
function pickQuestion(m, on, range) {
  const all = allMods();
  const from = range ? all.indexOf(anchor) : -1, to = all.indexOf(m);
  for (const x of from < 0 ? [m] : all.slice(Math.min(from, to), Math.max(from, to) + 1)) { if (on) selected.add(x); else selected.delete(x); }
  anchor = m;
  if (!selected.size) bulk = null;
  render();
  document.querySelectorAll(".mod input.pick")[to]?.focus({ preventScroll: true }); // the redraw replaced the box, so keyboard users keep their place
}

/** The tick box beside a round's title, for all its questions at once. Half-ticked when only some are selected. */
function roundPick(round) {
  const n = round.modules.filter((m) => selected.has(m)).length;
  if (!round.modules.length) return null;
  const box = h("input", { type: "checkbox", checked: n === round.modules.length, onchange: (e) => {
    for (const m of round.modules) { if (e.target.checked) selected.add(m); else selected.delete(m); }
    if (!selected.size) bulk = null;
    render();
  } });
  box.indeterminate = n > 0 && n < round.modules.length;
  return h("label", { class: "check roundpick" }, box, " Select all in this round");
}

/** The selected questions with where each one is now, for putting them back. */
function pickedPlaces() {
  const items = [];
  state.rounds.forEach((r, ri) => r.modules.forEach((m, i) => { if (selected.has(m)) items.push({ r: ri, round: r, i, item: m }); }));
  return items;
}
const allValues = () => allMods().filter((m) => m.type === "confidence").map((m) => [m, [...(m.config.poolValues ?? [])]]);

/** Notes the settings of these questions, so the change about to be made to all of them can be undone. */
function rememberEdit(picked) {
  const was = picked.map((m) => ({ m, section: m.section, maxGuesses: m.maxGuesses, timeLimit: m.timeLimit, config: Object.fromEntries(["points", "bonus"].filter((k) => k in m.config).map((k) => [k, m.config[k]])) }));
  remember({ kind: "edit", was, values: allValues(), text: `Changed ${picked.length} question${picked.length === 1 ? "" : "s"}.` });
}

/** Copies the selected questions, in order, to just after the last of them, and selects the copies so they can be moved or changed next. */
function duplicateSelected() {
  const places = pickedPlaces(), last = places.at(-1);
  const copies = places.map((x) => { const c = JSON.parse(JSON.stringify(x.item)); c.open = false; c._preview = false; return c; });
  last.round.modules.splice(last.i + 1, 0, ...copies);
  selected.clear(); for (const c of copies) selected.add(c);
  anchor = copies.at(-1); bulk = null;
  remember({ kind: "copies", items: copies, text: `Made ${copies.length === 1 ? "a copy" : `copies of ${copies.length} questions`}.` });
  render();
  const first = cardFor(copies[0]);
  if (first.getBoundingClientRect().bottom > innerHeight - 200) first.scrollIntoView({ block: "center" });
  const s = $("#bulkmsg"); if (s) s.textContent = `The ${copies.length === 1 ? "copy is" : "copies are"} selected now, just after the originals.`;
}

/** Turns the selected questions into one confidence set, side by side where the first of them is. */
function makeSet(values) {
  const items = pickedPlaces().map((x) => ({ ...x, was: { type: x.item.type, section: x.item.section, config: x.item.config } }));
  const before = allValues(), n = items.length, { round, i, item: head } = items[0];
  for (const r of state.rounds) r.modules = r.modules.filter((m) => !selected.has(m));
  round.modules.splice(i, 0, ...items.map((x) => x.item));
  // A set beside another with the same name would run into it, so this one gets a number.
  const beside = [round.modules[i - 1], round.modules[i + n]].filter((m) => m?.type === "confidence").map((m) => secKey(m.section));
  const base = head.type === "confidence" || isSetName(head.section, state.rounds) ? canon(head.section) || "Confidence Set" : "Confidence Set";
  let name = base;
  for (let k = 2; beside.includes(secKey(name)); k++) name = `${base} ${k}`;
  for (const { item: m } of items) {
    if (m.type !== "confidence") m._points = m.config.points;
    const { question, answers, funFact, theme = m._theme } = m.config;
    Object.assign(m, { type: "confidence", section: name, config: { question, answers, ...(funFact ? { funFact } : {}), ...(theme ? { theme } : {}), poolValues: [...values] } });
  }
  finishSet(items, before, `Made a confidence set of ${n} questions.`);
}

/** Turns selected confidence questions back into ordinary ones, worth what they were before, or their place in the values. */
function unmakeSet() {
  const items = pickedPlaces().filter((x) => x.item.type === "confidence").map((x) => ({ ...x, was: { type: x.item.type, section: x.item.section, config: x.item.config } }));
  const before = allValues();
  items.forEach(({ item: m }, k) => {
    const { question, answers, funFact, theme, poolValues } = m.config;
    m._theme = theme; // kept in case it goes back into a set
    Object.assign(m, { type: "text_qa", section: undefined, config: { question, answers, ...(funFact ? { funFact } : {}), points: m._points ?? (Number(poolValues?.[k]) || 1) } });
  });
  finishSet(items, before, `${items.length === 1 ? "That is now an ordinary question" : `Those ${items.length} are now ordinary questions`} with fixed points.`);
}
function finishSet(items, values, text) {
  selected.clear(); anchor = null; bulk = null; confirming = null;
  remember({ kind: "set", items, values, text });
  render();
}

/** Moves the selected questions, in their order, to a round: to its end, or in front of the question at `at`. `added` says the round was just made for them. */
function moveSelected(round, at, added = false) {
  const items = pickedPlaces();
  if (!items.length) return;
  const values = allValues();
  const before = at === undefined ? undefined : round.modules.slice(at).find((m) => !selected.has(m));
  for (const r of state.rounds) r.modules = r.modules.filter((m) => !selected.has(m));
  round.modules.splice(before ? round.modules.indexOf(before) : round.modules.length, 0, ...items.map((x) => x.item));
  selected.clear(); anchor = null; bulk = null; confirming = null;
  remember({ kind: "move", items, values, to: round, added: added ? round : null });
  render();
}

function bulkBar() {
  const n = selected.size;
  const all = allMods();
  const picked = all.filter((m) => selected.has(m)); // in trivia order
  const msg = h("p", { class: "muted", role: "status" });
  const done = (text) => { bulk = null; render(); const s = $("#bulkmsg"); if (s) s.textContent = text; };
  const action = (key, label, cls = "") => h("button", { class: `${cls}${bulk === key ? " collapse-btn" : ""}`, disabled: !n, "aria-expanded": String(bulk === key), onclick: () => { bulk = bulk === key ? null : key; render(); } }, label);

  /** A number box for guesses or time, where an empty box means "use the trivia's default". */
  function numberForm(key, { label, help, min, max, def, describe }) {
    const box = h("input", { type: "number", min, max, step: 1, placeholder: `Empty: use the default, ${describe(def)}`, "aria-label": label });
    const apply = () => {
      const raw = box.value.trim();
      const v = raw === "" ? undefined : Number(raw);
      if (v !== undefined && !(Number.isInteger(v) && v >= min && v <= max)) { msg.textContent = `Please type a whole number from ${min} to ${max}, or leave the box empty to use the default.`; return; }
      rememberEdit(picked);
      for (const m of picked) m[key] = v === Number(def) ? undefined : v;
      done(v === undefined ? `The ${n} selected question${n === 1 ? " now uses" : "s now use"} the trivia's default: ${describe(def)}.` : `The ${n} selected question${n === 1 ? " now has" : "s now have"} ${describe(v)}.`);
    };
    box.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); });
    return h("div", { class: "bulkform" }, h("label", {}, label), h("p", { class: "muted" }, help), h("div", { class: "row" }, h("span", { class: "grow" }, box), h("button", { class: "primary", onclick: apply }, "Apply")), msg);
  }

  function sectionForm() {
    const names = sectionNames();
    const conf = picked.filter((m) => m.type === "confidence").length;
    const text = h("input", { type: "text", maxlength: 60, placeholder: "Name of the new section", "aria-label": "New section name", hidden: true });
    const select = h("select", { "aria-label": "Section", onchange: () => { text.hidden = select.value !== "__new"; if (!text.hidden) text.focus(); } },
      h("option", { value: "" }, "No section"), names.map((x) => h("option", { value: x }, x)), h("option", { value: "__new" }, "New section…"));
    const apply = () => {
      let name = select.value === "__new" ? canon(text.value) : select.value;
      if (select.value === "__new" && !name) { msg.textContent = "Please type a name for the new section."; return; }
      name = names.find((x) => secKey(x) === secKey(name)) ?? name; // the first spelling wins, as everywhere else
      if (isSetName(name, state.rounds) && picked.some((m) => m.type !== "confidence")) { bulk = "set"; render(); return; } // a name alone would not make a set
      rememberEdit(picked);
      for (const m of picked) m.section = name || undefined;
      done(name ? `The ${n} selected question${n === 1 ? " is" : "s are"} now in the section "${name}".` : `The ${n} selected question${n === 1 ? " is" : "s are"} no longer in a section.`);
    };
    return h("div", { class: "bulkform" }, h("label", {}, "Section"),
      h("p", { class: "muted" }, "Questions in a row with the same section are grouped and numbered together." + (conf ? ` ${conf} of the selected questions ${conf === 1 ? "is a confidence question, and moving it changes which confidence set it belongs to" : "are confidence questions, and moving them changes which confidence sets they belong to"}.` : "")),
      h("div", { class: "row" }, h("span", { class: "grow" }, select), h("button", { class: "primary", onclick: apply }, "Apply")), text, msg);
  }

  function moveForm() {
    const conf = picked.some((m) => m.type === "confidence");
    const toNew = () => { const round = newRound(); state.rounds.push(round); moveSelected(round, undefined, true); };
    return h("div", { class: "bulkform" }, h("p", {}, `Where should the ${n} selected question${n === 1 ? "" : "s"} go? ${n === 1 ? "It lands" : "They land"} at the end of the round, in the same order.`),
      conf ? h("p", { class: "muted" }, "Moving a confidence question can change which confidence set it belongs to, and so which values it offers.") : null,
      h("div", { class: "row" },
        state.rounds.map((r) => { const here = picked.every((m) => r.modules.includes(m));
          return h("button", { disabled: here, title: here ? "The selected questions are already in this round" : null, onclick: () => moveSelected(r) }, r.title || "Untitled round"); }),
        h("button", { class: "primary", onclick: toNew }, "+ New round")));
  }

  function pointsForm() {
    const able = picked.filter((m) => byType[m.type].fields.some((f) => f.key === "points"));
    const skipped = n - able.length;
    if (!able.length) return h("div", { class: "bulkform" }, h("p", { class: "warnline" }, "None of the selected questions has its own points: confidence questions use their values, and wagers use what the team bets."));
    const how = h("select", { "aria-label": "How to change the points" }, h("option", { value: "set" }, "Set to"), h("option", { value: "times" }, "Multiply by"));
    const now = [...new Set(able.map((m) => Number(m.config.points)))];
    const box = h("input", { type: "number", min: 0, step: 0.5, value: now.length === 1 ? now[0] : "", placeholder: `Now ${Math.min(...now)} to ${Math.max(...now)}`, "aria-label": "Points" });
    how.addEventListener("change", () => { box.value = ""; box.placeholder = how.value === "times" ? "For example 100" : ""; box.focus(); });
    const apply = () => {
      const v = Number(box.value), times = how.value === "times";
      if (box.value.trim() === "" || !(v >= 0) || (times && v === 0)) { msg.textContent = times ? "Please type a number above 0." : "Please type a number from 0 to 1000."; return; }
      const next = (old) => (times ? Math.round(Number(old) * v * 2) / 2 : v);
      const all = able.flatMap((m) => [next(m.config.points), ...(times && "bonus" in m.config ? [next(m.config.bonus)] : [])]);
      if (all.some((x) => !(x <= 1000 && Number.isInteger(x * 2)))) { msg.textContent = times ? `That would make a question worth ${Math.max(...all)}, and 1000 is the most it can be.` : "Points go from 0 to 1000, in halves at most."; return; }
      rememberEdit(able);
      for (const m of able) { m.config.points = next(m.config.points); if (times && "bonus" in m.config) m.config.bonus = next(m.config.bonus); }
      done(times ? `Multiplied the points of ${able.length} question${able.length === 1 ? "" : "s"} by ${v}.` : `${able.length} question${able.length === 1 ? " is" : "s are"} now worth ${v} point${v === 1 ? "" : "s"}${able.length === 1 ? "" : " each"}.`);
    };
    box.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); });
    return h("div", { class: "bulkform" }, h("label", {}, "Points"),
      h("div", { class: "row" }, how, h("span", { class: "grow" }, box), h("button", { class: "primary", onclick: apply }, "Apply")), msg,
      able.some((m) => m.type === "nsome") ? h("p", { class: "muted" }, "On an N-some, this is what each right item earns.") : null,
      skipped ? h("p", { class: "muted" }, `${skipped} of the selected questions ${skipped === 1 ? "has no points of its own, so it stays as it is" : "have no points of their own, so they stay as they are"}.`) : null);
  }

  function setForm() {
    const conf = picked.filter((m) => m.type === "confidence");
    const others = picked.filter((m) => m.type !== "confidence" && m.type !== "text_qa");
    const undoSet = conf.length ? h("button", { onclick: unmakeSet }, conf.length === n ? "Turn back into ordinary questions" : `Turn the ${conf.length} confidence question${conf.length === 1 ? "" : "s"} back into ordinary ones`) : null;
    const intro = h("p", {}, "Teams spend each value once, on the question they feel surest about. The values replace these questions' own points.");
    const no = others.length ? `Only Question and answer questions can go in a confidence set. ${others.length === 1 ? "One of the selected questions is" : `${others.length} of the selected questions are`} another kind (${[...new Set(others.map((m) => byType[m.type].label))].join(", ")}), so untick ${others.length === 1 ? "it" : "them"} first.`
      : n < 2 ? "A confidence set needs at least two questions, so tick another one." : n > 10 ? "A confidence set can have 10 questions at most, so untick some." : null;
    if (no) return h("div", { class: "bulkform" }, intro, h("p", { class: "warnline" }, no), undoSet ? h("div", { class: "row" }, undoSet) : null);
    const have = conf[0]?.config.poolValues ?? [];
    const worth = picked.reduce((a, m) => a + (m.type === "confidence" ? 0 : Number(m.config.points) || 0), 0) / Math.max(1, n - conf.length) * n;
    const box = h("input", { type: "text", value: (have.length >= n ? have : suggestValues(n, worth || have.reduce((a, b) => a + Number(b), 0))).join(", "), "aria-label": "Confidence values" });
    const apply = () => {
      const values = box.value.split(/[\s,;]+/).filter(Boolean).map(Number);
      const bad = values.some((v) => !(v > 0 && v <= 1000 && Number.isInteger(v * 2)));
      if (bad) { msg.textContent = "Each value must be a number from 0.5 to 1000, in halves at most. Put commas between them."; return; }
      if (values.length < n || values.length > 10) { msg.textContent = values.length < n ? `${n} questions need at least ${n} values, and there ${values.length === 1 ? "is" : "are"} only ${values.length}.` : "A confidence set can have 10 values at most."; return; }
      makeSet(values);
    };
    box.addEventListener("keydown", (e) => { if (e.key === "Enter") apply(); });
    const where = picked.map((m) => state.rounds.findIndex((r) => r.modules.includes(m)));
    const at = state.rounds[where[0]].modules.indexOf(picked[0]);
    const apart = where.some((r) => r !== where[0]) || picked.some((m, k) => state.rounds[where[0]].modules[at + k] !== m);
    return h("div", { class: "bulkform" }, intro, h("label", {}, "Values, one for each question"),
      h("div", { class: "row" }, h("span", { class: "grow" }, box), h("button", { class: "primary", onclick: apply }, conf.length === n ? "Update the set" : "Make the set")), msg,
      apart ? h("p", { class: "muted" }, "The questions of a set must be next to each other, so they will be gathered where the first one is.") : null,
      undoSet ? h("div", { class: "row" }, undoSet) : null);
  }

  function removeForm() {
    const go = () => {
      const items = [];
      state.rounds.forEach((r, ri) => r.modules.forEach((m, i) => { if (selected.has(m)) items.push({ r: ri, i, item: m }); }));
      for (const x of [...items].reverse()) state.rounds[x.r].modules.splice(x.i, 1);
      selected.clear();
      remember({ kind: "questions", items });
      done("");
    };
    return h("div", { class: "bulkform" }, h("p", {}, `Remove the ${n} selected question${n === 1 ? "" : "s"}? You can undo it for a few seconds afterwards.`),
      h("div", { class: "row" }, h("button", { class: "danger solid", onclick: go }, `Yes, remove ${n === 1 ? "it" : `all ${n}`}`), h("button", { onclick: () => { bulk = null; render(); } }, n === 1 ? "Keep it" : "Keep them")));
  }

  return h("div", { class: "bulkbar", role: "region", "aria-label": "Change the selected questions" },
    h("div", { class: "row" },
      h("strong", { class: "grow" }, `${n} question${n === 1 ? "" : "s"} selected.`),
      h("button", { class: "linklike plain", onclick: () => { for (const m of all) selected.add(m); render(); } }, "Select all"),
      h("button", { class: "linklike plain", onclick: () => { selected.clear(); bulk = null; render(); } }, "Clear")),
    h("div", { class: "row" },
      action("move", "Move to round"), h("button", { onclick: duplicateSelected }, "Duplicate"), action("points", "Points"), action("guesses", "Guesses"), action("time", "Time limit"), action("section", "Section"), action("set", "Confidence set"), action("remove", "Remove", "danger")),
    n && bulk === "move" ? moveForm() : null,
    n && bulk === "points" ? pointsForm() : null,
    n && bulk === "guesses" ? numberForm("maxGuesses", { label: "Guesses per question", help: "How many guesses each team gets on these questions. 0 means unlimited, up to 20.", min: 0, max: 50, def: Number(state.settings.maxGuesses), describe: describeGuesses }) : null,
    n && bulk === "time" ? numberForm("timeLimit", { label: "Time limit in seconds", help: "How long these questions stay open. 0 means there is no timer.", min: 0, max: 3600, def: Number(state.settings.timeLimit), describe: describeTime }) : null,
    n && bulk === "section" ? sectionForm() : null,
    n && bulk === "set" ? setForm() : null,
    n && bulk === "remove" ? removeForm() : null,
    h("p", { class: "muted", id: "bulkmsg", role: "status" }));
}

// ---- the page: a save bar that stays in view, then tabs ----
let tab = (() => { try { return sessionStorage.getItem("builder-tab") || "questions"; } catch { return "questions"; } })();
let addingTo = null; // the round whose "+ Add question" list is open
const go = (key) => { tab = key; try { sessionStorage.setItem("builder-tab", key); } catch { /* fine */ } render(); window.scrollTo({ top: 0 }); };

async function practice(e) {
  if (dirty()) {
    if (!confirm("A practice run uses the saved trivia. Save your changes first?")) return;
    await save();
    if (dirty() || saveProblems.length) return; // the save was refused; the page says why
  }
  e.target.disabled = true;
  try { const s = await api(`/api/trivias/${id}/sessions`, { method: "POST", body: { practice: true } }); location.href = `/session.html?id=${s.id}`; }
  catch (err) { e.target.disabled = false; $("#err").textContent = `Could not start a practice run: ${err.message}`; }
}

function saveBar() {
  return [h("input", { class: "titlebox", value: state.title, maxlength: 120, "aria-label": "Trivia title", oninput: (e) => { state.title = e.target.value; } }),
    h("div", { class: "savebar" },
    h("div", { class: "row" },
      h("span", { id: "dirty", class: "dirty grow" }),
      h("button", { class: "primary", onclick: save }, "Save"),
      id ? h("button", { onclick: practice, title: "Rehearse with two bot teams before the real night" }, "Practice run") : null,
      h("a", { class: "btn", href: "/host.html" }, "Back")),
    h("div", { class: "err", id: "err", role: "alert" }, problemList()),
    id ? h("p", { class: "muted", id: "draftnote" }) : null)];
}

function tabs(report) {
  const n = report.warnings.length;
  const defs = [["questions", "Questions"], ["settings", "Settings & theme"], ["tips", "Tips & examples"], ["ready", n ? `Ready to host? (${n} to check)` : "Ready to host?"]];
  return h("div", { class: "tabs builder-tabs", role: "tablist", "aria-label": "Builder" }, defs.map(([key, label]) =>
    h("button", { role: "tab", "aria-selected": String(tab === key), class: tab === key ? "on" : "", onclick: () => go(key) }, label)));
}

function addRow(ri) {
  const list = state.rounds[ri].modules;
  if (addingTo !== ri) return h("button", { class: "addq", onclick: () => { addingTo = ri; render(); } }, "+ Add question");
  return h("div", { class: "addrow" }, h("span", { class: "muted" }, "Choose the kind of question to add:"),
    mods.map((t) => h("button", { title: t.description, onclick: () => { const q = blank(t.type, list.at(-1)); list.push(q); addingTo = null; render(); reveal(q); } }, t.label)),
    h("button", { class: "linklike plain", onclick: () => { addingTo = null; render(); } }, "Cancel"));
}

/** An empty round, named with the first number no other round is using. */
function newRound() {
  let n = state.rounds.length + 1;
  while (state.rounds.some((r) => secKey(r.title) === `round ${n}`)) n++;
  return { title: `Round ${n}`, modules: [] };
}

function questionsTab(total) {
  const all = allMods();
  return [
    h("div", { class: "row" },
      h("span", { class: "muted" }, `${total} question${total === 1 ? "" : "s"}`),
      blankCount() ? h("span", { class: "warnline" }, `${blankCount()} empty question${blankCount() === 1 ? "" : "s"}: fill ${blankCount() === 1 ? "it" : "them"} in or remove ${blankCount() === 1 ? "it" : "them"} before saving`) : null,
      h("span", { class: "grow" }),
      total ? h("button", { onclick: () => { const open = !all.every((m) => m.open); for (const m of all) m.open = open; render(); } }, all.every((m) => m.open) ? "Collapse all" : "Expand all") : null,
      h("button", { onclick: exportJson }, "Export JSON"), h("button", { onclick: () => $("#file").click() }, "Import JSON"),
      !id && !total ? h("button", { onclick: loadSample }, "Load sample trivia") : null,
      h("input", { id: "file", type: "file", accept: "application/json,.json", style: "display:none", onchange: importFile })),
    total === 0 ? h("div", { class: "card note" }, h("strong", {}, "New here? "), "Add a question with + Add question below, or load the sample trivia to see a whole night put together. ",
      h("button", { class: "linklike plain", onclick: () => go("tips") }, "Tips and an example of every question type"), " are in their own tab.") : null,
    total > 1 && !selected.size ? h("p", { class: "muted" }, "Tick questions to move or change several at once. Hold Shift to tick everything in between.") : null,
    typoCard(),
    h("div", { class: "builder" },
      h("aside", { class: "palette card" }, h("h2", {}, "Question types"), h("p", { class: "muted" }, "Drag onto a round, or click to add to the last round."),
        h("div", { class: "palette-list" }, mods.map((m) => { const c = h("div", { class: "chip", draggable: "true", title: m.description, onclick: () => { const l = state.rounds.at(-1).modules, q = blank(m.type, l.at(-1)); l.push(q); render(); reveal(q); } }, m.label, h("small", {}, m.description));
          c.addEventListener("dragstart", (e) => { drag = { from: "palette", type: m.type }; e.dataTransfer.setData("text/plain", "p"); }); return c; }))),
      h("section", {}, state.rounds.map((r, ri) => {
        const zone = h("div", { class: "dropzone" });
        zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("over"); });
        zone.addEventListener("dragleave", () => zone.classList.remove("over"));
        zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("over"); drop(ri); });
        mount(zone, r.modules.map((m, i) => card(ri, i, m)), r.modules.length ? null : h("p", { class: "muted" }, "Drop question types here, or use + Add question"));
        const sum = roundSummary(r, state.settings);
        return h("div", { class: "round" },
          h("div", { class: "row" }, h("input", { class: "grow", value: r.title, maxlength: 100, "aria-label": "Round title", oninput: (e) => { r.title = e.target.value; } }),
            state.rounds.length > 1 ? h("button", { class: "danger", onclick: () => {
              if (r.modules.length && !confirm(`Remove "${r.title}" and its ${r.modules.length} question${r.modules.length === 1 ? "" : "s"}? You can undo it for a few seconds afterwards.`)) return;
              state.rounds.splice(ri, 1); remember({ kind: "round", r: ri, item: r }); render(); } }, "Remove round") : null),
          sum.count ? h("p", { class: "muted roundsum" }, `This round has ${sum.count} question${sum.count === 1 ? "" : "s"}, worth up to ${sum.points} point${sum.points === 1 ? "" : "s"}${sum.open ? " plus wagers" : ""}, and takes about ${formatMinutes(sum.minutes)}.`) : null,
          roundPick(r), zone, addRow(ri));
      }), h("button", { onclick: () => {
        state.rounds.push(newRound()); render();
        const round = [...document.querySelectorAll(".round")].at(-1);
        if (round.getBoundingClientRect().bottom > innerHeight) round.scrollIntoView({ block: "center" });
        round.querySelector("input").select(); // ready to be named
      } }, "+ Add round"))),
  ];
}

function settingsTab() {
  return [
    h("div", { class: "card" },
      labelled("Guesses each team gets per question", "3 means the first answer plus two changes: changing an answer uses a guess, and all the phones of a team share them. 0 means unlimited (up to 20). A question can have its own under More options.", null, "mg"),
      h("input", { id: "mg", type: "number", min: 0, max: 50, value: state.settings.maxGuesses, oninput: (e) => { state.settings.maxGuesses = e.target.value; }, onchange: (e) => { if (e.target.value === "") state.settings.maxGuesses = 3; renderSoon(); } }),
      h("p", { class: "muted" }, "Players never see whether a guess was right until you reveal. You can always award points by hand, including half marks."),
      labelled("Time per question in seconds", "Answers close by themselves when time runs out, so 180 gives teams 3 minutes. 0 means there is no timer. You can close sooner, add 30 seconds or pause while a question is open, and give one question its own time under More options.", null, "tl"),
      h("input", { id: "tl", type: "number", min: 0, max: 3600, step: 5, value: state.settings.timeLimit, oninput: (e) => { state.settings.timeLimit = e.target.value; }, onchange: (e) => { if (e.target.value === "") state.settings.timeLimit = 180; renderSoon(); } }),
      h("p", { class: "muted" }, `${describeTime(Number(state.settings.timeLimit))} per question.`)),
    themeCard(),
  ];
}

function readyTab(report) {
  const toQuestion = (at) => () => { tab = "questions"; try { sessionStorage.setItem("builder-tab", tab); } catch {} showQuestion(at.r, at.i); };
  return [
    dirty() ? h("div", { class: "card warn" }, h("strong", {}, "You have unsaved changes. "), "Hosting and practice runs use the saved trivia, so save first.") : null,
    h("div", { class: "card" }, h("h2", {}, "The night at a glance"), h("ul", {}, report.facts.map((t) => h("li", {}, t)))),
    h("div", { class: "card" }, h("h2", {}, report.warnings.length ? `Check these (${report.warnings.length})` : "Nothing to check"),
      report.warnings.length ? h("ul", { class: "checks" }, report.warnings.map((w) => h("li", {}, w.at ? h("button", { class: "linklike", onclick: toQuestion(w.at) }, w.text) : w.text)))
        : h("p", { class: "muted" }, "No empty questions, missing answers or likely \"no match\" spellings found.")),
    h("div", { class: "card" }, h("h2", {}, "How scoring will behave"), h("ul", {}, report.rules.map((t) => h("li", {}, t)))),
    h("div", { class: "card" }, h("h2", {}, "Rehearse it"),
      h("p", {}, "A practice run opens the host console with two bot teams, one always right and one always wrong. They answer when you press Close answers, so you can try marking, revealing, Go back and the round-end scoreboard. Open the projector view on a second screen, and join from your phone with the room code to see what players see. End the session when you are done."),
      id ? h("button", { class: "primary", onclick: practice }, "Start a practice run") : h("p", { class: "muted" }, "Save the trivia first to start a practice run.")),
  ];
}

// ---- redrawing without getting in the way ----
// render() rebuilds the whole page, so what the host was doing is noted first and put back after: the box or button in use, the
// place in the text, boxes that were resized, sections and hints that were open, and how far the question types were scrolled.
const cardOf = new WeakMap(); // a card on the page -> its question, which stays the same when cards are redrawn or moved
const cardFor = (m) => [...document.querySelectorAll(".mod")].find((c) => cardOf.get(c) === m);
const BLOCKS = [".mod", ".bulkbar", ".savebar", ".tabs", ".palette", ".round", ".card"];
const blockOf = (el) => el.parentElement?.closest(BLOCKS.join()) ?? null;
/** Everything of one kind that belongs to a block itself, not to a block inside it. */
const within = (block, sel) => [...(block ?? $("#app")).querySelectorAll(sel)].filter((x) => blockOf(x) === block);
/** Where something is on the page, in terms that survive a redraw: which question or part of the page, and which one in it. */
function placeOf(el, sel = el.tagName) {
  const block = blockOf(el), m = block && cardOf.get(block), kind = block && BLOCKS.find((s) => block.matches(s));
  return { m, kind, nth: kind && !m ? [...$("#app").querySelectorAll(kind)].indexOf(block) : 0, sel, i: within(block, sel).indexOf(el) };
}
function atPlace(p) {
  const block = p.m ? cardFor(p.m) : p.kind ? $("#app").querySelectorAll(p.kind)[p.nth] : null;
  return (p.m || p.kind) && !block ? undefined : within(block, p.sel)[p.i];
}
let drawnTab = null;
function noteView() {
  const app = $("#app"), el = document.activeElement;
  const view = { tab: drawnTab, list: $(".palette-list")?.scrollTop ?? 0 };
  if (el && el !== app && app.contains(el)) { view.focus = placeOf(el); if (/^(text|textarea)$/.test(el.type)) view.caret = [el.selectionStart, el.selectionEnd]; }
  view.details = [...app.querySelectorAll("details")].map((d) => ({ at: placeOf(d), open: d.open }));
  view.hints = [...app.querySelectorAll('.info[aria-expanded="true"]')].map((x) => placeOf(x, ".info"));
  view.sizes = [...app.querySelectorAll("textarea")].filter((t) => t.style.height).map((t) => ({ at: placeOf(t), height: t.style.height }));
  return view;
}
function restoreView(view) {
  if (view.tab === tab) {
    for (const d of view.details) { const x = atPlace(d.at); if (x) x.open = d.open; }
    for (const at of view.hints) { const x = atPlace(at); if (x?.getAttribute("aria-expanded") === "false") x.click(); }
    for (const t of view.sizes) { const x = atPlace(t.at); if (x) x.style.height = t.height; }
    const list = $(".palette-list"); if (list) list.scrollTop = view.list;
  }
  const el = view.focus && atPlace(view.focus);
  if (el) { el.focus({ preventScroll: true }); if (view.caret && /^(text|textarea)$/.test(el.type)) el.setSelectionRange(...view.caret); }
}

// Leaving a box can need a redraw, and that happens while the mouse button is still down on the next thing. Redrawing right then
// would replace that thing before it is released, and the click would be lost, so the redraw waits until the click is over.
let pressing = false, redrawDue = false;
function redrawIfDue() { if (redrawDue && !pressing && !drag) render(); }
function renderSoon() { redrawDue = true; if (!pressing) setTimeout(redrawIfDue); }
addEventListener("pointerdown", () => { pressing = true; }, true);
for (const over of ["pointerup", "pointercancel", "keydown", "blur"]) addEventListener(over, (e) => { if (over === "blur" && e.target !== window) return; pressing = false; if (redrawDue) setTimeout(redrawIfDue); }, true);
addEventListener("dragend", () => { drag = null; redrawIfDue(); });

/** Brings a question that was just added into view, with the cursor in its first box. */
function reveal(m) {
  const c = cardFor(m); if (!c) return;
  const box = c.querySelector("textarea, input[type=text]");
  if (c.getBoundingClientRect().top < $(".savebar").getBoundingClientRect().bottom || (box ?? c).getBoundingClientRect().bottom > innerHeight) c.scrollIntoView({ block: "start" });
  box?.focus({ preventScroll: true });
}

function render() {
  redrawDue = false;
  const view = noteView();
  for (const m of selected) if (!allMods().includes(m)) selected.delete(m); // removed or undone elsewhere
  syncRuns();
  cacheDraft();
  const total = state.rounds.reduce((a, r) => a + r.modules.length, 0);
  const report = readiness(toEditorState());
  mount($("#app"),
    draftBanner(),
    saveBar(),
    tabs(report),
    tab === "settings" ? settingsTab() : tab === "tips" ? helpCards() : tab === "ready" ? readyTab(report) : questionsTab(total),
    tab === "questions" && selected.size > 0 ? bulkBar() : null,
    undoToast());
  restoreView(view);
  drawnTab = tab;
  document.body.classList.toggle("selecting", tab === "questions" && selected.size > 0);
  dirtyMark();
  note();
  requestAnimationFrame(fitPreviews);
}

addEventListener("resize", () => requestAnimationFrame(fitPreviews));

/** Shrinks each TV preview's text until it fits, as the real projector page does, and says so. */
function fitPreviews() {
  for (const tv of document.querySelectorAll(".preview .tv")) {
    // The TV is laid out at 1280 by 720, like a real screen, then scaled down as a whole to fit this page.
    tv.style.setProperty("--k", String(tv.parentElement.clientWidth / 1280));
    let size = 1;
    tv.style.setProperty("--s", "1");
    while (tv.scrollHeight > tv.clientHeight + 1 && size > 0.35) { size -= 0.05; tv.style.setProperty("--s", String(size)); }
    const say = tv.closest("figure").querySelector(".fitnote");
    if (say) say.textContent = size < 0.999 ? `The TV will shrink this question's text to ${Math.round(size * 100)}% of its usual size so that it fits.${size < 0.6 ? " That may be hard to read from the back of the room." : ""}` : "";
  }
}

/** The trivia as the checks read it: the editor's state with the theme only when it is filled in. */
const toEditorState = () => ({ title: state.title, settings: state.settings, rounds: state.rounds });

async function save() {
  if (saveProblems.length || redrawDue) { saveProblems = []; render(); } // the page is rebuilt, so look the message box up after this
  const err = $("#err");
  clearTimeout(draftTimer); clearTimeout(serverTimer);
  await inflight; // a draft upload still on its way must not land after the save
  try {
    if (id) {
      // Say which saved version this page started from, so work saved elsewhere since is never overwritten unseen.
      let r;
      try { r = await api(`/api/trivias/${id}`, { method: "PUT", body: { ...toApi(), ...(savedAt ? { base: savedAt } : {}) } }); }
      catch (e) {
        if (e.status !== 409 || !e.conflict) throw e;
        if (!confirm("This trivia was saved somewhere else since you opened it here (another tab or device, or an admin).\n\nOK: save this page's version over it.\nCancel: keep the other version; nothing here is lost, and you can export it or reload to see theirs.")) {
          err.style.color = ""; err.textContent = "This was not saved, because the trivia was changed somewhere else. Your work here is still on this page.";
          return;
        }
        r = await api(`/api/trivias/${id}`, { method: "PUT", body: toApi() });
      }
      if (r.updated_at) savedAt = r.updated_at;
    }
    else { const r = await api("/api/trivias", { method: "POST", body: toApi() }); baseline = snap(); clearLocal(); location.href = `/builder.html?id=${r.id}`; return; }
    baseline = snap(); clearLocal(); serverDraft = false; localFailed = false; serverFailed = ""; lastBackup = ""; note(); dirtyMark();
    err.style.color = "var(--ok)"; err.textContent = "Saved.";
  } catch (e) {
    err.style.color = "";
    if (e.problems?.length) { showProblems(e.problems); return; }
    err.textContent = `Could not save: ${e.message}`;
  }
}

// ---- what went wrong with a save, in words, with a way to get to each question ----
const blankCount = () => state.rounds.reduce((a, r) => a + r.modules.filter(isBlank).length, 0);
function problemList() {
  if (!saveProblems.length) return null;
  return h("div", { class: "problems" },
    h("p", {}, h("strong", {}, `Not saved. ${saveProblems.length === 1 ? "One thing needs" : `${saveProblems.length} things need`} fixing first:`)),
    h("ul", {}, saveProblems.map((p) => h("li", {}, p.question !== null
      ? h("button", { class: "linklike", onclick: () => showQuestion(p.round, p.question) }, p.message)
      : p.message))));
}
function showProblems(problems) {
  saveProblems = problems;
  for (const p of problems.slice(0, 10)) { const m = state.rounds[p.round]?.modules[p.question]; if (m) m.open = true; }
  if (problems.some((p) => p.question !== null)) tab = "questions";
  render();
}
function showQuestion(r, i) {
  const m = state.rounds[r]?.modules[i]; if (!m) return;
  if (!m.open || tab !== "questions") { m.open = true; tab = "questions"; render(); }
  const card = [...document.querySelectorAll(".round")][r]?.querySelectorAll(".mod")[i];
  card?.scrollIntoView({ block: "center", behavior: "smooth" });
}

function exportJson() {
  const blob = new Blob([JSON.stringify(toApi(), null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: `${state.title.replace(/[^\w-]+/g, "_") || "trivia"}.json` });
  document.body.append(a); a.click(); a.remove();
}
async function importFile(e) {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = ""; // so the same file can be chosen again
  const n = allMods().length, old = state;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data?.rounds) || !data.rounds.every((r) => Array.isArray(r?.modules) && r.modules.every((m) => byType[m?.type] && m.config))) throw new Error("not a trivia");
    if (n && !confirm(`Replace the ${n} question${n === 1 ? "" : "s"} on this page with the trivia in this file? You can undo it for a few seconds afterwards, and nothing is saved until you press Save.`)) return;
    if (n) remember({ kind: "import", old, n });
    saveProblems = [];
    load(data);
  } catch {
    if (state !== old) { state = old; removed = null; render(); }
    $("#err").textContent = "That file is not a trivia exported from here, so nothing was changed.";
  }
}
async function loadSample() { load(await (await fetch("/starter.json")).json()); }

// Typing mutates state without re-rendering, so listen for edits on the page itself.
$("#app").addEventListener("input", cacheDraft);
$("#app").addEventListener("change", cacheDraft);
window.addEventListener("pagehide", () => {
  clearTimeout(draftTimer); clearTimeout(serverTimer);
  if (pendingDraft || snap() === baseline) return;
  saveLocal(); // synchronous, so it finishes even as the page closes, whatever the size
  // keepalive lets the request finish after the page is gone; browsers cap such bodies at about 64 KB, so a bigger draft relies on the browser copy and on the upload made when the tab was hidden
  const body = JSON.stringify({ state: snap() });
  if (id && body.length < 60000) fetch(`/api/trivias/${id}/draft`, { method: "PUT", keepalive: true, credentials: "same-origin", headers: { "content-type": "application/json", "x-device": deviceId() }, body }).catch(() => {});
});
// Switching tabs or locking the phone is the last reliable moment to upload a draft of any size.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && !pendingDraft && snap() !== baseline) { clearTimeout(serverTimer); saveLocal(); pushServer(); } });
window.addEventListener("beforeunload", (e) => { if (snap() !== baseline) { e.preventDefault(); e.returnValue = ""; } });

render();
