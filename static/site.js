(function(){
  "use strict";
  const $ = id => document.getElementById(id);

  // starfield
  (function stars(){
    const cv = $("stars"); if (!cv) return;
    const ctx = cv.getContext("2d");
    let W=0,H=0,DPR=1,stars=[],meteors=[];
    function rnd(a,b){ return a + Math.random()*(b-a); }
    function resize(){
      W = window.innerWidth; H = window.innerHeight; DPR = Math.min(2, window.devicePixelRatio||1);
      cv.width = Math.floor(W*DPR); cv.height = Math.floor(H*DPR);
      ctx.setTransform(DPR,0,0,DPR,0,0);
      const n = Math.floor((W*H)/2600);
      stars = Array.from({length:n}, () => ({x:Math.random()*W,y:Math.random()*H,r:rnd(0.2,1.6),a:rnd(0.25,0.95),tw:rnd(0.4,1.8),ph:rnd(0,Math.PI*2),c:Math.random()>0.88?(Math.random()>0.5?"#ffdca8":"#b9dcff"):"#ffffff"}));
    }
    function spawnMeteor(){
      meteors.push({x:rnd(W*0.1,W*0.95), y:rnd(-20,H*0.35), vx:rnd(-9,-5), vy:rnd(3,6), life:rnd(0.7,1.2), age:0, len:rnd(80,160)});
      if (meteors.length>3) meteors.shift();
    }
    let last=0, nextMeteor=1.5;
    function draw(ts){
      const t = ts/1000, dt = Math.min(0.05, (ts-last)/1000 || 0.016); last=ts;
      ctx.clearRect(0,0,W,H);
      // soft nebula haze
      const g1 = ctx.createRadialGradient(W*0.18,H*0.22,0,W*0.18,H*0.22,W*0.35);
      g1.addColorStop(0,"rgba(70,120,220,0.10)"); g1.addColorStop(1,"rgba(0,0,0,0)");
      ctx.fillStyle=g1; ctx.fillRect(0,0,W,H);
      const g2 = ctx.createRadialGradient(W*0.82,H*0.68,0,W*0.82,H*0.68,W*0.30);
      g2.addColorStop(0,"rgba(226,150,74,0.08)"); g2.addColorStop(1,"rgba(0,0,0,0)");
      ctx.fillStyle=g2; ctx.fillRect(0,0,W,H);

      for (const s of stars){
        const tw = 0.65 + 0.35*Math.sin(t*s.tw + s.ph);
        ctx.globalAlpha = s.a * tw;
        ctx.fillStyle = s.c;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI*2); ctx.fill();
        if (s.r > 1.2){
          ctx.globalAlpha = s.a*tw*0.18;
          ctx.beginPath(); ctx.arc(s.x,s.y,s.r*3.2,0,Math.PI*2); ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      nextMeteor -= dt;
      if (nextMeteor <= 0){ spawnMeteor(); nextMeteor = rnd(2.2, 5.5); }
      for (let i=meteors.length-1;i>=0;i--){
        const m = meteors[i]; m.age += dt; m.x += m.vx*60*dt; m.y += m.vy*60*dt;
        const p = m.age / m.life; if (p>=1 || m.x<-200 || m.y>H+200){ meteors.splice(i,1); continue; }
        const a = Math.sin(Math.PI*p)*0.9;
        const ang = Math.atan2(m.vy,m.vx);
        const tx = m.x - Math.cos(ang)*m.len, ty = m.y - Math.sin(ang)*m.len;
        const lg = ctx.createLinearGradient(m.x,m.y,tx,ty);
        lg.addColorStop(0,`rgba(255,245,220,${a})`); lg.addColorStop(1,"rgba(255,245,220,0)");
        ctx.strokeStyle = lg; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(m.x,m.y); ctx.lineTo(tx,ty); ctx.stroke();
        ctx.fillStyle = `rgba(255,250,235,${a})`; ctx.beginPath(); ctx.arc(m.x,m.y,2.2,0,Math.PI*2); ctx.fill();
      }
      requestAnimationFrame(draw);
    }
    window.addEventListener("resize", resize, {passive:true});
    resize(); requestAnimationFrame(draw);
  })();

  // mobile nav
  const burger = $("burger"), navLinks = $("navLinks");
  if (burger && navLinks){
    burger.addEventListener("click", () => { navLinks.classList.toggle("open"); burger.classList.toggle("open"); });
    navLinks.querySelectorAll("a").forEach(a => a.addEventListener("click", ()=> navLinks.classList.remove("open")));
  }

  // active nav
  (function activeNav(){
    const path = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    document.querySelectorAll('.nav-link[data-page]').forEach(a => {
      if ((a.dataset.page||'').toLowerCase() === path) a.classList.add('active');
    });
  })();

  // reveal on scroll
  const io = ('IntersectionObserver' in window) ? new IntersectionObserver((entries)=>{
    entries.forEach(e => { if (e.isIntersecting){ e.target.classList.add('in'); io.unobserve(e.target); } });
  }, {threshold:0.12}) : null;
  document.querySelectorAll('.reveal-up').forEach(el => { if (io) io.observe(el); else el.classList.add('in'); });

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
      pill.classList.add('offline'); txt.textContent = 'Offline engine'; pill.title = 'Status unavailable';
      window.__engineStatus = {engine:'offline', detail:String(e)};
    }
  };
  window.loadEnginePill();
})();