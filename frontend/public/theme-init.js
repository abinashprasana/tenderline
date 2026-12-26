// Runs before the first paint so the page never flashes the wrong theme. An external file (not inline) so
// the Content-Security-Policy can forbid inline scripts.
(function () {
  try {
    var root = document.documentElement;
    var theme = localStorage.getItem("tenderline.theme");
    if (theme !== "light" && theme !== "dark") {
      theme = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
    root.dataset.theme = theme;
    // The landing page's picture is its largest element: start fetching it before the app's code arrives.
    if (location.pathname === "/") {
      var art = "/art/office-" + (theme === "dark" ? "night-" : "day-");
      var link = document.createElement("link");
      link.rel = "preload";
      link.as = "image";
      link.fetchPriority = "high";
      link.imageSrcset = [960, 1440, 2160].map(function (w) { return art + w + ".webp " + w + "w"; }).join(", ");
      link.imageSizes = "(min-width: 640px) 110vw, 200vw";
      document.head.appendChild(link);
    }
    if (localStorage.getItem("tenderline.transparency") === "reduced") root.dataset.transparency = "reduced";
  } catch (e) {
    /* storage blocked: keep the dark default */
  }
})();
