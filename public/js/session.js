import { markGroups, markLabel } from "./layout.js";
import { $, api, clock, connectionNote, describeAnswer, enterIfChanged, h, hostHeader, keepAwake, live, mount, introBlock, questionBlock, revealBlock, stable, syncClock, timerOf } from "./common.js";
await hostHeader($("#bar"));
const id = new URLSearchParams(location.search).get("id");

const act = (body) => async () => {
  try { await api(`/api/sessions/${id}/action`, { method: "POST", body }); await refresh(); } catch (e) { alert(e.message); }
};
const btn = (label, body, cls = "") => h("button", { class: cls, onclick: act(body) }, label);
const fmt = (n) => (n > 0 ? `+${n}` : String(n));

let tab = "question";
try { tab = sessionStorage.getItem("host-tab") || "question"; } catch { /* storage blocked: start on the question */ }
const seenGuesses = new Set(); // theme guesses the host has already looked at, for the dot on the tab
let lastState = null;

// ---- the controls: one step at a time, in the order the game runs ----

/** Offered only while the new question has had nothing done to it, so taking it back loses nothing. */
const undoNote = (s) => s.canUndo
  ? h("p", { class: "muted" }, "Pressed Next by mistake? ", h("button", { class: "linklike", onclick: () => { if (confirm("Go back to the previous question's answer? Its marks will be open to change again.")) act({ action: "undo_next" })(); } }, "Go back to the previous question"))
  : null;

/** Shown during a pause. The projector follows it at once, and the choice is kept for the next pause. */
const pausedQuestion = (s) => h("div", {},
  h("label", { class: "check" },
    h("input", { type: "checkbox", style: "width:auto", checked: !!s.pausedQuestion, onchange: (e) => act({ action: "pausedquestion", show: e.target.checked })() }), "Show question while paused"),
  h("p", { class: "muted" }, "This changes the TV only. Phones always keep the question."));

function controls(s) {
  const live = s.playerList.filter((p) => !p.kicked);
  const done = live.filter((p) => p.answered).length;
  const last = s.number >= s.total;
  switch (s.phase) {
    case "lobby":
      return h("div", { class: "steps" }, btn("Start the game", { action: "begin" }, "primary"), h("p", { class: "muted" }, `${live.length} at the table`));
    case "open": {
      // Before a confidence set with themes: the slide is up, and nothing runs until the host starts the set.
      if (s.item?.stage === "intro") {
        return h("div", { class: "steps" },
          h("div", { class: "row" }, btn("Start the set", { action: "startset" }, "primary")),
          h("p", { class: "muted" }, "Teams are looking at the themes and the values. The first question and its clock start when you press this."),
          undoNote(s));
      }
      // Final Jeopardy, step one: players are wagering on the category alone.
      if (s.item?.stage === "wager") {
        const wagered = (s.wagers ?? []).filter((w) => w.wager !== null).length;
        return h("div", { class: "steps" },
          h("div", { class: "row" }, s.paused ? btn("Resume", { action: "resume" }, "primary") : [btn("Show the question", { action: "showclue" }, "primary"), btn("Pause", { action: "pause" })]),
          s.paused ? pausedQuestion(s) : null,
          h("p", { class: wagered === live.length && live.length ? "ready" : "muted" }, `${wagered} of ${live.length} have wagered${wagered === live.length && live.length ? ": everyone is in" : ""}`),
          undoNote(s));
      }
      const all = done === live.length && live.length;
      const extend = s.timer ? btn("Add 30 seconds", { action: "extend", seconds: 30 }) : null;
      if (s.paused) {
        return h("div", { class: "steps" },
          h("div", { class: "row" }, btn("Resume", { action: "resume" }, "primary"), btn("Close answers", { action: "close" }), extend),
          h("p", { class: "paused-text" }, s.timer?.left != null ? `Paused with ${clock(s.timer.left)} left. Answers are on hold.` : "Paused. Answers are on hold."),
          pausedQuestion(s));
      }
      return h("div", { class: "steps" },
        h("div", { class: "row" }, btn("Close answers", { action: "close" }, "primary"), btn("Pause", { action: "pause" }), extend),
        h("p", { class: all ? "ready" : "muted" }, `${done} of ${live.length} answered${all ? ": everyone is in" : ""}`),
        undoNote(s));
    }
    case "closed":
      return h("div", { class: "steps" },
        h("div", { class: "row" }, btn("Reveal the answer", { action: "reveal" }, "primary"), btn("Reopen answers", { action: "reopen" })),
        h("p", { class: "muted" }, `Answers are closed (${done} of ${live.length} answered).`));
    case "revealed":
      if (s.scoresDue) return h("div", { class: "steps" }, btn("Show the scores", { action: "scores" }, "primary"),
        h("p", { class: "muted" }, "Everyone is looking at the last answer of the round. You can still change any mark below."));
      return h("div", { class: "steps" }, btn(last ? "Finish the game" : s.roundEnd ? "Next round" : "Next question", { action: "next" }, "primary"),
        h("p", { class: "muted" }, last ? "Everyone is looking at the last answer. The final scores come next. You can still change any mark below until you press this." : "You can still change any mark below until you press this."));
    default:
      return h("div", { class: "steps" }, h("p", { class: "muted" }, "The session has ended."));
  }
}

// ---- answers ----

/** The last mark the host gave, so the console can say it in words and make its label pop once. */
let lastMark = null; // { id, nickname, text }
const set = (a, points) => async () => {
  lastMark = { id: a.id, nickname: a.nickname, points, at: Date.now() };
  await act({ action: "review", answerId: a.id, points })();
};

/** The marking buttons. On a marked answer the one it got is filled in, so what each team got is plain to see. */
function award(a, chosen) {
  const custom = h("input", { type: "number", step: "0.5", placeholder: "pts", style: "width:5em", "aria-label": `Custom points for ${a.nickname}` });
  // Once an answer is marked, only the button it got keeps its colour; the others go plain, so the choice stands out.
  const b = (kind, label, points, cls = "") => h("button", { class: !chosen ? cls : chosen === kind ? `${cls} chosen` : "", "aria-pressed": String(chosen === kind), onclick: set(a, points) }, label);
  return h("span", { class: "row" },
    b("right", `Right (${fmt(a.full)})`, a.full, "ok"),
    a.full > 0 ? b("half", `Half (${fmt(a.full / 2)})`, a.full / 2) : null,
    b("wrong", `Wrong (${fmt(a.wrong)})`, a.wrong, "danger"), custom,
    h("button", { onclick: () => { if (custom.value !== "") set(a, Number(custom.value))(); } }, "Set"));
}

/** During Final Jeopardy's wager step: who has wagered and how much (only the host sees the amounts). */
function wagersCard(s) {
  return h("div", { class: "card" }, h("h2", {}, "Wagers"),
    h("p", { class: "muted" }, "Players can see only the category and can change their wager until you show the question."),
    h("table", { class: "stack" }, s.wagers.map((w) => h("tr", {}, h("td", {}, w.nickname), h("td", {}, w.wager === null ? h("span", { class: "muted" }, "not yet") : `${w.wager} points`)))));
}

/** Who has not sent anything yet, so the host knows who is still to come. */
function notYet(s) {
  if (s.phase !== "open" && s.phase !== "closed") return null;
  const missing = s.playerList.filter((p) => !p.kicked && !p.answered).map((p) => p.nickname);
  if (!missing.length) return null;
  return h("p", { class: "muted" }, `${s.phase === "open" ? "Still to answer" : "Did not answer"}: ${missing.join(", ")}.`);
}

function answersCard(s, it) {
  const { waiting, marked, auto } = markGroups(s.answers);
  const fresh = lastMark && Date.now() - lastMark.at < 8000 ? s.answers.find((a) => a.id === lastMark.id && a.marked) : null;
  const row = (a, kind) => {
    const label = kind === "waiting" ? null : markLabel(a);
    // The label of the answer just marked pops once. Only on the first drawing after the mark: the console redraws often.
    const pop = fresh && fresh.id === a.id && !lastMark.popped;
    if (pop) lastMark.popped = true;
    return h("tr", { class: kind + (pop ? " justmarked" : "") },
      h("td", {}, h("strong", {}, a.nickname)),
      h("td", {}, describeAnswer(it, a.value),
        kind === "waiting" && a.suggest !== null ? h("span", { class: a.suggest > 0 ? "badge" : "muted" }, a.suggest > 0 ? "  looks right" : "  no match") : null),
      h("td", {}, label ? h("span", { class: `mark ${label.kind}` }, label.text) : h("span", { class: "mark waiting" }, "Not marked yet")),
      h("td", {}, award(a, label?.kind)));
  };
  const group = (title, note, list, kind) => list.length ? [h("h3", { class: `group-title ${kind}` }, `${title} (${list.length})`), note ? h("p", { class: "muted" }, note) : null,
    h("table", { class: "stack answers" }, list.map((a) => row(a, kind)))] : null;
  const summary = !s.answers.length ? "No answers yet."
    : waiting.length ? `${waiting.length} answer${waiting.length === 1 ? " is" : "s are"} waiting for a mark, and ${marked.length} ${marked.length === 1 ? "has" : "have"} been marked.`
    : auto.length ? `You marked ${marked.length} answer${marked.length === 1 ? "" : "s"}. The other ${auto.length} ${auto.length === 1 ? "was" : "were"} scored automatically by matching the accepted answers, and you can still change ${auto.length === 1 ? "it" : "them"}.`
    : "Every answer has been marked.";
  return h("div", { class: "card" }, h("h2", {}, `Answers (${s.answers.length})`),
    h("p", { class: waiting.length ? "warnline" : "okline" }, summary),
    fresh ? h("p", { class: "lastmark", role: "status" }, `You marked the answer from ${fresh.nickname}: ${markLabel(fresh).text}.`) : null,
    notYet(s),
    group("Still to mark", "Answers you leave unmarked are scored automatically when you reveal the answer: a match with an accepted answer gets full points, anything else gets nothing.", waiting, "waiting"),
    group("Marked by you", null, marked, "marked"),
    group("Scored automatically", "Nobody marked these, so they were scored by matching the accepted answers.", auto, "auto"),
    // Final Jeopardy: teams that wagered and sent nothing lose the wager, once answers are closed.
    s.forfeits?.length ? h("p", { class: "muted" }, "No answer, so the wager is lost: " + s.forfeits.map((f) => `${f.nickname} (${fmt(-f.lost)})`).join(", ")) : null);
}

// ---- the theme ----

function themePanel(s) {
  const t = s.theme;
  if (t.revealed) return h("div", { class: "card theme-card" }, h("h2", {}, "Secret theme (revealed)"), h("p", {}, h("strong", {}, t.secret)),
    t.bonuses.length ? h("p", { class: "muted" }, "Bonuses: " + t.bonuses.map((b) => `${b.nickname} ${fmt(b.points)}`).join(", ")) : h("p", { class: "muted" }, "Nobody earned the bonus."));
  const custom = (g) => {
    const box = h("input", { type: "number", step: "0.5", min: 0, placeholder: "points", style: "width:6em", "aria-label": "Custom bonus points" });
    return h("span", { class: "row" }, box,
      h("button", { onclick: () => { if (box.value !== "") act({ action: "theme_review", guessId: g.id, points: Number(box.value) })(); } }, "Set"));
  };
  return h("div", { class: "card theme-card" }, h("h2", {}, "Secret theme"),
    h("p", {}, h("strong", {}, t.secret), t.hint ? h("span", { class: "muted" }, `  ·  hint: ${t.hint}`) : null),
    t.guesses.length ? h("table", { class: "stack" }, t.guesses.map((g) => h("tr", {},
      h("td", { class: g.status === "rejected" ? "struck" : "" }, g.nickname), h("td", { class: g.status === "rejected" ? "struck" : "" }, g.text), h("td", { class: "muted" }, `question ${g.atNumber}`),
      h("td", {}, g.status === "pending" ? "" : g.points > 0 ? `approved ${fmt(g.points)}` : "rejected"),
      h("td", {}, h("span", { class: "row" },
        h("button", { class: "ok", onclick: act({ action: "theme_review", guessId: g.id, points: g.suggested }) }, `Approve (${fmt(g.suggested)})`),
        custom(g),
        h("button", { class: "danger", onclick: act({ action: "theme_review", guessId: g.id, points: 0 }) }, "Reject")))))) : h("p", { class: "muted" }, "No guesses yet."),
    h("p", { class: "muted" }, `Approve gives the bonus: ${t.bonus} points, the same for every team that finds it, however early. Or type any amount and press Set. Bonuses stay hidden until the theme goes public.`),
    h("button", { class: "primary", onclick: () => { if (confirm("Reveal the theme to everyone and count the bonuses?")) act({ action: "theme_reveal" })(); } }, "Reveal theme"));
}

// ---- every question and answer, and where the night is up to ----

let outline = null;
/** Fetches the list; true when it differs from what is on screen (so an opened answer is not folded away by a refresh that changed nothing). */
async function loadOutline() {
  try {
    const next = await api(`/api/sessions/${id}/outline`);
    const changed = JSON.stringify(next) !== JSON.stringify(outline);
    outline = next;
    return changed;
  } catch { return false; /* keep what is shown */ }
}
const STATUS = { done: "Done", current: "Now", upcoming: "Coming up" };

/** The whole night in order, so a player's "what was number 7?" can be answered without scrolling back through the game. */
function outlinePanel(s) {
  if (!outline) return h("p", { class: "muted" }, "Loading…");
  const where = outline.phase === "lobby" ? "Not started yet." : outline.phase === "ended" ? "The game is finished." : `Now on question ${outline.current} of ${outline.total}.`;
  let round = null;
  return h("div", { class: "outline" },
    h("p", { class: "muted" }, where, " Upcoming answers are folded away until you open them."),
    outline.questions.map((q) => {
      const head = q.round !== round ? (round = q.round, h("h3", {}, q.round)) : null;
      return [head, h("div", { class: `card oq ${q.status}`, id: q.status === "current" ? "oq-now" : undefined },
        h("div", { class: "ohead" }, h("span", { class: "eyebrow" }, `${q.number}${q.section ? ` · ${q.section}` : ""}`), h("span", { class: `badge ${q.status === "current" ? "pin" : ""}` }, STATUS[q.status])),
        h("p", { class: "oqt" }, q.question),
        q.status === "upcoming"
          ? h("details", {}, h("summary", {}, "Show answer"), h("p", {}, h("strong", {}, q.answer), q.alsoAccepts.length ? h("span", { class: "muted" }, `  also accepts: ${q.alsoAccepts.join(", ")}`) : null))
          : h("p", {}, h("span", { class: "muted" }, "Answer: "), h("strong", {}, q.answer), q.alsoAccepts.length ? h("span", { class: "muted" }, `  also accepts: ${q.alsoAccepts.join(", ")}`) : null))];
    }));
}

// ---- players and scores ----

function playersPanel(s) {
  return [
    h("div", { class: "card" }, h("h2", {}, "Players"), s.playerList.length ? h("table", { class: "stack" }, s.playerList.map((p) => h("tr", {},
      h("td", {}, p.kicked ? h("s", {}, p.nickname) : p.nickname), h("td", {}, p.answered ? "answered" : ""),
      // Too many wrong PINs lock a name for a few minutes. If the team is in front of you, let them straight back in.
      h("td", { class: "muted" }, p.pinLocked && !p.kicked ? h("span", { class: "row" }, "locked: wrong PINs", h("button", { onclick: act({ action: "letin", playerId: p.id }) }, "Let back in")) : p.hasPin ? "PIN set" : ""),
      h("td", {}, p.kicked ? "removed" : h("button", { class: "danger", onclick: () => { if (confirm(`Remove ${p.nickname}?`)) act({ action: "kick", playerId: p.id })(); } }, "Remove"))))) : h("p", { class: "muted" }, "Nobody yet."),
      s.phase !== "ended" ? h("div", { class: "row", style: "margin-top:.8rem" },
        s.locked ? btn("Reopen the room", { action: "unlock" }) : btn("Close the room to new players", { action: "lock" }),
        h("span", { class: "muted grow" }, s.locked ? "Closed: nobody new can join. Teams already here can still get back in with their name and PIN." : "Everyone here? Close the room so nobody else can join with the code.")) : null),
    h("div", { class: "card" }, h("h2", {}, "Scores"), s.leaderboard.map((r, i) => h("div", { class: "rank" }, h("span", {}, `${i + 1}. ${r.nickname}`), h("span", {}, r.points))),
      s.theme && !s.theme.revealed ? h("p", { class: "muted" }, "Theme bonuses are not included until the theme is revealed.") : null),
  ];
}

// ---- tabs ----

function tabBar(s) {
  const guesses = s.theme && !s.theme.revealed ? s.theme.guesses : [];
  const pending = guesses.filter((g) => g.status === "pending").length;
  const fresh = guesses.some((g) => !seenGuesses.has(g.id)); // a guess the host has not looked at yet
  const defs = [
    ["question", "Question", false],
    ...(s.theme ? [["theme", pending ? `Theme guesses (${pending})` : "Theme guesses", tab !== "theme" && fresh]] : []),
    ["players", "Players and scores", false],
    ["outline", "All questions", false],
  ];
  const go = async (key) => {
    tab = key; try { sessionStorage.setItem("host-tab", key); } catch { /* fine */ }
    if (key === "outline") await loadOutline();
    draw(lastState);
    if (key === "outline") $("#oq-now")?.scrollIntoView({ block: "center" });
  };
  return h("div", { class: "tabs", role: "tablist", "aria-label": "Host console" }, defs.map(([key, label, dot]) => {
    const b = h("button", { role: "tab", id: `tab-${key}`, "aria-selected": String(tab === key), "aria-controls": "panel", class: tab === key ? "on" : "", onclick: () => go(key) }, label,
      dot ? h("span", { class: "dot", role: "img", "aria-label": "new theme guesses" }) : null);
    b.addEventListener("keydown", (e) => {
      const i = defs.findIndex((d) => d[0] === key);
      const next = e.key === "ArrowRight" ? defs[(i + 1) % defs.length] : e.key === "ArrowLeft" ? defs[(i + defs.length - 1) % defs.length] : null;
      if (next) { e.preventDefault(); go(next[0]); setTimeout(() => $(`#tab-${next[0]}`)?.focus(), 0); }
    });
    return b;
  }));
}

// ---- the page ----

function render(s) {
  mount($("#banner"),
    s.hostEmail !== s.you ? h("div", { class: "banner" }, `Admin control: this session belongs to ${s.hostEmail}. Your actions are logged.`) : null,
    s.practice ? h("div", { class: "banner practice" }, h("strong", {}, "Practice run. "),
      "Two bot teams play along: Bot Always Right and Bot Always Wrong. They answer the moment you press Close answers, so you can try marking, revealing and Go back. You can also join from your phone with the room code. End the session when you are done.") : null);
  if (!s.theme && tab === "theme") tab = "question";
  const it = s.item;
  if (tab === "theme" && s.theme) for (const g of s.theme.guesses) seenGuesses.add(g.id); // looking at them clears the dot
  const panel =
    tab === "theme" && s.theme ? themePanel(s)
    : tab === "players" ? playersPanel(s)
    : tab === "outline" ? outlinePanel(s)
    : [
        controls(s),
        it ? h("div", {}, h("div", { class: "eyebrow", style: "margin-top:1.1rem" }, `${it.label}${s.number >= s.total ? " · last question: the final scores come after the answer" : s.roundEnd ? " · last of round: the scores come after the answer" : ""}`), it.stage === "intro" ? [introBlock(it), h("div", { class: "card" }, h("h2", {}, "The first question, which only you can see for now"), questionBlock(it, null))] : questionBlock(it, timerOf(s))) : null,
        it ? revealBlock(it) : null,
        it && it.stage !== "intro" ? (it.stage === "wager" ? wagersCard(s) : answersCard(s, it)) : null,
      ];
  mount($("#app"),
    h("div", { class: "card row" }, h("div", {}, h("div", { class: "eyebrow" }, "Room code"), h("div", { class: "code" }, s.code)),
      h("div", { class: "grow" }, h("strong", {}, s.title), h("div", { class: "muted" }, `${s.paused ? "paused" : s.phase} · ${s.players} players${s.locked ? " · room closed" : ""} · ${s.maxGuesses === 0 ? "unlimited" : s.maxGuesses} guesses each · join at ${location.origin}`),
        h("p", { class: "row" }, h("a", { class: "btn", href: `/deck.html?id=${id}`, target: "_blank", rel: "noopener" }, "Open the projector view"),
          s.phase === "ended" ? h("a", { class: "btn primary", href: `/record.html?id=${id}` }, "See the full record") : null))),
    tabBar(s),
    h("div", { role: "tabpanel", id: "panel", "aria-labelledby": `tab-${tab}` }, panel),
    // Ending is kept well away from the step buttons, so it is never one slip away.
    s.phase !== "ended" ? h("div", { class: "danger-zone" },
      h("div", { class: "grow" }, h("strong", {}, "End the session"), h("p", { class: "muted" }, "Finishes the game for everyone and shows the final scores. This cannot be undone.")),
      h("button", { class: "danger", onclick: () => { if (confirm("End this session for everyone?")) act({ action: "end" })(); } }, "End session")) : null);
}

const anim = {};
let lastRaw = "";
let waiting = null; // a newer state, held back while the host is typing an amount
const typing = () => { const a = document.activeElement; return a && a.tagName === "INPUT" && $("#app").contains(a) && a.value !== ""; };
function draw(s) { lastRaw = stable(s); waiting = null; lastState = s; render(s); enterIfChanged(`${s.number}:${s.phase}:${s.item?.stage ?? ""}:${tab}`, anim); }
document.addEventListener("focusout", () => setTimeout(() => { if (waiting && !typing()) draw(waiting); }, 0));
const conn = connectionNote(4000);
async function refresh() {
  try {
    const s = await api(`/api/sessions/${id}`);
    conn.ok();
    syncClock(s.timer);
    const listChanged = tab === "outline" ? await loadOutline() : false; // the list moves with the game
    if (stable(s) === lastRaw && !listChanged) return; // nothing changed: leave the page alone
    if (typing()) { waiting = s; return; }
    draw(s);
  } catch (e) {
    if (e.status === 401) { location.href = "/auth/login"; return; }
    lastRaw = ""; waiting = null; setTimeout(refresh, 3000); // forget what was drawn so the next good fetch redraws, and try again soon
    // Once the console has been drawn, a failed refresh must not take it away: the buttons stay, and a small note says we are reconnecting.
    if (lastState) conn.failed(); else mount($("#app"), h("p", { class: "err" }, e.message));
  }
}
refresh();
live(`/api/sessions/${id}/events`, refresh);
keepAwake();
