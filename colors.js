// Colori della pagina scelti in Opzioni: da uno a tre colori si ricava una tavolozza sempre leggibile.
export const PRESETS = [
  { name: "Indaco", main: "#4f46e5", second: "#0e7490" },
  { name: "Regina di Cuori", main: "#be123c", second: "#c2410c" },
  { name: "Stregatto", main: "#a21caf", second: "#db2777" },
  { name: "Bianconiglio", main: "#0f766e", second: "#0369a1" },
  { name: "Cappellaio", main: "#15803d", second: "#a16207" },
  { name: "Alice", main: "#1d4ed8", second: "#0891b2" },
];
const hexOk = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null);
export function cleanColors(c) {
  const main = hexOk(c?.main), second = hexOk(c?.second); if (!main || !second) return null;
  return { main, second, bg: hexOk(c.bg) };
}
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join(""); };
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// avvicina il colore al bianco o al nero finché si legge su tutti gli sfondi dati
function readable(color, grounds, min = 4.5) {
  const ok = (c) => grounds.every((g) => contrast(c, g) >= min), pole = Math.min(...grounds.map((g) => contrast("#ffffff", g))) > Math.min(...grounds.map((g) => contrast("#000000", g))) ? "#ffffff" : "#000000";
  for (let k = 0; k < 1; k += 0.05) { const c = mix(color, pole, k); if (ok(c)) return c; }
  return pole;
}
const BASE = {
  light: { bg: "#f3f5fa", card: "#ffffff", text: "#0b1220", muted: "#5d6b82" },
  dark: { bg: "#070b16", card: "#0f1729", text: "#e8edf7", muted: "#8e9bb5" },
};
export function palette(colors, dark) {
  const { main, second, bg } = colors, b = { ...BASE[dark ? "dark" : "light"] }, out = {};
  if (bg) {
    b.bg = bg; b.card = dark ? (lum(bg) < 0.02 ? mix(bg, "#ffffff", 0.06) : mix(bg, "#000000", 0.25)) : mix(bg, "#ffffff", 0.7);
    b.text = readable(b.text, [b.bg, b.card], 7); b.muted = readable(mix(b.text, bg, 0.38), [b.bg, b.card]);
    Object.assign(out, { bg: b.bg, card: b.card, card2: mix(b.card, b.bg, 0.4), text: b.text, muted: b.muted, line: mix(b.card, b.text, 0.14), glass: b.bg + "d9" });
  }
  const chip = mix(b.card, main, dark ? 0.16 : 0.09), first = readable(main, ["#ffffff"]), last = readable(second, ["#ffffff"]);
  const accent = readable(main, [b.card, b.bg, chip]);
  return { ...out, accent, s1: accent, s3: readable(second, [b.card, b.bg]), chip, g1: first, g3: last, grad: `linear-gradient(135deg, ${first} 0%, ${readable(mix(first, last, 0.5), ["#ffffff"])} 50%, ${last} 100%)` };
}
export const isDarkBg = (bg) => contrast("#ffffff", bg) > contrast("#000000", bg);
// CSS pronto da applicare prima del rendering (theme-init.js lo rilegge così com'è)
export function colorsCss(colors) {
  if (!colors) return "";
  const block = (dark) => Object.entries(palette(colors, dark)).map(([k, v]) => `--${k}: ${v};`).join(" ");
  if (colors.bg) { const dark = isDarkBg(colors.bg); return `:root:root:root { color-scheme: ${dark ? "dark" : "light"}; --title: ${dark ? 1.6 : 1}; ${dark ? "--down: #fb7185; --star: #fbbf24;" : "--down: #be123c; --star: #f59e0b;"} ${block(dark)} }`; }
  return `:root:root { ${block(false)} } @media (prefers-color-scheme: dark) { :root:root:not([data-theme="light"]) { ${block(true)} } } :root:root[data-theme="dark"] { ${block(true)} }`;
}
