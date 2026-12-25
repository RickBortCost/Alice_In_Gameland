// Prova dell'interfaccia in Chromium. Internet è simulato.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const site = new URL("../site/", import.meta.url), TYPES = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", png: "image/png", woff2: "font/woff2", webmanifest: "application/manifest+json" };
const server = createServer(async (q, s) => { const p = new URL(q.url, "http://x").pathname.slice(1) || "index.html"; try { const b = await readFile(new URL(p, site)); s.writeHead(200, { "content-type": TYPES[p.split(".").pop()] }); s.end(b); } catch { s.writeHead(404); s.end(); } });
await new Promise((ok) => server.listen(0, "127.0.0.1", ok)); const url = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch(), png = await readFile(new URL("icon-192.png", site)), cors = { "access-control-allow-origin": "*" };

async function start(options = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "it-IT", acceptDownloads: true, ...options }), page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await ctx.route(/^https:/, (r) => {
    const u = r.request().url();
    if (/geekdo|wsrv|upload\.wikimedia/.test(u)) return r.fulfill({ body: png, contentType: "image/png", headers: cors });
    if (u.includes("wikipedia.org")) return r.fulfill({ json: { query: { pages: [{ index: 1, title: "Zorblax (gioco)", thumbnail: { source: "https://upload.wikimedia.org/z.jpg" }, pageprops: { wikibase_item: "Q1" } }, { index: 2, title: "Zorblax film", pageprops: { wikibase_item: "Q2" } }] } }, headers: cors });
    if (u.includes("wikidata.org")) { const amount = (n) => [{ mainsnak: { datavalue: { value: { amount: "+" + n } } } }]; return r.fulfill({ json: { entities: { Q1: { claims: { P1872: amount(2), P1873: amount(6), P2899: amount(9) } }, Q2: { claims: {}, descriptions: { it: { value: "film del 1990" } } } } }, headers: cors }); }
    return r.abort();
  });
  await page.goto(url); await page.waitForSelector("body[data-ready]"); return { ctx, page, errors };
}
const names = (p) => p.$$eval(".panel.active .game .nm", (x) => x.map((e) => e.textContent));
const tab = async (p, t) => { await p.click("#t-" + t); await p.waitForSelector(`#tab-${t}.active`); };
const add = async (p, q) => { await tab(p, "add"); await p.fill("#a-q", q); await p.locator("#a-list .add").first().click(); await p.locator("#a-list .have").first().waitFor(); };

const { page, errors, ctx } = await start();
assert.match(await page.textContent("#tab-games .empty"), /collezione è vuota/);
await add(page, "i coloni di catan"); await add(page, "azul"); await add(page, "dobble");
await tab(page, "games"); assert.deepEqual(await names(page), ["Azul", "Dobble", "I coloni di Catan"]);
await page.waitForFunction(() => [...document.querySelectorAll("#tab-games .cover img")].every((i) => i.src.startsWith("blob:")));

// preferiti dalla lista principale
await page.click('#tab-games [aria-label="Preferito: Azul"]'); await page.waitForSelector('#tab-games [data-fav][aria-pressed="true"]');
await tab(page, "favs"); assert.deepEqual(await names(page), ["Azul"]); await tab(page, "games");

// filtri
await page.selectOption("#f-players", "8"); assert.deepEqual(await names(page), ["Dobble"]);
await page.click("#f-reset"); await page.selectOption("#f-level", "1"); assert.deepEqual(await names(page), ["Azul"]);
await page.click("#f-reset"); await page.selectOption("#f-age", "7"); assert.deepEqual(await names(page), ["Dobble"]); await page.click("#f-reset");

// titolo fuori catalogo: Wikipedia
await tab(page, "add"); await page.fill("#a-q", "zorblax"); await page.locator("#a-list .pick").first().click();
assert.equal(await page.inputValue("[name=name]"), "Zorblax"); assert.equal(await page.inputValue("[name=maxPlayers]"), "6");
await page.click("#e-save"); await page.waitForSelector("#edit", { state: "hidden" });

// a mano con foto; il nome non diventa mai codice
await page.fill("#a-q", "<img src=x onerror=alert(1)>"); await page.waitForTimeout(400); await page.click("#a-manual");
await page.setInputFiles("#e-file", { name: "foto.png", mimeType: "image/png", buffer: png }); await page.waitForSelector("#e-cover img[src^=blob]");
await page.fill("[name=minPlayers]", "0"); await page.click("#e-save"); assert.match(await page.textContent("#e-status"), /Giocatori, minimo/);
await page.fill("[name=minPlayers]", "1"); await page.selectOption("[name=level]", "4"); await page.click("#e-save"); await page.waitForSelector("#edit", { state: "hidden" });

// modifica, eliminazione e annulla
await tab(page, "games"); await page.click('[data-id] .open:has-text("Azul")'); await page.click("#detail >> text=Modifica"); await page.fill("[name=name]", "Azul bello"); await page.click("#e-save"); await page.waitForSelector("#edit", { state: "hidden" });
assert.ok((await names(page)).includes("Azul bello"));
await page.click('[data-id] .open:has-text("Azul bello")'); await page.click("#detail >> text=Elimina"); await page.click("#toast >> text=Annulla"); await page.waitForSelector('.game:has-text("Azul bello")');

// espansioni: dal gioco, dalla ricerca (con il gioco base mancante) e a mano
await page.click('[data-id] .open:has-text("I coloni di Catan")'); await page.click("text=Aggiungi espansioni"); await page.click('[aria-label="Aggiungi CATAN: Seafarers"]');
await page.waitForSelector('#detail .tree >> text=CATAN: Seafarers'); assert.match(await page.textContent("#detail .tree"), /Voto 7,2/); await page.click("#detail >> text=Scrivi a mano");
await page.fill("[name=name]", "Mia espansione"); await page.fill("[name=maxPlayers]", "12"); await page.fill("[name=rating]", "9.5"); await page.selectOption("[name=level]", "3"); await page.click("#e-save"); await page.waitForSelector("#edit", { state: "hidden" });
assert.equal((await names(page)).length, 5); await page.click("#tab-games .folder"); assert.match(await page.textContent(".sub"), /Mia espansione.*Voto 9,5/s);
await page.selectOption("#f-players", "9"); assert.deepEqual(await names(page), ["I coloni di Catan"]); await page.click("#f-reset");
await page.click('.sub .pick:has-text("Mia espansione")'); assert.doesNotMatch(await page.textContent("#detail"), /false|undefined|null/); await page.click("#detail >> text=Espansione di I coloni di Catan"); assert.doesNotMatch(await page.textContent("#detail"), /false|undefined|null/); assert.equal(await page.textContent("#d-name"), "I coloni di Catan"); await page.click("#detail >> text=Elimina");
await page.waitForSelector("#toast >> text=e 2 espansioni eliminati"); assert.equal((await names(page)).length, 4); await page.click("#toast >> text=Annulla"); await page.waitForSelector('.folder:has-text("2 espansioni")');
await add(page, "inns cathedrals"); await tab(page, "games"); assert.ok((await names(page)).includes("Carcassonne")); assert.equal(await page.locator(".folder").count(), 2);

// titolo presente solo nel catalogo esteso, messo nei desideri e poi spostato
await tab(page, "games"); await page.click("#views >> text=Desideri"); await page.click("text=Aggiungi un desiderio"); await page.waitForSelector("#tab-add.active");
await page.fill("#a-q", "hive pocket"); await page.click('[aria-label="Aggiungi Hive Pocket"]'); await page.locator("#a-list .have").first().waitFor();
await tab(page, "games"); assert.deepEqual(await names(page), ["Hive Pocket"]); await page.click("#views >> text=Collezione"); await page.waitForSelector('.game:has-text("Carcassonne")'); assert.ok(!(await names(page)).includes("Hive Pocket"));
await page.click("#views >> text=Desideri"); await page.click('.open:has-text("Hive Pocket")'); await page.click("#detail >> text=Ora ce l'ho"); await page.waitForSelector("#detail >> text=Registra partita");

// prestito e partita
await page.click("#detail >> text=Presta"); await page.click("#l-form [type=submit]"); assert.match(await page.textContent("#l-status"), /a chi/); await page.fill("#l-form [name=to]", "Zia Pina"); await page.click("#l-form [type=submit]"); await page.waitForSelector("#detail >> text=Prestato a Zia Pina");
await page.click("#detail >> text=Registra partita"); for (const n of ["Ada", "Ugo"]) { await page.fill("[name=person]", n); await page.click("#y-add"); } await page.click("#y-won >> text=Ugo"); await page.fill("#y-form [name=mine]", "8"); await page.click("text=Salva partita");
await page.waitForSelector("#detail >> text=1 partita"); assert.match(await page.textContent("#detail"), /Il mio voto8,0 su 10/); await page.click("#detail [data-close]");
await page.click("#views >> text=Partite"); await page.waitForSelector("#plays .playrow"); assert.match(await page.textContent("#plays"), /Vittorie: Ugo 1/);
await page.click("#views >> text=Collezione"); await page.waitForSelector(".game"); await page.selectOption("#f-place", "lent"); assert.deepEqual(await names(page), ["Hive Pocket"]); await page.click("#f-reset");
await page.selectOption("#f-time", "45"); assert.deepEqual(await names(page), ["Azul bello", "Carcassonne", "Dobble"]); await page.click("#f-reset");

// cosa giochiamo: solo giochi in casa e adatti
await page.click("#pick-btn"); await page.selectOption("#p-form [name=players]", "2"); await page.selectOption("#p-form [name=time]", "30"); await page.click("#p-go"); await page.waitForSelector("#p-out .drawn h3"); assert.equal(await page.textContent("#p-out h3"), "Dobble");
await page.selectOption("#p-form [name=time]", "45"); const drawn = new Set(); for (let i = 0; i < 3; i++) { await page.click("#p-go"); await page.waitForSelector("#p-out .deck"); await page.waitForSelector("#p-out .drawn h3"); drawn.add(await page.textContent("#p-out h3")); } assert.equal(drawn.size, 3);
await page.click("#pick [data-close]");

// promemoria della copia: compare dopo diverse modifiche, sparisce quando si salva
assert.ok(await page.isVisible("#nudge")); await Promise.all([page.waitForEvent("download"), page.click("#n-save")]); await page.waitForSelector("#nudge", { state: "hidden" });
await page.click('.open:has-text("Hive Pocket")'); await page.click("#detail >> text=Restituito"); await page.waitForSelector("#detail >> text=Presta"); await page.click("#detail [data-close]");

// opzioni: i colori scelti si applicano subito e restano
const css = (p, v) => p.evaluate((x) => getComputedStyle(document.documentElement).getPropertyValue(x).trim(), v), pick = (p, id, v) => p.$eval(id, (e, x) => { e.value = x; e.dispatchEvent(new Event("input", { bubbles: true })); }, v);
await tab(page, "options"); const original = await css(page, "--accent"); await page.click("#o-presets >> text=Regina di Cuori"); assert.equal(await css(page, "--accent"), "#be123c");
await pick(page, "#o-bg", "#102a43"); assert.equal(await css(page, "--bg"), "#102a43"); assert.ok(await page.isHidden("#theme-btn"));
await page.reload(); await page.waitForSelector("body[data-ready]"); assert.equal(await css(page, "--bg"), "#102a43");
await tab(page, "options"); await page.click("#o-reset"); assert.equal(await css(page, "--accent"), original); await pick(page, "#o-main", "#15803d"); const green = await css(page, "--accent"); assert.notEqual(green, original); await tab(page, "games");

// tutto resta dopo la ricarica
await page.reload(); await page.waitForSelector("body[data-ready]"); const all = await names(page); assert.equal(all.length, 7); assert.equal(await page.locator(".folder").count(), 2);
assert.equal(await page.getAttribute('[aria-label="Preferito: Azul bello"]', "aria-pressed"), "true");

// archivio completo su file e ripristino su un altro dispositivo
await tab(page, "store"); assert.match(await page.textContent("#s-info"), /10 titoli \(3 espansioni\), 1 preferiti, /);
const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#s-export")]), file = await dl.path(), data = JSON.parse(await readFile(file, "utf8"));
assert.equal(data.games.length, 10); assert.equal(data.games.find((g) => g.name === "Hive Pocket").plays[0].won[0], "Ugo"); assert.equal(Object.keys(data.covers).length, 9);
const other = await start({ reducedMotion: "reduce", viewport: { width: 1280, height: 800 } }); await tab(other.page, "store");
await other.page.setInputFiles("#s-file", { name: "a.json", mimeType: "application/json", buffer: await readFile(file) }); await other.page.waitForSelector("#s-info >> text=10 titoli");
await other.page.reload(); await other.page.waitForSelector("body[data-ready]"); assert.deepEqual(await names(other.page), all); assert.equal(await css(other.page, "--accent"), green); assert.equal(await other.page.locator(".folder").count(), 2);

// etichetta e valore dei filtri non si sovrappongono, anche con testo ingrandito
await tab(page, "games");
for (const size of ["", "24px"]) assert.ok(await page.evaluate((z) => { document.querySelectorAll(".selects span").forEach((s) => { s.style.fontSize = z; }); return [...document.querySelectorAll(".selects label")].every((l) => l.children[0].getBoundingClientRect().bottom <= l.children[1].getBoundingClientRect().top + 0.5 && getComputedStyle(l.children[1]).appearance === "none"); }, size));
for (const w of [320, 390, 768]) { await page.setViewportSize({ width: w, height: 800 }); await page.waitForFunction(() => !document.querySelector(".deal")); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "scorrimento orizzontale a " + w); }
assert.deepEqual([...errors, ...other.errors], []);
await ctx.close(); await browser.close(); server.close(); console.log("Test dell'interfaccia: ok");
