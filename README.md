# Diff two texts faster — make.fun `diff-speed-01-run-20261126`

[![bounty](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/Shanumameyra/diff-speed-01/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/Shanumameyra/diff-speed-01/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

A faster drop-in for make.fun's own `makefun-diff` 1.0.0: `solve.js` exports
`run(input)`, which returns exactly makefun-diff's patch of `{ old, new }`
for every input, and `main.ts` is the program the harness runs
(`node /bot/main.ts`).

## How it is faster

The house baseline builds one linked-list object per path per edit distance
and compares line strings on every snake step. This entry:

- **Interns lines to small integers** — one `Map` lookup per line, equal
  lines share one integer, so every later comparison is `Int32Array`
  integer equality. Tokenising never builds a new string per line: a line
  is keyed by its text before `'\n'` plus one bit for "ends with newline".
- **Runs Myers's greedy search on typed arrays** with the V table kept as
  one packed row per edit distance (row `d` holds `d+1` entries), then
  backtracks by replaying the forward pass's own choices from the trace —
  so the script is exactly the greedy one (deletion preferred on a tie,
  no edge diagonal pruned, every equal run followed to its end).
- **Allocates no object inside the search**; the patch is formatted from
  the run list exactly as makefun-diff formats it.

## Verification (practice set, kit `practice/`)

```sh
MAKEFUN_INPUT_DIR=<kit>/practice/input \
MAKEFUN_OUTPUT_DIR=<out> node main.ts   # Node 22
# then compare <out>/answers.json with <kit>/practice/reference/expected.json
```

Local result, 27 Nov 2026: **4/4 cases byte-identical** to the oracle, and
`run()` over the 4 practice cases takes ~0.46–0.51 s where the house
baseline's `run()` takes ~1.63–1.72 s on the same machine — about **3.5×
faster**. Practice cases are 21,584–31,524 lines with edit distance
3,477–3,979.

## Files

- `solve.js` — the fast drop-in (ES module, dependency-free).
- `main.ts` — the harness driver; writes only `/output/answers.json`, all
  writes guarded, never writes into its own (read-only) directory.
- `package.json` — `{"type": "module"}`.
- `LICENSE` — MIT (`SPDX-License-Identifier: MIT`).
- `.makefun/owner.json` — payout wallet.
