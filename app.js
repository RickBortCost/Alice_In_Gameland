import * as store from "./store.js";
import { LEVELS, levelOf, norm, filterGames, groupGames, NO_FILTERS, playersText, timeText, dec, cleanGame, parseBackup, playLog, lastPlay, needsBackup, people } from "./logic.js";
import { loadCatalog, loadAll, loadExpansions, catalogGame, findExpansions, findExpansionsByName, findInCatalog, findOnWeb, downloadCover, resized } from "./web.js";
import { PRESETS, cleanColors, colorsCss } from "./colors.js";
import { motionOn, setMotion, play, changeScreen, movePawn, flyFrom, burst } from "./motion.js";

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
// crea elementi: il testo non passa mai da innerHTML
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k in e && k !== "list") e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false)); return e;
}
function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), u = document.createElementNS("http://www.w3.org/2000/svg", "use");
  s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + name); s.append(u); return s;
}

let games = [], covers = new Map(), urls = new Map(), tab = "games", view = "mine", destWish = false, filters = { ...NO_FILTERS };
const ORDER = ["games", "favs", "add", "store", "options"], SUITS = ["♠", "♥", "♣", "♦"];
const newId = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2);

/* ---------- messaggi ---------- */
let toastTimer;
const toastBox = $("#toast"); // riferimento fisso: ridisegnare una finestra può staccarlo dalla pagina
function toast(text, action, fn) {
  const t = toastBox, host = $$("dialog[open]").pop() ?? document.body; if (t.parentNode !== host) host.append(t);
  t.replaceChildren(h("span", {}, text), action ? h("button", { type: "button", className: "linkbtn", onclick: () => { t.classList.remove("on"); fn(); } }, action) : "");
  t.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), action ? 7000 : 3500);
}
const failed = (e) => { console.error(e); toast(e?.name === "QuotaExceededError" ? "Spazio esaurito sul dispositivo: il salvataggio non è riuscito." : "Il salvataggio non è riuscito. Riprova."); };

/* ---------- copertine ---------- */
function coverSrc(g) {
  if (covers.has(g.id)) { if (!urls.has(g.id)) urls.set(g.id, URL.createObjectURL(covers.get(g.id))); return urls.get(g.id); }
  return g.thumbUrl;
}
function setCover(id, blob) {
  if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
  if (blob) covers.set(id, blob); else if (blob === null) covers.delete(id);
}
function paintCover(box, src, name) {
  const n = [...(name || "?")].reduce((a, c) => a + c.codePointAt(0), 0);
  const blank = () => { box.className = "cover blank c" + (n % 4); box.replaceChildren(h("b", {}, (name || "?").trim()[0]?.toUpperCase() ?? "?"), h("i", {}, SUITS[n % 4])); };
  // se il sito della copertina non risponde si prova con il servizio che la ridimensiona
  const retry = (e) => { if (src.startsWith("https://cf.geekdo-images.com/") && !e.target.dataset.retry) { e.target.dataset.retry = "1"; e.target.src = resized(src, 240); } else blank(); };
  if (!src) { blank(); return box; }
  box.className = "cover"; box.replaceChildren(h("img", { src, alt: "", loading: "lazy", decoding: "async", draggable: false, onerror: retry, onload: (e) => box.classList.toggle("tiny", e.target.naturalWidth <= 80) })); return box;
}
const missing = () => games.filter((g) => !covers.has(g.id) && g.coverUrl);
async function keepCover(g) {
  if (covers.has(g.id) || !g.coverUrl) return true;
  const url = g.coverUrl;
  try {
    const b = await downloadCover(url), now = games.find((x) => x.id === g.id);
    if (!b || !now || covers.has(g.id) || now.coverUrl !== url) return !!b;
    await store.save(now, b); setCover(g.id, b);
    $$(`[data-cover="${g.id}"]`).forEach((el) => paintCover(el, coverSrc(now), now.name)); if (tab === "store") renderStore();
    return true;
  } catch { return false; }
}
async function keepAll() {
  const queue = missing(); let bad = 0;
  await Promise.all(Array.from({ length: 3 }, async () => { for (let g; (g = queue.shift());) if (!(await keepCover(g))) bad++; }));
  return bad;
}
// foto ridotta a 1000 px: abbastanza per una copertina, leggera da conservare
async function shrink(file) {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = src; await img.decode();
    const k = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("foto"))), "image/jpeg", 0.85));
  } finally { URL.revokeObjectURL(src); }
}

/* ---------- salvataggio ---------- */
const local = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { if (v == null || v === "") localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* vale fino alla chiusura */ } } };
const changed = () => local.set("aig.changes", Number(local.get("aig.changes") ?? 0) + 1);
const get = (id) => games.find((x) => x.id === id);
const today = () => new Date().toLocaleDateString("sv"), longDate = (d) => new Date(d + "T12:00").toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
// cambia solo i campi indicati, partendo sempre dalla versione più recente del gioco
async function patch(id, fields) { const g = get(id); if (!g) return null; const next = cleanGame({ ...g, ...fields }); await put(next); return next; }
async function put(g, cover) {
  await store.save(g, cover); changed(); setCover(g.id, cover);
  const i = games.findIndex((x) => x.id === g.id); if (i < 0) games.push(g); else games[i] = g;
  navigator.storage?.persist?.().catch(() => {});
  if (!covers.has(g.id)) keepCover(g);
}
async function toggleFav(id, el) {
  const g = games.find((x) => x.id === id); if (!g) return;
  const next = { ...g, fav: !g.fav };
  try { await put(next); } catch (e) { failed(e); return; }
  if (next.fav && el) { const r = el.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, ["★", "♥"], 10); }
  $$(`[data-fav="${id}"]`).forEach((b) => { b.setAttribute("aria-pressed", next.fav); if (next.fav) play(b, "pop", 500); });
  if (tab === "favs") renderList();
}
async function removeGame(g) {
  const all = [g, ...kids(g.id)], blobs = new Map(all.map((x) => [x.id, covers.get(x.id)])), card = $(`.panel.active [data-id="${g.id}"]`);
  try { await store.remove(all.map((x) => x.id)); } catch (e) { failed(e); return; }
  changed(); $("#detail").close();
  if (card && motionOn()) await card.animate([{ transform: "none", opacity: 1 }, { transform: "translate(60vw,-30vh) rotate(70deg)", opacity: 0 }], { duration: 420, easing: "cubic-bezier(.5,0,.8,.4)" }).finished.catch(() => {});
  games = games.filter((x) => !blobs.has(x.id)); for (const x of all) setCover(x.id, null); renderList();
  const n = all.length - 1;
  toast(n ? `«${g.name}» e ${plural(n)} eliminati` : `«${g.name}» eliminato`, "Annulla", async () => { try { for (const x of all) await put(x, blobs.get(x.id)); renderList(); } catch (e) { failed(e); } });
}

/* ---------- elenco ---------- */
const kids = (id) => groupGames(games).find((x) => x.g.id === id)?.exp ?? [];
const plural = (n) => (n === 1 ? "1 espansione" : `${n} espansioni`);
const folders = new Map(); // cartelle aperte o chiuse a mano
const pips = (w) => { const l = levelOf(w); return h("span", { className: "pips l" + l, title: LEVELS[l].name }, LEVELS.map((_, i) => h("i", { className: i <= l ? "on" : "" }))); };
const starBtn = (g) => h("button", { type: "button", className: "star", "data-fav": g.id, "aria-pressed": String(g.fav), "aria-label": `Preferito: ${g.name}`, onclick: (e) => toggleFav(g.id, e.currentTarget) }, icon("star"));
function facts(g, vote) {
  const l = levelOf(g.weight);
  return h("span", { className: "facts" }, g.loan && h("span", { className: "tag lent" }, "Prestato a " + g.loan.to), vote && g.wish && h("span", { className: "tag" }, "Desideri"), playersText(g) && h("span", { title: "Giocatori" }, icon("people"), playersText(g)), g.minAge && h("span", { title: "Età minima" }, g.minAge + "+"), l != null && h("span", {}, pips(g.weight), h("span", { className: "sr" }, "Difficoltà: " + LEVELS[l].name)), vote && g.rating && h("span", { className: "vote" }, "Voto " + dec(g.rating)));
}
// espansione come sottocartella: stessa riga nell'elenco e nella scheda del gioco
function expansionRow(g) {
  const cover = paintCover(h("div"), coverSrc(g), g.name); cover.dataset.cover = g.id;
  const li = h("li", {}, h("button", { type: "button", className: "pick", onclick: () => openDetail(g.id, cover.getBoundingClientRect()) }, cover,
    h("span", { className: "txt" }, h("b", {}, g.name), g.year && h("small", {}, String(g.year)), facts(g, true))), !g.wish && starBtn(g));
  li.dataset.id = g.id; return li;
}
function card({ g, exp, open }, i) {
  const cover = paintCover(h("div"), coverSrc(g), g.name); cover.dataset.cover = g.id;
  const li = h("li", { className: "game" }, h("button", { type: "button", className: "open", onclick: () => openDetail(g.id, cover.getBoundingClientRect()) }, cover, h("span", { className: "nm" }, g.name), facts(g)), !g.wish && starBtn(g));
  li.dataset.id = g.id; li.style.setProperty("--i", Math.min(i, 14)); if (!exp.length) return [li];
  const isOpen = folders.get(g.id) ?? open, box = "exp-" + g.id;
  li.classList.add("has-exp"); li.append(h("button", { type: "button", className: "folder", "data-folder": g.id, "aria-expanded": String(isOpen), "aria-controls": box, onclick: () => {
    folders.set(g.id, !isOpen); renderList(); const p = document.getElementById(box); play(p, "unfold", 500); $(`.panel.active [data-folder="${g.id}"]`)?.focus();
  } }, icon("folder"), plural(exp.length)));
  return isOpen ? [li, h("li", { className: "sub", id: box }, h("p", { className: "meta" }, "Espansioni di ", h("b", {}, g.name)), h("ul", { className: "rows tree" }, exp.map(expansionRow)))] : [li];
}
const filtered = () => filters.q || filters.players || filters.age || filters.level >= 0 || filters.time || filters.place;
function renderList(deal) {
  if (tab !== "games" && tab !== "favs") return;
  const inGames = tab === "games", wishes = inGames && view === "wish";
  $("#bar").hidden = !inGames || !games.length; $("#pick-btn").hidden = view !== "mine" || !games.some((g) => !g.wish); paintNudge(); $("#plays").hidden = !(inGames && view === "plays");
  $$("#views button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === view)));
  $("#f-place-box").hidden = wishes;
  if (inGames && view === "plays") { $("#filters").hidden = true; $("#tab-games .cards").replaceChildren(); $("#tab-games .empty").hidden = true; renderPlays(); if (deal) play($("#tab-games"), "deal", 1100); return; }
  const groups = groupGames(games.filter((g) => g.wish === wishes)), base = tab === "favs" ? groups.filter(({ g, exp }) => g.fav || exp.some((e) => e.fav)) : groups, { list, unknown } = filterGames(base, wishes ? { ...filters, place: "" } : filters);
  if (tab === "favs") for (const x of list) x.open ||= !x.g.fav;
  const inside = list.reduce((n, x) => n + x.exp.length, 0), panel = $("#tab-" + tab), empty = $(".empty", panel);
  $("#filters").hidden = !base.length;
  $("#count").textContent = `${list.length === 1 ? "1 gioco" : list.length + " giochi"}${filtered() ? " su " + base.length : ""}${inside ? " · " + plural(inside) : ""}${unknown ? ` · ${unknown} non mostrat${unknown === 1 ? "o" : "i"}: dato mancante` : ""}`;
  $("#f-reset").hidden = !filtered();
  $(".cards", panel).replaceChildren(...list.flatMap(card));
  empty.hidden = !!list.length;
  if (!list.length) {
    const fan = h("div", { className: "fan", "aria-hidden": "true" }, SUITS.map((s, i) => h("i", { className: "c" + i }, s)));
    if (base.length) empty.replaceChildren(fan, h("p", {}, "Nessun gioco con questi filtri."), h("button", { type: "button", className: "ghost", onclick: resetFilters }, "Togli i filtri"));
    else if (tab === "favs") empty.replaceChildren(fan, h("h2", {}, "Nessun preferito"), h("p", {}, "Tocca la stella su un gioco per ritrovarlo qui."), h("button", { type: "button", className: "ghost", onclick: () => go("games") }, "Vai ai giochi"));
    else if (wishes) empty.replaceChildren(fan, h("h2", {}, "Nessun desiderio"), h("p", {}, "Segna qui i giochi che vorresti: quando arrivano, li sposti nella collezione."), h("button", { type: "button", className: "primary", onclick: () => { setDest(true); go("add"); } }, "Aggiungi un desiderio"));
    else empty.replaceChildren(fan, h("h2", {}, "La collezione è vuota"), h("p", {}, "Scrivi un titolo: copertina e dati arrivano da soli."), h("button", { type: "button", className: "primary", onclick: () => go("add") }, "Aggiungi il primo gioco"));
  }
  if (deal) play(panel, "deal", 1100);
}
function resetFilters() {
  filters = { ...NO_FILTERS, sort: filters.sort };
  $("#f-q").value = ""; $("#f-players").value = "0"; $("#f-age").value = "0"; $("#f-level").value = "-1"; $("#f-time").value = "0"; $("#f-place").value = ""; markFilters(); renderList(true);
}
const markFilters = () => { for (const [id, on] of [["players", filters.players], ["age", filters.age], ["level", filters.level >= 0], ["time", filters.time], ["place", filters.place]]) $("#f-" + id).parentNode.classList.toggle("on", !!on); };

/* ---------- schermate ---------- */
function go(next) {
  if (next === tab) { scrollTo({ top: 0, behavior: motionOn() ? "smooth" : "auto" }); return; }
  const dir = ORDER.indexOf(next) > ORDER.indexOf(tab) ? 1 : -1, btn = $("#t-" + next);
  movePawn($("#pawn"), btn, true);
  changeScreen(dir, () => {
    tab = next; $("#filters").hidden = true; $("#bar").hidden = true; $("#nudge").hidden = true;
    $$(".tabs [role=tab]").forEach((b) => { b.setAttribute("aria-selected", b === btn); b.tabIndex = b === btn ? 0 : -1; });
    $$(".panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + next));
    scrollTo(0, 0); renderList(true);
    if (next === "store") renderStore();
    if (next === "add") { loadAll().catch(() => {}); loadExpansions().catch(() => {}); if (matchMedia("(hover: hover)").matches) $("#a-q").focus(); }
  });
}

/* ---------- scheda del gioco ---------- */
function openDetail(id, from) {
  const g = games.find((x) => x.id === id); if (!g) return;
  const base = groupGames(games).every((x) => x.g.id !== id) && games.find((x) => x.id === g.parent);
  const d = $("#detail"), l = levelOf(g.weight), cover = paintCover(h("div"), coverSrc(g), g.name); cover.dataset.cover = id;
  const stat = (label, value, extra) => h("div", {}, h("small", {}, label), h("b", {}, value ?? "Non indicato"), extra);
  d.replaceChildren(...[
    h("div", { className: "dlg-head" }, g.wish ? h("span", { className: "tag" }, "Nei desideri") : starBtn(g), h("button", { type: "button", className: "icon-btn", "data-close": "", "aria-label": "Chiudi" }, icon("close"))),
    h("div", { className: "d-cover" }, cover),
    base && h("button", { type: "button", className: "linkbtn crumb", onclick: () => openDetail(base.id) }, icon("folder"), "Espansione di " + base.name),
    h("h2", { id: "d-name" }, g.name), g.year && h("p", { className: "meta" }, String(g.year)),
    h("div", { className: "stats" }, stat("Giocatori", playersText(g)), stat("Età", g.minAge && `Da ${g.minAge} anni`), stat("Durata", timeText(g)),
      stat("Difficoltà", l != null ? LEVELS[l].name : null, l != null && pips(g.weight)), g.rating && stat("Voto BoardGameGeek", dec(g.rating) + " su 10"), g.mine && stat("Il mio voto", dec(g.mine) + " su 10")),
    g.loan && h("p", { className: "lentbox" }, icon("hand"), h("span", {}, "Prestato a ", h("b", {}, g.loan.to), " dal " + longDate(g.loan.since))),
    h("div", { className: "btns" }, ...(g.wish ? [h("button", { type: "button", className: "primary", onclick: () => move(id, false) }, icon("check"), "Ora ce l'ho")]
      : [h("button", { type: "button", className: "primary", onclick: () => openPlay(id) }, icon("cup"), "Registra partita"), g.loan ? h("button", { type: "button", className: "ghost", onclick: () => giveBack(id) }, icon("check"), "Restituito") : h("button", { type: "button", className: "ghost", onclick: () => openLoan(id) }, icon("hand"), "Presta")])),
    g.bgg && h("p", { className: "meta" }, h("a", { href: "https://boardgamegeek.com/boardgame/" + g.bgg, target: "_blank", rel: "noopener" }, "Apri su BoardGameGeek")),
    h("div", { className: "btns" }, h("button", { type: "button", className: "ghost", onclick: () => { d.close(); openEdit(get(id)); } }, icon("edit"), "Modifica"), h("button", { type: "button", className: "ghost danger", onclick: () => removeGame(get(id)) }, icon("trash"), "Elimina")),
    g.plays?.length > 0 && playsBox(g),
    !base && expansionsBox(g)].filter((x) => x instanceof Node));
  if (!d.open) d.showModal(); d.scrollTop = 0; flyFrom(cover, from);
}

/* ---------- desideri e prestiti ---------- */
async function move(id, wish) {
  try { await patch(id, { wish, added: Date.now() }); } catch (e) { failed(e); return; }
  renderList(); paintResults(); if ($("#detail").open) openDetail(id);
  burst(innerWidth / 2, innerHeight / 3, SUITS, 16); toast(`«${get(id).name}» è nella collezione`);
}
function openLoan(id) {
  const f = $("#l-form"); f.reset(); f.dataset.id = id; $("#l-game").textContent = get(id).name; $("#l-status").textContent = ""; f.elements.since.value = today(); f.elements.since.max = today(); $("#loan").showModal();
}
$("#l-form").onsubmit = async (e) => {
  e.preventDefault(); const f = e.target.elements, id = e.target.dataset.id, to = f.to.value.trim();
  if (!to || !f.since.validity.valid) { $("#l-status").textContent = to ? "Controlla la data: non può essere futura." : "Scrivi a chi l'hai prestato."; return; }
  try { await patch(id, { loan: { to, since: f.since.value } }); } catch (x) { failed(x); return; }
  $("#loan").close(); renderList(); openDetail(id); toast(`Prestato a ${to}`);
};
async function giveBack(id) { try { await patch(id, { loan: null }); } catch (e) { failed(e); return; } renderList(); openDetail(id); toast("Bentornato a casa"); }

/* ---------- partite ---------- */
let table = { id: null, who: [], won: [] };
function paintTable() {
  const known = people([...playLog(games).people, ...table.who]), chip = (n, list, fn) => h("button", { type: "button", "aria-pressed": String(list.includes(n)), onclick: () => { fn(n); paintTable(); } }, n);
  const flip = (k) => (n) => { table[k] = table[k].includes(n) ? table[k].filter((x) => x !== n) : [...table[k], n]; table.won = table.won.filter((x) => table.who.includes(x)); };
  $("#y-who").replaceChildren(...known.map((n) => chip(n, table.who, flip("who")))); $("#y-winbox").hidden = !table.who.length; $("#y-won").replaceChildren(...table.who.map((n) => chip(n, table.won, flip("won"))));
}
function openPlay(id) {
  const g = get(id), f = $("#y-form"); table = { id, who: [], won: [] }; f.reset(); $("#y-game").textContent = g.name; $("#y-status").textContent = ""; f.elements.date.value = today(); f.elements.date.max = today(); f.elements.mine.value = g.mine ?? ""; paintTable(); $("#play").showModal();
}
function addPerson() { const i = $("#y-form").elements.person, n = i.value.trim(); if (!n) return; const same = playLog(games).people.find((x) => x.toLowerCase() === n.toLowerCase()) ?? n; table.who = people([...table.who, same]); i.value = ""; paintTable(); i.focus(); }
$("#y-add").onclick = addPerson; $("#y-form").elements.person.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); addPerson(); } };
$("#y-form").onsubmit = async (e) => {
  e.preventDefault(); const f = e.target.elements, st = $("#y-status"); if (f.person.value.trim()) addPerson();
  if (!f.date.validity.valid) { st.textContent = "Controlla la data: non può essere futura."; return; }
  if (!f.mine.validity.valid) { st.textContent = "Il voto va da 1 a 10."; return; }
  const g = get(table.id);
  try { await patch(g.id, { mine: f.mine.value, plays: [...(g.plays ?? []), { date: f.date.value, at: Date.now(), who: table.who, won: table.won }] }); } catch (x) { failed(x); return; }
  $("#play").close(); $("#pick").close(); renderList(); if ($("#detail").open) openDetail(g.id); burst(innerWidth / 2, innerHeight / 2, table.won.length ? ["★", "♥", "♦"] : SUITS, 18); toast("Partita registrata");
};
async function dropPlay(id, p) {
  const same = (x) => x.at === p.at && x.date === p.date, g = get(id);
  try { await patch(id, { plays: g.plays.filter((x) => !same(x)) }); } catch (e) { failed(e); return; }
  renderList(); if ($("#detail").open) openDetail(id);
  toast("Partita eliminata", "Annulla", async () => { try { await patch(id, { plays: [...(get(id)?.plays ?? []), p] }); renderList(); if ($("#detail").open) openDetail(id); } catch (e) { failed(e); } });
}
const playRow = (p, g, withGame) => h("li", { className: "playrow" }, withGame && h("button", { type: "button", className: "mini", "aria-label": "Apri " + g.name, onclick: () => openDetail(g.id) }, paintCover(h("div"), coverSrc(g), g.name)),
  h("span", { className: "txt" }, h("b", {}, withGame ? g.name : longDate(p.date)), h("small", {}, [withGame && longDate(p.date), p.who.join(", ")].filter(Boolean).join(" · ")), p.won.length > 0 && h("small", { className: "won" }, icon("cup"), p.won.join(", "))),
  h("button", { type: "button", className: "icon-btn", "aria-label": `Elimina la partita del ${longDate(p.date)}`, onclick: () => dropPlay(g.id, { date: p.date, at: p.at, who: p.who, won: p.won }) }, icon("trash")));
function playsBox(g) {
  const { log } = playLog([g]);
  return h("section", { className: "d-exp" }, h("h3", {}, icon("cup"), log.length === 1 ? "1 partita" : `${log.length} partite`), h("ul", { className: "rows" }, log.slice(0, 20).map((p) => playRow(p, g))), log.length > 20 && h("p", { className: "meta" }, "Sono mostrate le ultime 20."));
}
let shownPlays = 50;
function renderPlays() {
  const { log, wins } = playLog(games), box = $("#plays");
  if (!log.length) { box.replaceChildren(h("div", { className: "empty" }, h("h2", {}, "Nessuna partita"), h("p", {}, "Apri un gioco e tocca «Registra partita»: qui trovi date, giocatori e vincitori."))); return; }
  const top = games.filter((g) => g.plays?.length).sort((a, b) => b.plays.length - a.plays.length)[0], stat = (l, v) => h("div", {}, h("small", {}, l), h("b", {}, v));
  box.replaceChildren(...[h("div", { className: "stats" }, stat("Partite", String(log.length)), stat("Più giocato", `${top.name} (${top.plays.length})`)),
    wins.length > 0 && h("p", { className: "meta" }, "Vittorie: " + wins.slice(0, 6).map(([n, k]) => `${n} ${k}`).join(", ")), h("ul", { className: "rows" }, log.slice(0, shownPlays).map((p) => playRow(p, p.game, true))),
    log.length > shownPlays && h("div", { className: "btns" }, h("button", { type: "button", className: "ghost", onclick: () => { shownPlays += 50; renderPlays(); } }, "Mostra altre"))].filter((x) => x instanceof Node));
}

/* ---------- cosa giochiamo? ---------- */
let seen = new Set(), drawing = false;
$("#pick-btn").onclick = () => {
  const f = $("#p-form").elements; seen = new Set(); $("#p-out").replaceChildren(); $("#p-go span").textContent = "Pesca un gioco";
  try { const last = JSON.parse(local.get("aig.pick")) ?? {}; for (const k of ["players", "age", "time", "level"]) if ([...f[k].options].some((o) => o.value === last[k])) f[k].value = last[k]; f.favs.checked = last.favs === true; } catch { /* valori iniziali */ }
  $("#pick").showModal();
};
$("#p-form").onchange = () => { seen = new Set(); $("#p-out").replaceChildren(); $("#p-go span").textContent = "Pesca un gioco"; };
$("#p-form").onsubmit = async (e) => {
  e.preventDefault(); if (drawing) return; const f = e.target.elements, out = $("#p-out");
  const ask = { players: f.players.value, age: f.age.value, time: f.time.value, level: f.level.value, favs: f.favs.checked }; local.set("aig.pick", JSON.stringify(ask));
  const { list, unknown } = filterGames(groupGames(games.filter((g) => !g.wish)).filter((x) => !ask.favs || x.g.fav), { ...NO_FILTERS, players: Number(ask.players), age: Number(ask.age), time: Number(ask.time), level: Number(ask.level), place: "home" });
  const note = unknown ? h("p", { className: "meta" }, unknown === 1 ? "1 gioco escluso perché gli manca un dato." : `${unknown} giochi esclusi perché manca un dato.`) : "";
  if (!list.length) { out.replaceChildren(h("p", { className: "nothing" }, "Nessun gioco in casa va bene. Prova con più tempo o un'altra difficoltà."), note); return; }
  if (list.every((x) => seen.has(x.g.id))) seen = new Set(list.length > 1 ? [[...seen].pop()] : []);
  const free = list.filter((x) => !seen.has(x.g.id)), { g, open } = free[Math.floor(Math.random() * free.length)]; seen.add(g.id);
  if (motionOn()) { drawing = true; out.replaceChildren(h("div", { className: "deck", "aria-hidden": "true" }, SUITS.map((s, i) => h("i", { className: "c" + i }, s)))); out.scrollIntoView({ block: "nearest" }); await new Promise((ok) => setTimeout(ok, 1000)); drawing = false; if (!$("#pick").open) return; }
  const cover = paintCover(h("div"), coverSrc(g), g.name), last = lastPlay(g);
  out.replaceChildren(h("div", { className: "drawn" }, h("div", { className: "flip" }, cover), h("h3", {}, g.name), facts(g), timeText(g) && h("p", { className: "meta" }, timeText(g)), open && h("p", { className: "meta" }, "Va bene con una delle sue espansioni."), h("p", { className: "meta" }, last ? "Ultima partita: " + longDate(last) : "Mai giocato finora"),
    h("div", { className: "btns" }, h("button", { type: "button", className: "ghost", onclick: () => { $("#pick").close(); openDetail(g.id); } }, "Apri la scheda"), h("button", { type: "button", className: "ghost", onclick: () => openPlay(g.id) }, icon("cup"), "Registra partita"))), h("p", { className: "meta" }, list.length === 1 ? "È l'unico adatto." : `Pescato tra ${list.length} giochi adatti.`), note);
  $("#p-go span").textContent = "Pescane un altro"; const r = cover.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, SUITS, 14); $("#p-go").scrollIntoView({ block: "nearest" });
};

/* ---------- promemoria della copia ---------- */
const backupState = () => ({ titles: games.length, changes: Number(local.get("aig.changes") ?? 0), saved: Number(local.get("aig.saved") ?? 0), snooze: Number(local.get("aig.snooze") ?? 0) });
function paintNudge() {
  const s = backupState(); $("#nudge").hidden = tab !== "games" || !needsBackup(s, Date.now());
  $("#n-text").textContent = s.saved ? `L'ultima è del ${longDate(new Date(s.saved).toLocaleDateString("sv"))}.` : "L'archivio è solo in questo browser: se ne cancelli i dati, si perde.";
}
$("#n-save").onclick = async (e) => { e.target.disabled = true; await exportAll(); e.target.disabled = false; paintNudge(); };
$("#n-later").onclick = () => { local.set("aig.snooze", Date.now() + 7 * 864e5); paintNudge(); };

function expansionsBox(g) {
  const box = h("section", { className: "d-exp" }), mine = h("ul", { className: "rows tree" }), more = h("div"), head = h("h3", {});
  const paint = () => { const list = kids(g.id); head.replaceChildren(icon("folder"), list.length ? plural(list.length) : "Espansioni"); mine.replaceChildren(...list.map(expansionRow)); mine.hidden = !list.length; };
  const show = async (btn) => {
    btn.disabled = true; let all = [], bad = false;
    try { all = g.bgg ? await findExpansions(g.bgg) : []; } catch { bad = true; }
    const ul = h("ul", { className: "rows" }), field = h("input", { type: "search", placeholder: "Cerca un'espansione", "aria-label": "Cerca un'espansione", autocomplete: "off" });
    const fill = () => {
      const q = norm(field.value), list = all.filter((x) => !owned(x) && (!q || norm(x.name).includes(q)));
      ul.hidden = !list.length;
      ul.replaceChildren(...list.map((x) => h("li", {}, h("button", { type: "button", className: "pick", onclick: () => { $("#detail").close(); openEdit({ ...x, parent: g.id, wish: g.wish }, true); } }, paintCover(h("div"), x.thumbUrl, x.name),
        h("span", { className: "txt" }, h("b", {}, x.name), x.year && h("small", {}, String(x.year)), facts(x, true))),
      h("button", { type: "button", className: "icon-btn add", "aria-label": `Aggiungi ${x.name}`, onclick: async (e) => {
        e.currentTarget.disabled = true; const r = e.currentTarget.getBoundingClientRect();
        try { await put(cleanGame({ ...x, parent: g.id, wish: g.wish, id: newId(), added: Date.now() })); burst(r.left + 20, r.top + 20, SUITS, 10); toast(`«${x.name}» aggiunta`); } catch (y) { failed(y); }
        paint(); fill(); renderList(); paintResults();
      } }, icon("plus")))));
    };
    field.oninput = fill; fill();
    more.replaceChildren(all.length > 10 ? h("label", { className: "qsearch" }, field) : "", h("p", { className: "meta" }, bad ? "Elenco non raggiungibile: controlla la connessione." : all.length ? "Voti di BoardGameGeek. La difficoltà delle espansioni non è disponibile: puoi indicarla tu." : "Nessuna espansione nell'elenco."), ul,
      h("div", { className: "btns" }, h("button", { type: "button", className: "ghost", onclick: () => { $("#detail").close(); openEdit({ name: "", parent: g.id, wish: g.wish }, true); } }, icon("edit"), "Scrivi a mano")));
  };
  paint(); more.append(h("div", { className: "btns" }, h("button", { type: "button", className: "ghost", onclick: (e) => show(e.currentTarget) }, icon("plus"), "Aggiungi espansioni")));
  box.append(head, mine, more); return box;
}

/* ---------- aggiungi e modifica ---------- */
const FIELDS = ["name", "minPlayers", "maxPlayers", "minAge", "minTime", "maxTime", "rating", "mine"];
let draft = null; // { game, cover: Blob | null | undefined, isNew, session }
function paintDraft() {
  const g = draft.game, src = draft.cover ? (draft.src ??= URL.createObjectURL(draft.cover)) : draft.cover === undefined && !draft.isNew ? coverSrc(g) : g.thumbUrl;
  paintCover($("#e-cover"), src, g.name || $("#e-form").elements.name.value); $("#e-none").hidden = !src;
}
function draftCover(blob, remote = {}) {
  if (draft.src) URL.revokeObjectURL(draft.src);
  draft.src = null; draft.cover = blob; draft.touched = true;
  Object.assign(draft.game, { thumbUrl: remote.thumbUrl ?? null, coverUrl: remote.coverUrl ?? null, photo: !!blob });
  paintDraft(); play($("#e-cover"), "flip", 600);
}
function fillForm(g, onlyEmpty) {
  const f = $("#e-form").elements;
  for (const k of FIELDS) if (!onlyEmpty || !f[k].value) f[k].value = g[k] ?? "";
  if (!onlyEmpty || !f.level.value) f.level.value = levelOf(g.weight) ?? "";
}
// base: gioco base del catalogo non ancora nella collezione, da aggiungere insieme all'espansione
function openEdit(g, isNew = false, base = null) {
  const sel = $("#e-form").elements.parent, own = g.id ? kids(g.id).length : 0;
  draft = { game: { ...g }, cover: undefined, isNew, touched: false };
  $("#e-title").textContent = isNew ? "Nuovo gioco" : "Modifica gioco"; $("#e-save").textContent = isNew ? "Aggiungi alla collezione" : "Salva"; $("#e-save").disabled = false;
  $("#e-status").textContent = ""; $("#e-choices").hidden = true; $("#e-form").reset(); fillForm(g); $("#e-form").elements.wish.value = g.wish ? "1" : "";
  sel.replaceChildren(option("", "Nessuno: è un gioco a sé"), ...(base ? [option("+", base.name + " (da aggiungere)")] : []), ...(own ? [] : groupGames(games).map((x) => x.g).filter((x) => x.id !== g.id && !x.parent).sort((a, b) => a.name.localeCompare(b.name, "it")).map((x) => option(x.id, x.name))));
  sel.value = base ? "+" : g.parent ?? ""; if (sel.selectedIndex < 0) sel.value = ""; sel.disabled = !!own; draft.base = base; paintDraft(); $("#edit").showModal(); $("#edit").scrollTop = 0;
}
// unisce catalogo e web; il web si consulta solo se il catalogo non conosce il titolo
async function lookup(name) {
  let list = [], error = null;
  try { list = (await findInCatalog(name, 8, true).catch(() => findInCatalog(name, 8))).map((x) => x.game); } catch (e) { error = e; }
  if (list.length < 3) try { list.push(...(await findOnWeb(name)).filter((w) => !list.some((x) => x.bgg && x.bgg === w.bgg))); } catch (e) { if (!list.length) error = e; }
  if (!list.length && error) throw error;
  return list;
}
$("#e-find").onclick = async () => {
  const name = $("#e-form").elements.name.value.trim(), me = draft, st = $("#e-status"); if (!name) { st.textContent = "Scrivi prima il titolo."; return; }
  st.textContent = "Cerco la copertina…"; $("#e-choices").hidden = true;
  let list; try { list = (await lookup(name)).filter((g) => g.thumbUrl); } catch { if (draft === me) st.textContent = "Ricerca non riuscita: controlla la connessione."; return; }
  if (draft !== me) return;
  st.textContent = list.length ? "Scegli la copertina:" : "Nessuna copertina trovata: puoi usare una foto.";
  $("#e-choices").hidden = !list.length;
  $("#e-choices").replaceChildren(...list.map((g) => h("button", { type: "button", "aria-label": g.name + (g.year ? ` (${g.year})` : ""), onclick: () => { draftCover(null, g); adopt(g); $("#e-choices").hidden = true; st.textContent = ""; } }, paintCover(h("div"), g.thumbUrl, g.name), h("small", {}, g.name))));
};
// completa solo i dati che mancano
function adopt(g) { fillForm(g, true); for (const k of ["bgg", "year", "rating", "weight"]) draft.game[k] ??= g[k]; }
$("#e-photo").onclick = () => $("#e-file").click();
$("#e-file").onchange = async (e) => {
  const file = e.target.files[0], me = draft; e.target.value = ""; if (!file) return;
  try { const b = await shrink(file); if (draft === me) { draftCover(b); $("#e-status").textContent = ""; $("#e-choices").hidden = true; } }
  catch { $("#e-status").textContent = "Questa foto non si può leggere: prova con JPEG o PNG."; }
};
$("#e-none").onclick = () => { draftCover(null); $("#e-status").textContent = ""; };
$("#edit").addEventListener("close", () => { if (draft?.src) URL.revokeObjectURL(draft.src); draft = null; });
$("#e-form").onsubmit = async (e) => {
  e.preventDefault(); const me = draft, f = e.target.elements, st = $("#e-status"); if (!me || $("#e-save").disabled) return;
  if (!f.name.value.trim()) { st.textContent = "Manca il titolo."; f.name.focus(); return; }
  const bad = FIELDS.slice(1).map((k) => f[k]).find((x) => !x.validity.valid);
  if (bad) { st.textContent = `Controlla «${bad.parentNode.firstChild.textContent}»: ${["rating", "mine"].includes(bad.name) ? "da 1 a 10." : "serve un numero intero positivo."}`; bad.focus(); return; }
  $("#e-save").disabled = true;
  try {
    // titolo scritto a mano, senza copertina scelta: la cerca da sola
    if (me.isNew && !me.touched && !me.game.thumbUrl) {
      st.textContent = "Cerco la copertina…"; const name = norm(f.name.value);
      const hit = (await lookup(f.name.value).catch(() => [])).find((g) => norm(g.name) === name);
      if (draft !== me) return;
      if (hit) { adopt(hit); Object.assign(me.game, { thumbUrl: hit.thumbUrl, coverUrl: hit.coverUrl }); }
    }
    const now = me.isNew ? null : get(me.game.id), live = now && { fav: now.fav, loan: now.loan, plays: now.plays }, wish = f.wish.value === "1";
    const lv = f.level.value === "" ? null : Number(f.level.value), old = me.game;
    const g = cleanGame({ ...old, ...live, ...Object.fromEntries(FIELDS.map((k) => [k, f[k].value])), parent: f.parent.value === "+" ? await ensureBase(me.base, wish) : f.parent.value, wish,
      weight: lv === null ? null : lv === levelOf(old.weight) ? old.weight : LEVELS[lv].value, id: old.id ?? newId(), added: old.added || Date.now() });
    if (me.isNew) await addGame(g, me.cover);
    else { await put(g, me.touched ? me.cover : undefined); $("#edit").close(); renderList(); toast("Modifiche salvate"); }
  } catch (err) { $("#e-save").disabled = false; st.textContent = ""; failed(err); }
};
const owned = (g) => games.find((x) => (g.bgg && x.bgg === g.bgg) || norm(x.name) === norm(g.name));
async function ensureBase(b, wish) {
  const have = groupGames(games).find((x) => x.g.bgg === b.bgg); if (have) return have.g.id;
  const g = cleanGame({ ...(await catalogGame(b.bgg)), wish, id: newId(), added: Date.now() }); await put(g); return g.id;
}
async function addGame(g, cover) {
  await put(g, cover); if ($("#edit").open) $("#edit").close();
  burst(innerWidth / 2, innerHeight / 2, SUITS, 18); toast(`«${g.name}» ${g.wish ? "nei desideri" : "aggiunto"}`, "Vedi", () => { resetFilters(); view = g.wish ? "wish" : "mine"; go("games"); });
  paintResults();
}

function setDest(wish) { destWish = wish; $$("#a-dest button").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.dest === "wish") === wish))); paintResults(); }
let results = [], searchRun = 0, searchTimer;
function paintResults() {
  const ul = $("#a-list"); ul.hidden = !results.length; ul.inert = false;
  ul.replaceChildren(...results.map(({ game: g, main, bases }) => {
    // espansione: si preferisce il gioco base già posseduto, altrimenti il più noto
    const have = owned(g), base = bases && (bases.find((b) => groupGames(games).some((x) => x.g.bgg === b.bgg)) ?? bases[0]), baseOwned = base && groupGames(games).find((x) => x.g.bgg === base.bgg)?.g;
    const edit = () => (base ? openEdit({ ...g, wish: destWish, parent: baseOwned?.id }, true, baseOwned ? null : base) : openEdit({ ...g, wish: destWish }, true)), arrives = have?.wish && !destWish;
    return h("li", {}, h("button", { type: "button", className: "pick", onclick: () => (have ? openDetail(have.id) : edit()) }, paintCover(h("div"), g.thumbUrl, g.name),
      h("span", { className: "txt" }, h("b", {}, g.name), h("small", {}, [base ? `Espansione di ${base.name}${baseOwned || have ? "" : ", aggiunto insieme"}` : main && main !== g.name ? main : null, g.year].filter(Boolean).join(" · ")), facts(g, !!base))),
    arrives ? h("button", { type: "button", className: "icon-btn add", "aria-label": `Sposta ${g.name} nella collezione`, title: "È nei desideri: sposta nella collezione", onclick: () => move(have.id, false) }, icon("plus"))
      : have ? h("span", { className: "have", title: "Già nella collezione" }, icon("check"), h("span", { className: "sr" }, "Già nella collezione"))
      : h("button", { type: "button", className: "icon-btn add", "aria-label": `Aggiungi ${g.name}`, onclick: async (e) => { e.currentTarget.disabled = true; try { await addGame(cleanGame({ ...g, wish: destWish, parent: base ? await ensureBase(base, destWish) : null, id: newId(), added: Date.now() })); } catch (x) { paintResults(); failed(x); } } }, icon("plus")));
  }));
}
async function search(web) {
  const q = $("#a-q").value.trim(), run = ++searchRun, st = $("#a-status"), fresh = () => run === searchRun;
  $("#a-manual span").textContent = q ? `Aggiungi «${q.slice(0, 40)}» a mano` : "Scrivi i dati a mano";
  if (norm(q).length < 2) { results = []; paintResults(); $("#a-web").hidden = true; st.textContent = "Copertina, giocatori, età e difficoltà si compilano da soli."; return; }
  if (!web) {
    st.textContent = "Cerco…"; let list = [], bad = false;
    try { list = await findInCatalog(q); } catch { bad = true; }
    if (!fresh()) return;
    if (list.length) { results = list; paintResults(); } else st.textContent = "Cerco nel catalogo completo…";
    if (list.length < 20) try { list = await findInCatalog(q, 20, true); } catch { /* restano i più noti */ }
    if (list.length < 20) try { list.push(...await findExpansionsByName(q, Math.min(8, 20 - list.length))); } catch { /* restano i giochi base */ }
    if (!fresh()) return;
    results = list; paintResults(); play($("#a-list"), "deal", 700); $("#a-web").hidden = false;
    st.textContent = list.length ? "Tocca un titolo per controllare i dati, oppure + per aggiungerlo subito." : bad ? "Catalogo non raggiungibile. Cerco su Wikipedia…" : "Non è nel catalogo. Cerco su Wikipedia…";
    if (list.length) return;
  } else st.textContent = "Cerco su Wikipedia…";
  $("#a-web").hidden = true;
  try {
    const found = await findOnWeb(q); if (!fresh()) return;
    const extra = found.filter((g) => !results.some((r) => r.game.bgg && r.game.bgg === g.bgg)); results = [...results, ...extra.map((game) => ({ game }))]; paintResults();
    st.textContent = extra.length ? "Trovati anche su Wikipedia." : "Nessun altro risultato: puoi scrivere i dati a mano e usare una foto.";
  } catch { if (fresh()) { st.textContent = "Wikipedia non risponde: riprova o scrivi i dati a mano."; $("#a-web").hidden = false; } }
}
$("#a-q").oninput = () => { clearTimeout(searchTimer); searchRun++; $("#a-list").inert = true; searchTimer = setTimeout(search, 220); }; // finché si scrive i vecchi risultati non si toccano
$("#a-q").onkeydown = (e) => { if (e.key === "Enter") { clearTimeout(searchTimer); search(); } };
$("#a-web").onclick = () => search(true);
$("#a-manual").onclick = () => openEdit({ name: $("#a-q").value.trim(), wish: destWish }, true);

/* ---------- archivio ---------- */
const size = (n) => (n < 1e6 ? Math.max(1, Math.round(n / 1000)) + " kB" : dec(n / 1e6) + " MB");
function renderStore() {
  const bytes = [...covers.values()].reduce((a, b) => a + b.size, 0), miss = missing().length;
  $("#s-info").replaceChildren(h("b", {}, games.length === 1 ? "1 titolo" : `${games.length} titoli`), ` (${plural(games.length - groupGames(games).length)}), ${games.filter((g) => g.fav).length} preferiti, ${covers.size} copertine salvate${bytes ? ` (${size(bytes)})` : ""}.`, miss ? ` ${miss} da scaricare.` : "");
  const { saved, changes } = backupState(); $("#s-last").textContent = saved ? `Ultima copia: ${longDate(new Date(saved).toLocaleDateString("sv"))}${changes ? `, poi ${changes} modific${changes === 1 ? "a" : "he"}` : ", tutto aggiornato"}.` : "Nessuna copia salvata finora.";
  $("#s-covers").hidden = !miss; $("#s-export").disabled = !games.length;
}
const asDataUrl = (b) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(b); });
const fromDataUrl = (u) => { const [head, body] = u.split(","), bin = atob(body); return new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: head.slice(5, head.indexOf(";")) }); };
$("#s-covers").onclick = async (e) => { const b = e.currentTarget; b.disabled = true; const bad = await keepAll(); b.disabled = false; renderStore(); toast(bad ? `${bad} copertine non scaricate: riprova più tardi.` : "Tutte le copertine sono sul dispositivo"); };
async function exportAll() {
  try {
    const bad = missing().length ? (toast("Scarico le copertine mancanti…"), await keepAll()) : 0, out = {};
    for (const [id, blob] of covers) out[id] = await asDataUrl(blob);
    const file = new Blob([JSON.stringify({ app: "alice-in-gameland", version: 1, exported: new Date().toISOString(), colors, games, covers: out })], { type: "application/json" });
    const url = URL.createObjectURL(file), a = h("a", { href: url, download: `alice-in-gameland-${new Date().toLocaleDateString("sv")}.json` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    local.set("aig.saved", Date.now()); local.set("aig.changes", null); local.set("aig.snooze", null);
    toast(bad ? `Archivio salvato; ${bad} copertine restano solo online.` : "Archivio completo salvato nel file");
  } catch (x) { console.error(x); toast("Il file non è stato creato. Riprova."); }
  renderStore();
}
$("#s-export").onclick = async (e) => { e.currentTarget.disabled = true; await exportAll(); };
$("#s-import").onclick = () => $("#s-file").click();
$("#s-file").onchange = async (e) => {
  const file = e.target.files[0]; e.target.value = ""; if (!file) return;
  let data; try { data = parseBackup(await file.text()); } catch (x) { toast(x.message); return; }
  if (!data.games.length) { toast("L'archivio non contiene giochi."); return; }
  // stesso gioco già presente (anche aggiunto a parte): la versione del file prende il suo posto
  const taken = new Map(), blobs = new Map(), moved = new Map();
  for (const g of data.games) { const from = g.id, twin = games.find((x) => x.id === g.id) ?? (g.bgg && games.find((x) => x.bgg === g.bgg)); if (twin) g.id = twin.id; moved.set(from, g.id); taken.set(g.id, g); if (data.covers[from]) blobs.set(g.id, fromDataUrl(data.covers[from])); }
  for (const g of data.games) if (g.parent) { const p = moved.get(g.parent); g.parent = p && p !== g.id ? p : null; }
  const list = [...taken.values()], fresh = list.filter((g) => !games.some((x) => x.id === g.id)).length;
  if (list.length > fresh && !confirm(`${list.length - fresh} giochi sono già nella collezione: i loro dati saranno sostituiti con quelli del file. Continuare?`)) return;
  try { await store.saveMany(list, blobs); } catch (x) { failed(x); return; }
  for (const g of list) setCover(g.id, blobs.get(g.id) ?? null);
  games = [...games.filter((x) => !taken.has(x.id)), ...list]; if (data.colors) setColors(data.colors); renderStore(); keepAll();
  burst(innerWidth / 2, innerHeight / 2, SUITS, 18); toast(`Ripristinati ${list.length} giochi`);
};
$("#s-motion").checked = document.documentElement.dataset.motion !== "off";
$("#s-motion").onchange = (e) => setMotion(e.target.checked);

/* ---------- avvio ---------- */
$$(".tabs [role=tab]").forEach((b) => { b.onclick = () => go(b.dataset.tab); });
$(".tabs").onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const n = ORDER[(ORDER.indexOf(tab) + d + ORDER.length) % ORDER.length]; $("#t-" + n).focus(); go(n); } };
document.addEventListener("click", (e) => { if (e.target.closest?.("[data-close]") || (e.target.matches?.("dialog") && e.target.id === "detail" && e.detail)) e.target.closest("dialog").close(); });
// i messaggi vivono nella finestra aperta: tornano alla pagina quando si chiude
$$("dialog").forEach((d) => d.addEventListener("close", () => { if (d.contains(toastBox)) document.body.append(toastBox); }));
const option = (v, t) => new Option(t, v);
$("#f-players").append(...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => option(n, n)), option(9, "9 o più"));
for (const [v, t] of [[15, "15 minuti"], [30, "30 minuti"], [45, "45 minuti"], [60, "1 ora"], [90, "1 ora e mezza"], [120, "2 ore"], [180, "3 ore"]]) { $("#f-time").append(option(v, "Fino a " + t)); $("#p-form").elements.time.append(option(v, t)); }
$("#p-form").elements.players.append(...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => option(n, n === 1 ? "Da solo" : n)), option(9, "9 o più")); $("#p-form").elements.players.value = "2";
$("#p-form").elements.age.append(...[3, 4, 5, 6, 7, 8, 10, 12, 14, 16].map((n) => option(n, n + " anni"))); $("#p-form").elements.level.append(...LEVELS.map((l, i) => option(i, l.name)));
$("#views").onclick = (e) => { const v = e.target.dataset?.view; if (v && v !== view) { const o = ["mine", "wish", "plays"]; changeScreen(o.indexOf(v) > o.indexOf(view) ? 1 : -1, () => { view = v; shownPlays = 50; renderList(true); }); } };
$("#a-dest").onclick = (e) => { const v = e.target.dataset?.dest; if (v) setDest(v === "wish"); }; setDest(false);
$("#f-age").append(...[3, 4, 5, 6, 7, 8, 10, 12, 14, 16, 18].map((n) => option(n, `Adatti a ${n} anni`)));
$("#f-level").append(...LEVELS.map((l, i) => option(i, l.name))); $("#e-form").elements.level.append(...LEVELS.map((l, i) => option(i, l.name)));
for (const [id, num] of [["q"], ["players", 1], ["age", 1], ["level", 1], ["time", 1], ["place"], ["sort"]]) $("#f-" + id).addEventListener(id === "q" ? "input" : "change", (e) => { filters[id] = num ? Number(e.target.value) : e.target.value; markFilters(); renderList(id !== "q"); });
$("#f-reset").onclick = resetFilters;

/* ---------- opzioni ---------- */
const root = document.documentElement, keep = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* vale fino alla chiusura */ } };
let colors = null; try { colors = cleanColors(JSON.parse(localStorage.getItem("aig.colors"))); } catch { /* colori originali */ }
const THEMES = { auto: ["dark", "Tema: automatico"], dark: ["light", "Tema: scuro"], light: ["auto", "Tema: chiaro"] }, ICONS = { auto: "auto", dark: "moon", light: "sun" }, METAS = $$('meta[name="theme-color"]').map((m) => [m, m.content]);
function setTheme(t) { if (t === "auto") delete root.dataset.theme; else root.dataset.theme = t; keep("aig.theme", t === "auto" ? null : t); paintOptions(); }
function setColors(c) { colors = c; const css = colorsCss(c); $("#colors").textContent = css; keep("aig.colors", c && JSON.stringify(c)); keep("aig.css", css); paintOptions(); }
function paintOptions() {
  const t = root.dataset.theme ?? "auto", b = $("#theme-btn"), c = colors ?? PRESETS[0], custom = !!colors?.bg;
  b.replaceChildren(icon(ICONS[t])); b.title = THEMES[t][1]; b.setAttribute("aria-label", THEMES[t][1]); b.hidden = custom;
  $$("#o-theme button").forEach((x) => { x.setAttribute("aria-pressed", String(x.dataset.themeSet === t)); x.disabled = custom; }); $("#o-theme-note").hidden = !custom;
  $$("#o-presets button").forEach((x, i) => x.setAttribute("aria-pressed", String(PRESETS[i].main === c.main && PRESETS[i].second === c.second)));
  $("#o-main").value = c.main; $("#o-second").value = c.second; $("#o-bg").value = c.bg ?? getComputedStyle(root).getPropertyValue("--bg").trim(); $("#o-nobg").hidden = !custom; $("#o-reset").disabled = !colors;
  for (const [m, original] of METAS) m.content = colors?.bg ?? original;
}
$("#theme-btn").onclick = () => setTheme(THEMES[root.dataset.theme ?? "auto"][0]);
$("#o-theme").onclick = (e) => { const t = e.target.dataset?.themeSet; if (t) setTheme(t); };
$("#o-presets").append(...PRESETS.map((p, i) => h("button", { type: "button", onclick: () => setColors(i || colors?.bg ? { main: p.main, second: p.second, bg: colors?.bg ?? null } : null) }, h("i", { style: `background: linear-gradient(135deg, ${p.main}, ${p.second})` }), p.name)));
for (const k of ["main", "second", "bg"]) $("#o-" + k).oninput = (e) => setColors(cleanColors({ main: PRESETS[0].main, second: PRESETS[0].second, ...colors, [k]: e.target.value }));
$("#o-nobg").onclick = () => setColors({ ...colors, bg: null });
$("#o-reset").onclick = () => { setColors(null); toast("Colori originali ripristinati"); };
if (colors) setColors(colors); else paintOptions();
const placePawn = () => movePawn($("#pawn"), $("#t-" + tab)); addEventListener("resize", placePawn); placePawn(); document.fonts?.ready.then(placePawn);

try { [games, covers] = await Promise.all([store.allGames(), store.allCovers()]); renderList(true); }
catch (e) { console.error(e); $("#tab-games .empty").hidden = false; $("#tab-games .empty").textContent = "Archivio non disponibile: questo browser blocca il salvataggio dei dati (navigazione privata?)."; }
document.body.dataset.ready = "1";
if (navigator.onLine) keepAll();
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
