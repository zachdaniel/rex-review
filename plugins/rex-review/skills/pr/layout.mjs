// node layout.mjs arrange CLAUDE_BLOCK PR_BLOCK | restore CLAUDE_BLOCK
// arrange: PR on the right at 2/3 width and full height; every other pane of
// the window stacked on the left, Claude last and tallest. Panes only move;
// none are closed. restore: put back the layout from before arrange.
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { load, remove, save } from './state.mjs';
const rex = (args, input) => JSON.parse(execFileSync('rex', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }) || 'null');
const call = (method, params) => rex(['api', 'call', method, '-'], JSON.stringify(params));

function find(block) {
  const view = rex(['session', 'inspect', block, '--json']);
  for (const w of view.windows) {
    const tiled = w.layers.find(l => l.kind === 'tiled' && l.blocks.some(b => b.block_id === block));
    if (tiled) return { session: view.session_id, window: w, tree: strip(tiled.layout) };
  }
  throw new Error(`${block} is not in a tiled layout`);
}
// Trees are either a block ID or { direction, ratio, before, after, id }.
const strip = n => n.split ? { id: n.split.split_id, direction: n.split.direction, ratio: n.split.ratio, before: strip(n.split.before), after: strip(n.split.after) } : n.block_id;
const leaves = t => typeof t === 'string' ? [t] : [...leaves(t.before), ...leaves(t.after)];
const split = (direction, ratio, before, after) => ({ direction, ratio, before, after });
function prune(t, keep) {
  if (typeof t === 'string') return keep.has(t) ? t : null;
  const before = prune(t.before, keep), after = prune(t.after, keep);
  return before && after ? { ...t, before, after } : before || after;
}

// Rebuilds the window as `tree`. A temporary pane claims space beside the
// whole old layout, the tree grows there, and the old side empties itself.
// Every pane stays visible throughout, so a failure can't lose one.
function apply({ session, window, tree: old }, tree) {
  if (typeof tree === 'string') return;
  if (window.zoomed_block_id) call('session.zoom_block', { session_id: session, block_id: window.zoomed_block_id, zoom: false });
  const move = (block_id, anchor_block_id, direction, ratio) =>
    call('session.move_block', { session_id: session, block_id, anchor_block_id, direction, side: 'after', ratio });
  const temp = call('session.new_split', {
    session_id: session, anchor_id: old.id, direction: 'horizontal', side: 'after', focus: false,
    layout: { block: { flavor: 'com.superlogical.terminal.shell', label: 'layout', options: { command: ['/bin/cat'] } } },
  }).block_ids[0];
  try { move(leaves(tree)[0], temp, 'horizontal', 0.5); }
  finally { execFileSync('rex', ['block', 'close', '-s', session, temp], { stdio: 'ignore' }); }
  const grow = t => {
    if (typeof t === 'string') return;
    move(leaves(t.after)[0], leaves(t.before)[0], t.direction, t.ratio);
    grow(t.before); grow(t.after);
  };
  grow(tree);
}

// With "autobalance splits" on, the Rex app evens panes out shortly after one is
// created, ignoring the ratios asked for. Put them back until they stay put.
function settle(session, block, tree) {
  const sizes = t => typeof t === 'string' ? [] : [t, ...sizes(t.before), ...sizes(t.after)];
  const want = sizes(tree);
  let corrected = 0;
  for (let calm = 0, i = 0; calm < 5 && i < 16; i++) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    const have = sizes(find(block).tree);
    if (have.length !== want.length) break; // someone changed the panes; leave them be
    const off = want.filter((t, k) => Math.abs(have[k].ratio - t.ratio) > 0.01);
    calm = off.length ? 0 : calm + 1;
    corrected += off.length;
    for (const t of off) call('session.resize_pane', { session_id: session, direction: t.direction, before_block_id: leaves(t.before)[0], after_block_id: leaves(t.after)[0], ratio: t.ratio });
  }
  return corrected;
}

export function arrange(claude, pr) {
  const now = find(claude), all = leaves(now.tree);
  if (!all.includes(pr)) throw new Error('the PR is not in the same window as Claude');
  const others = all.filter(b => b !== claude && b !== pr);
  let above = others.at(-1);
  others.slice(0, -1).reverse().forEach((b, i) => { above = split('vertical', 1 / (i + 2), b, above); });
  const left = above ? split('vertical', others.length > 1 ? 0.45 : 0.3, above, claude) : claude;
  // Arranging twice must not forget the user's own layout. A save whose PR pane
  // is gone is left over from an earlier review.
  if (!all.includes(load(claude, 'layout')?.pr)) save(claude, 'layout', { pr, tree: now.tree });
  const tree = split('horizontal', 1 / 3, left, pr);
  apply(now, tree);
  call('session.focus_block', { session_id: now.session, block_id: claude });
  return settle(now.session, claude, tree);
}

export function restore(claude) {
  const saved = load(claude, 'layout');
  if (!saved) return false;
  const now = find(claude), here = leaves(now.tree);
  let tree = prune(saved.tree, new Set(here)); // panes may have closed since
  const known = new Set(leaves(tree));
  for (const b of here) if (!known.has(b)) tree = split('horizontal', 0.7, tree, b); // or opened
  apply(now, tree);
  call('session.focus_block', { session_id: now.session, block_id: claude });
  settle(now.session, claude, tree);
  remove(claude, 'layout');
  return true;
}

if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, claude, pr] = process.argv.slice(2);
  if (cmd === 'arrange' && pr) console.log(`arranged, sizes corrected ${arrange(claude, pr)} times`);
  else if (cmd === 'restore' && claude) console.log(restore(claude) ? 'layout restored' : 'nothing to restore');
  else { console.error('usage: layout.mjs arrange CLAUDE PR | restore CLAUDE'); process.exit(2); }
}
