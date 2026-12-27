# Design

Four looks, chosen from the **Look** dropdown in the page footer (and in the host header). The choice is remembered on that device only, so the projector, each phone and the host can all use a different one.

| Look | Character |
|---|---|
| **Pirosmani** (default) | Black oilcloth, ochre and midnight blue, the night scene. Follows the device's light setting with a cream tablecloth version |
| **Supper club** | Your 0.1 look refined: warm black, cream and gold, a quiet serif, hairline rules |
| **Paper and ink** | A printed quiz sheet: warm paper, black ink, heavy rules, one vermilion |
| **Game show** | Saturated cobalt, a bright white board, chunky type, rounded shapes |

## The question screen
An open page, no frame: a header line (`Round 1: Hodgepodge · 1/6`), the question as written, and below it a note card about the secret theme. The room code and the player's name sit at the bottom. The same layout is used in all four looks.

## Screen sizes
Checked on every page, in every look, from a 360px phone through tablets and laptops to 1080p and 4K TVs (overflow, tap-target size, text size). The projector view scales with the screen. Tables become stacked rows on phones.

## Reading and pressing
These hold in every look:
- **Contrast.** Text is at least 4.5:1 against what it sits on, including small labels, placeholders, and buttons while hovered or chosen. A test works this out from each look's colours. Disabled controls are the only exception.
- **No fading.** Text is never made quieter with `opacity`; use `--text-2` or `--text-3`. Something that is still to come says so with a badge.
- **Sizes.** Text is at least 12px. Anything you can press is at least 24px each way, and ordinary buttons are about 40px high.

## Buttons
| Button | Used for | At rest | Hovered or chosen |
|---|---|---|---|
| **Primary** | The one next step: Save, Close answers, Lock in | `--accent` with `--accent-ink` | `--accent-hover` |
| **Plain** | Everything else | `--panel-2` with a border | A stronger border |
| **Danger** | Removing, ending, marking wrong | An outline in `--danger` | Filled: `--danger-fill` with `--on-fill` |
| **OK** | Marking right | An outline in `--ok` | Filled: `--ok-fill` with `--on-fill` |

`--danger` and `--ok` are for text and outlines, and the `-fill` versions go behind text. Never write a colour straight into a button rule, because it will be wrong in another look.

## How the builder behaves
**Clicking**
- A click in a text box puts the cursor where you clicked. Nothing draggable may contain a text box (Firefox ignores the click position there), so an open question is dragged by its title row only.
- A click is never lost. Leaving some boxes redraws the page, and that redraw waits until the mouse button is up. In code: a box that redraws when you leave it calls `renderSoon()`, not `render()`.
- A redraw puts back what you were doing: the box or button in use, the place in the text, open sections and hints, resized boxes, and how far the question types were scrolled.

**Scrolling**
- The save bar stays at the top and the question types stay beside the rounds. A panel that scrolls does so in an inner box, never the card itself, because the painted frame would scroll away with it.
- Anything you add (a new question, a duplicate, a round) comes into view with the cursor ready in it.
- The ↑ and ↓ buttons keep the question under the mouse, so pressing again moves the same question on.

**Selecting and moving**
- Every question has a tick box. Shift-click ticks everything in between, and each round has a box for all of its questions. Once something is ticked, clicking a folded question ticks it too, and **Edit** still opens it.
- **Move to round** offers every round and a new one. Dragging one ticked question brings the others along.
- **Points** sets the same value for all the ticked questions or multiplies what they have, and **Duplicate** leaves the copies ticked, ready to move.
- **Confidence set** turns the ticked questions into a real set, and back. A section name never changes how a question plays, so choosing a confidence set's name for ordinary questions leads here instead, and questions that only have the name say so and offer the change.

- A theme written on a confidence question stays with it when the set is made, undone or turned back into ordinary questions and made again.

**Removing and replacing**
- Removing a question asks first, with **Keep it** as the ready choice, so pressing Enter twice never deletes anything.
- Every change to several questions at once, and removing, moving or importing, can be undone for 10 seconds. Importing over existing questions asks first, and a file that is not a trivia changes nothing.
- Nothing changes the saved trivia until you press **Save**.

## Adding a look
Every look sets the same semantic tokens (`--ground`, `--panel`, `--accent`, `--accent-hover`, `--danger-fill`, `--board`, fonts, radius and so on) in one `html[data-design="name"]` block at the end of `public/styles.css`. Add the block, then add the name to `DESIGNS` in `public/js/common.js` and to the pattern in `public/js/theme.js`. Add it to the contrast test in `test/pages.test.ts` too. Another test keeps the stylesheet's braces balanced.

---

## Pirosmani: after Niko Pirosmani

The look takes its cue from the paintings of Niko Pirosmani (ნიკო ფიროსმანი, 1862-1918), the Georgian primitivist who painted shop signs and feast scenes, often on black oilcloth.

| Idea in the paintings | Where it shows up |
|---|---|
| Black oilcloth ground | The base colour (`--ground`), not a "dark mode" afterthought |
| Flat fields of colour: ochre, olive, midnight blue, vermilion, cream | The palette tokens at the top of `public/styles.css`; primary buttons are ochre, danger is vermilion, success is olive |
| The night sky, banded clouds, black birds, the vine pergola and feast table, the man in the red shirt and straw hat | `scene()` in `public/js/common.js`, an original flat SVG shown on the join page and the projector's lobby |
| Feasts, the toastmaster, animals | Small original paintings in `public/js/art.js`: the laid table (a phone's lobby), the toastmaster (final screens), the bear and moon (paused), a still life (scoreboards between rounds), the giraffe (empty lists) |
| Painted signboards | The scoreboard is a midnight-blue sign with an ochre frame, hanging from a beam, and the room code is a small sign. The question itself stays on the open page, where long text reads best |
| The cream tablecloth | The light theme, used automatically when the device is set to light |
| Hand-lettered type | Fraunces (soft, slightly wonky axes) for display, Alegreya Sans for text, Noto Georgian faces for Georgian script |

## Georgian touches (Pirosmani look only)
- "ვიქტორინა" (viktorina, quiz) beside the wordmark.
- "გაუმარჯოს!" (gaumarjos, the toast cry) on the final screens.
- The join page credits the painter: ნიკო ფიროსმანი.
The other three looks show none of this.

## Fonts
All self-hosted from `public/fonts/` (nothing loads from a third party), all SIL Open Font License 1.1: Fraunces, Alegreya Sans, Noto Georgian, and Bricolage Grotesque (Game show). Licence texts are in that folder.

## Changing it
- Colours: the `:root` block at the top of `public/styles.css` (and the light-mode override just below it).
- The scene: the `SCENE` string in `public/js/common.js`. It uses fixed colours on purpose, like a framed painting.
- The painting itself is not reproduced; the scene is original artwork in a similar palette and manner.
