// node tour.mjs load FILE | next | back | goto N | stop | status
// FILE: {"repo":"owner/name","pr":1,"steps":[STEP]}. SKILL.md describes a STEP.
// load checks every step against the PR's diff and fetches surrounding code.
import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { load, remove, save } from './state.mjs';
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 27, stdio: ['ignore', 'pipe', 'pipe'] });

// Line numbers GitHub's diff shows, as "L12" and "R12", by file. "+12" is an added line.
function diffLines(repo, pr) {
  const files = new Map();
  for (const line of gh('api', '--paginate', `repos/${repo}/pulls/${pr}/files`, '--jq', '.[] | {filename, patch} | tojson').split('\n').filter(Boolean)) {
    const { filename, patch } = JSON.parse(line), seen = new Set();
    let l = 0, r = 0;
    for (const x of (patch ?? '').split('\n')) {
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(x);
      if (m) { l = +m[1]; r = +m[2]; }
      else if (x[0] === '-') seen.add('L' + l++);
      else if (x[0] === '+') { seen.add('+' + r); seen.add('R' + r++); }
      else if (x[0] === ' ') { seen.add('L' + l++); seen.add('R' + r++); }
    }
    files.set(filename, patch == null ? null : seen); // no patch: too large to check
  }
  return files;
}

function prepare(t) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(t.repo) || !Number.isInteger(t.pr) || !t.steps?.length) throw new Error('need repo, pr and steps');
  const diff = diffLines(t.repo, t.pr), problems = [], sources = new Map();
  let head, base;
  t.steps.forEach((s, i) => {
    const bad = m => problems.push(`step ${i + 1}: ${m}`);
    if (!s.note) bad('needs a note');
    if (s.path) {
      if (!Number.isInteger(s.from)) bad('needs from');
      else if (!diff.has(s.path)) bad(`${s.path} is not in this PR; use context for unchanged code`);
      else if (diff.get(s.path)) for (const n of [s.from, s.to ?? s.from])
        if (!diff.get(s.path).has((s.side ?? 'R') + n)) bad(`${s.path}:${n} is not a line in the diff`);
    }
    s.context = [s.context ?? []].flat();
    for (const c of s.context) {
    if (!c.path || !Number.isInteger(c.from) || !(c.to >= c.from) || c.to - c.from >= 40) { bad('context needs path, from and to, at most 40 lines'); continue; }
    try {
      if (!head) {
        const [h, b] = gh('api', `repos/${t.repo}/pulls/${t.pr}`, '--jq', '.head.sha + " " + .base.sha').trim().split(' ');
        head = h;
        // Where the branch started, so "before" matches the left side of the diff.
        base = gh('api', `repos/${t.repo}/compare/${b}...${h}`, '--jq', '.merge_base_commit.sha').trim();
      }
      const ref = c.before ? base : head, key = ref + c.path;
      if (!sources.has(key)) sources.set(key, gh('api', `repos/${t.repo}/contents/${c.path.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`, '-H', 'Accept: application/vnd.github.raw').split('\n'));
      c.changed = !c.before && Array.from({ length: c.to - c.from + 1 }, (_, i) => '+' + (c.from + i)).some(n => diff.get(c.path)?.has(n));
      const code = sources.get(key).slice(c.from - 1, c.to);
      if (!code.length) { bad(`${c.path} has no line ${c.from}`); continue; }
      const indent = Math.min(...code.filter(x => x.trim()).map(x => /^\s*/.exec(x)[0].length));
      c.code = code.map(x => x.slice(indent)).join('\n');
    } catch { bad(`could not read ${c.path}${c.before ? ' before this PR' : ''}`); }
    }
  });
  if (problems.length) throw new Error('not loaded:\n' + problems.join('\n'));
  return t;
}
const store = (block, t) => save(block, 'tour', { ...t, rev: `${Date.now()}-${Math.random()}` });
export function move(block, cmd, arg) {
  if (cmd === 'stop') { remove(block, 'tour'); return null; }
  const t = load(block, 'tour');
  if (!t) throw new Error('no walkthrough loaded');
  const i = cmd === 'next' ? t.i + 1 : cmd === 'back' ? t.i - 1 : Number(arg) - 1;
  if (!t.steps[i]) throw new Error(`no such step; on ${t.i + 1} of ${t.steps.length}`);
  return store(block, { ...t, i });
}
if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, arg] = process.argv.slice(2), block = process.env.REX_BLOCK;
  let t;
  try {
    if (!block) throw new Error('$REX_BLOCK is not set: run this from a Rex pane');
    if (cmd === 'load') {
      t = store(block, { ...prepare(JSON.parse(readFileSync(arg, 'utf8'))), i: 0 });
    } else if (cmd === 'status') t = load(block, 'tour');
    else if (['next', 'back', 'goto', 'stop'].includes(cmd)) t = move(block, cmd, arg);
    else throw new Error('usage: tour.mjs load FILE | next | back | goto N | stop | status');
  } catch (e) { console.error(e.message); process.exit(1); }
  if (!t) { console.log('no walkthrough'); process.exit(0); }
  let shown;
  for (let i = 0; i < 60 && (shown = load(block, 'shown'))?.rev !== t.rev; i++) await new Promise(r => setTimeout(r, 100));
  const s = t.steps[t.i];
  console.log(`step ${t.i + 1}/${t.steps.length} ${[s.title, s.path && `${s.path}:${s.from}`].filter(Boolean).join(', ')} ${shown?.rev !== t.rev ? 'NOT SHOWN: is the watcher running and the PR open?' : shown.found ? 'on screen' : 'LINES NOT FOUND in the diff'}\n${s.note}`);
}
