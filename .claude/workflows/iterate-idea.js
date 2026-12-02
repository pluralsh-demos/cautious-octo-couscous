export const meta = {
  name: 'iterate-idea',
  description: 'Tournament round: build N variants of an idea on feat/ branches in parallel worktrees, then compare them side by side for a human pick',
  whenToUse: 'Run from a git repo session. One invocation = one round. Round 1 starts from baseRef. Later rounds pass the picked winner branch as baseRef plus feedback.',
  phases: [
    { title: 'Build', detail: 'one worktree agent per variant: implement, run checks, commit to its own feat/ branch' },
    { title: 'Compare', detail: 'factual side-by-side of all variants for the human pick (no scoring)' },
  ],
}

// args: { idea, slug, round?, baseRef?, feedback?, variants?, angles? }
const a = args || {}
if (!a.idea || !a.slug) throw new Error('args.idea and args.slug are required')
if (!/^[a-z0-9][a-z0-9-]*$/.test(a.slug)) throw new Error('args.slug must be kebab-case')

const round = a.round || 1
const baseRef = a.baseRef || 'origin/main'
const feedback = a.feedback || ''

const ROUND_ONE_ANGLES = [
  'Simplest MVP. Fewest files and lines that fully deliver the idea. No speculative abstraction.',
  'Production-ready. Strong typing, explicit error handling, tests for edge cases.',
  'Alternative architecture. Pick a structurally different approach from the obvious one and commit to it.',
]
const REFINE_ANGLES = [
  'Apply the feedback with the smallest possible diff.',
  'Apply the feedback, then simplify: remove anything the feedback shows is not needed.',
  'Apply the feedback, then harden: close gaps in tests, typing and error handling.',
]
const angles = a.angles || (round === 1 ? ROUND_ONE_ANGLES : REFINE_ANGLES)
const count = Math.min(a.variants || angles.length, angles.length)
if ((a.variants || 0) > angles.length) log(`Only ${angles.length} angles available. Running ${count} variants.`)

const VARIANT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    branch: { type: 'string' },
    worktreePath: { type: 'string' },
    commitSha: { type: 'string' },
    approach: { type: 'string', description: '2-4 sentences: what this variant did and why' },
    filesChanged: { type: 'array', items: { type: 'string' } },
    linesAdded: { type: 'number' },
    linesRemoved: { type: 'number' },
    checks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          command: { type: 'string' },
          result: { type: 'string', enum: ['pass', 'fail', 'not-run'] },
          note: { type: 'string' },
        },
        required: ['command', 'result', 'note'],
      },
    },
    tradeoffs: { type: 'array', items: { type: 'string' } },
    openQuestions: { type: 'array', items: { type: 'string' } },
  },
  required: ['branch', 'worktreePath', 'commitSha', 'approach', 'filesChanged', 'linesAdded', 'linesRemoved', 'checks', 'tradeoffs', 'openQuestions'],
}

const buildPrompt = (angle, i) => {
  const branch = `feat/${a.slug}-r${round}-v${i + 1}`
  return [
    `You are building variant ${i + 1} of ${count} for round ${round} of an idea tournament.`,
    `You are in an isolated git worktree. Other variants run in parallel in their own worktrees.`,
    ``,
    `IDEA:\n${a.idea}`,
    feedback ? `\nHUMAN FEEDBACK ON THE PREVIOUS WINNER (apply it):\n${feedback}` : '',
    `\nANGLE FOR THIS VARIANT (follow it, it must differ from the other variants):\n${angle}`,
    ``,
    `Steps:`,
    `1. git fetch origin. Then git checkout -b ${branch} ${baseRef}`,
    `2. Read the repo enough to fit its existing patterns. Implement the idea per the angle.`,
    `3. Add or update tests in the repo's existing test framework.`,
    `4. Run the repo's own typecheck, lint and test commands (find them in package.json / Makefile / CI config). Fix failures you caused. Record each command and its result.`,
    `5. Review git diff before commit. No secrets, no .env, no unrelated files.`,
    `6. Commit all work to ${branch} with a conventional commit message. Do NOT push. Do NOT open a PR.`,
    `7. Report: branch, absolute worktree path, commit SHA, git diff --shortstat vs ${baseRef}, files changed, checks, tradeoffs, open questions.`,
  ].join('\n')
}

phase('Build')
const built = await parallel(
  angles.slice(0, count).map((angle, i) => () =>
    agent(buildPrompt(angle, i), {
      label: `build:v${i + 1}`,
      phase: 'Build',
      isolation: 'worktree',
      schema: VARIANT_SCHEMA,
    }).then(r => (r ? { variant: i + 1, angle, ...r } : null)),
  ),
)

const variants = built.filter(Boolean)
const failed = built.length - variants.length
if (failed) log(`${failed} variant(s) failed or skipped. Comparing ${variants.length}.`)
if (!variants.length) return { round, baseRef, variants: [], comparison: 'No variants built.' }

phase('Compare')
const comparison = await agent(
  [
    `Compare these ${variants.length} implementations of one idea for a human who will pick the winner.`,
    `Do NOT pick or rank. Give facts only.`,
    `You may read each branch with git show / git diff ${baseRef}..<branch> from the main repo.`,
    ``,
    `IDEA:\n${a.idea}`,
    ``,
    `VARIANTS (JSON):\n${JSON.stringify(variants, null, 2)}`,
    ``,
    `Output markdown:`,
    `- A table: variant | branch | approach (1 line) | diff size | checks pass/fail | main risk`,
    `- For each variant: 3 bullets max on what is distinct about it`,
    `- "Differences that matter": the 2-4 decisions where the variants diverge, and which variant took which side`,
    `- "Ideas worth grafting": good parts of a variant that another variant could adopt`,
  ].join('\n'),
  { label: 'compare', phase: 'Compare' },
)

return {
  round,
  baseRef,
  variants: variants.map(v => ({
    variant: v.variant,
    branch: v.branch,
    worktreePath: v.worktreePath,
    commitSha: v.commitSha,
    checks: v.checks,
  })),
  comparison,
  nextStep: `Pick a winner. Next round: Workflow({name: 'iterate-idea', args: {idea, slug: '${a.slug}', round: ${round + 1}, baseRef: '<winner branch>', feedback: '<what to change>'}}). To finish: keep the winner branch and remove the loser worktrees.`,
}
