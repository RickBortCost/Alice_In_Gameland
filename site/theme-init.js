// Prima del rendering: tema e animazioni scelti, senza lampi di colore.
(function () {
  var d = document.documentElement, t = null, css = "";
  try { t = localStorage.getItem("aig.theme"); if (localStorage.getItem("aig.motion") === "off") d.dataset.motion = "off"; css = localStorage.getItem("aig.css") || ""; } catch (e) {}
  var s = document.createElement("style"); s.id = "colors"; s.textContent = css; document.head.append(s);
  if (t === "light" || t === "dark") d.dataset.theme = t;
})();
