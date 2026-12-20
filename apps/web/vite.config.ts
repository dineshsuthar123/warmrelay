import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { createHash } from "node:crypto";
export default defineConfig({
  root: "apps/web",
  build: { outDir: "../../dist", emptyOutDir: true },
  plugins: [
    react(),
    tailwind(),
    {
      name: "warmrelay-shell",
      enforce: "post",
      generateBundle(_, bundle) {
        const urls = [
          "/",
          "/mark.svg",
          ...Object.keys(bundle)
            .filter((x) => x.startsWith("assets/"))
            .map((x) => "/" + x),
        ];
        const worker = `
const urls=${JSON.stringify(urls)}
const core=urls.filter(u=>u==='/'||u.endsWith('.css')||(u.endsWith('.js')&&!u.includes('/RelayScene-')))
const cacheable=r=>r.status===200&&!r.redirected&&!/no-store|private/i.test(r.headers.get('cache-control')||'')

// Only the operational shell gates installation. Optional resources are
// cached when requested, never eagerly fetched by the installer.
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const files=await Promise.all(core.map(async path=>{
  const response=await fetch(path,{credentials:'omit',redirect:'error',cache:'reload'})
  if(!cacheable(response))throw Error('Offline shell unavailable')
  return [path,response]
 }))
 const cache=await caches.open(name)
 await Promise.all(files.map(([path,response])=>cache.put(path,response)))
})()))

// Let the prior worker keep its tabs and shell until those tabs close.
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys()){
  if(/^warmrelay-[a-f0-9]{12}$/.test(k)&&k!==name)await caches.delete(k)
 }
 await self.clients.claim()
})()))

self.addEventListener('fetch',e=>{
 const req=e.request,u=new URL(req.url)
 if(u.origin!==location.origin||req.method!=='GET'||u.search||!urls.includes(u.pathname)||
    req.headers.has('authorization')||req.cache==='no-store')return
 const cached=()=>caches.match(u.pathname,{cacheName:name})
 if(u.pathname==='/')e.respondWith(fetch(req).catch(cached))
 else e.respondWith(cached().catch(()=>null).then(async hit=>{
  if(hit)return hit
  const response=await fetch(req)
  if(cacheable(response)){
   const copy=response.clone()
   e.waitUntil(caches.open(name).then(c=>c.put(u.pathname,copy)).catch(()=>{}))
  }
  return response
 }))
})`;
        const name =
          "warmrelay-" +
          createHash("sha256").update(worker).digest("hex").slice(0, 12);
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `const name=${JSON.stringify(name)}\n${worker}`,
        });
      },
    },
  ],
});
