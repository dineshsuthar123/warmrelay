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
        const name =
          "warmrelay-" +
          createHash("sha256")
            .update(JSON.stringify(urls))
            .digest("hex")
            .slice(0, 12);
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: `
const name=${JSON.stringify(name)},urls=${JSON.stringify(urls)}
// An unavailable font or poster must not make the offline task shell unusable.
const decorative=u=>u.endsWith('.webp')||u.endsWith('.woff2')
self.addEventListener('install',e=>e.waitUntil(caches.open(name).then(async c=>{
 await c.addAll(urls.filter(u=>!decorative(u)&&!u.endsWith('.glb')&&!u.includes('/RelayScene-')))
 await Promise.allSettled(urls.filter(decorative).map(u=>c.add(u)))
 await self.skipWaiting()
})))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('warmrelay-')&&k!==name).map(k=>caches.delete(k)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url)
 if(u.origin!==location.origin||e.request.method!=='GET'||u.search||!urls.includes(u.pathname))return
 if(u.pathname==='/')e.respondWith(fetch(e.request).catch(()=>caches.match('/')))
 else e.respondWith(caches.match(u.pathname).then(async hit=>{
  if(hit)return hit
  const response=await fetch(e.request)
  if(response.ok && !response.redirected && !/no-store|private/i.test(response.headers.get('cache-control')||'')){
   try{await (await caches.open(name)).put(u.pathname,response.clone())}catch{}
  }
  return response
 }))
})`,
        });
      },
    },
  ],
});
