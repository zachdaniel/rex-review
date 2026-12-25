// Each Claude pane keeps its own state, so several reviews can run at once.
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
const file = (block, name) => join(homedir(), '.local/state/rex-review', block.replace(/[^\w-]/g, '_'), name + '.json');
export const load = (block, name) => { try { return JSON.parse(readFileSync(file(block, name), 'utf8')); } catch { return null; } };
export function save(block, name, value) {
  const f = file(block, name);
  mkdirSync(join(f, '..'), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`; // the watcher and tour.mjs can save at once
  writeFileSync(tmp, JSON.stringify(value));
  renameSync(tmp, f);
  return value;
}
export const remove = (block, name) => rmSync(file(block, name), { force: true });
