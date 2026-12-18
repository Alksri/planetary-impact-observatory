// Apply the saved palette before the first paint, including on direct links.
(() => {
  const root = document.documentElement;
  const key = "impact-theme";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const meta = document.querySelector('meta[name="theme-color"]');
  let toggle;
  function apply(theme) {
    const light = theme === "light";
    root.dataset.theme = light ? "light" : "dark";
    if (meta) meta.content = light ? "#f5f7fb" : "#080a0e";
    if (toggle) {
      toggle.title = light ? "Switch to dark mode" : "Switch to light mode";
      toggle.setAttribute("aria-label", toggle.title);
    }
    window.dispatchEvent(new Event("themechange"));
  }
  let initial = "dark";
  try { initial = localStorage.getItem(key) || initial } catch {}
  apply(initial);
  window.addEventListener("storage", e => { if (e.key === key) apply(e.newValue) });
  window.addEventListener("pageshow", e => {
    if (e.persisted) try { apply(localStorage.getItem(key)) } catch {}
  });

  document.addEventListener("DOMContentLoaded", () => {
    toggle = document.createElement("button");
    toggle.type = "button";
    toggle.id = "theme-switch";
    toggle.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><g class="sun-icon"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g><path class="moon-icon" d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/></svg>';
    document.getElementById("burger").before(toggle);
    apply(root.dataset.theme);
    toggle.onclick = () => {
      const next = root.dataset.theme === "light" ? "dark" : "light";
      const change = () => {
        apply(next);
        try { localStorage.setItem(key, next) } catch {}
      };
      if (reduced.matches || !document.startViewTransition) return change();
      const box = toggle.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      const radius = Math.hypot(Math.max(x, innerWidth-x), Math.max(y, innerHeight-y));
      const transition = document.startViewTransition(change);
      transition.ready.then(() => {
        root.animate({clipPath: [0, radius].map(r => 'circle('+r+'px at '+x+'px '+y+'px)')},
          {duration: 600, easing: "cubic-bezier(.22,.72,.24,1)", pseudoElement: "::view-transition-new(root)"});
      }, () => {}); // A second click can skip a transition.
    };

    const reveal = new IntersectionObserver(entries => {
      let order = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        reveal.unobserve(entry.target);
        if (!reduced.matches) entry.target.animate([
          {opacity: 0, translate: "0 24px"}, {opacity: 1, translate: "0 0"}
        ], {duration: 650, delay: Math.min(order++, 5)*78, easing: "cubic-bezier(.2,.74,.26,1)", fill: "backwards"});
      }
    });
    document.querySelectorAll(".guide>div,.guide li,.regimes a,.step,.info-card,.flow-node,.regime-card,.chapters button,.panel,.replay-header,.scene-card").forEach(el => reveal.observe(el));
  });
})();
