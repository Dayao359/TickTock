// SPDX-License-Identifier: LicenseRef-TickTock-Internal-Use-1.0
// Approve changes only after checking the font license and updating THIRD_PARTY_NOTICES.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';

const reviewed = new Map([
  ['Ionicons.ttf', 'fa2ab7d2557819b2bfe5009e46844efa7170cf177be7735d43aa2ac1295f1d54'],
  ['MaterialSymbols_100Thin.ttf', 'a7cd069fe327e3170977d31f6c0e41c7c63d088438b6c09b4301d31f49865c7f'],
  ['MaterialSymbols_200ExtraLight.ttf', 'a3073a763a92b2d1e3e668b1e65ba0761c98870a4cd8fd1cdd5f3a7ee2f2a93f'],
  ['MaterialSymbols_300Light.ttf', 'b25377679722a2870614bc102ce03e90dfbc75aa62b2995db082354ed5f0de19'],
  ['MaterialSymbols_400Regular.ttf', '6b082af06714ff42ca3a4ef149ea5dc00e33923cfe2db96169f87f633251412e'],
  ['MaterialSymbols_500Medium.ttf', '859eac6fa7345e020016625d7f95283ad9f0ffac431c0e5b57fdf8faf7a760d5'],
  ['MaterialSymbols_600SemiBold.ttf', 'd5b4250a93b2fda0f84b41964694244dcf3036d4edfd06a37aece643cc50eb98'],
  ['MaterialSymbols_700Bold.ttf', '7e35820a7b60b048f172adcc9fcef1fbd7a5bf627ba09809d881cae6429f9ef5'],
]);
const output = resolve(process.argv[2] || 'dist');
const { fileMetadata } = JSON.parse(readFileSync(resolve(output, 'metadata.json'), 'utf8'));
for (const platform of ['android', 'ios']) {
  const expected = new Map([...reviewed].filter(([name]) => platform === 'android' || name === 'Ionicons.ttf'));
  const count = expected.size;
  for (const asset of fileMetadata[platform].assets) {
    if (!/^(ttf|otf|ttc|woff2?|eot)$/i.test(asset.ext)) continue;
    if (!/^assets[\\/][a-f0-9]+$/i.test(asset.path)) throw Error('Unexpected Expo font path');
    const hash = createHash('sha256').update(readFileSync(resolve(output, asset.path.replaceAll('\\', '/')))).digest('hex');
    const match = [...expected].find(([, digest]) => digest === hash);
    if (!match) throw Error('Review unexpected font on ' + platform + ': ' + asset.path);
    expected.delete(match[0]);
  }
  if (expected.size) throw Error('Missing fonts on ' + platform + ': ' + [...expected.keys()].join(', '));
  console.log(platform + ': verified ' + count + ' font files.');
}
