import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Never rotate existing material on restart, even when a file looks incomplete.
export function ensureSecret(file, mode = 0o400) {
  try {
    writeFileSync(file, randomBytes(32).toString('hex'), { flag: 'wx', mode });
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
  }
  if (!/^[a-f0-9]{64}$/.test(readFileSync(file, 'utf8'))) throw new Error('Invalid secret file: ' + file);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // MySQL drops privileges to its own UID. Only the relevant containers get these volumes.
  ensureSecret('/run/mysql-root/password', 0o444);
  ensureSecret('/run/mysql-user/password', 0o444);
  ensureSecret('/run/signing/key');
}
