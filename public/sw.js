// Service worker: lets the app install and open even without internet.
// Change the version number when you want phones to drop the old cache.
const CACHE_NAME = "ask-ai-v3"

const APP_FILES = [
    "/",
    "/manifest.webmanifest",
    "/icons/icon-192.png",
    "/icons/icon-512.png"
]

// 1. Install: save the basic app files
self.addEventListener("install", (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES))
    )
    self.skipWaiting()
})

// 2. Activate: delete caches from older versions
self.addEventListener("activate", (event) => {
    event.waitUntil(
        caches.keys().then((names) =>
            Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n)))
        )
    )
    self.clients.claim()
})

// 3. Fetch: try the internet first, use the saved copy if offline
self.addEventListener("fetch", (event) => {
    const request = event.request
    const url = new URL(request.url)

    // Never touch calls to OpenAI (other website) or POST requests
    if (request.method !== "GET" || url.origin !== self.location.origin) return

    event.respondWith(
        fetch(request)
            .then((response) => {
                const copy = response.clone()
                caches.open(CACHE_NAME).then((cache) => cache.put(request, copy))
                return response
            })
            .catch(() => caches.match(request))
    )
})
