import { z } from "zod";
import { ANSWERS_MAX, answerText, QUESTION_MAX, detailFields, frameShape, normalize, type TriviaModule } from "./types.js";

const config = z.object({
  ...frameShape,
  question: z.string().min(1).max(QUESTION_MAX),
  answers: z.array(answerText).min(1).max(ANSWERS_MAX),
  /** What this question is about, listed on the slide before the set starts so teams can plan their values. */
  theme: z.string().max(100).optional(),
  poolId: z.string().min(1).max(30).default("confidence"),
  poolValues: z.array(z.number().positive().max(1000).multipleOf(0.5)).min(2).max(10),
});
const answer = z.object({ text: answerText, bet: z.number() });

/** Removes one occurrence of each used value, so a pool like [8, 6, 4, 2] can be spent once each. */
const remaining = (values: number[], used: number[]) => {
  const left = [...values];
  for (const u of used) {
    const i = left.indexOf(u);
    if (i >= 0) left.splice(i, 1);
  }
  return left;
};

export const confidence: TriviaModule<z.infer<typeof config>, z.infer<typeof answer>> = {
  type: "confidence",
  label: "Confidence set",
  description: "A set of questions that share a pool of point values (e.g. 8, 6, 4, 2). Each player spends each value once, on the questions they feel surest about.",
  fields: [
    { key: "question", label: "Question", kind: "textarea", placeholder: "Born in Ohio and later a US president, he was also a Supreme Court chief justice.\n\nWho is he?" },
    { key: "answers", label: "Answer", kind: "list", help: "the answer first, then any other spellings, one per line" },
    { key: "theme", label: "Theme of this question", kind: "text", optional: true, placeholder: "US presidents", help: "teams see the themes of the whole set, and the values, on a slide before the first question; leave every theme in the set blank to skip the slide" },
    { key: "poolValues", label: "Pool values", kind: "numlist", default: [8, 6, 4, 2], help: "one per line; set by the first question of the run, and shared by the rest" },
    ...detailFields,
  ],
  input: { kind: "text", key: "text" },
  configSchema: config,
  answerSchema: answer,
  pool: (c) => c.poolId.trim().replace(/\s+/g, " ").toLowerCase(),
  stake: (c, used) => ({ key: "bet", label: "Confidence points", options: remaining(c.poolValues, used) }),
  score: (c, a) => (c.answers.some((x) => normalize(x) === normalize(a.text)) ? a.bet : 0),
  points: (c) => Math.max(...c.poolValues),
  fullPoints: (_c, a) => a.bet,
  publicView: (c) => ({ question: c.question, poolId: c.poolId, ...(c.theme?.trim() ? { theme: c.theme.trim() } : {}) }),
  solution: (c) => c.answers[0] ?? "",
};
