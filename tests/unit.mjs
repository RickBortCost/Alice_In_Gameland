import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indexCatalog, searchCatalog, filterGames, groupGames, expansionsOf, searchExpansions, needsBackup, playLog, NO_FILTERS, levelOf, cleanGame, parseBackup, safeUrl, coverUrls } from "../site/logic.js";

const rows = JSON.parse(readFileSync(new URL("../site/catalog.json", import.meta.url), "utf8")), index = indexCatalog(rows);
assert.equal(rows.length, 10000);
for (const r of rows) { assert.equal(r.length, 12); assert.ok(r[8] >= 1 && r[8] <= 5, r[1]); if (r[10]) { const u = coverUrls(r[10]); assert.equal(safeUrl(u.thumbUrl), u.thumbUrl); assert.equal(safeUrl(u.coverUrl), u.coverUrl); } }

const first = (q) => searchCatalog(index, q)[0];
assert.equal(first("catan").game.bgg, 13);
assert.equal(first("i coloni di catan").game.bgg, 13);
assert.equal(first("i coloni di catan").game.name, "I coloni di Catan");
assert.match(first("Risiko").game.name, /^risiko/i);
assert.equal(first("dobble").main, "Spot it!");
assert.equal(first("carcas").game.name, "Carcassonne");
assert.deepEqual(searchCatalog(index, "x"), []);
assert.deepEqual(searchCatalog(index, "zzqqxx"), []);

assert.deepEqual([null, 1, 1.49, 1.5, 2.25, 3, 3.75, 5].map(levelOf), [null, 0, 0, 1, 2, 3, 4, 4]);

const g = (name, minPlayers, maxPlayers, minAge, weight) => ({ id: name, name, minPlayers, maxPlayers, minAge, weight, added: 0 });
const games = [g("Uno", 2, 10, 6, 1.1), g("Scacchi", 2, 2, 6, 3.6), g("Azul", 2, 4, 8, 1.8), g("Ignoto", null, null, null, null), g("Solo minimo", 3, null, 8, 1.8)];
const f = (x) => { const r = filterGames(groupGames(games), { ...NO_FILTERS, ...x }); return [r.list.map((y) => y.g.name).join(), r.unknown]; };
assert.deepEqual(f({}), ["Azul,Ignoto,Scacchi,Solo minimo,Uno", 0]);
assert.deepEqual(f({ players: 3 }), ["Azul,Solo minimo,Uno", 1]);
assert.deepEqual(f({ players: 9 }), ["Uno", 1]);
assert.deepEqual(f({ age: 6 }), ["Scacchi,Uno", 1]);
assert.deepEqual(f({ level: 1 }), ["Azul,Solo minimo", 1]);
assert.deepEqual(f({ q: "az", players: 2 }), ["Azul", 0]);

// espansioni
const ex = JSON.parse(readFileSync(new URL("../site/expansions.json", import.meta.url), "utf8")), more = JSON.parse(readFileSync(new URL("../site/catalog-more.json", import.meta.url), "utf8")), ids = new Set([...rows, ...more].map((r) => String(r[0])));
assert.ok(more.length > 30000); assert.equal(ids.size, rows.length + more.length);
for (const r of more) { assert.equal(r.length, 12); if (r[10]) { const u = coverUrls(r[10]).coverUrl; assert.equal(safeUrl(u), u); } }
assert.equal(searchCatalog(indexCatalog(more), "hive pocket")[0].game.name, "Hive Pocket");
for (const [id, l] of Object.entries(ex.base)) { assert.ok(ids.has(id)); assert.ok(l.every((i) => ex.list[i])); }
for (const r of ex.list) assert.ok(r[3] >= 1 && r[3] <= 10, r[1]);
const wing = expansionsOf(ex, 266192); assert.equal(wing[0].name, "Wingspan: European Expansion"); assert.ok(wing[0].rating > 8); assert.equal(safeUrl(wing[0].coverUrl), wing[0].coverUrl);
assert.deepEqual(expansionsOf(ex, 1e9), []); assert.ok(searchExpansions(ex, "inns cathedrals")[0].bases.includes(822));
const tree = groupGames([{ id: "b", name: "Base", minPlayers: 2, maxPlayers: 4, added: 0 }, { id: "e", name: "Mare", parent: "b", maxPlayers: 6 }, { id: "n", name: "Vento", parent: "b" }, { id: "s", name: "Nipote", parent: "e", added: 0 }, { id: "o", name: "Orfana", parent: "zz", added: 0 }]);
assert.deepEqual(tree.map((x) => [x.g.id, x.exp.map((e) => e.id).join()]), [["b", "e,n"], ["s", ""], ["o", ""]]);
const t = (x) => filterGames(tree, { ...NO_FILTERS, ...x }).list.map((y) => y.g.id + (y.open ? "+" : "")).join();
assert.equal(t({ players: 3 }), "b"); assert.equal(t({ players: 6 }), "b+"); assert.equal(t({ q: "mare" }), "b+"); assert.equal(t({ players: 7 }), "");

// durata, prestiti, partite, promemoria
const box = groupGames([{ id: "a", name: "A", minTime: 20, maxTime: 30, added: 0, loan: { to: "Ada", since: "2026-01-01" } }, { id: "b", name: "B", minTime: 60, maxTime: null, added: 0, plays: [{ date: "2026-02-01", at: 1, who: ["Ada", "Ugo"], won: ["Ugo"] }] }, { id: "c", name: "C", added: 0 }]);
const k = (x) => { const r = filterGames(box, { ...NO_FILTERS, ...x }); return r.list.map((y) => y.g.id).join("") + r.unknown; };
assert.equal(k({ time: 30 }), "a1"); assert.equal(k({ time: 60 }), "ab1"); assert.equal(k({ place: "home" }), "bc0"); assert.equal(k({ place: "lent" }), "a0"); assert.equal(k({ sort: "played" }), "bac0"); assert.equal(k({ sort: "dusty" }), "acb0");
assert.deepEqual(playLog(box.map((x) => x.g)).wins, [["Ugo", 1]]);
const dirty = cleanGame({ id: "a", name: "A", mine: 11, loan: { to: " Ada ", since: "2026-13-45" }, plays: [{ date: "ieri" }, { date: "2026-01-02", who: ["Ada", "ada", "", 5], won: ["Eva", "Ada"] }] });
assert.deepEqual([dirty.mine, dirty.loan, dirty.plays.length, dirty.plays[0].won.length <= 1], [null, null, 1, true]);
assert.equal(cleanGame({ id: "a", name: "A", wish: true, loan: { to: "Ada", since: "2026-01-01" } }).loan, null);
const DAY = 864e5, nb = (x) => needsBackup({ titles: 3, changes: 1, saved: 0, snooze: 0, ...x }, 100 * DAY);
assert.deepEqual([nb({}), nb({ changes: 5 }), nb({ saved: 90 * DAY }), nb({ saved: 60 * DAY }), nb({ saved: 60 * DAY, changes: 0 }), nb({ changes: 9, snooze: 101 * DAY }), nb({ changes: 9, titles: 0 })], [false, true, false, true, false, false, false]);

// colori: qualunque scelta resta leggibile
const { palette, contrast, isDarkBg, cleanColors, colorsCss, PRESETS } = await import("../site/colors.js");
const some = ["#000000", "#ffffff", "#ffff00", "#7f7f7f", "#003366", "#ff0000", "#00ff88", "#767676", "#f5deb3"];
for (const bg of [null, ...some]) for (const main of [...some, ...PRESETS.map((p) => p.main)]) for (const dark of bg ? [isDarkBg(bg)] : [false, true]) {
  const p = palette({ main, second: "#ffee00", bg }, dark), card = p.card ?? (dark ? "#0f1729" : "#ffffff"), at = [bg, main, dark].join();
  for (const g of [card, p.chip]) assert.ok(contrast(p.accent, g) >= 4.5, "accento " + at);
  for (const g of [p.g1, p.g3]) assert.ok(contrast("#ffffff", g) >= 4.5, "pulsante " + at);
  if (bg) for (const g of [bg, card]) { assert.ok(contrast(p.text, g) >= 4.5, "testo " + at); assert.ok(contrast(p.muted, g) >= 4.5, "note " + at); }
}
assert.equal(cleanColors({ main: "red", second: "#000000" }), null); assert.equal(cleanColors({ main: "#ABCDEF", second: "#000000", bg: "url(x)" }).bg, null); assert.equal(colorsCss(null), "");

assert.equal(cleanGame({ name: "  " }), null); assert.equal(cleanGame({ id: "a", parent: "a", name: "A" }).parent, null);
const c = cleanGame({ id: "a", name: "X", minPlayers: "5", maxPlayers: "2", weight: 9, thumbUrl: "javascript:alert(1)", coverUrl: "https://evil.example/x.jpg", extra: 1 });
assert.deepEqual([c.minPlayers, c.maxPlayers, c.weight, c.thumbUrl, c.coverUrl, "extra" in c], [2, 5, null, null, null, false]);
assert.throws(() => parseBackup("ciao")); assert.throws(() => parseBackup('{"app":"altro","games":[]}'));
const b = parseBackup(JSON.stringify({ app: "alice-in-gameland", games: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: '"><x', name: "C" }], covers: { a: "data:image/png;base64,AAAA", b: "data:text/html;base64,AAAA" } }));
assert.deepEqual([b.games.length, Object.keys(b.covers)], [2, ["a"]]);
console.log("Test della logica: ok");
