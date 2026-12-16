import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

// Precache the files in this specific customer build. API responses and auth redirects never enter this cache.
export function mobileOffline(): Plugin {
  let desktopPreview = false;
  return {
    name: 'ticktock-mobile-offline',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      desktopPreview = config.mode === 'desktop-preview';
    },
    generateBundle(_, bundle) {
      const files = [
        '/index.html',
        '/manifest.webmanifest',
        '/ticktock-180.png',
        '/ticktock-192.png',
        '/ticktock-512.png',
        ...Object.keys(bundle)
          .filter((p) => p.startsWith('assets/') && !p.endsWith('.map'))
          .map((p) => '/' + p),
      ];
      const version = createHash('sha256')
        .update(JSON.stringify(files))
        .update(String(bundle['index.html']?.type === 'asset' ? bundle['index.html'].source : ''))
        .digest('hex')
        .slice(0, 16);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `
const name='ticktock-customer-${version}';
const files=${JSON.stringify(files)};
const pages=new Set(['/','/login','/register','/app','/local','/local-users','/privacy','/forgot-password']);
self.addEventListener('install',event=>event.waitUntil(caches.open(name).then(c=>c.addAll(files.map(f=>new Request(f,{cache:'reload'}))))));
${desktopPreview ? "self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));" : ''}
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith('ticktock-customer-')&&key!==name)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin)return;
  if(req.mode==='navigate'&&pages.has(url.pathname)&&!url.searchParams.has('uac')){
    event.respondWith(caches.open(name).then(async c=>(await c.match('/index.html'))||fetch(req)));return;
  }
  if(files.includes(url.pathname)&&url.pathname!=='/index.html'&&!url.search)
    event.respondWith(caches.open(name).then(async c=>(await c.match(url.pathname))||fetch(req)));
});
`,
      });
    },
  };
}
