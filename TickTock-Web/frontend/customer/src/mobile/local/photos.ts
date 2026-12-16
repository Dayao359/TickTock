import type { Backup } from './model';
type Picture = Backup['images'][number];
export function pictureType(base64: string): Picture['mime'] {
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (base64.startsWith('R0lGOD')) return 'image/gif';
  const head = atob(base64.slice(0, 24));
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'image/webp';
  if (head.slice(4, 8) === 'ftyp' && ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(head.slice(8, 12)))
    return 'image/heic';
  throw Error('请选择 JPEG、PNG、GIF、WebP 或 HEIC 图片');
}
export async function pictureId(base64: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(base64)));
  return 'tt-image:' + Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('');
}
export async function readPicture(file: Blob): Promise<Picture> {
  if (file.size > 9 * 1024 * 1024) throw Error('单张图片最大 9 MB');
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const base64 = url.slice(url.indexOf(',') + 1);
  return { base64, mime: pictureType(base64), id: await pictureId(base64) };
}
