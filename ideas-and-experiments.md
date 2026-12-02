# Ideas and Experiments

have powerups ups or relics that let you edit the pegs before droping your balls
- move a peg a small or large distance
- remove or add a peg
- transform a peg into a windmill or  sticky or gravity well or super bounce
- Round 1 winner: `feat/peg-editing-r1-v3`. Why: append-only edit log replayed by `applyPegEdits` keeps the seeded layout pure, and the armed-tool chips (keys 1-8) with a green/red legality preview read best. Grafted v2's ball-passage check; well pull lowered to 1.0x gravity.

Add special zones to the board 
- Round 1 winner: `feat/board-zones-r1-v2`. Why: pure, seed-stable `src/zones.ts` (zones draw from the RNG last) with four readable kinds and enter feedback. Integration skips bad zones instead of throwing and caps stacked power at x2.

Add gates between pegs that do something unique to the ball
- Round 1 winner: `feat/peg-gates-r1-v1`. Why: smallest change (sensor gates, no new module) with a clean addBall/decayGlow refactor. Grafted from v2/v3: bonus-ball rule for split copies and a shared negative collision group per ball family. v2's warp gate was left out.

have the enemies or boss do damage by dropping ball(s) onto the board too. the damage they do is the opposite of the players 0 for the player = 10x for the enemies
  - Round 1 winner: `feat/enemy-drops-r1-v3`. Why: all combat rules sit in one pure `resolveDrop` reducer for both sides, the foe ladder is derived from `SLOT_VALUE_POOL`, and each foe has its own aim. Integration adds hero/foe collision filtering.
