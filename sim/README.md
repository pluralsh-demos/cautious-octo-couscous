# AI playtester

Headless bots that play Plinko Wars thousands of times, so balance can be tuned from numbers.

```
npm run sim -- help
npm run sim -- batch --runs 300                       # one bot, full report
npm run sim -- compare --runs 150                     # every bot side by side
npm run sim -- items --bot center --runs 200          # how much each shop item helps
npm run sim -- sweep --param foes.3.maxHp --values 40,55,70
npm run sim -- tune --param foes.3.maxHp --target 30 --lo 30 --hi 70
npm run sim -- campaign --campaigns 30 --max-runs 25  # meta progression: runs until first win
npm run sim -- batch --set foes.2.damage=2 --set clearHeal=12 --meta hp=2
```

## How it works

- `game.ts` runs a whole run with no DOM. It uses the real `board.ts` (matter-js), `layout.ts`, `upgrades.ts`, and `meta.ts`.
  Hit formulas come from `duel.ts`, and foe balls, gates and zones from `board.ts`. The click, enrage and foe-drop flow is **copied** from `src/main.ts`. If you change that flow, change `game.ts` too. Peg tools are not modeled.
- `Math.random` is seeded per run, so a seed always plays the same game. Every command uses the same seeds,
  so comparisons between settings are paired (less noise).
- `params.ts` holds the knobs. Defaults are read from `src/`, so no `--set` means the shipped balance.
- `pool.ts` splits runs across worker processes (`--jobs`, default = CPU count).

## Bots

A bot is `aim+shop`.

| Aim | Plays like |
|-----|-----------|
| `random` | Clicks anywhere. A lower bound. |
| `center` | Always drops in the middle. A lazy human. |
| `scout` | Test-drops 80 balls on a copy of the board, then aims at the column with the best mean damage. A player who has learned the board. |

| Shop | Plays like |
|------|-----------|
| `none` | Never buys. |
| `random` | Buys random affordable items. |
| `greedy` | Fixed ranking, potion when below half HP. |
| `force:<id>` | Buys only that item. Used by `items`. |

Each bot clicks every `--gap` frames (default 20) while fewer than `MAX_BALLS_IN_PLAY` hero balls are on the board. Bots never use peg tools, and the greedy shop never buys them.

## Reading the report

`reach%` = share of runs that got to this foe. `clear%` = share of those that beat it. `hpIn/hpOut` = HP at
start and (on a win) end of the fight. `enrage` = times the foe enraged. `± ` on win% is a 95% interval.
