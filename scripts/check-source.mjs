// Check the index so a local edit cannot hide an unsafe staged version.
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkInventory } from './license-report.mjs';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
if (realpathSync(git('rev-parse', '--show-toplevel').trim()) !== realpathSync(cwd)) {
  throw new Error('Run this check from a standalone TickTock Git checkout.');
}

checkInventory(path => git('show', ':' + path));
const entries = git('ls-files', '-s', '-z').split('\0').filter(Boolean);
const blocked = /(^|\/)(\.codex(-tmp)?|\.playwright-mcp|\.claude|\.idea|\.expo|node_modules|build|dist|coverage|\.git|commercial|private-edition|private-extension|AndroidSigning|secrets|backups|build-artifacts|\.npmrc|local\.properties|credentials\.json|google-services\.json|GoogleService-Info\.plist)(\/|$)/i;
const binary = /\.(p12|jks|keystore|key|pem|pfx|p8|mobileprovision|apk|aab|ipa|bak|har|log|dump|tsbuildinfo|7z|rar|tgz|sqlite\d*|db|zip|tar(\.gz)?)$/i;
const env = /(^|[/.])env(rc)?($|\.)/i;
const roots = /^(?:TickTock-(?:Web|App)\/|\.github\/workflows\/|\.github\/ISSUE_TEMPLATE\/(?:feature|bug)\.yml$|\.github\/readme\/(?:desktop(?:-dark)?|tasks|focus|habits)\.png$|licenses\/|scripts\/|(?:\.gitignore|\.gitattributes|LICENSE|README(?:\.en)?\.md|SECURITY\.md|CONTRIBUTING\.md|RELEASE\.md|THIRD_PARTY_NOTICES\.md)$)/;
const required = new Set(['LICENSE','THIRD_PARTY_NOTICES.md','TickTock-Web/package.json','TickTock-App/package.json',
  'TickTock-Web/package-lock.json','TickTock-App/package-lock.json','scripts/license-report.mjs',
  'scripts/render-assets.mjs','licenses/npm.tsv','licenses/Apache-2.0.txt','licenses/upstream/expo.txt',
  'licenses/upstream/ionicons.txt','licenses/upstream/react-native.txt','licenses/upstream/skia.txt']);
const seen = new Set();
const migration = /^TickTock-Web\/backend\/prisma\/(?:20260713_refresh_sessions|20261130_habit_cards|20261208_local_sync|20261211_task_schedule|migrations\/\d{14}_[a-z0-9_]+\/migration)\.sql$/;
const issues = [];
for (const entry of entries) {
  const path = entry.slice(entry.indexOf('\t') + 1);
  required.delete(path);
  if (path.startsWith('TickTock-Web/backend/src/cloud/')) issues.push('Unexpected hosted service: ' + path);
  if (/\.sql(?:\..+)?$/i.test(path) && !migration.test(path)) issues.push('Unexpected database dump: ' + path);
  if (!roots.test(path) || /[:\\\x00-\x1f]/.test(path) || seen.has(path.toLowerCase())) {
    issues.push('Unexpected or ambiguous path: ' + path);
  }
  seen.add(path.toLowerCase());
  if (/(^|\/)(?:[^/]*[-_])?(?:commercial|private-edition|private-extension)(?:[._\/-]|$)/i.test(path)) {
    issues.push('Unexpected edition-specific path: ' + path);
  }
  if (path.endsWith('.env.example')) {
    const template = git('show', ':' + path);
    for (const match of template.matchAll(/(?:mysql|postgres|redis):\/\/[^/:\s]+:([^@\s]+)@/gi)) {
      if (!/^replace_me$/i.test(match[1])) issues.push('Check template credential: ' + path);
    }
  }
  if (path.endsWith('/package.json')) {
    const manifest = JSON.parse(git('show', ':' + path));
    if (manifest.license !== 'SEE LICENSE IN LICENSE' ||
        git('show', ':' + path.replace(/package[.]json$/, 'LICENSE')) !== git('show', ':LICENSE')) issues.push('Check project license: ' + path);
  }
  if (path.endsWith('/package-lock.json')) {
    const lock = JSON.parse(git('show', ':' + path));
    for (const [key, pkg] of Object.entries(lock.packages)) {
      if (!key.includes('node_modules/') && pkg.license !== 'SEE LICENSE IN LICENSE') {
        issues.push('Check workspace license: ' + path + ' ' + key);
      }
      if (pkg.resolved && !pkg.link && !pkg.resolved.startsWith('https://registry.npmjs.org/')) {
        issues.push('Review non-registry dependency: ' + path);
        break;
      }
    }
  }
  if (!entry.startsWith('100') || blocked.test(path) || binary.test(path) ||
      (env.test(path) && !path.endsWith('.env.example'))) {
    issues.push('Unexpected file or link: ' + path);
  }
}

for (const file of required) issues.push('Missing release file: ' + file);
if (!required.has('LICENSE') && createHash('sha256').update(git('show',':LICENSE')).digest('hex') !== 'dce9e7d1ad10db84f0eb2ca9b9062ebd2c65b3c393f683ee132c5464a860849f') {
  issues.push('Review root license');
}

// Only list paths, never matched lines or possible credentials.
const rules = [
  'workspace[_]snapshots|start[B]ackupSchedule|run[B]ackupCycle',
  'PRIVATE[_]EDITION[_]ONLY|private[P]rovider|commercial[_]grants|Commercial[G]rant',
  '(mysql|postgres|redis)://[^/:[:space:]]+:[[:alnum:]_+-]{16,}@',
  '-----BEGIN ([A-Z0-9 ]+ )?PRIVATE KEY-----',
  '(github_pat_[[:alnum:]_]{40,}|gh[pousr]_[[:alnum:]]{36,}|AKIA[A-Z0-9]{16}|npm_[[:alnum:]]{36,})',
  `^[[:space:]]*(JWT_SECRET|SMTP_PASS|MOBILE_GITEA_READ_TOKEN|UAC_WEB_SECRET|UAC_PROFILE_SECRET|SEED_ADMIN_PASSWORD|REDIS_PASSWORD|MYSQL_ROOT_PASSWORD|MYSQL_PASSWORD|AWS_SECRET_ACCESS_KEY|GITHUB_TOKEN)[[:space:]]*=[[:space:]]*["']?[^"[:space:]']+`,
];
rules.push(
  '(xox[baprs]-[[:alnum:]-]{20,}|sk-[[:alnum:]_-]{32,}|AIza[[:alnum:]_-]{35})'
);
const result = spawnSync('git', ['grep', '--cached', '-I', '-l', '-z', '-E', ...rules.flatMap(r => ['-e', r]), '--'], { cwd, encoding: 'utf8' });
if (![0, 1].includes(result.status)) throw new Error('git grep failed: ' + result.stderr);
for (const file of result.stdout.split('\0').filter(Boolean)) issues.push('Possible secret: ' + file);

if (issues.length) {
  console.error(issues.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Checked ' + entries.length + ' tracked files for unexpected paths and common credentials.');
}
