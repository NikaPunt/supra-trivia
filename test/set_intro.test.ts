import { test } from "node:test";
import assert from "node:assert/strict";
import { act, deckView, hostView, joinPlayer, newGame, playerView, reviveGame, submit } from "../src/game.js";
import { roundsSchema } from "../src/modules/index.js";
// @ts-expect-error plain browser module with no types
import { readiness, roundSummary } from "../public/js/ready.js";

// The slide before a confidence set: its themes and values, shown before the first question opens.

const t = (q: string) => ({ type: "text_qa", config: { question: q, answers: ["a"], points: 4 } });
const conf = (q: string, theme?: string, section = "Set") => ({ type: "confidence", section, config: { question: q, answers: ["secret " + q], poolValues: [200, 800, 400], ...(theme === undefined ? {} : { theme }) } });
const start = (rounds: object[], extra: object = {}) => {
  const g = newGame({ hostEmail: "h@example.com", triviaId: "t", title: "T", rounds: roundsSchema.parse(rounds), code: "ABCDE", maxGuesses: 3, timeLimit: 60, ...extra });
  const ann = joinPlayer(g, "Ann").player;
  act(g, { action: "begin" });
  return { g, ann };
};
const through = (g: any) => { for (const a of ["close", "reveal"] as const) act(g, { action: a }); if (hostView(g).scoresDue) act(g, { action: "scores" }); act(g, { action: "next" }); };

test("a set with themes opens on its slide, with no clock, no answers and nothing of the question sent out", () => {
  const { g, ann } = start([{ title: "R", modules: [t("first"), conf("one", " Music "), conf("two"), conf("three", "Food")] }]);
  assert.equal(playerView(g, ann.id).item!.stage, undefined);
  through(g);
  for (const v of [playerView(g, ann.id), deckView(g)]) {
    assert.equal(v.item!.stage, "intro");
    assert.deepEqual((v.item as any).intro, { themes: ["Music", null, "Food"], values: [800, 400, 200] });
    assert.equal(v.timer, null);
    assert.doesNotMatch(JSON.stringify(v), /secret one|"one"|"two"|"three"/);
  }
  assert.equal(playerView(g, ann.id).stake, null);
  assert.equal((hostView(g).item!.public as any).question, "one", "the host can read the first question");
  assert.throws(() => submit(g, ann.id, { text: "x", bet: 800 }), /has not started/);
  for (const [a, why] of [["close", /start the set/], ["pause", /start the set/], ["reveal", /close/], ["showclue", /no wager/]] as const) assert.throws(() => act(g, { action: a }), why);

  act(g, { action: "startset" });
  const v = playerView(g, ann.id);
  assert.equal(v.item!.stage, undefined);
  assert.equal((v.item!.public as any).question, "one");
  assert.equal((v.item!.public as any).theme, "Music");
  assert.ok(v.timer?.deadline, "the clock starts with the question");
  assert.throws(() => act(g, { action: "startset" }), /no set waiting/);
  submit(g, ann.id, { text: "secret one", bet: 800 });
  through(g);
  assert.equal(g.setIntro, false, "only the first question of a set has the slide");
  assert.equal((playerView(g, ann.id).item!.public as any).question, "two");
});

test("a set without themes plays as it always has, and each set gets its own slide", () => {
  const { g } = start([{ title: "R", modules: [conf("a", ""), conf("b", "  "), conf("c", "Film", "Other"), conf("d", "TV", "Other")] }, { title: "S", modules: [conf("e", "Art", "Other")] }]);
  assert.equal(g.setIntro, false);
  assert.ok(g.deadline);
  through(g); assert.equal(g.setIntro, false);
  through(g); assert.deepEqual((deckView(g).item as any).intro.themes, ["Film", "TV"]);
  act(g, { action: "startset" });
  through(g); through(g);
  assert.deepEqual((deckView(g).item as any).intro.themes, ["Art"], "a new round is a new set");
});

test("the slide can be the first thing in a game, survives a restart, and can be stepped back from and ended on", () => {
  const { g } = start([{ title: "R", modules: [conf("a", "Film"), conf("b", "TV"), t("x"), conf("c", "Art")] }]);
  assert.equal(g.setIntro, true);
  const back = reviveGame(JSON.parse(JSON.stringify(g)));
  assert.equal(back.setIntro, true);
  assert.equal(back.deadline, null);
  act(g, { action: "startset" }); through(g); through(g); through(g);
  assert.equal(g.setIntro, true);
  assert.equal(hostView(g).canUndo, true);
  act(g, { action: "undo_next" });
  assert.deepEqual([g.cursor, g.phase, g.setIntro], [2, "revealed", false]);
  act(g, { action: "next" });
  assert.equal(g.setIntro, true, "and the slide comes back");
  act(g, { action: "end" });
  assert.deepEqual([g.phase, g.setIntro], ["ended", false]);
});

test("a game saved before the slide existed carries on at the question it was on", () => {
  const { g } = start([{ title: "R", modules: [conf("a", "Film"), conf("b", "TV")] }]);
  const old = JSON.parse(JSON.stringify(g));
  delete old.setIntro;
  assert.equal(reviveGame(old).setIntro, false);
});

test("a practice run passes through the slide", () => {
  const { g } = start([{ title: "R", modules: [conf("a", "Film"), conf("b", "TV")] }], { practice: true });
  act(g, { action: "startset" });
  act(g, { action: "close" });
  assert.equal(g.answers.length, 2);
});

test("the builder's checks: the slide takes time, half-filled themes and a theme that gives the answer away are pointed out", () => {
  const set = (...themes: string[]) => ({ title: "R", modules: themes.map((th, i) => conf("q" + i, th)) });
  const with_ = roundSummary(set("A", "B", "C"), { timeLimit: 60 }), without = roundSummary(set("", "", ""), { timeLimit: 60 });
  assert.equal(with_.minutes - without.minutes, 1);
  const says = (...themes: string[]) => readiness({ title: "T", settings: { maxGuesses: 3, timeLimit: 60 }, rounds: [set(...themes)] });
  const text = (r: any) => r.warnings.map((w: any) => w.text).join("\n");
  assert.match(text(says("A", "", "C")), /question 2: the other questions/);
  assert.doesNotMatch(text(says("", "", "")), /slide/);
  assert.doesNotMatch(text(says("A", "B", "C")), /slide|contains the answer/);
  assert.match(text(says("The secret q0 of it", "B", "C")), /contains the answer/);
  assert.ok(says("A", "B", "C").rules.some((x: string) => /Start the set/.test(x)));
});
