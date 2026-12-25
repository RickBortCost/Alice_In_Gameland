// Dati da internet: catalogo BoardGameGeek pubblicato con l'app, Wikipedia e Wikidata per i titoli che mancano.
import { indexCatalog, searchCatalog, rowToGame, searchExpansions, expansionsOf, safeUrl, norm } from "./logic.js";

const once = (file, prepare) => { let p; return () => (p ??= fetch(file).then((r) => { if (!r.ok) throw new Error(file + " " + r.status); return r.json(); }).then(prepare).catch((e) => { p = null; throw e; })); };
export const loadCatalog = once("catalog.json", indexCatalog);
const loadMore = once("catalog-more.json", indexCatalog);
let everything;
// catalogo completo: i 10.000 più noti si caricano subito, gli altri quando si apre «Aggiungi»
export const loadAll = () => (everything ??= Promise.all([loadCatalog(), loadMore()]).then(([a, b]) => [...a, ...b]).catch((e) => { everything = null; throw e; }));
export const loadExpansions = once("expansions.json", (d) => d);
export const catalogGame = async (bgg) => { const x = (await loadAll()).find((g) => g.row[0] === bgg); return x ? rowToGame(x.row) : null; };
export const findExpansions = async (bgg) => expansionsOf(await loadExpansions(), bgg);
export async function findExpansionsByName(q, limit) {
  const [data, cat] = await Promise.all([loadExpansions(), loadAll()]), rank = new Map(cat.map((x, i) => [x.row[0], i]));
  return searchExpansions(data, q, limit).map(({ game, bases }) => ({ game, bases: bases.sort((a, b) => rank.get(a) - rank.get(b)).map((id) => ({ bgg: id, name: cat[rank.get(id)].row[1] })) }));
}
export const findInCatalog = async (q, limit, all) => searchCatalog(await (all ? loadAll() : loadCatalog()), q, limit);

async function api(host, params) {
  const url = `https://${host}/w/api.php?` + new URLSearchParams({ format: "json", formatversion: "2", origin: "*", ...params });
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error(host + " " + r.status);
  return r.json();
}
const amount = (claims, p) => { const v = claims?.[p]?.[0]?.mainsnak?.datavalue?.value; return v?.amount ? Number(v.amount) || null : typeof v === "string" ? v : null; };

export async function findOnWeb(query) {
  const pages = (lang, extra) => api(lang + ".wikipedia.org", { action: "query", generator: "search", gsrsearch: `${query} ${extra}`, gsrlimit: "8",
    prop: "pageimages|pageprops", piprop: "thumbnail", pithumbsize: "600", pilicense: "any", ppprop: "wikibase_item" })
    .then((d) => (d.query?.pages ?? []).sort((a, b) => a.index - b.index));
  const res = await Promise.allSettled([pages("it", "gioco da tavolo"), pages("en", "board game")]);
  if (res.every((r) => r.status === "rejected")) throw res[0].reason;
  const found = new Map();
  for (const p of res.flatMap((r) => r.value ?? [])) {
    const q = p.pageprops?.wikibase_item; if (!q) continue;
    const img = safeUrl(p.thumbnail?.source), old = found.get(q);
    if (old) old.img ??= img; else found.set(q, { title: p.title.replace(/ \([^)]*\)$/, ""), img });
  }
  if (!found.size) return [];
  const { entities = {} } = await api("www.wikidata.org", { action: "wbgetentities", ids: [...found.keys()].slice(0, 50).join("|"), props: "claims|descriptions", languages: "it|en" });
  const cat = await loadAll().catch(() => loadCatalog()).catch(() => []), words = norm(query).split(" "), out = [];
  for (const [id, f] of found) {
    const c = entities[id]?.claims, desc = Object.values(entities[id]?.descriptions ?? {}).map((d) => d.value).join(" ");
    if (!c?.P2339 && !c?.P1872 && !/gioco (da|di)|board ?game|card game|tabletop|party game|dice game/i.test(desc)) continue;
    if (!words.some((w) => w.length > 2 && norm(f.title).includes(w))) continue;
    const bgg = Number(amount(c, "P2339")) || null, known = bgg && cat.find((x) => x.row[0] === bgg);
    out.push(known ? rowToGame(known.row, f.title) : { bgg, name: f.title, minPlayers: amount(c, "P1872"), maxPlayers: amount(c, "P1873"), minAge: amount(c, "P2899"), thumbUrl: f.img, coverUrl: f.img });
  }
  return out;
}

// wsrv.nl ridimensiona le immagini e, a differenza di BoardGameGeek, le lascia leggere da un altro sito.
// Riceve solo l'indirizzo della copertina.
export const resized = (url, px) => "https://wsrv.nl/?" + new URLSearchParams({ url, w: px, h: px, fit: "inside", output: "webp", q: 80 }) + "&we";

// copertina da conservare sul dispositivo
export async function downloadCover(url) {
  const u = safeUrl(url); if (!u) return null;
  const src = new URL(u).hostname === "cf.geekdo-images.com" ? resized(u, 640) : u;
  const r = await fetch(src, { signal: AbortSignal.timeout(20000), referrerPolicy: "no-referrer" }); if (!r.ok) throw new Error("copertina " + r.status);
  const b = await r.blob(); return /^image\/(jpeg|png|webp|gif)$/.test(b.type) ? b : null;
}
