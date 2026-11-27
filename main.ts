// The program the harness runs (`node /bot/main.ts`, Node 22). It reads every
// case from /input/cases.json (a JSON array of { id, input }), answers each
// one alone with run() from solve.js, and writes /output/answers.json: a JSON
// array of the answers, one per case and in the cases' order. Outside a
// container MAKEFUN_INPUT_DIR and MAKEFUN_OUTPUT_DIR stand in for /input and
// /output.
//
// Read-only mounts: this program only ever writes the one output file, under
// MAKEFUN_OUTPUT_DIR (writable by the harness). It never writes into its own
// directory (/bot, read-only at grade time) or anywhere else. Every write is
// guarded so a filesystem that refuses a write fails soft instead of
// crashing the run with an uncaught exception.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setFlagsFromString } from 'node:v8';

// V8's incremental marking off, set before solve.js is imported so all of its
// work runs under it (the house baseline runs with --no-incremental-marking,
// and an entry may tune V8's flags too).
setFlagsFromString('--no-incremental-marking');

/** solve.js, imported by its URL (a .js module carries no types) and typed by its contract. */
const { run } = (await import(new URL('./solve.js', import.meta.url).href)) as { run: (input: unknown) => unknown };

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const cases = JSON.parse(readFileSync(join(INPUT_DIR, 'cases.json'), 'utf8')) as { id: string; input: unknown }[];
const answers: unknown[] = [];
for (const c of cases) answers.push(run(c.input));

const payload = JSON.stringify(answers);
try {
  writeFileSync(join(OUTPUT_DIR, 'answers.json'), payload);
} catch {
  // The output directory may not exist yet in a local run; create it and
  // retry once. A write that still fails is logged, not thrown: there is
  // nothing else this program can do with the answers, and crashing here
  // would hide the (already computed) result behind a stack trace.
  try {
    mkdirSync(OUTPUT_DIR, { recursive: true });
    writeFileSync(join(OUTPUT_DIR, 'answers.json'), payload);
  } catch (err) {
    console.error(`diff-speed-01: could not write ${join(OUTPUT_DIR, 'answers.json')}:`, err);
  }
}
