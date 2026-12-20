// Only the scene uses these bytes. Start the same request alongside the
// module import, keep it through StrictMode effect replay, and release it
// on Flat, failure, or leaving the experience. No board data is involved.
let request:
  { abort: AbortController; bytes: Promise<ArrayBuffer> } | undefined;
let users = 0;
export function loom() {
  if (!request) {
    const abort = new AbortController();
    const bytes = fetch(new URL("./art/loom.glb", import.meta.url), {
      signal: abort.signal,
    }).then((r) => {
      if (!r.ok) throw Error("Missing weave");
      return r.arrayBuffer();
    });
    // Import may still be pending when a network failure arrives.
    void bytes.catch(() => {});
    request = { abort, bytes };
  }
  return request.bytes;
}
export function prepareLoom() {
  users++;
  void loom();
  return () => {
    users--;
    queueMicrotask(() => {
      if (users === 0) {
        request?.abort.abort();
        request = undefined;
      }
    });
  };
}
