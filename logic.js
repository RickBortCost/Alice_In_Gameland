// Funzioni pure: catalogo, ricerca, filtri e controllo dei backup (provate in tests/unit.mjs)
import { cleanColors } from "./colors.js";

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
// miniatura da 64 px: l'unica disponibile per espansioni e titoli meno noti
const microUrl = (c) => `https://cf.geekdo-images.com/${c[0]}__micro/img/${c[1]}/fit-in/64x64/filters:strip_icc()/pic${c[2]}.${c[3]}`;
export function coverUrls(c) {
  if (!c) return { thumbUrl: null, coverUrl: null };
  if (c.length === 4) { const url = microUrl(c); return { thumbUrl: url, coverUrl: url }; }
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

/* ---------- espansioni ---------- */
// riga del file expansions.json → gioco
export function rowToExpansion(r) {
  return { bgg: r[0], name: r[1], year: r[2], rating: r[3], ...coverUrls(r[4]) };
}
export const expansionsOf = (data, bgg) => (Object.hasOwn(data.base, bgg) ? data.base[bgg].map((i) => rowToExpansion(data.list[i])) : []);
// ogni risultato porta gli ID dei giochi base, dal più noto (order: ID del catalogo in ordine di popolarità)
export function searchExpansions(data, query, limit = 8) {
  const q = norm(query); if (q.length < 3) return [];
  const words = q.split(" "), hits = [];
  data.list.forEach((r, i) => { const k = " " + norm(r[1]); if (words.every((w) => k.includes(" " + w))) hits.push(i); });
  const top = hits.slice(0, limit), bases = new Map(top.map((i) => [i, []]));
  for (const [id, list] of Object.entries(data.base)) for (const i of list) bases.get(i)?.push(Number(id));
  return top.map((i) => ({ game: rowToExpansion(data.list[i]), bases: bases.get(i) }));
}
const byName = (a, b) => a.name.localeCompare(b.name, "it", { numeric: true });
// un solo livello: chi ha un gioco base mancante, o che è a sua volta un'espansione, resta un gioco a sé
export function groupGames(games) {
  const roots = new Map(games.filter((g) => !g.parent).map((g) => [g.id, { g, exp: [] }])), out = [...roots.values()];
  for (const g of games) if (g.parent) { const r = roots.get(g.parent); if (r) r.exp.push(g); else out.push({ g, exp: [] }); }
  for (const r of out) r.exp.sort(byName);
  return out;
}

/* ---------- filtri ---------- */
export const NO_FILTERS = { q: "", players: 0, age: 0, level: -1, time: 0, place: "", sort: "name" };
// restituisce anche quanti giochi restano fuori solo perché manca il dato richiesto
const FACTS = ["minPlayers", "maxPlayers", "minAge", "weight", "minTime", "maxTime"];
export function filterGames(groups, f) {
  const q = norm(f.q); let unknown = 0;
  const named = (g) => !q || (" " + norm(g.name)).includes(" " + q);
  // true = corrisponde, false = no, null = manca il dato
  const fits = (g) => {
    let miss = false;
    if (f.players) {
      const lo = g.minPlayers ?? g.maxPlayers, hi = g.maxPlayers ?? g.minPlayers;
      if (lo == null) miss = true;
      else if (f.players >= 9 ? hi < 9 : f.players < lo || f.players > hi) return false;
    }
    if (f.age) { if (g.minAge == null) miss = true; else if (g.minAge > f.age) return false; }
    if (f.level >= 0) { const l = levelOf(g.weight); if (l == null) miss = true; else if (l !== f.level) return false; }
    if (f.time) { const t = g.maxTime ?? g.minTime; if (t == null) miss = true; else if (t > f.time) return false; }
    return miss ? null : true;
  };
  // un gioco compare anche se corrisponde solo con una sua espansione; i dati che l'espansione non indica sono quelli del gioco base
  const list = groups.flatMap(({ g, exp }) => {
    if (f.place === "home" && g.loan) return [];
    if (f.place === "lent" && !g.loan && !exp.some((e) => e.loan)) return [];
    const hit = exp.filter(named); if (!named(g) && !hit.length) return [];
    const base = fits(g), withExp = exp.filter((e) => FACTS.some((k) => e[k] != null) && fits({ ...g, ...Object.fromEntries(FACTS.filter((k) => e[k] != null).map((k) => [k, e[k]])) }));
    if (base || withExp.length) return [{ g, exp, open: !named(g) || !base }];
    if (base === null) unknown++;
    return [];
  });
  const by = {
    name: byName,
    added: (a, b) => b.added - a.added,
    rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0),
    weight: (a, b) => (a.weight ?? 9) - (b.weight ?? 9),
    played: (a, b) => (b.plays?.length ?? 0) - (a.plays?.length ?? 0),
    dusty: (a, b) => (lastPlay(a) ?? "").localeCompare(lastPlay(b) ?? ""),
  };
  return { list: list.sort((a, b) => by[f.sort](a.g, b.g) || byName(a.g, b.g)), unknown };
}

/* ---------- partite e copia di sicurezza ---------- */
export const lastPlay = (g) => (g.plays ?? []).reduce((m, p) => (m && m > p.date ? m : p.date), null);
export function playLog(games) {
  const log = games.flatMap((g) => (g.plays ?? []).map((p) => ({ ...p, game: g }))).sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at), wins = new Map(), people = new Map();
  for (const p of log) { for (const n of p.won) wins.set(n, (wins.get(n) ?? 0) + 1); for (const n of p.who) people.set(n, (people.get(n) ?? 0) + 1); }
  const rank = (m) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "it"));
  return { log, wins: rank(wins), people: rank(people).map(([n]) => n) };
}
const DAY = 864e5;
// promemoria: mai salvato con almeno 5 modifiche, oppure modifiche e ultima copia più vecchia di 30 giorni
export const needsBackup = ({ titles, changes, saved, snooze }, now) => titles > 0 && now >= (snooze || 0) && (saved ? changes > 0 && now - saved > 30 * DAY : changes >= 5);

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
const day = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
export const people = (l) => [...new Map((Array.isArray(l) ? l : []).map((n) => String(n ?? "").trim().slice(0, 40)).filter(Boolean).map((n) => [n.toLowerCase(), n])).values()].slice(0, 99);
function cleanPlay(p) {
  const date = day(p?.date); if (!date) return null;
  const who = people(p.who); return { date, at: int(p.at, 0, 1e14) ?? 0, who, won: people(p.won).filter((n) => who.includes(n)) };
}
const ident = (v) => (/^[\w-]{1,64}$/.test(v) ? String(v) : null);
export function cleanGame(g) {
  const name = String(g?.name ?? "").trim().slice(0, 160); if (!name) return null;
  const out = {
    id: ident(g.id), name, parent: g.parent && g.parent !== g.id ? ident(g.parent) : null,
    bgg: int(g.bgg, 1, 1e9), year: int(g.year, -5000, 2200),
    minPlayers: int(g.minPlayers, 1, 999), maxPlayers: int(g.maxPlayers, 1, 999), minAge: int(g.minAge, 1, 99),
    minTime: int(g.minTime, 1, 99999), maxTime: int(g.maxTime, 1, 99999),
    weight: real(g.weight, 1, 5), rating: real(g.rating, 1, 10),
    thumbUrl: safeUrl(g.thumbUrl), coverUrl: safeUrl(g.coverUrl),
    fav: g.fav === true, wish: g.wish === true, mine: real(g.mine, 1, 10),
    loan: !g.wish && people([g.loan?.to]).length && day(g.loan.since) ? { to: people([g.loan.to])[0], since: g.loan.since } : null,
    plays: (Array.isArray(g.plays) ? g.plays : []).map(cleanPlay).filter(Boolean).slice(0, 5000), photo: g.photo === true, added: int(g.added, 0, 1e14) ?? 0,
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
  return { games, covers, colors: cleanColors(d.colors) };
}
