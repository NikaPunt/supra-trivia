import { test } from "node:test";
import assert from "node:assert/strict";
import { getModule, roundsSchema } from "../src/modules/index.js";

test("text_qa ignores case and punctuation", () => {
  const m = getModule("text_qa")!;
  const c = m.configSchema.parse({ question: "Capital of France?", answers: ["Paris"], points: 2 });
  assert.equal(m.score(c, { text: " paris! " }), 2);
  assert.equal(m.score(c, { text: "Lyon" }), 0);
});

test("multiple_choice rejects out-of-range correct index", () => {
  const m = getModule("multiple_choice")!;
  assert.equal(m.configSchema.safeParse({ question: "q", options: ["a", "b"], correct: 2 }).success, false);
  const c = m.configSchema.parse({ question: "q", options: ["a", "b"], correct: 1 });
  assert.equal(m.score(c, { choice: 1 }), 1);
  assert.equal(m.score(c, { choice: 0 }), 0);
});

test("roundsSchema rejects unknown module types and bad config", () => {
  assert.equal(roundsSchema.safeParse([{ title: "r", modules: [{ type: "nope", config: {} }] }]).success, false);
  assert.equal(roundsSchema.safeParse([{ title: "r", modules: [{ type: "text_qa", config: {} }] }]).success, false);
  assert.equal(
    roundsSchema.safeParse([{ title: "r", modules: [{ type: "text_qa", config: { question: "q", answers: ["a"] } }] }]).success,
    true,
  );
});

test("numeric_closest gives points to the nearest guess, ties share", () => {
  const m = getModule("numeric_closest")!;
  const c = m.configSchema.parse({ question: "q", value: 100, points: 3 });
  const r = m.scoreAll!(c, [{ playerId: "a", value: { value: 90 } }, { playerId: "b", value: { value: 110 } }, { playerId: "c", value: { value: 50 } }]);
  assert.deepEqual([r.get("a"), r.get("b"), r.get("c")], [3, 3, 0]);
});

test("a question can list 200 accepted answers, and the last one counts as much as the first", () => {
  const answers = Array.from({ length: 200 }, (_, i) => `animal ${i + 1}`);
  const rounds = (n: string[]) => [{ title: "R", modules: [
    { type: "text_qa", config: { question: "q", answers: n, points: 3 } },
    { type: "confidence", config: { question: "q", answers: n, poolValues: [4, 2] } },
    { type: "wager", config: { question: "q", answers: n, maxWager: 5 } },
    { type: "jeopardy", config: { category: "c", question: "q", answers: n, maxWager: 5 } },
  ] }];
  const saved = roundsSchema.parse(rounds(answers))[0]!.modules;
  assert.equal(getModule("text_qa")!.score(saved[0]!.config, { text: "Animal 200!" }), 3);
  assert.equal(roundsSchema.safeParse(rounds([...answers, "one more"])).success, false);
});
