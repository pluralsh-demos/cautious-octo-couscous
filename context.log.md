# plinko-wars — session context

Read this file first to continue plinko-wars in a new Claude session.
Update the "Status" section and add a line to the "Log" section after each step. Use UTC times.

## Goal

1. Evolve the plinko wars game from the ideas-and-experiments.md.
2. Deploy the plinko wars games.
3. Follow the spec (`SPEC.md`).

## Status (2026-12-01 UTC)

- Initial commit `63c1869` exists. It holds the first code and `SPEC.md`.
- Uncommitted work: edits to `SPEC.md`, `src/board.ts`, `src/config.ts`, `src/fx.ts`, `src/main.ts`, `src/render.ts`.
- Untracked: `context.log.md`, `ideas-and-experiments.md` (title only), `package-lock.json`.
- Game was never played by a human. No automated tests.
- AI playtester added in `sim/` (branch `feat/ai-playtester`, uncommitted). `npm run sim -- help`. See `sim/README.md`.
- First sim findings (default balance): fresh-save win rate is 1-10% for all bots. The boss clears 0-22%. With meta upgrades, the median first win is run 5.
- Deploy target is not chosen.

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

Not defined yet. `npm run build` makes a static site in `dist/`. Ask the user for the host before first deploy.

## Decisions

- 2026-12-01: Use `SPEC.md` as the source of truth for rules and balance.

## Open items

1. Play one full run. Tune balance (`SPEC.md` section 8).
2. Fill out `ideas-and-experiments.md`.
3. Choose deploy host. Write the steps in "How to deploy".
4. Review and commit the uncommitted changes.

## Log

- 2026-12-01: Initial commit `63c1869`. Context log filled out.
- 2026-12-02: Added headless AI playtester (`sim/`) with batch, compare, items, sweep, tune, and campaign commands.
