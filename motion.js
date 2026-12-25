// Animazioni: solo decorative. Si spengono in Opzioni o con «Riduci movimento» del dispositivo.
const root = document.documentElement;
export const motionOn = () => !matchMedia("(prefers-reduced-motion: reduce)").matches && root.dataset.motion !== "off";
export function setMotion(on) {
  try { if (on) localStorage.removeItem("aig.motion"); else localStorage.setItem("aig.motion", "off"); } catch { /* vale fino alla chiusura */ }
  if (on) delete root.dataset.motion; else root.dataset.motion = "off";
}
export function play(el, cls, ms = 900) {
  if (!el || !motionOn()) return;
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  clearTimeout(el["_" + cls]); el["_" + cls] = setTimeout(() => el.classList.remove(cls), ms);
}

// cambio schermata: la vecchia viene scartata come una carta, la nuova è pescata dal lato opposto
export function changeScreen(dir, update) {
  root.style.setProperty("--dir", dir);
  if (!motionOn() || !document.startViewTransition) { update(); return; }
  document.startViewTransition(update).finished.catch(() => {});
}

// il pedone salta sulla scheda scelta
export function movePawn(pawn, tab, jump) {
  const x = tab.offsetLeft + tab.offsetWidth / 2, from = pawn._x ?? x; pawn._x = x;
  pawn.style.transform = `translateX(${x}px)`;
  if (!jump || from === x || !motionOn()) return;
  const mid = (from + x) / 2, up = -26 - Math.min(26, Math.abs(x - from) / 9), turn = x > from ? 1 : -1;
  pawn.animate([
    { transform: `translateX(${from}px) scale(1.15,.75)`, easing: "cubic-bezier(.2,.7,.4,1)" },
    { transform: `translate(${mid}px,${up}px) rotate(${turn * 180}deg)`, offset: 0.45, easing: "cubic-bezier(.6,0,.8,.4)" },
    { transform: `translateX(${x}px) rotate(${turn * 360}deg) scale(1.2,.7)`, offset: 0.82 },
    { transform: `translateX(${x}px) rotate(${turn * 360}deg)` },
  ], { duration: 520 });
}

// la copertina vola dalla griglia alla scheda del gioco girando su sé stessa
export function flyFrom(el, rect) {
  if (!motionOn() || !rect?.width) return;
  const r = el.getBoundingClientRect(), s = rect.width / r.width;
  const dx = rect.left + rect.width / 2 - r.left - r.width / 2, dy = rect.top + rect.height / 2 - r.top - r.height / 2;
  el.animate([
    { transform: `perspective(900px) translate(${dx}px,${dy}px) scale(${s}) rotateY(-180deg)` },
    { transform: "perspective(900px) rotateY(12deg) scale(1.04)", offset: 0.75 },
    { transform: "perspective(900px)" },
  ], { duration: 560, easing: "cubic-bezier(.2,.8,.2,1)" });
}

export function burst(x, y, symbols, n = 14) {
  if (!motionOn()) return;
  const box = document.createElement("div"); box.className = "burst"; box.setAttribute("aria-hidden", "true"); box.style.left = x + "px"; box.style.top = y + "px";
  ([...document.querySelectorAll("dialog[open]")].pop() ?? document.body).append(box);
  Promise.all(Array.from({ length: n }, (_, i) => {
    const e = document.createElement("i"), a = (i / n) * Math.PI * 2 + Math.random(), d = 50 + Math.random() * 90; e.textContent = symbols[i % symbols.length]; e.className = "s" + (i % 4); box.append(e);
    return e.animate([
      { transform: "scale(.2)", opacity: 1, easing: "cubic-bezier(.1,.7,.4,1)" },
      { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d - 40}px) rotate(${(Math.random() - 0.5) * 300}deg)`, opacity: 1, offset: 0.5, easing: "ease-in" },
      { transform: `translate(${Math.cos(a) * d * 1.3}px,${Math.sin(a) * d + 130}px) rotate(${(Math.random() - 0.5) * 700}deg) scale(.7)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 400, fill: "both" }).finished.catch(() => {});
  })).then(() => box.remove());
}
