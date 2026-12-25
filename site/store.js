// Archivio sul dispositivo (IndexedDB): giochi e copertine come file veri e propri.
let db;
const open = () => (db ??= new Promise((ok, no) => {
  const r = indexedDB.open("alice-in-gameland", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("games", { keyPath: "id" }); r.result.createObjectStore("covers"); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
}));
async function tx(mode, fn) {
  const t = (await open()).transaction(["games", "covers"], mode);
  const out = fn(t.objectStore("games"), t.objectStore("covers"));
  return new Promise((ok, no) => { t.oncomplete = () => ok(out?.result ?? out); t.onerror = t.onabort = () => no(t.error); });
}
export const allGames = () => tx("readonly", (g) => g.getAll());
export const allCovers = async () => {
  const [keys, blobs] = await tx("readonly", (_, c) => [c.getAllKeys(), c.getAll()]);
  return new Map(keys.result.map((k, i) => [k, blobs.result[i]]));
};
// cover: Blob = salva, null = elimina, undefined = lascia com'è
export const save = (game, cover) => tx("readwrite", (g, c) => { g.put(game); if (cover) c.put(cover, game.id); else if (cover === null) c.delete(game.id); });
export const saveMany = (list, covers) => tx("readwrite", (g, c) => { for (const x of list) { g.put(x); if (covers.has(x.id)) c.put(covers.get(x.id), x.id); else c.delete(x.id); } });
export const remove = (ids) => tx("readwrite", (g, c) => { for (const id of ids) { g.delete(id); c.delete(id); } });
