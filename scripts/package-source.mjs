// An index tree has no parent, author, remote or commit message.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const out = resolve(process.argv[2] || '../TickTock-Source.zip');
if (!out.endsWith('.zip')) throw new Error('Choose a new .zip path');
const git = (...args) => execFileSync('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 });
const currentTree = () => git('write-tree').toString().trim();
const tree = currentTree();
execFileSync(process.execPath, ['scripts/check-source.mjs'], { cwd, stdio: 'inherit' });
execFileSync(process.execPath, ['scripts/render-assets.mjs'], { cwd, stdio: 'inherit' });
if (tree !== currentTree()) throw new Error('Index changed during validation');
if (git('status','--porcelain','--untracked-files=all').toString().split('\n').some(s => s && s[1] !== ' ')) {
  throw new Error('Review and stage all intended changes before packaging.');
}
const source = git('archive', '--format=zip', '--mtime=2000-01-01T00:00:00Z', '--prefix=TickTock-Source/', tree);
const digest = createHash('sha256').update(source).digest('hex');
writeFileSync(out, source, { flag: 'wx' });
console.log(digest + '  ' + out);
