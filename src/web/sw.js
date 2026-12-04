const cacheName = "picsakk-4ed41aada98ca3c6ab89";
const assets = [
  "./app.js",
  "./backgrounds.js",
  "./brand.js",
  "./collage-editor.js",
  "./collage.js",
  "./crop-editor.js",
  "./dimensions.js",
  "./draft.js",
  "./effects.js",
  "./export-panel.js",
  "./font-catalog.js",
  "./fonts/Baloo2.woff2",
  "./fonts/BalooBhai2.woff2",
  "./fonts/BalooBhaijaan2.woff2",
  "./fonts/BalooBhaina2.woff2",
  "./fonts/BalooChettan2.woff2",
  "./fonts/BalooDa2.woff2",
  "./fonts/BalooPaaji2.woff2",
  "./fonts/BalooTamma2.woff2",
  "./fonts/BalooTammudu2.woff2",
  "./fonts/BalooThambi2.woff2",
  "./fonts/Gayathri.woff2",
  "./fonts/GuruGomke-Bold.woff2",
  "./fonts/GuruGomke.woff2",
  "./fonts/Inconsolata-Bold.woff2",
  "./fonts/Inconsolata.woff2",
  "./fonts/Keraleeyam.woff2",
  "./fonts/Lato.woff2",
  "./fonts/Malini.woff2",
  "./fonts/Manjari.woff2",
  "./fonts/Meera.woff2",
  "./fonts/NotoNaskhArabic-Bold.woff2",
  "./fonts/NotoNaskhArabic.woff2",
  "./fonts/NotoNastaliqUrdu-Bold.woff2",
  "./fonts/NotoNastaliqUrdu.woff2",
  "./fonts/NotoSans-Bold.woff2",
  "./fonts/NotoSans.woff2",
  "./fonts/NotoSansArabic-Bold.woff2",
  "./fonts/NotoSansArabic.woff2",
  "./fonts/NotoSansBengali-Bold.woff2",
  "./fonts/NotoSansBengali.woff2",
  "./fonts/NotoSansDevanagari-Bold.woff2",
  "./fonts/NotoSansDevanagari.woff2",
  "./fonts/NotoSansGujarati-Bold.woff2",
  "./fonts/NotoSansGujarati.woff2",
  "./fonts/NotoSansGurmukhi-Bold.woff2",
  "./fonts/NotoSansGurmukhi.woff2",
  "./fonts/NotoSansKannada-Bold.woff2",
  "./fonts/NotoSansKannada.woff2",
  "./fonts/NotoSansMalayalam-Bold.woff2",
  "./fonts/NotoSansMalayalam.woff2",
  "./fonts/NotoSansMeeteiMayek-Bold.woff2",
  "./fonts/NotoSansMeeteiMayek.woff2",
  "./fonts/NotoSansOlChiki-Bold.woff2",
  "./fonts/NotoSansOlChiki.woff2",
  "./fonts/NotoSansOriya-Bold.woff2",
  "./fonts/NotoSansOriya.woff2",
  "./fonts/NotoSansTamil-Bold.woff2",
  "./fonts/NotoSansTamil.woff2",
  "./fonts/NotoSansTelugu-Bold.woff2",
  "./fonts/NotoSansTelugu.woff2",
  "./fonts/NotoSerif-Bold.woff2",
  "./fonts/NotoSerif.woff2",
  "./fonts/NotoSerifBengali-Bold.woff2",
  "./fonts/NotoSerifBengali.woff2",
  "./fonts/NotoSerifDevanagari-Bold.woff2",
  "./fonts/NotoSerifDevanagari.woff2",
  "./fonts/NotoSerifGujarati-Bold.woff2",
  "./fonts/NotoSerifGujarati.woff2",
  "./fonts/NotoSerifGurmukhi-Bold.woff2",
  "./fonts/NotoSerifGurmukhi.woff2",
  "./fonts/NotoSerifKannada-Bold.woff2",
  "./fonts/NotoSerifKannada.woff2",
  "./fonts/NotoSerifMalayalam-Bold.woff2",
  "./fonts/NotoSerifMalayalam.woff2",
  "./fonts/NotoSerifOriya.woff2",
  "./fonts/NotoSerifTamil-Bold.woff2",
  "./fonts/NotoSerifTamil.woff2",
  "./fonts/NotoSerifTelugu-Bold.woff2",
  "./fonts/NotoSerifTelugu.woff2",
  "./fonts/NupuramBlackOblique.woff2",
  "./fonts/RaghuMalayalamSans.woff2",
  "./fonts/SakalBharati.woff2",
  "./fonts/licenses/Baloo2-OFL.txt",
  "./fonts/licenses/Credits.txt",
  "./fonts/licenses/GuruGomke-OFL.txt",
  "./fonts/licenses/Inconsolata-OFL.txt",
  "./fonts/licenses/Noto.txt",
  "./fonts/licenses/OFL.txt",
  "./fonts/licenses/SakalBharati-OFL.txt",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./index.html",
  "./manifest.webmanifest",
  "./privacy.html",
  "./project.js",
  "./render.js",
  "./save.js",
  "./selection.js",
  "./style.css",
  "./surface.js",
  "./symbols.js",
  "./text-clipboard.js",
  "./text-runs.js",
  "./window-controls.js"
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('picsakk-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const index = await cache.match(new URL('./index.html', self.location.href));
      if (index) return index;
    }
    return fetch(request);
  }));
});
