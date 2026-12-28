---
name: degen-verification-eval
description: >-
  Runbook for typechecking, hermetic Vitest tests, the 20-prompt golden-set
  eval script, and production builds in Degen Drive.
---

# Degen Verification & Eval Skill

Use this skill to verify changes before reporting results.

## Commands
- Typecheck: `pnpm check` (`tsc --noEmit`)
- Unit & Integration Tests: `pnpm test` (`vitest run`)
- 20-Prompt Golden-Set Eval: `pnpm eval` (`tsx scripts/eval.ts`)
- Production Build: `pnpm build` (`vite build && esbuild server/_core/index.ts ...`)

## On Windows PowerShell
If `pnpm` or `npx.ps1` is blocked by execution policy, invoke binaries directly from `node_modules\.bin\`:
- `.\node_modules\.bin\tsc.cmd --noEmit`
- `.\node_modules\.bin\vitest.cmd run`
- `.\node_modules\.bin\tsx.cmd scripts/eval.ts`
- `.\node_modules\.bin\vite.cmd build`

## Pass Criteria
- `pnpm eval` fails if `p50TtftMs >= 200`, `refusalRecallPct < 100`, or `passRatePct < 100`.
- Never claim live Moss latency unless `MOSS_PROJECT_ID` and `MOSS_PROJECT_KEY` are set and `mode: "moss"` receipts were observed.
