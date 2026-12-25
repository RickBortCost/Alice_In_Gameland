// Prima del rendering: tema e animazioni scelti, senza lampi di colore.
(function () {
  var d = document.documentElement, t = null;
  try { t = localStorage.getItem("aig.theme"); if (localStorage.getItem("aig.motion") === "off") d.dataset.motion = "off"; } catch (e) {}
  if (t === "light" || t === "dark") d.dataset.theme = t;
})();
