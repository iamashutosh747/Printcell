/** Saves the CSRC page and its files on this device, so it opens with no signal. */
export async function keepForOffline() {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  try {
    await navigator.serviceWorker.register("/csrc-sw.js", { scope: "/csrc" });
    // The first visit loads before the worker takes control, so save what is already on screen.
    const cache = await caches.open("csrc-shell-v1");
    const files = performance.getEntriesByType("resource").map((e) => e.name)
      .filter((u) => u.startsWith(`${location.origin}/_next/static/`));
    await Promise.all(["/csrc", ...files].map(async (url) => {
      const res = await fetch(url);
      if (res.ok && !res.redirected) await cache.put(url, res);
    }));
  } catch { /* offline support is optional */ }
}
