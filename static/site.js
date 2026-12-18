(function(){
  "use strict";
  const $ = id => document.getElementById(id);
  const burger = $("burger"), links = $("navLinks");
  function menu(open){
    links.classList.toggle("open", open);
    burger.setAttribute("aria-expanded", String(open));
  }
  burger.addEventListener("click", () => menu(!links.classList.contains("open")));
  document.addEventListener("keydown", e => {
    if(e.key === "Escape" && links.classList.contains("open")){
      menu(false);
      burger.focus();
    }
  });
  document.addEventListener("click", e => { if(!burger.contains(e.target)) menu(false); });
  document.addEventListener("focusin", e => { if(!e.target.closest(".nav")) menu(false); });
  const path = location.pathname.split("/").pop() || "index.html";
  for(const link of links.querySelectorAll("a")){
    if(!document.querySelector("main.lost") && link.dataset.page === path){
      link.classList.add("active");
      link.setAttribute("aria-current", "page");
    }
  }
  // engine status pill (shared)
  window.loadEnginePill = async function(){
    const pill = $("enginePill"), txt = $("enginePillText"), model = $("enginePillModel");
    if (!pill) return;
    try {
      const r = await fetch('/api/status');
      const s = await r.json();
      pill.classList.toggle('live', s.engine === 'gemini');
      pill.classList.toggle('offline', s.engine !== 'gemini');
      txt.textContent = s.engine === 'gemini' ? 'Gemini live' : 'Offline engine';
      model.textContent = s.engine === 'gemini' ? (s.analyst || '') : '';
      pill.title = s.detail || '';
      window.__engineStatus = s;
    } catch(e){
      pill.classList.add('offline'); txt.textContent = 'Status unknown'; pill.title = 'Status unavailable';
      window.__engineStatus = {engine:'offline', detail:String(e)};
    }
  };
  window.loadEnginePill();
})();
