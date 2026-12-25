// Funzioni pure: catalogo, ricerca, filtri e controllo dei backup (provate in tests/unit.mjs)

export const LEVELS = [
  { name: "Facilissimo", max: 1.5, value: 1.2 },
  { name: "Facile", max: 2.25, value: 1.9 },
  { name: "Medio", max: 3, value: 2.6 },
  { name: "Impegnativo", max: 3.75, value: 3.4 },
  { name: "Esperto", max: Infinity, value: 4.2 },
];
// indice del livello (0–4) dal «peso» BoardGameGeek (1–5); null se sconosciuto
export const levelOf = (w) => (w ? LEVELS.findIndex((l) => w < l.max) : null);

export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/* ---------- catalogo ---------- */
export function coverUrls(c) {
  if (!c) return { thumbUrl: null, coverUrl: null };
  const [token, thumb, orig, pic, ext, fmt] = c, base = "https://cf.geekdo-images.com/" + token;
  return {
    thumbUrl: `${base}__thumb/img/${thumb}/fit-in/200x150/filters:strip_icc()/pic${pic}.${ext}`,
    coverUrl: `${base}__original/img/${orig}/0x0/filters:format(${fmt})/pic${pic}.${ext}`,
  };
}
export function rowToGame(r, name = r[1]) {
  return { bgg: r[0], name, year: r[2], minPlayers: r[3], maxPlayers: r[4], minAge: r[5], minTime: r[6], maxTime: r[7], weight: r[8], rating: r[9], ...coverUrls(r[10]) };
}
export function indexCatalog(rows) {
  return rows.map((r) => ({ row: r, names: [r[1], ...r[11]].map((n) => ({ n, k: norm(n) })) }));
}
// il catalogo è in ordine di popolarità: a parità di corrispondenza vince il gioco più noto
export function searchCatalog(index, query, limit = 20) {
  const q = norm(query); if (q.length < 2) return [];
  const words = q.split(" "), hits = [];
  index.forEach((g, i) => {
    let best = 9, name = null;
    g.names.forEach(({ n, k }, j) => {
      let s = 9;
      if (k === q) s = 0;
      else if (k.startsWith(q + " ")) s = 2;
      else if (k.startsWith(q)) s = 3;
      else if (words.every((w) => (" " + k).includes(" " + w))) s = 4;
      if (s < 9 && j) s += 0.5; // il nome principale ha la precedenza sugli altri
      if (s < best) { best = s; name = n; }
    });
    if (name) hits.push({ s: best, i, game: rowToGame(g.row, name), main: g.row[1] });
  });
  return hits.sort((a, b) => a.s - b.s || a.i - b.i).slice(0, limit);
}

/* ---------- filtri ---------- */
export const NO_FILTERS = { q: "", players: 0, age: 0, level: -1, sort: "name" };
// restituisce anche quanti giochi restano fuori solo perché manca il dato richiesto
export function filterGames(games, f) {
  const q = norm(f.q); let unknown = 0;
  const list = games.filter((g) => {
    if (q && !(" " + norm(g.name)).includes(" " + q)) return false;
    let miss = false;
    if (f.players) {
      const lo = g.minPlayers ?? g.maxPlayers, hi = g.maxPlayers ?? g.minPlayers;
      if (lo == null) miss = true;
      else if (f.players >= 9 ? hi < 9 : f.players < lo || f.players > hi) return false;
    }
    if (f.age) { if (g.minAge == null) miss = true; else if (g.minAge > f.age) return false; }
    if (f.level >= 0) { const l = levelOf(g.weight); if (l == null) miss = true; else if (l !== f.level) return false; }
    if (miss) unknown++;
    return !miss;
  });
  const by = {
    name: (a, b) => a.name.localeCompare(b.name, "it", { numeric: true }),
    added: (a, b) => b.added - a.added,
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
    weight: (a, b) => (a.weight ?? 9) - (b.weight ?? 9),
  };
  return { list: list.sort((a, b) => by[f.sort](a, b) || by.name(a, b)), unknown };
}

/* ---------- testi ---------- */
const range = (a, b) => (a && b && a !== b ? `${a}–${b}` : String(a || b));
export const playersText = (g) => (g.minPlayers || g.maxPlayers ? range(g.minPlayers, g.maxPlayers) : null);
export const timeText = (g) => (g.minTime || g.maxTime ? range(g.minTime, g.maxTime) + " min" : null);
export const dec = (n) => n.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/* ---------- dati in ingresso (backup, moduli): si accettano solo i campi previsti ---------- */
const HOSTS = ["cf.geekdo-images.com", "upload.wikimedia.org"];
export function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === "https:" && HOSTS.includes(x.hostname) ? x.href : null; } catch { return null; }
}
const int = (v, lo, hi) => { const n = Math.round(Number(v)); return v !== "" && v != null && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const real = (v, lo, hi) => { const n = Number(v); return v !== "" && v != null && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
export function cleanGame(g) {
  const name = String(g?.name ?? "").trim().slice(0, 160); if (!name) return null;
  const out = {
    id: /^[\w-]{1,64}$/.test(g.id) ? String(g.id) : null, name,
    bgg: int(g.bgg, 1, 1e9), year: int(g.year, -5000, 2200),
    minPlayers: int(g.minPlayers, 1, 999), maxPlayers: int(g.maxPlayers, 1, 999), minAge: int(g.minAge, 1, 99),
    minTime: int(g.minTime, 1, 99999), maxTime: int(g.maxTime, 1, 99999),
    weight: real(g.weight, 1, 5), rating: real(g.rating, 1, 10),
    thumbUrl: safeUrl(g.thumbUrl), coverUrl: safeUrl(g.coverUrl),
    fav: g.fav === true, photo: g.photo === true, added: int(g.added, 0, 1e14) ?? 0,
  };
  for (const [a, b] of [["minPlayers", "maxPlayers"], ["minTime", "maxTime"]]) if (out[a] && out[b] && out[a] > out[b]) [out[a], out[b]] = [out[b], out[a]];
  return out;
}
export function parseBackup(text) {
  let d; try { d = JSON.parse(text); } catch { throw new Error("Il file non è un archivio valido."); }
  if (d?.app !== "alice-in-gameland" || !Array.isArray(d.games)) throw new Error("Il file non è un archivio di Alice in Gameland.");
  const games = d.games.map(cleanGame).filter((g) => g?.id), covers = {};
  for (const g of games) {
    const c = Object.hasOwn(d.covers ?? {}, g.id) ? d.covers[g.id] : null;
    if (typeof c === "string" && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(c)) covers[g.id] = c;
  }
  return { games, covers };
}
