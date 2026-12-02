# Plinko Wars: Spec and Handoff

## 1. Status

- The code is written. It was **never run, or played**.
- First actions for the next owner:
  1. `npm run dev`. Play one full run.
  2. Tune the balance (see section 8).
- There are no automated tests. Coverage is 0%. The team target is 80%.

## 2. Concept

A browser roguelite. The screen has two parts:

- **Top (story panel):** The hero stands on the left. Foes stand on the right.
- **Bottom (plinko board):** The player drops balls onto a random pegboard.

The plinko result drives the story. A ball that lands in a slot deals damage to the foe. The foe hits back. The run has 3 foes, then a boss. The boss guards a caged captive. Beat the boss to rescue the captive.

## 3. Stack

| Item | Choice |
|------|--------|
| Language | TypeScript 5.6.3 (strict) |
| Build | Vite 6.0.3 |
| Physics | matter-js 0.20.0 |
| Types | @types/matter-js ^0.19.0 |
| Render | HTML canvas 2D (480×920) |
| Art | Pixel grids in code. No image files. |
| Save data | `localStorage` key `plinko-wars-meta` |

## 4. Game rules

### 4.1 Run flow

1. **Title screen.** Spend banked coins on permanent upgrades. Start a run.
2. **Foe 1 to 3.** Fight. After each win: heal 8 HP, then open the shop.
3. **Shop.** 4 random upgrades. Buy with coins. Continue to the next foe.
4. **Boss (foe 4).** Beat it to win.
5. **Run end.** Bank the coins. Return to the title screen.

### 4.2 Combat

- The player clicks to drop a ball. Mouse X sets the drop point.
- At most `MAX_BALLS_IN_PLAY` (5) hero balls the player dropped can be on the board at once. Split copies and foe balls do not count. The player can drop again as soon as one lands. The HUD shows `MAX 5 BALLS IN PLAY` (red while full) and hides the aim ghost while full.
- A ball resolves when it reaches the slots (or after 25 seconds).
- **Damage** = `round(slotValue × (1 + (bumperHits + charges) × bumperBonus) × (1 + slotBonus) × zoneMultiplier)`.
- `charges` is the number of charge gates the hero ball passed (see 4.4). Charges add to bumper hits; the zone multiplier scales the whole result.
- `zoneMultiplier` is the product of the power zones a hero ball entered, capped at ×2 (1 if none). See 4.4.
- On the boss, damage is also multiplied by `bossDamage`.
- Each resolved ball also adds its **points** to coins (`coins` and `totalEarned`).
- Each time the player drops a hero ball (not split copies), the foe drops its own (red) ball 28 frames later. It does not wait for the hero ball to land. The foe skips the drop if either side is dead by then. Rules live in `src/duel.ts`.
- **Foe aim.** The foe aims above the bin it values most. Drop error = `(1 − aim) × ENEMY_AIM_SPREAD` slot widths.
- **Foe bin value** mirrors the hero's on the slot ladder `0, 1, 2, 3, 5, 10`: `0→10, 1→5, 2→3, 3→2, 5→1, 10→0`. Each slot shows both values.
- **Foe damage** = `0` for a foe bin value of 0 (miss), else `max(1, round(foe.damage × foeBinValue × ENEMY_DROP_SCALE × (1 + 0.5 × enrage)) − armor)`. `ENEMY_DROP_SCALE` = 0.21, so a random bin averages about 0.85 × `foe.damage`.
- Foe balls earn no coins and ignore hero upgrades (they use `INITIAL_STATS` physics). The boss reshuffles slots after every ball, either side.
- Hero balls and foe balls do not collide with each other (matter-js collision categories). Each side's balls still collide with the board and with their own side.
- **Enrage.** Balls never run out. Each click counts down `ballsTillEnrage` (HUD: `X BALLS TILL ENRAGED`, starts at `ballsPerEnrage` = 5). The drop that takes it to 0 raises `enrage` by 1 and resets the count to `ballsPerEnrage`. Split copies do not count.
- The run ends at 0 player HP.

### 4.3 Foes (`src/encounters.ts`)

| Foe | HP | Damage | Boss | Aim |
|-----|----|--------|------|-----|
| Slime | 16 | 2 | no | 0 |
| Cave Bat | 26 | 3 | no | 0.3 |
| Goblin | 38 | 3 | no | 0.5 |
| The Pegmaster | 70 | 4 | yes | 0.8 |

### 4.4 Board

- A seeded random layout per foe: jittered pegs, bumpers, spinners, shuffled slot values.
- Seed = `runSeed + encounterIndex`.
- 7 slots. Each layout always has one `0` slot and one `10` slot.
- **Boss hazards:**
  - 5 bumpers that sway side to side.
  - 2 spinners.
  - The slot values reshuffle after every ball.
- **Zones (`src/zones.ts`):** seeded rectangles in the peg field (y 190–520). They never overlap.
  - Count: 1 at foe 1–2, 2 at foe 3. The boss gets 3.
  - Zones use the layout RNG last (after gates), so pegs, bumpers, spinners and slots match the same seed without zones.
  - Bad zone data never crashes the game: a malformed zone (or a bad zone count) is skipped with a console warning.
  - **Foe balls:** slow, boost and wind move foe balls too (zones are terrain). Power zones never raise foe damage and show no entry effect for foe balls.

  | Zone | Effect |
  |------|--------|
  | Slow | Velocity × 0.9 each frame inside. |
  | Boost | On entry, speed × 1.6 (capped at the max ball speed). |
  | Power | On first entry per hero ball, damage × 1.5. Different power zones stack, capped at ×2 per ball. |
  | Wind | ±0.35 horizontal velocity each frame inside. Arrow shows direction. |
- **Gates:** 2 per layout (one `split`, one `charge`). Each is a matter-js sensor line between two neighbour pegs in one row. It stores the indices of those two pegs. A hero ball triggers each gate once. Gates ignore foe balls.
  - `split` (green, dashed): the ball splits in two. The copy is a **bonus ball**: it keeps the bumper hits, charges, used gates and zone power multiplier, does not count toward the in-play cap or the enrage countdown, and resolves (and deals damage, and earns coins) on its own. A bonus ball never earns the foe a drop: foe drops come from clicks only.
  - A ball and its split copies share one negative matter-js collision group, so they pass through each other.
  - `charge` (gold): +1 charge. Each charge counts as one extra bumper hit in the damage formula, so it scales with `bumperBonus`.
  - RNG order: pegs, slots, then gates, then zones last. Pegs, bumpers, spinners and slots match older seeds.
- A stuck ball gets a random kick every 5 seconds. It resolves by force after 25 seconds.

### 4.5 Shop upgrades (per run, `src/upgrades.ts`)

| Item | Base price | Effect |
|------|-----------|--------|
| Bouncy Balls | 20 | +0.1 restitution (cap 0.95) |
| Heavy Balls | 20 | ×1.5 ball density |
| Extra Ball | 50 | +1 to `ballsPerEnrage` (one more drop before each enrage) |
| Bumper Bonus | 35 | +0.5 to `bumperBonus` |
| Jackpot Slots | 40 | +0.25 to `slotBonus` |
| Boss Breaker | 45 | +0.5 to `bossDamage` |
| Potion | 15 | Heal 20 HP |
| Iron Armor | 40 | +1 armor |
| Peg Tweezers | 15 | Each foe: 2 nudge charges |
| Peg Crowbar | 25 | Each foe: 1 shove charge |
| Peg Pliers | 20 | Each foe: 2 pluck (remove) charges |
| Peg Seeds | 20 | Each foe: 2 plant (add) charges |
| Windmill Kit | 30 | Each foe: 1 windmill charge |
| Glue Pot | 25 | Each foe: 1 sticky charge |
| Gravity Stone | 35 | Each foe: 1 gravity-well charge |
| Spring Coil | 25 | Each foe: 1 super-bounce charge |

The 8 peg-tool items are relics: they stack, and their charges refill at the start of every foe (section 4.8). Starting Relic can roll them.

Price = `base × (1 + 0.25 × encounterIndex)`. Each shop shows 4 random items. Each item can be bought once per visit.

### 4.6 Permanent upgrades (bought with the bank, `src/meta.ts`)

| Item | Max level | Cost for next level | Effect per level |
|------|-----------|---------------------|------------------|
| Starting Ball | 3 | 50 × 2^level | +1 to `ballsPerEnrage` |
| Starting Relic | 3 | 50 + 50 × level | +1 free random shop upgrade at run start (no potions) |
| Springy Start | 3 | 40 + 30 × level | +0.05 restitution |
| Tough Hero | 4 | 40 + 25 × level | +5 max HP |
| Lucky Slots | 3 | 60 + 40 × level | +10% slot bonus |

### 4.7 Run end and bank

- Bank gain = `totalEarned` (all coins earned, spent or not).
- A win adds a bonus: `× 1.5`.
- The save also keeps the best `totalEarned` and the win count.

### 4.8 Peg editing (`src/pegEdits.ts`)

- Peg-tool relics give `stats.pegTools`: charges per tool per foe. At each foe start, `toolCharges = stats.pegTools`.
- Owned tools show as chips under the HUD. Key `1`–`8` or a click arms a tool. `Esc`, right-click, or the same key disarms. A chip with 0 charges stays in place but is dimmed, so hotkeys do not shift.
- An edit needs no ball in flight. A legal edit spends 1 charge and disarms. An illegal click spends nothing and keeps the tool armed.
- The preview shows green for a legal spot and red for an illegal one.

| Tool | Click | Effect |
|------|-------|--------|
| Nudge | Peg, then target | Move the peg up to 28px |
| Shove | Peg, then target | Move the peg up to 110px |
| Pluck | Peg | Remove the peg |
| Plant | Empty spot | Add a plain peg |
| Mill | Peg | Peg becomes a 40px bar that spins |
| Glue | Peg | A ball that hits it keeps 15% of its speed |
| Well | Peg | Pulls balls within 85px. Pull is up to 1.0× board gravity (`WELL_PULL` = 1.0) at the center and fades to 0 at the edge. |
| Spring | Peg | Peg restitution 1.3. Set on the body after it is created, because matter-js `Body.setStatic` resets a static body's restitution to 0. |

- **Legal spot:** y from 120 to `FLOOR_Y − 45`, 16px from the walls (plus the peg's reach).
  - **Ball passage:** clear of other pegs by `reachA + reachB + 18` (one ball width), where reach is 5 for a peg and 20 for a windmill (half its blade). Clear of spinners by `w/2 + reach + 18`. Bumpers need `r + reach + 18` in y, or that much plus the boss sway (30px) in x.
  - **Gates:** a planted, moved or windmill peg stays `reach + 9` (a ball radius) away from any gate it is not part of.
  - **Zones:** a planted, moved or windmill peg (reach + a ball radius) must sit fully inside or fully outside each zone. A peg on a zone edge would make a ball flicker in and out and re-trigger entry effects.
  - The preview colours (green / red) use the same check.
- **Gates follow their pegs.** Gates store peg indices. Pluck drops the gates on that peg and shifts higher indices. Moving a gate peg recomputes the gate, or drops it if the two pegs are no longer neighbours. Turning a gate peg into a windmill drops the gate.
- A transform to the kind the peg already has is illegal. Moved pegs keep their kind.
- Edits last until the foe ends. The next foe gets a fresh seeded board.
- **Architecture:** edits are event-sourced. The seeded layout never changes. `GameState.pegEdits` logs each edit, and `applyPegEdits(base, log)` gives the same layout every time. After each edit, `rebuildBoard` builds a new matter-js world from the edited layout. Slot values, spinner angles, bumper positions and the hazard clock carry over. Edited pegs keep the `peg` label, so hit counts, glow, pitch and ghosting work as before.
- Peg edits never drop, score or resolve a ball, so they never earn the foe a drop. Edited pegs (wells, windmills, glue, springs) act on foe balls too, like zones.

### 4.9 Controls

| Phase | Mouse | Keyboard |
|-------|-------|----------|
| Playing | Move = aim. Click = drop, or use the armed peg tool. Click a chip = arm. Right-click = disarm. | 1–8 arm a peg tool. Esc disarms. |
| Shop | Click card = buy. Click button = next foe. | 1–4 buy. Enter or Space = next foe. |
| Title | Click card = buy. Click button = start. | 1–5 buy. Enter or Space = start. |
| Over / Victory | Click | Enter or Space |

## 5. Architecture

```
src/
  main.ts        Game state, input, fixed-step loop, flow transitions
  board.ts       matter-js world: create, drop, step, resolve balls
  layout.ts      Pure random board generator
  encounters.ts  Foe table
  upgrades.ts    Shop items (incl. peg-tool relics), offers, slot-point formula
  pegEdits.ts    Pure peg-edit rules: tools, edit log replay, legality, click state machine
  meta.ts        Permanent upgrades, buy, settle run
  storage.ts     Load and save meta (validated JSON)
  story.ts       Story panel: animation state and drawing
  sprites.ts     Pixel grids, sprite cache, draw helper
  render.ts      Board, HUD, overlays, cards, top-level draw
  fx.ts          Particles, screen shake, WebAudio beeps
  duel.ts        Pure two-sided combat: bin mirror, drop reducer, foe aim
  rng.ts         Seeded RNG (mulberry32), range, shuffle
  zones.ts       Board zones: types, validation, placement, per-ball effects (pure)
  config.ts      All constants
  types.ts       Shared types
```

Key points:

- **Fixed timestep.** The loop runs `tick()` at 60 Hz from an accumulator. Rendering runs once per frame.
- **State.** `GameState` is read-only data. Transitions replace it with a spread copy. The matter-js board, `Fx`, `Story`, and the floater lists are mutable.
- **Coordinates.** All board code uses board space (0–720). The story panel is 200px above it. Render uses `ctx.translate(0, STORY_H)`. Mouse Y is shifted by `STORY_H` for hit tests.
- **Pure modules.** `rng`, `layout`, `zones`, `pegEdits`, `upgrades`, `meta`, and `storage` parsing have no DOM or physics dependency (except `storage` using `localStorage`).

## 6. Decisions and reasons

| # | Decision | Reason |
|---|----------|--------|
| 1 | Core loop is plinko | Chosen by the product owner. |
| 2 | Browser, canvas, TypeScript | Owner's choice. Fits the Solink TypeScript stack. |
| 3 | matter-js for physics | Avoids hand-written collision code. |
| 4 | Roguelite: 3 foes plus a boss | The owner asked for it. Keeps a run short. |
| 5 | Score becomes coins | Owner picked it over a separate coin system. Simplest rule. |
| 6 | Boss has an HP bar and hazards | Owner's choice. Hazards use moving bumpers and shuffled slots. |
| 7 | Permanent unlocks from a bank | Owner's choice. Failure still gives progress. |
| 8 | Slot value = attack damage | Owner's choice. Reuses the existing score formula. |
| 9 | Foes attack after each ball. The player has HP. | Owner's choice. This replaced the old stage target score. |
| 10 | Story goal: rescue a captive | Owner's choice. |
| 11 | Pixel-art sprites drawn in code | Owner's choice. No asset pipeline. |
| 12 | No volleys: max 5 hero balls in play, and the foe enrages every `ballsPerEnrage` drops | Owner's choice (2026-12-02). Replaced the old "out of balls gives a new volley and enrage" rule. HP stays the only fail state. |
| 13 | Bank gain uses all coins earned, not unspent coins | AI choice. Not confirmed by the owner. |
| 14 | Win gives a ×1.5 bank bonus | AI choice. Not confirmed by the owner. |
| 15 | Heal 8 HP after each foe | AI choice. A guess for balance. |
| 16 | Spinners are static bodies that rotate each frame | AI choice. Simple. May clip fast balls. |
| 17 | Seeded RNG for layout. `Math.random` for drop nudges. | Layout is reproducible per foe. Physics stays lively. |
| 18 | No test framework yet | The build environment could not run `npm`. |
| 19 | Foes drop balls instead of a fixed counterattack | Idea from `ideas-and-experiments.md`. Combat rules moved to pure `duel.ts`; balls carry an owner. |
| 20 | Hero and foe balls pass through each other | A foe ball should not be able to knock the hero's ball out of a good bin. |
| 21 | Zones move foe balls, but power zones only empower hero balls | Zones read as board terrain, so both sides feel the same physics. Foe hits already scale to ×10 on the mirrored ladder; a power bonus on top would spike damage. |
| 22 | Stacked power zones cap at ×2 per ball; bad zones are skipped, not thrown | Keeps boss layouts (3 zones) from producing runaway hits. A layout bug must not crash a run. |
| 23 | Charge = extra bumper hit; power zones multiply; split copies never earn the foe a drop | Charge stays additive and upgrade-aware, the zone cap still bounds the result, and splitting can't double the foe's attacks. |
| 24 | Gates affect hero balls only | Gates are a hero tool. Splitting or charging foe balls would make them a hazard to avoid instead. |
| 25 | Peg edits are an event log replayed over the seeded layout. Each edit rebuilds the board. | AI choice. Keeps layout logic pure and testable. Avoids live mutation of matter-js bodies. Edits are only allowed with no ball in flight, so a rebuild is safe. |
| 26 | Peg tools are per-foe charges from shop relics, not a new phase | AI choice. Reuses the shop, the upgrade `apply` and Starting Relic. Not confirmed by the owner. |
| 27 | Gravity well pull lowered to 1.0× board gravity | 1.6 (really ~2.5× board gravity, because the old formula ignored `GRAVITY_Y`) made a well next to the x10 slot too strong. |
| 28 | Edits keep one ball width of passage, and keep gates and zones intact | Grafted v2's passage check so no edit can trap a ball. Gates follow their pegs instead of floating free. |
| 29 | Foe drops 28 frames after each click, not after the hero ball lands | Owner's choice (2026-12-02). Both sides' balls fall together. |
| 30 | `ENEMY_DROP_SCALE` 0.25 → 0.21 | Owner asked for a ~10% fresh-save win rate. Sim (scout+greedy, 600 runs × 2 seed sets) gave 10.7% and 11.5%. 0.25 gave 5.3%. |

## 7. Known risks and open items

- **Never compiled.** Expect small type errors. `@types/matter-js` is `^0.19.0` but `matter-js` is `0.20.0`. Bump the types version if needed.
- **Sprite grids.** Written by hand. A row of the wrong length will draw skewed. Check `sprites.ts`.
- **Balance is unplayed.** The Goblin and the boss may be too hard or too easy.
- **Spinner clipping.** Fast balls may pass through the thin static bars.
- **Shop affordability.** A foe gives about 15–30 coins. Items cost 15–62. Expect one purchase per shop.
- **Audio.** `AudioContext` starts on the first click. Errors are ignored.
- **Storage.** `localStorage` can be blocked. The game then runs without saving.
- **Canvas size.** 480×920 scales to the viewport height. On short screens the board is small.
- **Victory screen.** The boss does not fade out in the victory scene (`drawVictoryScene` does not draw it).
- **Compliance.** The repo is not a git repository yet. No Jira ticket or PR exists.

## 8. Tuning constants

| Constant | File | Effect |
|----------|------|--------|
| Foe `maxHp`, `damage` | `encounters.ts` | Difficulty curve |
| `INITIAL_STATS` | `upgrades.ts` | Starting HP (40), balls per enrage (5), bounce |
| `ENRAGE_STEP` | `config.ts` | Foe damage growth per enrage |
| `MAX_BALLS_IN_PLAY` | `config.ts` | Hero balls allowed on the board at once |
| `CLEAR_HEAL` | `config.ts` | Heal after each foe |
| `ENEMY_ATTACK_DELAY_FRAMES` | `config.ts` | Time between a player drop and the foe's answering drop |
| `ENEMY_DROP_SCALE`, `ENEMY_AIM_SPREAD`, foe `aim` | `config.ts`, `encounters.ts` | Foe drop damage and accuracy |
| `SHOP_PRICE_GROWTH`, item `price` | `config.ts`, `upgrades.ts` | Shop economy |
| `SLOT_VALUE_POOL` | `layout.ts` | Slot damage spread |
| `ZONE_*`, `BOSS_ZONE_COUNT` | `zones.ts` | Zone strength and count |
| `GATE_COUNT`, `GATE_THICKNESS` | `layout.ts`, `config.ts` | Gates per layout and sensor width |
| `BOSS_SWAY_AMPLITUDE`, `BOSS_SWAY_SPEED` | `config.ts` | Boss hazard strength |
| `WIN_BANK_MULTIPLIER` | `config.ts` | Win bonus |
| Meta `cost` functions | `meta.ts` | Unlock pace |
| `PEG_*_REACH`, `WELL_*`, `STICKY_DAMPING`, `SUPER_BOUNCE_RESTITUTION`, `WINDMILL_*` | `config.ts` | Peg tool strength |
| Peg relic prices and charges | `upgrades.ts` | Peg tool economy |

## 9. Suggested next steps

1. Compile, run, and play. Fix errors.
2. Add Vitest. Cover `slotPoints`, `buyMeta`, `settleRun`, `applyMeta`, `generateLayout` (seed repeatability), and `loadMeta` (bad JSON).
3. Add one Playwright test: start a run, drop balls, reach the shop.
4. Tune the balance with several playthroughs.
5. Replace static spinners with kinematic bodies if clipping shows up.
6. Add a Jira ticket and put the project in a git repository (Solink rule: every PR links a ticket).
7. Ideas for later: more foes, elites, a reroll in the shop, a sound toggle, touch controls.

## 10. Environment notes

- Built in a Strands Box. The box refused `gh`, `node`, and `npm`.
- The project was written with file tools only. Nothing was installed or run.
- To run tools inside a box later, add the node toolchain to the box profile and give read access to `~/.volta`. See the box profile docs.
