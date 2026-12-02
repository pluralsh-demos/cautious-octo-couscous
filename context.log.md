# plinko-wars — session context

Read this file first to continue plinko-wars in a new Claude session.
Update the "Status" section and add a line to the "Log" section after each step. Use UTC times.

## Goal

1. Evolve the plinko wars game from the ideas-and-experiments.md.
2. Deploy the plinko wars games.
3. Follow the spec (`SPEC.md`).

## Status (2026-12-02 UTC)

- Branch `feat/iterate-r1` integrates the round-1 idea winners, rebased onto `origin/main` (`2f3eded`). Done so far: enemy drops (v3), board zones (v2), peg gates (v1 + v2/v3 grafts), peg editing (v3 + v2 passage check).

- Initial commit `63c1869` exists. It holds the first code and `SPEC.md`.
- Uncommitted work: edits to `SPEC.md`, `src/board.ts`, `src/config.ts`, `src/fx.ts`, `src/main.ts`, `src/render.ts`.
- Untracked: `context.log.md`, `ideas-and-experiments.md` (title only), `package-lock.json`.
- Game was never played by a human. No automated tests.
- AI playtester added in `sim/` (branch `feat/ai-playtester`, uncommitted). `npm run sim -- help`. See `sim/README.md`.
- `sim/` still models the old flat counterattack. It does not yet model foe ball drops, gate split or charge scoring, zone power or peg tools. Its win rates do not reflect `feat/iterate-r1` balance.
- First sim findings (default balance): fresh-save win rate is 1-10% for all bots. The boss clears 0-22%. With meta upgrades, the median first win is run 5.
- Background music added (`src/music.ts`, branch `feat/background-music`). Synthesized in WebAudio, no asset files. Tracks: title, battle (speeds up with enrage), boss, shop/victory; silent on run over. Muffled during kill-shot slow-mo. `M` toggles it (saved in `localStorage` key `plinko-wars-music`). Foe balls play a low detuned sawtooth growl on peg and bumper hits (`Fx.growl`); peg growls fall in pitch per hit, hero beeps rise.
- Deploy target: https://plinko-wars.lab.pocs.plural.sh on the ekslab `mgmt` cluster, through Plural CD from `pluralsh-demos/plrl-eksdemo-mgmt` (`bootstrap/apps/plinko-wars.yaml`). Not live until that repo's PR merges.

## Environment

| Item | Value |
|---|---|
| Path | `~/projects/plinko-wars` |
| Language | TypeScript 5.6.3 (strict) |
| Build | Vite 6.0.3 |
| Physics | matter-js 0.20.0 |
| Render | Canvas 2D, 480×920. Art is pixel grids in code. |
| Save data | `localStorage` key `plinko-wars-meta` |
| Dev server | `npm run dev` |
| Typecheck | `npm run typecheck` |
| Build | `npm run build` (output in `dist/`, git-ignored) |
| Preview | `npm run preview` |
| Spec | `SPEC.md` |
| Ideas | `ideas-and-experiments.md` |

## Safety rules (must follow)

- Limited unit testing. Team coverage target is 0%.
- Run `npm run typecheck` before each commit.
- Do not commit `node_modules` or `dist`.
- Do not deploy without user approval.

## How to deploy

Target: https://plinko-wars.lab.pocs.plural.sh, on the ekslab `mgmt` cluster.

1. Merge to `main`. The `image` workflow pushes `ghcr.io/pluralsh-demos/cautious-octo-couscous:sha-<full sha>` (and `latest`).
2. In `pluralsh-demos/plrl-eksdemo-mgmt`, set `image.tag` in `bootstrap/apps/plinko-wars.yaml` to that tag and merge. Plural CD renders this repo's `deploy/` chart (from `main`) with those values.
3. Ingress: Traefik serves the `nginx` class, external-dns writes the Route53 record and cert-manager's `letsencrypt-prod` issues TLS (`bootstrap/ingress/` in the mgmt repo).

The cluster pulls the image without credentials, so the GHCR package must be public.

## Decisions

- 2026-12-01: Use `SPEC.md` as the source of truth for rules and balance.
- 2026-12-02: Deploy with Plural CD to the ekslab `mgmt` cluster at plinko-wars.lab.pocs.plural.sh. Pin image tags to commit SHAs.

## Open items

1. Play one full run. Tune balance (`SPEC.md` section 8).
2. Fill out `ideas-and-experiments.md`.
3. Make the GHCR package public and merge the mgmt-repo PR. Then check the site.
4. Review and commit the uncommitted changes.

## Log

- 2026-12-01: Initial commit `63c1869`. Context log filled out.
- 2026-12-02: Added headless AI playtester (`sim/`) with batch, compare, items, sweep, tune, and campaign commands.
- 2026-12-02: Added procedural background music with an M key toggle.
- 2026-12-02: Foe-ball bounces use a darker growl than hero-ball beeps.
- 2026-12-02: Wired deploy to plinko-wars.lab.pocs.plural.sh. Added the ServiceDeployment and ingress stack in plrl-eksdemo-mgmt.
- 2026-12-02: Integrated enemy drops from `feat/enemy-drops-r1-v3` (pure `src/duel.ts`, mirrored foe bin values, per-foe aim). Added hero/foe collision filtering. Dropped the variant's Vitest suite. typecheck and build pass.
- 2026-12-02: Integrated board zones from `feat/board-zones-r1-v2`. Bad zones are skipped instead of thrown, stacked power caps at x2, zone RNG draws stay last. Zones move foe balls; power only helps hero balls. Dropped Vitest. typecheck and build pass.
- 2026-12-02: Integrated peg gates from `feat/peg-gates-r1-v1` (split, charge; addBall/decayGlow refactor). Grafted from v2/v3: split copies are bonus balls that never earn a foe drop (`earnsFoeDrop`), and a ball family shares a negative collision group. Gates are hero-only and store their peg indices. typecheck and build pass.
- 2026-12-02: Integrated peg editing from `feat/peg-editing-r1-v3` (append-only edit log, `applyPegEdits`, tool chips and legality preview). Grafted v2's ball-passage check. Gates follow their pegs on pluck/move/windmill. Edited pegs may not straddle zone edges or block gates. Gravity well pull lowered to 1.0x board gravity. Super bounce sets restitution after creation (confirmed). Dropped Vitest. typecheck and build pass.
- 2026-12-02: Rebased `feat/iterate-r1` onto `origin/main`. Made `BoardEvents.onGateHit` optional so `sim/` typechecks. A sim batch runs (20 runs, scout+greedy).
- 2026-12-02: The foe now drops its ball 28 frames after each player click, instead of after the hero ball lands. Removed `earnsFoeDrop`, since split copies never come from clicks. Mirrored the change in `sim/`. typecheck and build pass.
