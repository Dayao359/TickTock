import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Run once per checkout with the approved public group number and QR PNG.
// node scripts/configure-community.mjs <number> <qr.png>   or   --clear
const root = fileURLToPath(new URL('../', import.meta.url));
const [input, png] = process.argv.slice(2);
const number = input === '--clear' ? '' : input;
if (input !== '--clear' && (!/^[1-9]\d{4,11}$/.test(number) || !png)) {
  throw new Error('Expected a QQ group number and a PNG file, or --clear');
}
let qr = '';
if (number) {
  const data = readFileSync(png);
  if (data.length > 512 * 1024 || data.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' ||
      !data.subarray(-8).equals(Buffer.from('49454e44ae426082', 'hex'))) {
    throw new Error('Use a reviewed PNG up to 512 KiB.');
  }
  qr = 'data:image/png;base64,' + data.toString('base64');
}
const files = [
  'TickTock-Web/frontend/customer/src/components/community.json',
  'TickTock-App/src/features/settings/components/community.json',
].map(file => resolve(root, file));
const updates = new Map();
for (const file of files) {
  JSON.parse(readFileSync(file, 'utf8'));
  updates.set(file, number ? JSON.stringify({ number, qr }, null, 2) + '\n' : '{ "number": "", "qr": "" }\n');
}

for (const [name, label] of [['README.md', 'QQ 用户交流群'], ['README.en.md', 'QQ user group']]) {
  const file = resolve(root, name);
  const readme = readFileSync(file, 'utf8').replace(/ · <a href="https:\/\/ticktock\.ucuuoyz\.com\/home#feedback">(?:QQ 用户交流群|QQ user group) [0-9]+<\/a>/, '');
  const marker = /<a href="SECURITY\.md">(?:私下报告漏洞|Report a vulnerability privately)<\/a>/;
  if (!marker.test(readme)) throw new Error('Feedback section missing in ' + name);
  const link = ' · <a href="https://ticktock.ucuuoyz.com/home#feedback">' + label + ' ' + number + '</a>';
  updates.set(file, number ? readme.replace(marker, match => match + link) : readme);
}
for (const [file, text] of updates) writeFileSync(file, text);
