import { foldGuesses } from "./layout.js";
import { $, api, describeAnswer, enterIfChanged, h, keepAwake, live, mount, introBlock, painted, questionBlock, revealBlock, scoreSign, setPlace, stable, syncClock, themeNote, timerOf } from "./common.js";

// Typed text survives re-renders caused by live updates.
const drafts = { items: [], extra: "", answer: "", theme: "", stake: "", key: "", seen: "", wager: "", seenWager: "" };

function board(state) {
  if (!state.leaderboard) return null;
  const ended = state.phase === "ended";
  return scoreSign(ended ? "Final scores" : "Scores after this round", state.leaderboard, { ended,
    extra: state.myRank && state.myRank > 10 ? h("p", { class: "muted" }, `You are #${state.myRank}`) : null });
}

let showAllTheme = false; // whether the older theme guesses are unfolded; kept across redraws

/** The team's theme guesses, oldest first, and who sent each. Only the latest few show; the rest fold into one line so the box and the question stay on screen. */
function themeHistory(t) {
  const showWho = t.myGuesses.some((g) => !g.you); // only mention who when more than one phone is involved
  const running = t.guessesLeft <= 5 && t.guessesLeft > 0 ? ` · only ${t.guessesLeft} left` : t.guessesLeft === 0 ? " · no guesses left" : "";
  const f = foldGuesses(t.myGuesses, showAllTheme);
  const toggle = f.canFold
    ? h("button", { class: "linklike fold", onclick: () => { showAllTheme = !showAllTheme; $("#app .theme-hist")?.replaceWith(themeHistory(lastState.theme)); } },
        f.folded ? `Show ${f.hiddenCount} earlier guess${f.hiddenCount === 1 ? "" : "es"}${f.hiddenStruck ? ` (${f.hiddenStruck} crossed off)` : ""}` : "Show fewer")
    : null;
  return h("div", { class: "theme-hist" },
    h("div", { class: "eyebrow" }, `Theme guesses · ${t.myGuesses.length} so far${running}`),
    toggle,
    f.shown.map((g, i) => h("div", { class: `g${g.struck ? " struck" : ""}` },
      h("span", {}, `${f.offset + i + 1}. ${g.text}`),
      h("span", { class: "muted" }, showWho ? (g.you ? "you" : "a teammate") : ""))));
}

// The team's theme guesses come at a pace (a few, then a short wait). This keeps the wait on the screen ticking without redrawing anything.
let coolUntil = 0;
setInterval(() => {
  const note = document.querySelector("#app .cool"), btn = document.querySelector("#app .theme-send");
  if (!note || !btn) return;
  const left = coolUntil - Date.now();
  note.textContent = left > 0 ? `That is the most guesses for now. You can guess again in ${Math.ceil(left / 1000)} seconds.` : "";
  btn.disabled = left > 0 || btn.dataset.out === "1";
}, 500);

/** The theme as a note card. While it is secret it also holds the box for guessing it. */
function themeCard(state) {
  const t = state.theme;
  if (!t) return null;
  if (t.revealed) return themeNote(t, t.myBonus ? h("p", {}, `You earned +${t.myBonus} for finding it.`) : null);
  if (state.phase === "lobby" || state.phase === "ended") return themeNote(t);
  const field = h("input", { placeholder: "What connects it all?", maxlength: 200, value: drafts.theme, disabled: t.guessesLeft === 0, "aria-label": "Guess the secret theme" });
  field.addEventListener("input", () => { drafts.theme = field.value; });
  const err = h("p", { class: "err" });
  const cool = h("p", { class: "muted cool", "aria-live": "polite" });
  const send = async () => {
    if (!field.value.trim()) return;
    try { await api("/api/play/theme", { method: "POST", body: { guess: field.value } }); drafts.theme = ""; err.textContent = ""; await refresh(); }
    catch (e) { if (e.gone) { location.href = "/"; return; } err.textContent = e.message; }
  };
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
  return themeNote(t,
    h("div", { class: "row" }, h("div", { class: "grow" }, field), h("button", { class: "theme-send", "data-out": t.guessesLeft === 0 ? "1" : "0", disabled: t.guessesLeft === 0 || t.waitMs > 0, onclick: send }, "Guess")),
    cool,
    themeHistory(t),
    err);
}

function stakeInput(st) {
  if (!st) return null;
  const el = st.options
    ? h("select", {}, h("option", { value: "" }, "choose…"), st.options.map((o) => h("option", { value: o }, String(o))))
    : h("input", { type: "number", min: st.min, max: st.max, step: 1, placeholder: `${st.min}–${st.max}` });
  el.value = drafts.stake;
  el.addEventListener("input", () => { drafts.stake = el.value; });
  return { el, node: h("div", { class: "stake" }, h("label", {}, st.label), el) };
}

/** Every guess the team has made on this question, so teammates can see what has been tried and who sent it. */
function guessHistory(state) {
  const log = state.guessLog;
  if (!log.length) return null;
  const showWho = log.some((e) => !e.you); // only mention who when more than one phone is involved
  return h("div", { class: "guesses" },
    h("div", { class: "eyebrow" }, state.guessesLeft === null ? "Guesses so far" : `Guesses so far · ${state.guessesLeft} left`),
    log.map((e) => h("div", { class: `g${e.current ? " cur" : ""}` },
      h("span", {}, describeAnswer(state.item, e.value)),
      h("span", { class: "muted" }, [e.current ? "locked in" : "", showWho ? (e.you ? "you" : "a teammate") : ""].filter(Boolean).join(" · ")))));
}

/** Final Jeopardy, step one: the category is showing and each team locks in a wager, until the host shows the question. */
function wagerInput(state) {
  const max = state.item.wagerMax;
  const mine = state.myWager;
  if (drafts.seenWager !== String(mine)) { drafts.seenWager = String(mine); drafts.wager = ""; } // a teammate's wager replaces a half-typed one
  const err = h("p", { class: "err" });
  const field = h("input", { type: "number", inputmode: "numeric", min: 0, max, step: 1, placeholder: `0 to ${max}`, "aria-label": "Your wager", disabled: state.paused, autocomplete: "off",
    value: drafts.wager || (mine ?? "") });
  field.addEventListener("input", () => { drafts.wager = field.value; });
  const send = async () => {
    const n = Number(field.value);
    if (field.value === "" || !Number.isInteger(n) || n < 0 || n > max) { err.textContent = `A wager is a whole number from 0 to ${max}.`; return; }
    try { await api("/api/play/wager", { method: "POST", body: { value: n } }); err.textContent = ""; drafts.wager = ""; await refresh(); }
    catch (e) { if (e.gone) { location.href = "/"; return; } err.textContent = e.message; }
  };
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
  return h("div", {},
    h("p", { class: "muted" }, `Wager up to ${max} points. A right answer wins it and a wrong one loses it.`),
    field,
    h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "primary", disabled: state.paused, onclick: send }, mine === null ? "Lock in wager" : "Change wager")),
    mine !== null ? h("p", {}, `Your wager: ${mine} point${mine === 1 ? "" : "s"}. You can change it until the question is shown.`) : null,
    err);
}

/** N-some: one box for each thing to list, sent together, plus an optional box for anything else. */
function listInput(item, mine, open, send, err) {
  const { count, catchall } = item.public;
  const saved = mine[0]?.value ?? {};
  const box = (label, get, set) => {
    const el = h("input", { type: "text", maxlength: 200, disabled: !open, autocomplete: "off", "aria-label": label, placeholder: label, value: get() });
    el.addEventListener("input", () => set(el.value));
    el.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
    return el;
  };
  const boxes = Array.from({ length: count }, (_, i) =>
    box(`Answer ${i + 1}`, () => drafts.items[i] ?? saved.items?.[i] ?? "", (v) => { drafts.items[i] = v; }));
  const extra = catchall ? box("Anything else you are thinking of?", () => drafts.extra || (saved.extra ?? ""), (v) => { drafts.extra = v; }) : null;
  function submit() {
    const items = boxes.map((b) => b.value.trim()).filter(Boolean);
    const more = extra ? extra.value.trim() : "";
    if (![...items, more].filter(Boolean).every((t) => /[\p{L}\p{N}]/u.test(t))) { err.textContent = "Each answer must have at least one letter or number."; return; }
    if (!items.length) { err.textContent = "Fill in at least one answer."; return; }
    send({ items, ...(more ? { extra: more } : {}) });
  }
  return h("div", {}, h("p", { class: "muted" }, `List ${count} things. You can leave one blank if you are not sure.`), h("div", { class: "listin" }, boxes),
    extra ? h("p", { class: "muted" }, "Not worth points by itself: only the host can award it.") : null, extra ? h("div", { class: "listin" }, extra) : null,
    h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "primary", disabled: !open, onclick: submit }, mine.length ? "Change answer" : "Lock in")), err);
}

function inputFor(state) {
  const { item } = state;
  if (item.stage === "wager") return wagerInput(state);
  const err = h("p", { class: "err" });
  const st = stakeInput(state.stake);
  const send = async (value) => {
    if (st) {
      if (st.el.value === "") { err.textContent = `Choose: ${state.stake.label}`; return; }
      value[state.stake.key] = Number(st.el.value);
    }
    try { await api("/api/play/answer", { method: "POST", body: { value } }); err.textContent = ""; await refresh(); }
    catch (e) { if (e.gone) { location.href = "/"; return; } err.textContent = e.message; }
  };
  const open = state.phase === "open" && state.guessesLeft !== 0 && !state.paused;
  const mine = state.myAnswers;
  // If a teammate changed the team's answer, show it instead of whatever was half-typed here.
  const serverVal = mine.length ? JSON.stringify(mine[0].value) : "";
  if (drafts.seen !== serverVal) { drafts.seen = serverVal; drafts.answer = ""; drafts.items = []; drafts.extra = ""; }
  if (item.input.kind === "choice") {
    const cur = mine[0]?.value[item.input.key];
    return h("div", {}, st?.node, h("div", { class: "choices" }, item.public.options.map((o, i) =>
      h("button", { class: i === cur ? "picked" : "", disabled: !open, onclick: () => send({ [item.input.key]: i }) }, o))), err);
  }
  if (item.input.kind === "texts") return listInput(item, mine, open, send, err);
  const wagerNote = item.stage === "clue" ? h("p", { class: "muted" }, state.myWager === null ? "You did not wager, so this answer is worth nothing either way." : `Your wager: ${state.myWager} point${state.myWager === 1 ? "" : "s"}, locked in.`) : null;
  const field = h("input", { type: item.input.kind === "number" ? "number" : "text", step: "any", maxlength: 200, disabled: !open, autocomplete: "off", "aria-label": "Your answer",
    value: drafts.answer || (mine[0]?.value[item.input.key] ?? "") });
  field.addEventListener("input", () => { drafts.answer = field.value; });
  const submit = () => {
    const raw = field.value.trim();
    if (item.input.kind === "text" && raw && !/[\p{L}\p{N}]/u.test(raw)) { err.textContent = "Your answer must have at least one letter or number."; return; }
    if (raw) send({ [item.input.key]: item.input.kind === "number" ? Number(raw) : raw });
  };
  field.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
  return h("div", {}, wagerNote, st?.node, field, h("div", { class: "row", style: "margin-top:8px" }, h("button", { class: "primary", disabled: !open, onclick: submit }, mine.length ? "Change answer" : "Lock in")), err);
}

const foot = (state) => h("div", { class: "ft" }, h("span", {}, state.me), h("span", {}, `Room ${state.code}`));

function render(state) {
  const key = `${state.number}:${state.phase === "lobby"}`;
  if (drafts.key !== key) { drafts.answer = ""; drafts.items = []; drafts.extra = ""; drafts.stake = ""; drafts.seen = ""; drafts.wager = ""; drafts.seenWager = ""; drafts.key = key; }
  setPlace(state.phase === "lobby" ? "outside" : state.phase === "ended" ? "feast" : state.leaderboard ? "scores" : "inside", state.paused);
  if (state.phase === "lobby") {
    return mount($("#app"), painted("h1", state.title), h("p", { class: "muted" }, `Waiting for the host to begin. ${state.players} at the table.`), themeCard(state), foot(state));
  }
  if (state.phase === "ended") {
    return mount($("#app"), h("div", { class: "toast" }, h("span", { class: "geo" }, "გაუმარჯოს!"), h("span", { class: "plain" }, "That's a wrap!")),
      h("p", { class: "muted geo" }, "Gaumarjos! That's a wrap."),
      themeCard(state), board(state), foot(state));
  }
  const it = state.item;
  if (it.stage === "intro") {
    return mount($("#app"), introBlock(it), h("p", { class: "muted" }, "The first question appears when the host starts the set."), themeCard(state), foot(state));
  }
  // After a round the scores have the screen to themselves, as on the projector.
  if (state.leaderboard) return mount($("#app"), board(state), h("p", { class: "muted" }, "The last answer is under My answers."), themeCard(state), foot(state));
  const mine = state.myAnswers;
  mount($("#app"),
    questionBlock(it, timerOf(state)),
    state.paused ? h("div", { class: "note paused-note" }, h("div", {}, h("b", {}, "Paused"), h("p", {}, "The host will carry on in a moment. Your answer is safe."))) : null,
    state.phase === "revealed"
      ? h("div", { class: "card" }, h("div", { class: "eyebrow" }, "Your answer"),
          mine.length
            ? h("div", { class: "yours" }, h("strong", {}, describeAnswer(it, mine[0].value)),
                h("span", {}, mine[0].points > 0 ? `+${mine[0].points} points` : mine[0].points < 0 ? `${mine[0].points} points` : "No points"))
            : h("p", { class: "muted" }, state.forfeit ? `You didn't answer this one, so your wager of ${state.forfeit} is lost.` : "You didn't answer this one."),
          guessHistory(state))
      : h("div", { class: "card" },
          state.phase === "closed" ? h("p", { class: "muted" }, "Answers are closed.") : null,
          inputFor(state),
          it.stage === "wager" ? null : (guessHistory(state) ?? (state.guessesLeft !== null ? h("p", { class: "muted" }, `Guesses left: ${state.guessesLeft}`) : null))),
    revealBlock(it),
    themeCard(state), foot(state));
}

// ---- the two screens: the game, and the team's own finished questions (kept apart so it can't be mistaken for the live question) ----

let view = "game"; // "game" | "history"
let history = null;
let lastState = null;

function viewTabs() {
  const tab = (key, label) => h("button", { role: "tab", "aria-selected": String(view === key), class: view === key ? "on" : "", onclick: () => switchTo(key) }, label);
  return h("div", { class: "tabs", role: "tablist", "aria-label": "Your screens" }, tab("game", "The game"), tab("history", "My answers"));
}

const pts = (n) => `${n > 0 ? "+" : ""}${n}`;
const RESULT = { right: "Right", partial: "Part right", wrong: "Not quite", none: "No answer" };

/** The team's finished questions, newest first, with the real answer wherever the team did not get it. */
function historyView(state) {
  if (!history) return h("p", { class: "muted" }, "Loading your answers…");
  const rows = [...history.rows].reverse();
  return h("div", { class: "history" },
    h("div", { class: "card total" }, h("div", { class: "eyebrow" }, "Your points so far"), h("div", { class: "big" }, String(history.total)),
      history.themeBonus ? h("p", { class: "muted" }, `Includes +${history.themeBonus} for finding the secret theme.`) : null,
      h("p", { class: "muted" }, "Each question is added here once its answer is revealed.")),
    rows.length ? rows.map((r) => h("div", { class: `card hrow ${r.result}` },
      h("div", { class: "hhead" }, h("span", { class: "eyebrow" }, `${r.number} · ${r.round}${r.section ? ` · ${r.section}` : ""}`), h("span", { class: "hpts" }, `${RESULT[r.result]} ${pts(r.points)}`)),
      h("p", { class: "hq", title: "Tap to read all of it", onclick: (e) => e.currentTarget.classList.toggle("open") }, r.question),
      h("p", {}, h("span", { class: "muted" }, "You said: "), h("strong", {}, r.yourAnswer ?? "no answer sent"), r.lostWager ? h("span", { class: "muted" }, `  (wager of ${r.lostWager} lost)`) : null),
      r.solution ? h("p", {}, h("span", { class: "muted" }, "Answer: "), h("strong", {}, r.solution)) : null))
      : h("p", { class: "muted" }, "Nothing here yet: your answers appear once each question is finished."));
}

async function loadHistory() {
  try { history = await api("/api/play/history"); if (history.gone) { history = null; location.href = "/"; return; } } catch (e) { if (e.gone || e.status === 401) location.href = "/"; }
}
function drawHistory(state) {
  mount($("#app"), viewTabs(), historyView(state), foot(state));
}
async function switchTo(key) {
  view = key;
  if (key === "history") { drawHistory(lastState); await loadHistory(); drawHistory(lastState); }
  else { lastRaw = ""; lastSig = ""; lastShell = ""; render(lastState); $("#app").prepend(viewTabs()); }
}

const anim = {};
let lastRaw = "";
/**
 * Everything on screen except the two lists teammates add to (the question's guesses and the theme guesses).
 * If only those changed while someone is typing, the lists are updated in place and the box being typed in is never rebuilt.
 */
const shellOf = (s) => JSON.stringify({
  ...s,
  guessLog: s.guessLog.length > 0,
  guessesLeft: s.guessesLeft === 0,
  theme: s.theme && { ...s.theme, myGuesses: s.theme.myGuesses.length > 0, guessesLeft: s.theme.guessesLeft === 0, waitMs: s.theme.waitMs > 0 },
});
let lastShell = "";
function patch(state) {
  if (state.theme && !state.theme.revealed) $("#app .theme-hist")?.replaceWith(themeHistory(state.theme));
  const old = $("#app .guesses");
  const next = guessHistory(state);
  if (old && next) old.replaceWith(next);
}

let lastSig = "";
async function refresh() {
  try {
    const state = await api("/api/play/state");
    if (state.gone) { location.href = "/"; return; } // not at a table (removed, or the game is gone): back to the home page
    syncClock(state.timer);
    lastState = state;
    if (view === "history" && state.phase !== "lobby") {
      // On the answers screen: keep it current, and leave the game screen's typing and drafts alone.
      const before = JSON.stringify(history);
      await loadHistory();
      if (history && (before !== JSON.stringify(history) || lastRaw !== "history")) drawHistory(state);
      lastRaw = "history";
      return;
    }
    if (view === "history") view = "game";
    // Nothing changed since the last draw: leave the page exactly as it is.
    if (state.theme) coolUntil = Date.now() + (state.theme.waitMs || 0);
    // The wait counts down by itself, so only whether there is one belongs in the comparison: a ticking number must not redraw the page.
    const raw = stable({ ...state, theme: state.theme && { ...state.theme, waitMs: state.theme.waitMs > 0 } });
    if (raw === lastRaw) return;
    const typing = document.activeElement?.closest?.("#app") && /INPUT|SELECT/.test(document.activeElement.tagName);
    if (typing && shellOf(state) === lastShell) { patch(state); lastRaw = raw; return; }
    // Don't yank the keyboard away mid-typing when nothing that matters changed.
    const sig = JSON.stringify([state.phase, state.number, state.guessesLeft, state.theme?.revealed, state.theme?.guessesLeft, state.myAnswers.map((a) => a.value), state.myWager, state.item?.stage, state.guessLog.length, state.leaderboard?.length, state.stake?.options]);
    if (sig === lastSig && document.activeElement?.closest("#app") && /INPUT|SELECT/.test(document.activeElement.tagName)) return;
    lastSig = sig;
    lastRaw = raw;
    lastShell = shellOf(state);
    // If a full redraw is unavoidable, put the cursor back where it was.
    const f = typing ? document.activeElement : null;
    const keep = f ? { label: f.getAttribute("aria-label"), at: f.selectionStart } : null;
    render(state);
    if (state.phase !== "lobby") $("#app").prepend(viewTabs());
    if (keep?.label) {
      const el = [...document.querySelectorAll("#app input")].find((i) => i.getAttribute("aria-label") === keep.label);
      if (el && !el.disabled) { el.focus(); try { el.setSelectionRange(keep.at, keep.at); } catch { /* not a text box */ } }
    }
    enterIfChanged(`${state.number}:${state.phase}:${state.item?.stage ?? ""}`, anim);
  }
  catch (e) { if (e.gone || e.status === 401) location.href = "/"; }
}
refresh();
live("/api/play/events", refresh);
keepAwake();
