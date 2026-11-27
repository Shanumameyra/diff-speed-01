// Fast exact drop-in for makefun-diff 1.0.0.
//
// The rule (makefun-diff 1.0.0's header, restated in our own words): a text
// is cut after every '\n' (a '\r' is part of its line) and a last line with no
// '\n' is a line too; two lines are equal only when they are the same code
// units, newline or its absence included. The common line prefix is kept,
// then the common suffix of what is left. Between them Myers's greedy search
// runs from the first lines: on each diagonal it keeps the path reaching
// furthest into the old text, preferring a deletion when a deletion and an
// insertion reach the same point, never moving past either text's end,
// pruning no edge diagonal, and following every run of lines equal in both as
// far as it goes; the first path to reach both ends is the script. The patch
// is then formatted exactly as makefun-diff formats it (see below).
//
// Speed, and why this is faster than the house baseline: the baseline builds
// one linked-list object per path per edit distance and compares line strings
// on every snake step. Here lines are interned to small integers (one Map
// lookup per line, and equal lines share one integer), the search runs on
// Int32Arrays, and the V table is kept as one packed row per edit distance
// (row d holds d+1 entries), so the backtrack that rebuilds the script reads
// exactly the values the forward pass chose. No object is allocated inside
// the search. Tokenising avoids building a new string per line: lines are
// compared by their text before '\n' plus one bit for "ends with newline".

const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;
const KEEP = 0;
const DELETE = 1;
const INSERT = 2;

/** Line count of a text: cut after every '\n', a last line with no '\n' counts. */
function countLines(text) {
  if (text === '') return 0;
  const parts = text.split('\n');
  return parts[parts.length - 1] === '' ? parts.length - 1 : parts.length;
}

/**
 * The edit runs of the middle slices A into B, appended to `runs` (each run
 * [kind, count], kinds KEEP/DELETE/INSERT, adjacent equal kinds merged).
 * Forward Myers with a packed V trace, then a backtrack that replays the
 * forward pass's own choices, so the script is exactly the greedy one.
 */
function myersRuns(A, B, runs) {
  const n = A.length;
  const m = B.length;
  const rows = [];
  // d = 0: the snake from (0, 0) on diagonal 0.
  let x = 0;
  while (x < n && x < m && A[x] === B[x]) x++;
  const row0 = new Int32Array(1);
  row0[0] = x;
  rows.push(row0);
  let D = 0;
  let K = 0;
  if (x < n || x < m) {
    let found = false;
    const max = n + m;
    for (let d = 1; d <= max && !found; d++) {
      const row = new Int32Array(d + 1);
      const prev = rows[d - 1];
      for (let j = 0; j <= d; j++) {
        const k = 2 * j - d;
        const pv = j > 0 ? prev[j - 1] : -1;
        const qv = j < d ? prev[j] : -1;
        // A deletion from diagonal k-1 reaches pv + 1 into the old text when
        // that path exists and has an old line left; an insertion from
        // diagonal k + 1 reaches qv when that path exists and has a new line
        // left. -2 marks "no candidate", below every real x (>= 0).
        const delX = pv >= 0 && pv < n ? pv + 1 : -2;
        const insX = qv >= 0 && qv - (k + 1) < m ? qv : -2;
        if (delX === -2 && insX === -2) {
          row[j] = -1;
          continue;
        }
        let xx = delX >= insX ? delX : insX;
        let yy = xx - k;
        while (xx < n && yy < m && A[xx] === B[yy]) {
          xx++;
          yy++;
        }
        row[j] = xx;
        if (xx >= n && yy >= m) {
          D = d;
          K = k;
          found = true;
          break;
        }
      }
      rows.push(row);
      if (found) break;
    }
    if (!found) throw new Error('makefun-diff: the search ended without reaching both ends');
  }
  // Backtrack: walk d down to 1, replaying each step's forward choice from
  // the trace. Segments are collected in reverse; each step contributes its
  // snake first, then its edit, so reversing restores forward order.
  const segs = [];
  let d = D;
  let k = K;
  let xx = rows[d][(k + d) >> 1];
  if (D === 0) {
    if (xx > 0) segs.push([KEEP, xx]);
  } else {
    for (let dd = d; dd >= 1; dd--) {
      const prev = rows[dd - 1];
      const j = (k + dd) >> 1;
      const pv = j > 0 ? prev[j - 1] : -1;
      const qv = j < dd ? prev[j] : -1;
      const delX = pv >= 0 && pv < n ? pv + 1 : -2;
      const insX = qv >= 0 && qv - (k + 1) < m ? qv : -2;
      let xStart;
      let prevX;
      let op;
      if (delX >= insX) {
        op = DELETE;
        xStart = delX;
        prevX = delX - 1;
        k = k - 1;
      } else {
        op = INSERT;
        xStart = insX;
        prevX = insX;
        k = k + 1;
      }
      const snake = xx - xStart;
      if (snake > 0) segs.push([KEEP, snake]);
      segs.push([op, 1]);
      xx = prevX;
    }
    if (xx > 0) segs.push([KEEP, xx]);
  }
  for (let i = segs.length - 1; i >= 0; i--) {
    const s = segs[i];
    const last = runs.length > 0 ? runs[runs.length - 1] : undefined;
    if (last !== undefined && last[0] === s[0]) last[1] += s[1];
    else runs.push([s[0], s[1]]);
  }
}

/** A line as the patch writes it: its op, the line's text, a newline, and '%' on a line of its own when it had none. */
function written(op, part, bare) {
  return bare ? `${op}${part}\n%\n` : `${op}${part}\n`;
}

/** makefun-diff 1.0.0's answer for one case's input: make.fun's own patch of { old, new }, as one JSON string. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const oldText = input.old;
  const newText = input.new;
  if (oldText === newText) {
    const n = countLines(oldText);
    return `${FORMAT} old=${n} new=${n} hunks=0 deleted=0 inserted=0\n`;
  }
  const aParts = oldText.split('\n');
  const bParts = newText.split('\n');
  const n = aParts.length - (aParts[aParts.length - 1] === '' ? 1 : 0);
  const m = bParts.length - (bParts[bParts.length - 1] === '' ? 1 : 0);
  const oldEndsNL = oldText.length > 0 && oldText.charCodeAt(oldText.length - 1) === 10;
  const newEndsNL = newText.length > 0 && newText.charCodeAt(newText.length - 1) === 10;

  // Intern every line to one integer: its text before '\n' times two, plus
  // one when the line ends with a newline. Equal lines share one integer.
  const ids = new Map();
  let next = 0;
  const a = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const s = aParts[i];
    let base = ids.get(s);
    if (base === undefined) {
      base = next++;
      ids.set(s, base);
    }
    a[i] = base * 2 + (i < n - 1 || oldEndsNL ? 1 : 0);
  }
  const b = new Int32Array(m);
  for (let i = 0; i < m; i++) {
    const s = bParts[i];
    let base = ids.get(s);
    if (base === undefined) {
      base = next++;
      ids.set(s, base);
    }
    b[i] = base * 2 + (i < m - 1 || newEndsNL ? 1 : 0);
  }

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;
  const n2 = n - prefix - suffix;
  const m2 = m - prefix - suffix;

  const runs = [];
  if (prefix > 0) runs.push([KEEP, prefix]);
  if (n2 === 0) {
    if (m2 > 0) runs.push([INSERT, m2]);
  } else if (m2 === 0) {
    runs.push([DELETE, n2]);
  } else {
    myersRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix), runs);
  }
  if (suffix > 0) runs.push([KEEP, suffix]);

  // The change runs: each a stretch of deletions and insertions between two
  // kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r[0] === KEEP) {
      o += r[1];
      p += r[1];
      continue;
    }
    let c = changes.length > 0 ? changes[changes.length - 1] : undefined;
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r[0] === DELETE) {
      c.dels += r[1];
      o += r[1];
      deleted += r[1];
    } else {
      c.ins += r[1];
      p += r[1];
      inserted += r[1];
    }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks.length > 0 ? hunks[hunks.length - 1] : undefined;
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', aParts[at], at === n - 1 && !oldEndsNL));
      for (let i = 0; i < c.dels; i++) out.push(written('-', aParts[c.o + i], c.o + i === n - 1 && !oldEndsNL));
      for (let i = 0; i < c.ins; i++) out.push(written('+', bParts[c.p + i], c.p + i === m - 1 && !newEndsNL));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', aParts[at], at === n - 1 && !oldEndsNL));
  }
  return out.join('');
}
