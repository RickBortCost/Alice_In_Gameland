import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indexCatalog, searchCatalog, filterGames, NO_FILTERS, levelOf, cleanGame, parseBackup, safeUrl, coverUrls } from "../site/logic.js";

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

const g = (name, minPlayers, maxPlayers, minAge, weight) => ({ name, minPlayers, maxPlayers, minAge, weight, added: 0 });
const games = [g("Uno", 2, 10, 6, 1.1), g("Scacchi", 2, 2, 6, 3.6), g("Azul", 2, 4, 8, 1.8), g("Ignoto", null, null, null, null), g("Solo minimo", 3, null, 8, 1.8)];
const f = (x) => { const r = filterGames(games, { ...NO_FILTERS, ...x }); return [r.list.map((y) => y.name).join(), r.unknown]; };
assert.deepEqual(f({}), ["Azul,Ignoto,Scacchi,Solo minimo,Uno", 0]);
assert.deepEqual(f({ players: 3 }), ["Azul,Solo minimo,Uno", 1]);
assert.deepEqual(f({ players: 9 }), ["Uno", 1]);
assert.deepEqual(f({ age: 6 }), ["Scacchi,Uno", 1]);
assert.deepEqual(f({ level: 1 }), ["Azul,Solo minimo", 1]);
assert.deepEqual(f({ q: "az", players: 2 }), ["Azul", 0]);

assert.equal(cleanGame({ name: "  " }), null);
const c = cleanGame({ id: "a", name: "X", minPlayers: "5", maxPlayers: "2", weight: 9, thumbUrl: "javascript:alert(1)", coverUrl: "https://evil.example/x.jpg", extra: 1 });
assert.deepEqual([c.minPlayers, c.maxPlayers, c.weight, c.thumbUrl, c.coverUrl, "extra" in c], [2, 5, null, null, null, false]);
assert.throws(() => parseBackup("ciao")); assert.throws(() => parseBackup('{"app":"altro","games":[]}'));
const b = parseBackup(JSON.stringify({ app: "alice-in-gameland", games: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: '"><x', name: "C" }], covers: { a: "data:image/png;base64,AAAA", b: "data:text/html;base64,AAAA" } }));
assert.deepEqual([b.games.length, Object.keys(b.covers)], [2, ["a"]]);
console.log("Test della logica: ok");
