// node open.mjs PR   (a number, a URL, or a branch: anything `gh pr view` takes)
// Opens the PR's diff in a terminal-browser beside this pane, arranges the
// window, and prints what watch.mjs needs. --check only checks requirements.
import { execFileSync } from 'node:child_process';
import { arrange } from './layout.mjs';
import { save } from './state.mjs';
const sh = (cmd, ...args) => execFileSync(cmd, args, { encoding: 'utf8' });
const claude = process.env.REX_BLOCK, arg = process.argv[2];
const fail = message => { console.error(message); process.exit(1); };

// Report everything that's missing at once.
const works = (cmd, ...args) => { try { execFileSync(cmd, args, { stdio: 'ignore' }); return true; } catch { return false; } };
const missing = [];
if (typeof WebSocket === 'undefined') missing.push(`Node 22 or newer (this is ${process.version})`);
if (!works('rex', 'version')) missing.push('the Rex command line tool, `rex`');
else if (!sh('rex', 'send', '--help').includes('--submit')) missing.push('Rex 1.0.2 or newer: this `rex` has no `rex send --submit`');
else if (!claude) missing.push('a Rex pane: Claude Code has to be running inside Rex');
else if (!works('rex', 'session', 'inspect', claude, '--json')) missing.push('a reachable Rex pane: $REX_BLOCK is out of date, so restart Claude Code in Rex');
if (!works('terminal-browser', '--version')) missing.push('terminal-browser');
if (!works('gh', '--version')) missing.push('the GitHub CLI, `gh`');
else if (!works('gh', 'auth', 'status', '--active', '--hostname', 'github.com')) missing.push('a GitHub login: run `gh auth login`');
if (missing.length) fail('rex-review needs:\n' + missing.map(m => `- ${m}`).join('\n'));
if (arg === '--check') { console.log('ready'); process.exit(0); }

let view;
try { view = JSON.parse(sh('gh', 'pr', 'view', ...(arg ? [arg] : []), '--json', 'url,number,title,headRefOid,baseRefName')); }
catch { fail('gh could not open that PR (its message is above)'); }
const repo = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/pull/.exec(view.url)?.[1], url = view.url + '/files';
if (!repo) fail(`only github.com PRs work, not ${view.url}`);
const browser = () => JSON.parse(sh('terminal-browser', 'ls', '--json')).browsers.find(b => b.inCurrentTab);
let b = browser();
if (!b) sh('terminal-browser', 'open', url, '--split', 'right');
else if (!b.tabs.some(t => t.url.startsWith(view.url))) sh('terminal-browser', 'new-tab', '--browser', b.key, url);
for (let i = 0; i < 40 && !(b = browser()); i++) await new Promise(r => setTimeout(r, 250));
if (!b) fail('the browser did not open');
save(claude, 'browser', { pane: b.pane.pane });
let layout = 'arranged';
try { arrange(claude, b.pane.pane); } catch (e) { layout = 'left alone: ' + (e.stderr || e.message); }
console.log(JSON.stringify({ repo, pr: view.number, title: view.title, base: view.baseRefName, head: view.headRefOid, port: b.cdpPort, prPane: b.pane.pane, layout }, null, 1));
