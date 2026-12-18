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
})();
