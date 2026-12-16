// SPDX-License-Identifier: LicenseRef-TickTock-Internal-Use-1.0
// The lock inventory is platform independent. Installed notices are specific to a build host.
import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const projects = ['TickTock-App', 'TickTock-Web'];
const load = path => readFileSync(join(root, path), 'utf8');
const inventory = 'licenses/npm.tsv';
const verifiedMIT = new Map([
  ['exit@0.1.2', 'sha512-Zk/eNKV2zbjpKzrsQ+n1G6poVbErQxJ0LBOJXaKZ1EViLzH+hrLu9cdXI4zw9dBQJslwBEpbQ2P1oS7nDxs6jQ=='],
  ['xmlhttprequest-ssl@2.1.2', 'sha512-TEU+nJVUUnA4CYJFLvK5X9AOeH4KvDvhIfm0vV1GaQRtchnG0hgK5p8hw/xjv8cunWYCsiPCSDzObPyhEwq3KQ=='],
]);

function entries(project, read) {
  const { packages } = JSON.parse(read(project + '/package-lock.json'));
  const rows = [];
  for (const [path, pkg] of Object.entries(packages)) {
    if (!path.includes('node_modules/') || pkg.link) continue;
    if (!/^(?:[a-zA-Z0-9@_.-]+\/)*node_modules\/(?:@[a-zA-Z0-9_.-]+\/)?[a-zA-Z0-9_.-]+$/.test(path)) {
      throw Error('Unexpected package location: ' + path);
    }
    const name = pkg.name || path.split('node_modules/').at(-1);
    const key = name + '@' + pkg.version;
    if (!/^(?:@[a-zA-Z0-9_.-]+\/)?[a-zA-Z0-9_.-]+$/.test(name) || !pkg.version || !pkg.integrity || /[\r\n\t]/.test(key) || /(^|\/)\.\.?(\/|$)|[\\:]/.test(path)) {
      throw Error('Invalid dependency entry: ' + path);
    }
    let license = pkg.license;
    if (!license && verifiedMIT.get(key) === pkg.integrity) {
      const notice = read('licenses/upstream/' + name + '.txt');
      if (!notice.includes('Permission is hereby granted') || !notice.includes('THE SOFTWARE IS PROVIDED')) {
        throw Error('Missing MIT notice for ' + key);
      }
      license = 'MIT';
    }
    if (!license || /UNLICENSED|SEE LICENSE|[\r\n\t]/i.test(license)) {
      throw Error('Review the license for ' + key);
    }
    rows.push({ project, path, name, key, scope: pkg.dev ? 'dev' : 'prod', license,
      evidence: pkg.license ? 'lock' : 'licenses/upstream/' + name + '.txt' });
  }
  return rows;
}

function table(read) {
  const rows = projects.flatMap(project => entries(project, read).map(row =>
    [row.project, row.scope, row.key, row.license, row.evidence].join('\t')));
  return ['project\tscope\tpackage@version\tlicense\tevidence', ...new Set(rows.sort()), ''].join('\n');
}

export function checkInventory(read = load) {
  const text = table(read);
  if (read(inventory).replaceAll('\r\n','\n') !== text) {
    throw Error('Review package licenses and regenerate with node scripts/license-report.mjs --update');
  }
  console.log('Verified ' + (text.split('\n').length - 2) + ' dependency license rows.');
}

// Supplement tarballs that omit a monorepo license or put it in the README.
const groups = [
  [/^(expo$|expo-|@expo\/|babel-preset-expo$)/, 'expo'],
  [/^(@react-native\/|metro$|metro-|ob1$|react-devtools-core$|babel-plugin-react-compiler$|react$|client-only$|server-only$|hermes-compiler$)/, 'react-native'],
  [/^@radix-ui\//, 'radix'],
  [/^(agent-base|https-proxy-agent)$/, 'proxy-agents'],
  [/^victory-vendor$/, 'victory'],
  [/^@yarnpkg\/lockfile$/, 'lockfile'],
];

function notices(project) {
  const target = join(root, 'build-artifacts', project);
  const texts = new Map();
  const review = new Set();
  const absent = new Set();
  const record = (id, content) => {
    const body = content.replaceAll('\r\n','\n').trim();
    if (!body || body.includes('\0')) throw Error('Invalid license file: ' + id);
    if (!texts.has(body)) texts.set(body, new Set());
    texts.get(body).add(id);
  };
  const installed = realpathSync(join(root, project, 'node_modules'));
  for (const row of entries(project, load)) {
    if (row.scope === 'dev') continue;
    const dir = join(root, project, row.path);
    if (!existsSync(dir)) { absent.add(row.key); continue; }
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    if (pkg.name+'@'+pkg.version !== row.key) throw Error('Run npm ci first: ' + row.path);
    let license = false;
    function collect(folder) {
      const base = join(dir,folder);
      for (const file of readdirSync(base,{withFileTypes:true})) {
        if (!file.isFile() || !/(^|\.)(licen[cs]es?|notice|copying|copyrightnotice)([._-].*)?$/i.test(file.name)) continue;
        const path = realpathSync(join(base,file.name));
        if (!(path.startsWith(installed+sep) || path.startsWith(realpathSync(dir)+sep))) throw Error(path);
        if (/^(licen[cs]e|copying)/i.test(file.name)) license = true;
        record(row.key + ' / ' + folder + file.name, readFileSync(path, 'utf8'));
      }
    }
    collect('');
    if (row.name === 'victory-vendor') {
      for (const vendor of readdirSync(join(dir, 'lib-vendor'))) collect('lib-vendor/'+vendor+'/');
      license = false; // Also include the parent project's MIT grant.
    }
    if (row.name === '@react-native/debugger-frontend') collect('dist/third-party/');
    if (license) continue;
    if (row.name === 'jsonify' && row.license === 'Public Domain') {
      record(row.key, 'Public domain. See package README.'); continue;
    }
    if (['bser','fb-watchman','fb-dotslash'].includes(row.name) && row.license.includes('Apache-2.0')) {
      record(row.key,load('licenses/Apache-2.0.txt')); continue;
    }
    if (row.name === '@expo/ws-tunnel') { review.add(row.key+' / '+row.license); continue; }
    const source = groups.find(([test]) => test.test(row.name))?.[1] ?? row.name;
    const file = 'licenses/upstream/'+source+'.txt';
    if (existsSync(join(root,file))) record(row.key+' / '+file,load(file));
    else review.add(row.key+' / '+row.license);
  }
  for (const file of readdirSync(join(root,'licenses/upstream'))) {
    if (!file.endsWith('.txt')) continue;
    record('licenses/upstream/'+file, load('licenses/upstream/'+file));
  }
  for (const name of ['LICENSE','THIRD_PARTY_NOTICES.md','licenses/Apache-2.0.txt',
    'licenses/react-navigation.txt','licenses/react-native-liquid-tabs.txt','licenses/react-native-screen-transitions.txt',
    'TickTock-Web/frontend/customer/public/Noto-Emoji-LICENSE.txt',
    'TickTock-App/platforms/android/modules/glass-menu-android/LICENSE',
    'TickTock-App/platforms/android/modules/glass-menu-android/android/src/main/assets/fonts/Inter-OFL.txt']) {
    record(name,load(name));
  }
  mkdirSync(target,{recursive:true});
  writeFileSync(join(target,'NOTICES.txt'),Array.from(texts, ([body,ids]) =>
    Array.from(ids).sort().join('\n')+'\n\n'+body+'\n').join('\n----------------------------------------\n\n'));
  writeFileSync(join(target,'review.json'),JSON.stringify({
    project, missingText:[...review].sort(), notInstalledOnHost:[...absent].sort(),
  },null,2)+'\n');
  console.log(project + ': ' + texts.size + ' distinct texts, ' + review.size +
    ' need review, ' + absent.size + ' not installed on this host. See build-artifacts/'+project);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv[2] === '--update') writeFileSync(join(root,inventory),table(load));
  checkInventory();
  if (process.argv[2] === '--notices') {
    const project = process.argv[3];
    if (!projects.includes(project)) throw Error('Choose TickTock-App or TickTock-Web');
    notices(project);
  }
}
