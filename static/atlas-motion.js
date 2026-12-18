// Short qualitative diagrams for the atlas. Forecasts use the simulator.
(() => {
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const duration=4.6, tau=Math.PI*2;
  const clamp=x=>Math.min(1,Math.max(0,x));
  const debris=Array.from({length:100},(_,i)=>({
    angle:i*2.39996, speed:22+(i*37)%103, size:.65+(i*67%21)/10
  }));

  function paint(ctx,kind,time){
    const t=time/duration, before=clamp(1-t/.4), after=clamp((t-.4)/.6);
    const burst=1-(1-after)**2, capture=clamp(after*4);
    const flyby=kind==="hitandrun", bounce=kind==="bounce", crater=kind==="cratering";
    const shattered=kind==="supercat", broken=kind==="disruption", disk=kind==="accretion";
    const r=crater?5:flyby?13:17, R=29;
    const y=flyby?-39:bounce?-25:disk?-18:crater?-10:0;
    const x=-Math.sqrt((r+R)**2-y*y), along=before*116;
    const cx=226,cy=62;
    const light=document.documentElement.dataset.theme==="light";
    ctx.fillStyle=light?"#eaf1fa":"#090f19";
    ctx.fillRect(0,0,400,120);
    ctx.save();
    ctx.translate(cx,cy);
    function dot(x,y,r,color){
      ctx.fillStyle=color;
      ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
    }
    function sphere(x,y,r,rock=false){
      if(r<.1)return;
      const fill=ctx.createRadialGradient(x-r*.48,y-r*.56,r*.06,x,y,r);
      fill.addColorStop(0,rock?"#fff3c9":"#d9f6ff");
      fill.addColorStop(.46,rock?"#f6934c":"#5dace2");
      fill.addColorStop(.9,rock?"#702b17":"#193c69");
      fill.addColorStop(1,rock?"#401e16":"#0e223d");
      dot(x,y,r,fill);
    }
    for(let i=0;i<110;i++){
      dot(i*53%400-cx,i*i*7%119-cy,.4+i%3*.22,light?"#50719946":"#b6d1f445");
    }
    ctx.strokeStyle=light?"#748caa9c":"#9ab7df80";
    ctx.setLineDash([3,5]);
    ctx.beginPath();ctx.moveTo(x-145,y-10);ctx.lineTo(x,y);ctx.stroke();
    ctx.setLineDash([]);

    let tx=before*14,ty=0,tr=R;
    let px=x-along,py=y-before*8,pr=r;
    if(after>0){
      tx=after*(crater?2:bounce?29:flyby?13:18);
      if(bounce){
        px=x-85*after;py=y-22*after;ty=14*after;
      }else if(flyby){
        px=x+155*after;py=y-9*after;pr=r-2*capture;ty=7*after;
      }else{
        px=x*(1-capture);py=y*(1-capture);
        pr=r*(1-capture);
        const remaining=shattered?0:broken?17:crater?R:disk?30:Math.cbrt(R**3+r**3);
        tr+=(remaining-R)*capture;
      }
    }
    const count=shattered?100:broken?65:crater?30:bounce?0:disk?58:flyby?22:10;
    function pieces(front){
      for(let i=0;i<count;i++){
        const p=debris[i],a=p.angle;
        let dx=x*.6,dy=y*.62,scale=p.size;
        if(disk){
          const phase=a+after*3.6;
          const radius=(33+p.speed*.32)*clamp(after*5);
          dx=tx+Math.cos(phase)*radius;
          dy=Math.sin(phase)*.28*radius-.2*dx;
          if((Math.sin(phase)>0)!==front)continue;
          scale*=.66;
        }else{
          if(!front)continue;
          if(crater){
            dx-=burst*p.speed*.75;dy-=burst*(Math.sin(a)+.6)*30-after**2*21;scale*=.54;
          }else if(flyby){
            dx+=burst*p.speed*.7;dy+=Math.cos(a)*16*burst-14*burst;scale*=.56;
          }else{
            dx+=Math.cos(a)*p.speed*burst+tx;
            dy+=Math.sin(a)*p.speed*burst*.48;
            if(shattered||broken)scale*=i%7===0?2:1;
            else scale*=1-after;
          }
        }
        dot(dx,dy,scale*clamp(after*12),i%3===0?"#e98844":light?"#41648a":"#a0bcd6");
      }
    }
    if(after)pieces(false);
    sphere(px,py,pr,true);
    sphere(tx,ty,tr);
    if(crater && after){
      ctx.save();ctx.translate(tx-24,-7);ctx.rotate(.28);ctx.scale(.48,1);
      dot(0,0,8*capture,"#234368");dot(-2,-1,5*capture,"#101e36");ctx.restore();
    }
    if(after)pieces(true);
    if(after>0 && after<.34){
      const u=after/.34,fx=x*R/(R+r),fy=y*R/(R+r);
      const radius=(crater||bounce?25:shattered?89:58)*Math.sqrt(u);
      ctx.globalAlpha=(1-u)**2;
      const fire=ctx.createRadialGradient(fx,fy,0,fx,fy,radius);
      fire.addColorStop(0,"#fffde9");fire.addColorStop(.35,"#ffb74c");fire.addColorStop(1,"#ff652600");
      dot(fx,fy,radius,fire);
      ctx.strokeStyle="#ffb452";ctx.beginPath();ctx.arc(fx,fy,radius,0,tau);ctx.stroke();
    }
    ctx.restore();
  }

  for(const card of document.querySelectorAll(".regime-card[id]")){
    const button=document.createElement("button");
    button.type="button";
    button.className="impact-diagram";
    button.innerHTML='<canvas width="800" height="240" aria-hidden="true"></canvas><span aria-hidden="true"></span>';
    const ctx=button.firstChild.getContext("2d");
    if(!ctx)continue;
    ctx.scale(2,2);
    card.querySelector("h3").after(button);
    let visible=false,playing=!reduced.matches,elapsed=playing?0:duration,last=0,raf=0;
    function draw(){paint(ctx,card.id,elapsed)}
    function sync(){
      const action=playing?"Pause":elapsed>=duration?"Replay":"Play";
      button.title=action+" "+card.querySelector(".rc-name").textContent+" animation";
      button.setAttribute("aria-label",button.title);
      button.lastChild.textContent=playing?"Ⅱ":elapsed>=duration?"↻":"▶";
      cancelAnimationFrame(raf);
      last=0;
      draw();
      if(visible && playing && !document.hidden)raf=requestAnimationFrame(frame);
    }
    function frame(now){
      if(last && now-last<30){raf=requestAnimationFrame(frame);return}
      if(last)elapsed+=Math.min(.08,(now-last)/1000);
      last=now;
      if(elapsed>=duration){elapsed=duration;playing=false;sync();return}
      draw();raf=requestAnimationFrame(frame);
    }
    button.onclick=()=>{
      if(elapsed>=duration)elapsed=0;
      playing=!playing;sync();
    };
    new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;sync();
    },{threshold:.25}).observe(button);
    reduced.addEventListener("change",()=>{
      if(reduced.matches){playing=false;elapsed=duration;sync()}
    });
    window.addEventListener("themechange",draw);
    document.addEventListener("visibilitychange",sync);
    sync();
  }
})();
