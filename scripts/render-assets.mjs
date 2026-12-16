// SPDX-License-Identifier: LicenseRef-TickTock-Internal-Use-1.0
// Original TickTock artwork and chime. No external images, samples or fonts.
// Run with --write to rebuild, without arguments to check the committed assets.
import { readFileSync, writeFileSync } from 'node:fs';
import { crc32, deflateSync, inflateSync } from 'node:zlib';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const write = process.argv[2] === '--write';
const mobile = 'TickTock-App/assets/';
const web = 'TickTock-Web/frontend/customer/';
const theme = 'TickTock-Web/deployment/keycloak/themes/ticktock/login/resources/';
const clamp = (v) => Math.max(0, Math.min(1, v));
const distance = (x, y) => Math.sqrt(x*x + y*y);
function segment(x, y, a, b, c, d) {
  const u = c-a, v = d-b;
  const t = clamp(((x-a)*u + (y-b)*v) / (u*u + v*v));
  return distance(x-a-t*u, y-b-t*v);
}

// A dial open at two o'clock, with a check extending beyond the bezel.
// Work in a 100-unit square. One-pixel coverage at each edge avoids jagged diagonals.
function paint(buffer, offset, x, y, step, layer) {
  const mono = layer === 'mono';
  const solid = layer === 'full' || layer === 'back';
  const dial = x > 0 && y < 0 && x > -y*0.325 && -y > x*0.325
    ? Math.min(distance(x-10.51, y+32.33), distance(x-32.33, y+10.51))
    : Math.abs(distance(x, y) - 34);
  const tick = Math.min(segment(x,y,-11,1,-2,10), segment(x,y,-2,10,32,-24));
  const marks = Math.min(segment(x,y,0,-23,0,-19), segment(x,y,-23,0,-19,0),
                         segment(x,y,0,19,0,23), segment(x,y,19,0,23,0));
  const a = layer === 'back' ? 0 : clamp(0.5 + Math.max(3.85-dial, 1.52-marks) / step);
  const b = layer === 'back' ? 0 : clamp(0.5 + (4.1-tick) / step);
  const alpha = a + b - a*b;
  const t = clamp(0.47 + (y-x*0.3)/82);
  const h = clamp((x-y+15)/72);
  const light = clamp((x + y + 90)/180);
  const rgb = [
    [52+22*t, 181-104*t, 250-10*t],
    [38-22*h, 91+98*h, 224+12*h],
    [253-14*light, 255-10*light, 255],
  ];
  for (let k = 0; k < 3; k++) {
    const ink = rgb[0][k]*a*(1-b) + rgb[1][k]*b;
    const color = solid ? ink + (1-alpha)*rgb[2][k] : (alpha ? ink/alpha : 0);
    buffer[offset+k] = mono ? 0 : Math.round(color);
  }
  if (!solid) buffer[offset+3] = Math.round(255*alpha);
}

function chunk(kind, data) {
  const result = Buffer.alloc(12 + data.length);
  result.writeUInt32BE(data.length);
  result.write(kind, 4, 'ascii');
  data.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4,-4)), result.length-4);
  return result;
}

function icon(name, size, layer = 'full') {
  const path = new URL(name, root);
  const channels = layer === 'full' || layer === 'back' ? 3 : 4;
  const step = (layer === 'front' || layer === 'mono' ? 130 : 100) / size;
  const row = channels*size+1;
  const raw = Buffer.alloc(row*size);
  for (let y=0; y<size; y++) {
    for (let x=0; x<size; x++) {
      paint(raw, row*y+1+channels*x, (x+0.5-size/2)*step, (y+0.5-size/2)*step, step, layer);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size);
  header.writeUInt32BE(size,4);
  header[8] = 8;
  header[9] = channels === 3 ? 2 : 6;
  const start = Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'), chunk('IHDR',header)]);
  const end = chunk('IEND', Buffer.alloc(0));
  if (write) {
    writeFileSync(path, Buffer.concat([start, chunk('IDAT',deflateSync(raw,{level:9})),end]));
  }
  // zlib implementations can differ, so verify the pixels, CRCs and absence of metadata.
  const png = readFileSync(path);
  const data = png.subarray(start.length+8,-4-end.length);
  assert(png.equals(Buffer.concat([start,chunk('IDAT',data),end])), name);
  assert(inflateSync(data, { maxOutputLength: raw.length }).equals(raw), name);
}

function asset(name, data) {
  const path = new URL(name, root);
  if (write) writeFileSync(path, data);
  const original = readFileSync(path);
  assert(typeof data === 'string' ? original.toString().replaceAll('\r\n','\n') === data : original.equals(data), name);
}

function chime() {
  // Two overlapping bell strikes and a quiet tail for Android's looping fallback.
  const rate = 24000;
  const samples = rate * 2.4;
  const wav = Buffer.alloc(44 + samples*2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(rate,24); wav.writeUInt32LE(rate*2,28);
  wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34);
  wav.write('data',36); wav.writeUInt32LE(samples*2,40);
  function bell(t, pitch) {
    if (t < 0) return 0;
    const phase = 2 * Math.PI * pitch * t;
    const env = (1-Math.exp(-200*t))*Math.exp(-3.5*t);
    return env * (Math.sin(phase) + 0.19*Math.exp(-3*t)*Math.sin(2.007*phase)
      + 0.055*Math.exp(-6*t)*Math.sin(3.96*phase));
  }
  for (let i=0; i<samples; i++) {
    const t = i/rate;
    const signal = bell(t,659.255) + 0.87*bell(t-0.34,987.767);
    wav.writeInt16LE(Math.round(16500*signal*clamp((2.26-t)*8)),44+i*2);
  }
  return wav;
}

icon(mobile+'icon.png',1024);
icon(mobile+'favicon.png',96);
icon(mobile+'android-icon-background.png',1024,'back');
icon(mobile+'android-icon-foreground.png',1024,'front');
icon(mobile+'android-icon-monochrome.png',1024,'mono');
icon(mobile+'splash-icon.png',1024,'splash');
for (const size of [180,192,512]) icon(web+'public/ticktock-'+size+'.png',size);

const tone = chime();
asset(web+'src/mobile/alarm.wav',tone);
asset('TickTock-App/platforms/android/modules/focus-alarm/android/src/main/res/raw/tt_alarm_chime.wav',tone);

function svg(color, content) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none" stroke="'+color+
    '" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round">'+content+'</svg>\n';
}
const dial = '<path d="M24.2 7.07A13.6 13.6 0 1 0 32.93 15.8M15.6 20.4l3.6 3.6 13.6-13.6"/>';
const timer = '<path d="M16 4h8M20 4v5M30 13l3-3M21 16l-2 7 6 2"/><circle cx="20" cy="22" r="13"/>';
const join = '<circle cx="14" cy="13" r="6"/><path d="M4 32v-2a10 8 0 0 1 20 0v2H4M31 12v11m-5.5-5.5h11"/>';
asset(theme+'img/clock.svg',svg('#475cea',dial));
asset(theme+'img/timer.svg',svg('white',timer));
asset(theme+'img/person-add.svg',svg('white',join));

// These are embedded so the same CSS also works when built outside Keycloak.
const icons = [
  svg('white',dial),
  svg('#9ca3af','<path d="M6 12q0-4 4-4h20q4 0 4 4v16q0 4-4 4H10q-4 0-4-4zM7 12l13 10 13-10"/>'),
  svg('#9ca3af','<path d="M12 17v-5a8 8 0 0 1 16 0v5M20 24v4"/><rect x="7" y="17" width="26" height="18" rx="5"/>'),
];
const css = theme+'css/mobile-login.css';
let index = 0;
const expected = readFileSync(new URL(css,root),'utf8').replaceAll('\r\n','\n')
  .replace(/data:image\/svg\+xml,[^"]+/g, () => 'data:image/svg+xml,' + encodeURIComponent(icons[index++].trim()));
assert.equal(index,icons.length);
asset(css,expected);
console.log('Verified 9 PNGs, 2 PCM files and 6 SVGs, including inline login icons.');
