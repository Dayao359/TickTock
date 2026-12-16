import { t as tr } from '@/shared/i18n';
import { toByteArray } from 'base64-js';
import { Directory, File, Paths } from 'expo-file-system';
import { digestStringAsync, CryptoDigestAlgorithm, randomUUID } from 'expo-crypto';
import { imageId, type Backup } from './model';
type Picture = Backup['images'][number];
function dir() {
  return new Directory(Paths.document, 'local-images');
}
export function imageFile(id: string) {
  imageId.parse(id);
  return new File(dir(), id.slice(9));
}
export function imageType(base64: string): Picture['mime'] {
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  const head = String.fromCharCode(...toByteArray(base64.slice(0, 24)));
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'image/webp';
  if (
    head.slice(4, 8) === 'ftyp' &&
    ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(head.slice(8, 12))
  )
    return 'image/heic';
  throw Error(tr("请选择 JPEG、PNG、GIF、WebP 或 HEIC 图片"));
}
export async function photoDigest(base64: string) {
  return 'tt-image:' + (await digestStringAsync(CryptoDigestAlgorithm.SHA256, base64));
}
export async function savePhoto(pic: Picture) {
  if (
    pic.base64.length > 12 * 1024 * 1024 ||
    imageType(pic.base64) !== pic.mime ||
    (await photoDigest(pic.base64)) !== pic.id
  )
    throw Error(tr("图片校验失败或超过单张 9 MB"));
  const folder = dir();
  folder.create({ idempotent: true, intermediates: true });
  const target = imageFile(pic.id);
  if (target.exists && (await photoDigest(await target.base64())) === pic.id) return;
  const tmp = new File(folder, randomUUID());
  try {
    tmp.write(pic.base64, { encoding: 'base64' });
    if ((await photoDigest(await tmp.base64())) !== pic.id) throw Error(tr("无法保存完整图片"));
    if (target.exists) target.delete();
    tmp.move(target);
  } finally {
    if (tmp.exists && tmp.uri !== target.uri) tmp.delete();
  }
}
export async function pickedPhoto(uri: string): Promise<Picture> {
  const file = new File(uri);
  if (file.size > 9 * 1024 * 1024) throw Error(tr("单张图片最大 9 MB"));
  const base64 = await file.base64();
  return { base64, mime: imageType(base64), id: await photoDigest(base64) };
}
export async function copyPhoto(uri: string) {
  const pic = await pickedPhoto(uri);
  await savePhoto(pic);
  return pic.id;
}
export async function readPhoto(id: string): Promise<Picture> {
  const base64 = await imageFile(id).base64();
  if ((await photoDigest(base64)) !== id) throw Error(tr("本地图片损坏，请恢复备份"));
  return { id, mime: imageType(base64), base64 };
}
