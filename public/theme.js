(function () {
  var KEY = "jobsearcher-theme";
  function stored() {
    try { var v = localStorage.getItem(KEY); return v === "dark" || v === "light" ? v : null; } catch (e) { return null; }
  }
  function initial() {
    return stored() || (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  }
  function apply(theme) {
    document.documentElement.dataset.theme = theme;
    var on = theme === "dark";
    document.querySelectorAll(".theme-toggle").forEach(function (b) {
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.title = on ? "Switch to light mode" : "Switch to dark mode";
    });
  }
  // Runs in <head> so the theme is set before first paint.
  apply(initial());
  document.addEventListener("DOMContentLoaded", function () {
    apply(document.documentElement.dataset.theme || initial());
    document.querySelectorAll(".theme-toggle").forEach(function (b) {
      b.addEventListener("click", function () {
        var next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
        try { localStorage.setItem(KEY, next); } catch (e) { /* private mode */ }
        apply(next);
      });
    });
  });
})();
