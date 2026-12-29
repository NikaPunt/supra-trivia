// Paints the pictures in public/img/tavern for the Pirosmani look: node tools/paint-tavern.mjs
// Each shape is a flat fill with short strokes of lighter and darker paint inside it, and never an outline.
// The strokes come from a fixed seed, so running it again gives the same files.
import { writeFileSync } from "node:fs";
const out = (name, svg) => writeFileSync(new URL(`../public/img/tavern/${name}.svg`, import.meta.url), svg);
const K = "#0d0c0b", O = "#c88a3b", OL = "#e3b36a", W = "#6e141a", WL = "#a33a32", C = "#e6dfcd", G = "#4e5d48", GL = "#74836a";
let seed = 41, n = 0;
const R = (a, b) => { seed = (seed * 16807) % 2147483647; return +(a + ((b - a) * seed) / 2147483647).toFixed(1); };
const F = (a, b) => { seed = (seed * 16807) % 2147483647; return +(a + ((b - a) * seed) / 2147483647).toFixed(2); };
const strokes = (tones, [x0, y0, x1, y1], o = {}) => { const l = o.len || 12; let s = "";
  for (let i = 0; i < (o.n || 30); i++) { const [t, a, b] = tones[i % tones.length], y = R(y0, y1), x = R(x0 + (x1 - x0) * a, x0 + (x1 - x0) * b);
    s += `<path d="${o.flat ? `M${+(x - l).toFixed(1)} ${y}q${l} ${R(-3, 3)} ${2 * l} ${R(-2, 2)}` : `M${x} ${+(y - l).toFixed(1)}q${R(-3, 3)} ${l} ${R(-2, 2)} ${2 * l}`}" stroke="${t}" stroke-width="${R(1.2, o.w || 4)}" stroke-opacity="${F(0.3, 0.75)}"/>`; }
  return s; };
const paint = (d, base, tones, box, o) => { const id = `p${++n}`; return `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="${base}"/><g clip-path="url(#${id})" fill="none" stroke-linecap="round">${strokes(tones, box, o)}</g>`; };
const box = (x, y, w, h) => `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
const slab = (x, y, w, h, c, a, b, k = 40, len = 20) => paint(box(x, y, w, h), c, [[a, 0, 1], [b, 0, 1]], [x, y, x + w, y + h], { n: k, len, flat: 1, w: 5 });
const at = (x, y, k, s, r = 0) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${k})">${s}</g>`;
const ln = (d, c, w, o = 1) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-opacity="${o}" stroke-linecap="round"/>`;
const WOB = `<filter id="w" x="-2%" y="-2%" width="104%" height="104%"><feTurbulence type="fractalNoise" baseFrequency=".05" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="2" xChannelSelector="R" yChannelSelector="G"/></filter>`;
const svg = (w, h, s, { wob = true, stretch = false } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${stretch ? ' preserveAspectRatio="none"' : ""}>${wob ? `${WOB}<g filter="url(#w)">${s}</g>` : s}</svg>`;

// Surfaces that repeat without a seam: a stroke that runs off the right edge comes back in on the left.
const tile = (name, base, tones, count, op) => { const T = 360; let s = `<rect width="${T}" height="${T}" fill="${base}"/>`;
  for (let i = 0; i < count; i++) { const x = R(0, T), y = R(5, T - 5), l = R(20, 90), w = R(1, 5), o = op * F(0.6, 1), c = tones[i % tones.length];
    for (const dx of x + l > T - 4 ? [0, -T] : x < 4 ? [0, T] : [0]) s += ln(`M${+(x + dx).toFixed(1)} ${y}h${l}`, c, w, +o.toFixed(2)); }
  out(name, svg(T, T, s, { wob: false })); };
tile("linen", "#ece4d2", ["#d8cdb4", "#f7f1e3"], 120, 0.5);
tile("evening", "#2c2219", ["#3b2e22", "#211910"], 130, 0.7);
tile("cloth", K, ["#1f1c19", "#171513"], 90, 0.9);
tile("chalk", "#171614", ["#2b2925", "#211f1b"], 90, 0.6);

// Things on the shelf, each standing on 0,0.
const jug = (b, l, d) => paint("M-17 0C-26-6-28-30-16-44H16C28-30 26-6 17 0Z", b, [[l, 0.12, 0.5], [d, 0.72, 1]], [-25, -44, 25, 0], { n: 44, len: 9, w: 5 }) + paint("M-6-46L-7-58H7L6-46Z", b, [[l, 0.1, 0.5], [d, 0.7, 1]], [-7, -58, 7, -46], { n: 10, len: 6 })
  + `<path d="M-9-61q9-4 18 0q-9 4-18 0Z" fill="${l}"/>` + ln("M20-39c11 0 11 13 3 17", b, 3.4) + ln("M-12-34q-4 10-1 20", "#fff3d0", 2, 0.8);
const wine = () => jug("#7d1a20", WL, "#33090d"), gold = () => jug("#a87030", OL, "#4a2f0e");
const loaf = () => paint("M-30 0C-24-17 24-17 30 0Z", "#9a6430", [["#dcab6c", 0.1, 0.7], ["#5a3414", 0.6, 1]], [-30, -14, 30, 0], { flat: 1, n: 26, len: 9 }) + ln("M-16-10l4 9M-4-13l4 12M8-11l4 11", K, 2.4);
const BUN = [[-9, -14], [0, -14], [9, -14], [-5, -6], [5, -6], [0, 2]];
const grapes = () => at(0, -6, 1, `<path d="M0-22c8-12 18-9 20-2-8-1-14 0-20 2Z" fill="${GL}"/>` + BUN.map(([a, b]) => `<circle cx="${a}" cy="${b}" r="4.500" fill="#6d2a3a"/>` + ln(`M${a - 2.4} ${b - 0.6}q.6-2.200 2.400-2.400`, "#dcbcbc", 1.3)).join(""));

// The top of the garden wall, with the vine growing along it. It repeats sideways.
const leaf = (x, y, k, r) => at(x, y, k, paint("M0 0C-14-4-18-16-10-24C-6-20-3-24 0-30C3-24 6-20 10-24C18-16 14-4 0 0Z", G, [[GL, 0, 0.7], ["#2f3a2b", 0.4, 1]], [-16, -30, 16, 0], { n: 16, len: 6 }), r);
const bunch = (x, y, k) => at(x, y, k, ln("M0-8V0", "#6b4a26", 2) + [[-10, 4], [0, 3], [10, 4], [-5, 12], [5, 12], [0, 20]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="5" fill="#6d2a3a"/>` + ln(`M${a - 2.4} ${b - 0.8}q.6-2.200 2.400-2.400`, "#dcbcbc", 1.4)).join(""));
{ const P = 480; let s = `<rect width="${P}" height="112" fill="${K}"/>` + strokes([["#1f1c19", 0.08, 0.92], ["#171513", 0.08, 0.92]], [0, 2, P, 100], { n: 60, len: 24, flat: 1, w: 5 }).replace(/<path/g, '<path fill="none" stroke-linecap="round"');
  for (let i = 0; i < 12; i++) s += slab(i * 40 + 1, 106 + (i % 3) * 1.5, 38, 14, "#b9a27c", "#d6c4a0", "#8d7650", 14);
  s += ln("M0 108Q40 94 90 107T180 105T270 107T360 104T480 108", "#7a5a32", 2.6);
  for (const [x, y, k] of [[74, 113, 0.7], [205, 114, 0.62], [328, 112, 0.7], [418, 114, 0.6]]) s += bunch(x, y, k);
  for (const [x, y, r] of [[22, 108, 12], [52, 104, -20], [92, 107, 165], [120, 105, 8], [176, 106, -15], [190, 106, 170], [232, 107, 14], [292, 106, -12], [312, 105, 168], [350, 105, 10], [398, 105, -16], [434, 107, 172], [456, 107, 14]]) s += leaf(x, y, 0.78, r);
  out("wall-top", svg(P, 142, s, { wob: false })); }
{ let s = ln("M30 0Q14 34 34 74T26 150M52 0Q70 26 58 60", "#7a5a32", 2.4) + bunch(26, 152, 0.95) + bunch(58, 66, 0.8) + bunch(14, 60, 0.7);
  for (const [x, y, r] of [[28, 12, -50], [52, 14, 40], [22, 40, -70], [36, 62, 70], [62, 40, 80], [34, 92, 60], [26, 112, -65], [34, 134, 75]]) s += leaf(x, y, 0.9, r);
  out("vine", svg(92, 186, s)); }

// Boards, signs and buttons are stretched by border-image, so only their edges keep their size.
out("frame", svg(160, 160, slab(0, 0, 160, 14, "#5a3a1e", "#83582f", "#38220f", 50) + slab(0, 146, 160, 14, "#5a3a1e", "#83582f", "#38220f", 50)
  + paint(box(0, 8, 14, 144), "#5a3a1e", [["#83582f", 0, 1], ["#38220f", 0, 1]], [0, 8, 14, 152], { n: 40, len: 20, w: 4 }) + paint(box(146, 8, 14, 144), "#5a3a1e", [["#83582f", 0, 1], ["#38220f", 0, 1]], [146, 8, 160, 152], { n: 40, len: 20, w: 4 }), { wob: false }));
const notch = (x, y, w, h, r) => `M${x + r} ${y}H${x + w - r}Q${x + w - r} ${y + r} ${x + w} ${y + r}V${y + h - r}Q${x + w - r} ${y + h - r} ${x + w - r} ${y + h}H${x + r}Q${x + r} ${y + h - r} ${x} ${y + h - r}V${y + r}Q${x + r} ${y + r} ${x + r} ${y}Z`;
const button = (name, c, a, b, e) => out(name, svg(200, 56, paint(notch(1, 1, 198, 54, 9), c, [[a, 0, 1], [b, 0, 1]], [0, 0, 200, 56], { n: 52, len: 26, flat: 1, w: 6 }) + `<path d="${notch(6, 6, 188, 44, 8)}" fill="none" stroke="${e}" stroke-width="1.800"/>`, { wob: false }));
button("button-main", O, OL, "#b0762c", W);
button("button-plain", "#243447", "#3d536c", "#1a2635", O);
out("rope", svg(200, 34, ln("M100 6L22 33M100 6L178 33", "#7a6347", 2.4) + `<circle cx="100" cy="6" r="4" fill="#38220f"/>`, { wob: false }));

// The opening with quiet food in it. The dark wash over the food keeps it behind the words.
const wash = (x, y, w, h, o) => `<path d="${box(x, y, w, h)}" fill="${K}" opacity="${o}"/>`;
const plank = (x, y, w, h) => slab(x, y, w, h, "#6b4526", "#94643a", "#3f2612", Math.round(w / 9));
out("shelf", svg(360, 104, slab(12, 0, 336, 94, K, "#1f1c19", "#171513", 34) + at(62, 92, 1.15, wine()) + at(140, 92, 0.95, loaf()) + at(222, 92, 1.1, grapes()) + at(296, 92, 1.15, gold()) + wash(12, 0, 336, 92, 0.24) + plank(0, 91, 360, 12)));
out("food-left", svg(190, 170, at(56, 168, 2.3, wine()) + at(146, 168, 1.35, loaf())));
out("food-right", svg(190, 170, at(40, 168, 1.6, grapes()) + at(128, 168, 2.3, gold())));
out("counter", svg(900, 30, plank(0, 2, 900, 26), { stretch: true }));

// The feast, for the scores: the same food, but plenty of it and in full light.
const FISH = "M-30-10C-18-24 8-24 18-11L32-20L30-1L18-9C8 2-18 2-30-10Z";
const fish = () => `<ellipse cx="0" cy="-2" rx="42" ry="5" fill="#cfc6b0"/>` + paint(FISH, "#7d8b8c", [["#c3cbc4", 0.1, 0.8], ["#3d4a50", 0, 1]], [-30, -22, 32, 2], { n: 30, len: 7, flat: 1 }) + `<circle cx="-21" cy="-12" r="2" fill="${K}"/>`;
const cheese = () => paint("M-24 0V-14Q0-24 24-14V0Z", "#d9b765", [["#f0d995", 0.05, 0.6], ["#a07a35", 0.6, 1]], [-24, -22, 24, 0], { n: 26, len: 7, flat: 1 });
const spread = () => [[70, 2.1, wine], [168, 1.6, loaf], [262, 1.7, grapes], [350, 1.6, gold], [462, 1.7, fish], [566, 1.5, cheese], [650, 1.4, wine], [752, 1.7, loaf], [850, 1.8, grapes], [946, 1.5, fish], [1034, 1.5, cheese], [1122, 2.1, gold]];
const row = (y) => spread().map(([x, k, f]) => at(x, y, k, f())).join("");
out("feast-table", svg(1200, 196, row(150) + paint("M10 148Q600 140 1190 148L1184 196H16Z", C, [["#978d77", 0, 1], ["#fffaf0", 0, 1], ["#cfc6b0", 0, 1]], [10, 142, 1190, 198], { n: 170, len: 26, flat: 1, w: 7 })));
out("feast-shelf", svg(360, 104, slab(12, 0, 336, 94, K, "#1f1c19", "#171513", 34) + [[52, 1.1, wine], [104, 0.85, loaf], [152, 0.95, grapes], [204, 0.85, fish], [254, 0.8, cheese], [308, 1.1, gold]].map(([x, k, f]) => at(x, 92, k, f())).join("") + plank(0, 91, 360, 12)));
tile("cobalt", "#243447", ["#2d4058", "#1a2635"], 110, 0.8);
out("frame-sign", svg(160, 160, [[0, 0, 160, 9], [0, 151, 160, 9], [0, 0, 9, 160], [151, 0, 9, 160]].map(([x, y, w, h]) => paint(box(x, y, w, h), O, w > h ? [[OL, 0, 1], ["#a56c26", 0, 1]] : [["#a56c26", 0, 1], [OL, 0, 1]], [x, y, x + w, y + h], { n: 26, len: 20, w: 4, flat: w > h ? 1 : 0 })).join(""), { wob: false }));

// Between rounds the counter is half full: more than during a question, less than at the end.
out("half-counter", svg(1200, 150, [[80, 2.1, wine], [190, 1.6, loaf], [286, 1.6, grapes], [900, 1.6, fish], [1000, 1.5, cheese], [1110, 2.1, gold]].map(([x, k, f]) => at(x, 149, k, f())).join("")));

// Paused: a bear has walked in on the supra. He leans on the counter with his paws over the edge and looks at you.
const oval = (rx, ry) => `M${-rx} 0A${rx} ${ry} 0 1 1 ${rx} 0A${rx} ${ry} 0 1 1 ${-rx} 0Z`;
const FUR = [["#8f6040", 0.05, 0.75], ["#452917", 0.3, 1], ["#7d5237", 0, 1]];
const fur = (rx, ry, base, count) => paint(oval(rx, ry), base, FUR, [-rx, -ry, rx, ry], { n: count, len: 9, w: 4.5 });
const eye = (x) => at(x, -242, 1, `<path d="${oval(14, 8.5)}" fill="#f3ecdc"/><circle r="8" fill="${K}"/><circle cx="-2.500" cy="-3" r="1.900" fill="#f3ecdc"/>` + ln("M-15-6Q0-15 15-6", "#3a2213", 3.5));
// Chest, shoulders and arms are one body: the arms come down from the shoulders, bend at the counter and hang over its edge.
const BODY = "M-130 22C-146-24-150-104-104-142C-78-164-44-176 0-176C44-176 78-164 104-142C150-104 146-24 130 22C120 40 82 40 74 22C66 6 72-6 70 0H-70C-72-6-66 6-74 22C-82 40-120 40-130 22Z";
const tufts = (list, c, w, o) => list.map(([x, y, dx, dy]) => ln(`M${x} ${y}q${dx * 0.5 + 2} ${dy * 0.4} ${dx} ${dy}`, c, w, o)).join("");
const both = (list) => list.flatMap(([x, y, dx, dy]) => [[x, y, dx, dy], [-x, y + 3, -dx, dy]]);
const paw = (x) => at(x, 17, 1, paint("M-34-8C-38 10-30 25-20 25C-15 28-9 28-5 25C-1 28 6 28 10 25C22 27 36 12 33-8C24-24-24-24-34-8Z", "#7b4f34", [["#9a6a48", 0.05, 0.75], ["#4d2e1a", 0.3, 1]], [-34, -22, 34, 27], { n: 34, len: 6, w: 3.5 })
  + ln("M-17 9q-1 8-1 15M-1 10q0 8 0 15M15 9q1 8 0 14", "#2f1b0f", 2.6, 0.85) + ln("M-25 19l-1 7M-10 21v7M7 21v7M23 18l1 7", "#e6dfcd", 3, 0.9));
const bear = () => paint(BODY, "#6d442b", [["#8a5b3c", 0.04, 0.8], ["#4a2c19", 0.05, 1], ["#7a4f35", 0, 1]], [-148, -176, 148, 40], { n: 260, len: 11, w: 5 })
  // the hollow of the chest, dark where the arms stand in front of it and fading out toward the shoulders
  + `<linearGradient id="chest" x1="0" y1="1" x2="0" y2="0"><stop offset=".15" stop-color="#321c0e" stop-opacity=".75"/><stop offset="1" stop-color="#321c0e" stop-opacity="0"/></linearGradient><path d="M-66 0C-74-34-66-80-40-116C-16-130 16-130 40-116C66-80 74-34 66 0Z" fill="url(#chest)"/>`
  + tufts(both([[64, -8, -8, -24], [68, -30, -10, -24], [66, -52, -12, -22], [56, -20, -6, -20], [54, -46, -9, -20]]), "#3a2212", 5, 0.75)
  + tufts(both([[78, -14, -5, -26], [80, -44, -8, -26]]), "#8a5b3c", 4, 0.7)
  + tufts(both([[14, -20, 0, 18], [30, -42, 1, 20], [8, -62, 0, 20], [36, -78, 0, 18], [18, -88, 0, 16]]), "#7a4f35", 4, 0.55)
  // the shoulders catch the light
  + tufts(both([[128, -84, -8, -26], [116, -114, -16, -20], [96, -138, -22, -12], [136, -50, -3, -26], [122, -70, -9, -24], [106, -104, -14, -20]]), "#a5734f", 4, 0.6)
  + `<path d="M-60-168Q0-112 60-168L50-178H-50Z" fill="#2a180d" fill-opacity=".6"/>` + paw(-102) + paw(102)
  + [-61, 61].map((x) => at(x, -276, 1, fur(23, 23, "#6b4229", 22) + `<path d="${oval(11, 11)}" fill="#3f2616"/>`)).join("")
  + at(0, -226, 1, fur(80, 76, "#74492f", 150))
  + tufts(both([[70, -190, -4, 14], [56, -172, -4, 14], [38, -160, -3, 13], [18, -153, -2, 12], [77, -212, 0, 14]]), "#4a2c19", 4.5, 0.8)
  + at(0, -190, 1, paint(oval(33, 38), "#b97c58", [["#d6a27c", 0.1, 0.7], ["#94593a", 0.5, 1]], [-33, -38, 33, 38], { n: 34, len: 6, w: 3.5 }))
  + `<path d="M-16-206Q0-211 16-206Q9-192 0-190Q-9-192-16-206Z" fill="${K}"/>` + ln("M0-190V-172M-17-167Q0-178 17-168", K, 3.4) + eye(-29) + eye(29);
const lying = (x, k, f, r) => at(x, -21 * k, k, f(), r);
const loose = (...xs) => xs.map(([x, y]) => at(x, y, 1.5, `<circle r="4.500" fill="#6d2a3a"/>` + ln("M-2.400-.6q.6-2.200 2.400-2.400", "#dcbcbc", 1.3))).join("");
const spill = (x) => `<path d="M${x - 62}-3Q${x} -10 ${x + 58}-3L${x + 40} 3Q${x + 37} 22 ${x + 33} 24T${x + 26} 4L${x - 8} 4Q${x - 11} 32 ${x - 16} 34T${x - 23} 4L${x - 50} 3Z" fill="#c88a3b"/>` + ln(`M${x - 40}-3h60`, "#e3b36a", 2.4);
out("bear-supra", svg(1200, 480, at(0, 420, 1, at(90, 0, 2, wine()) + at(196, 0, 1.6, loaf(), -9) + loose([256, -7], [276, -7]) + lying(285, 1.8, gold, 84) + spill(415)
  + at(846, 0, 1.6, fish(), 7) + lying(1020, 1.7, wine, -86) + loose([1050, -7]) + at(1088, 0, 1.6, grapes()) + at(1158, 0, 1.4, cheese(), -6) + at(600, 0, 1.24, bear()))));
out("bear-side", svg(1200, 480, at(0, 420, 1, at(70, 0, 1.15, loaf(), -9) + loose([128, -7], [152, -7]) + lying(190, 1.25, wine, 84) + at(330, 0, 1.2, grapes()) + at(430, 0, 1.3, fish(), 6) + lying(530, 1.25, gold, 84) + spill(650) + at(985, 0, 1.24, bear()))));
out("bear-shelf", svg(360, 214, slab(12, 0, 336, 184, K, "#1f1c19", "#171513", 60) + plank(0, 180, 360, 12) + at(0, 181, 1, at(40, 0, 1, wine()) + lying(268, 0.85, gold, 84) + at(84, 0, 0.62, loaf(), -8) + loose([330, -7], [343, -7]) + at(180, 0, 0.56, bear()))));

// The toastmaster at the end of the game: full face, heavy brows, and the horn held up. His coat is one shape with the raised arm.
const COAT = "M-80 290C-84 214-78 168-34 146L-18 140L0 154L18 140C36 146 52 142 64 132L86 110L89 70H119C124 100 126 122 119 136C108 160 90 176 76 190C70 220 72 250 74 290Z";
const HEAD = "M-28 84C-30 56 30 56 28 84C30 112 20 138 0 140C-20 138-30 112-28 84Z";
const look = (x) => `<path d="M${x - 9} 91q9-9 18 0q-9 7-18 0Z" fill="${C}"/><circle cx="${x}" cy="90" r="4.300" fill="${K}"/><circle cx="${x - 1.3}" cy="88.500" r="1.100" fill="${C}"/>` + ln(`M${x - 9} 91q9-10 18 0`, K, 2) + ln(`M${x - 7} 97q7 4 14 0`, "#7d5636", 1.6, 0.8);
const guest = ({ coat, light, dark }) => paint(COAT, coat, [[light, 0.02, 0.6], [dark, 0.3, 1], [coat, 0, 1], [light, 0.75, 1]], [-84, 68, 126, 290], { n: 170, len: 12, w: 4.5 })
  + tufts([[-46, 178, -6, 40], [-42, 214, -4, 40], [66, 178, 14, -14], [82, 158, 14, -16], [98, 128, 4, -22]], dark, 4.5, 0.9) + tufts([[-60, 164, -10, 30], [-70, 200, -4, 34], [30, 148, 24, -6], [92, 104, 1, -24]], light, 4, 0.8)
  + paint("M-15 120H15L17 144L0 160L-17 144Z", "#8f6641", [["#7d5636", 0, 1], ["#a87c52", 0.1, 0.5]], [-17, 120, 17, 160], { n: 14, len: 6 }) + paint("M-18 140L0 184L18 140L0 156Z", C, [["#fffaf0", 0, 0.5], ["#978d77", 0.5, 1]], [-18, 140, 18, 184], { n: 14, len: 6 })
  + [-1, 1].map((d) => [0, 1, 2, 3, 4].map((i) => ln(`M${d * (20 + i * 6)} ${186 - i * 1.5}v13`, C, 3.4, 0.9) + ln(`M${d * (20 + i * 6)} ${185 - i * 1.5}v2`, OL, 3.6)).join("")).join("")
  // the horn, then the hand around it
  + paint("M74 14C82 50 102 74 146 78C128 62 116 38 113 4Z", "#d9cfb4", [["#fffaf0", 0.05, 0.6], ["#978d77", 0.4, 1]], [74, 4, 146, 78], { n: 34, len: 8, w: 4 }) + ln("M75 15L112 5", O, 8) + ln("M77 13L110 4", OL, 2.6)
  + paint("M88 74C82 62 84 46 94 42C106 38 120 44 121 56C122 66 120 72 118 76Z", "#c49a70", [["#e2c19a", 0.05, 0.6], ["#7d5636", 0.6, 1]], [82, 40, 122, 76], { n: 20, len: 5, w: 3.5 }) + ln("M90 50q12-4 26 0M88 58q14-4 30 0M89 66q14-3 29 0", "#7d5636", 1.8, 0.8)
  + ln("M-29 88q-6 6 1 16M29 88q6 6-1 16", "#7d5636", 5)
  + paint(HEAD, "#c49a70", [["#e2c19a", 0.15, 0.55], ["#7d5636", 0.72, 1], ["#c49a70", 0.1, 0.8], ["#7d5636", 0, 0.1]], [-28, 64, 28, 140], { n: 64, len: 7, w: 4 })
  + paint("M-34 70C-32 28 32 28 34 70C12 60-12 60-34 70Z", "#2a2523", [["#5b5148", 0.05, 0.6], ["#3c3530", 0, 1]], [-34, 34, 34, 70], { n: 34, len: 8 })
  + look(-13) + look(13) + ln("M-24 82q10-7 20-1M4 81q10-6 20 1", K, 4) + ln("M2 86q5 14 3 20q-5 4-10 0", "#7d5636", 2.4) + ln("M-2 88v14", "#e2c19a", 3, 0.8)
  + `<path d="M0 113C-10 108-20 114-28 122C-16 124-6 123 0 119C6 123 16 124 28 122C20 114 10 108 0 113Z" fill="${K}"/>` + ln("M-18 118q8-4 15-2", "#38322d", 1.6) + ln("M-6 126h12", WL, 3);
const tamada = () => guest({ coat: "#3a3634", light: "#6d655c", dark: "#1d1a19" });
out("tamada", svg(240, 296, at(88, 0, 1, tamada())));
out("feast-shelf", svg(360, 214, slab(12, 0, 336, 204, K, "#1f1c19", "#171513", 60) + at(172, 22, 0.66, tamada()) + [[46, 1.15, wine], [104, 0.85, loaf], [150, 0.85, grapes], [212, 0.85, fish], [262, 0.8, cheese], [314, 1.1, gold]].map(([x, k, f]) => at(x, 202, k, f())).join("") + plank(0, 201, 360, 12)));

// An empty list is an empty counter: a giraffe puts her head in to see whether there is anything to eat.
const HIDE = [["#e0b070", 0.02, 0.7], ["#96652c", 0.3, 1], ["#d09a52", 0, 1]];
const patches = (list) => list.map(([x, y, a, b, r]) => at(x, y, 1, `<path d="M${-a} ${-b * 0.3}L${-a * 0.3} ${-b}L${a * 0.8} ${-b * 0.7}L${a} ${b * 0.4}L${a * 0.2} ${b}L${-a * 0.8} ${b * 0.7}Z" fill="#74431f" stroke="#74431f" stroke-width="3" stroke-linejoin="round"/>` + ln(`M${-a * 0.4} ${-b * 0.3}l${a * 0.7} ${b * 0.1}`, "#9a6234", 2.4, 0.8), r)).join("");
const giraffeHead = () => [-1, 1].map((d) => `<g transform="scale(${d} 1)">` + paint("M16-34C28-52 46-52 54-44C46-30 30-24 18-26Z", "#c48c45", HIDE, [16, -52, 54, -24], { n: 12, len: 5, w: 3 }) + ln("M26-36q10-7 19-7", "#6b3f1e", 4, 0.7) + ln("M9-42L11-60", "#b07a38", 6) + `<circle cx="11" cy="-62" r="5" fill="#2f1b0f"/></g>`).join("")
  + paint("M-23-28C-27-6-17 8-16 24C-14 44 14 44 16 24C17 8 27-6 23-28C16-46-16-46-23-28Z", "#cb944d", HIDE, [-25, -44, 25, 40], { n: 60, len: 7, w: 4 }) + patches([[0, -31, 7, 5, 8], [-6, -12, 4, 5, 20], [8, -8, 4, 5, -10]])
  + paint("M-16 20C-20 32-12 43 0 43S20 32 16 20C10 12-10 12-16 20Z", "#dfc69d", [["#f3e3c4", 0.1, 0.6], ["#a98757", 0.5, 1]], [-18, 14, 18, 43], { n: 22, len: 5, w: 3 }) + ln("M-7 24q2-3 4 0M3 24q2-3 4 0", "#3a2213", 2.8) + ln("M-9 35Q0 31 9 35", "#3a2213", 2.4)
  + [-15, 15].map((x) => at(x, -14, 1, `<path d="M-8 1q8-10 16 0q-8 7-16 0Z" fill="#f3ecdc"/><circle r="4.600" cy="-.6" fill="${K}"/><circle cx="-1.500" cy="-2.200" r="1.200" fill="#f3ecdc"/>` + ln("M-9 0q9-11 18 0", "#2f1b0f", 2.6) + ln(x < 0 ? "M-8-2l-5-4M-5-5l-3-5" : "M8-2l5-4M5-5l3-5", "#2f1b0f", 1.8))).join("");
const NECK = "M148 66C164 34 226 12 352 3V84C284 58 216 56 173 88Z"; // narrow behind the head, wide toward the shoulders
out("giraffe", svg(360, 214, `<clipPath id="open"><path d="${box(12, 0, 336, 196)}"/></clipPath>` + slab(12, 0, 336, 196, K, "#1f1c19", "#171513", 60) + `<g clip-path="url(#open)">` + paint(NECK, "#cb944d", HIDE, [138, 6, 352, 104], { n: 130, len: 12, flat: 1, w: 5 }) + patches([[184, 54, 6, 5, -30], [203, 48, 7, 6, -20], [222, 32, 8, 5, 0], [230, 49, 9, 5, 0], [252, 26, 10, 7, 8], [262, 47, 11, 6, 0], [288, 24, 12, 8, 14], [299, 50, 12, 8, 6], [326, 22, 12, 9, 0], [334, 56, 12, 9, 12]]) + ln("M158 50Q212 12 352 4", "#6b3f1e", 5, 0.9) + at(154, 98, 1.05, giraffeHead(), 5) + "</g>" + plank(0, 193, 360, 12) + at(262, 191, 1, `<path d="M-3 0l3-2 4 1-1 2Z" fill="#dcab6c"/><path d="M12 1l2-2 3 1-1 1.500Z" fill="#9a6430"/><path d="M-18 1l2-1.500 2 1Z" fill="#dcab6c"/>`)));
// The top of a wall without its vine, for the bar above the pages a host works on.
{ let s = ""; for (let i = 0; i < 8; i++) s += slab(i * 40 + 1, 1 + (i % 3) * 1.2, 38, 13, "#b9a27c", "#d6c4a0", "#8d7650", 14); out("stones", svg(320, 16, s, { wob: false })); }
