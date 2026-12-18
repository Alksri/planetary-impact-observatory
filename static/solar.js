import {makeGlobes} from "./globes.js";

const $=id=>document.getElementById(id);
const root=$("solar-system"), stage=$("map-stage"), sky=$("space"), ctx=sky.getContext("2d");
const choose=$("destination"), slider=$("time-slider"), rate=$("time-rate");
const small=matchMedia("(max-width:760px)"), reduced=matchMedia("(prefers-reduced-motion: reduce)");
const tau=2*Math.PI, clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const smooth=x=>x*x*(3-2*x);
const fmt=n=>n.toLocaleString("en-US");
const icon=path=>'<svg viewBox="0 0 24 24"><path d="'+path+'"/></svg>';

// Mean radii in km and approximate orbital periods in days. The display
// compresses distances and sizes. Orbital phases are composed for legibility.
const data=[
  ["Sun",695700,0,"Star","Gravity from the Sun keeps the planets in orbit. The bright surface we see is a layer of hot gas called the photosphere."],
  ["Mercury",2439,87.97,"Rocky planet","The innermost planet completes a year in just 88 Earth days. Its surface preserves the scars of ancient impacts."],
  ["Venus",6052,224.7,"Rocky planet","A thick atmosphere hides the rocky surface. Small incoming objects can break apart before reaching the ground."],
  ["Earth",6371,365.26,"Rocky planet","The Moon may have formed from debris thrown into orbit when a large body struck the early Earth. Try the Theia encounter to explore that idea."],
  ["Mars",3390,686.98,"Rocky planet","The Hellas impact basin is a vast depression in the southern highlands. Its size reveals how much rock a large impact can displace."],
  ["Jupiter",69911,4332.59,"Gas giant","In 1994, fragments of comet Shoemaker–Levy 9 plunged into Jupiter’s atmosphere, leaving dark marks in the clouds."],
  ["Saturn",58232,10759.22,"Gas giant","Saturn’s rings contain countless pieces of ice. Collisions between these orbiting particles help shape the rings."],
  ["Uranus",25362,30688.5,"Ice giant","Uranus spins almost on its side. One possible explanation is a giant collision early in the planet’s history."],
  ["Neptune",24622,60182,"Ice giant","Neptune’s largest moon, Triton, orbits opposite the planet’s rotation. Its unusual orbit suggests it was captured by Neptune."]
];
const bodies=data.map(([name,radius,period,type,description],id)=>{
  const color=["#ffbd55","#c2b8d1","#e7b575","#5fbaff","#e3815b","#ddab86","#f2cf8c","#69cece","#779aff"][id];
  const label=document.createElement("button");
  label.className="body-name";
  label.textContent=name;
  label.setAttribute("aria-label","Explore "+name);
  label.onclick=()=>visit(id);
  $("names").append(label);
  choose.add(new Option(name,id));
  return {id,name,radius,period,type,description,color,label,
    rgb:color.slice(1).match(/../g).map(v=>parseInt(v,16)),
    file:({2:"venus_atmosphere",3:"earth_daymap"})[id]||name.toLowerCase(),
    size:[.079,.018,.027,.031,.024,.061,.046,.039,.036][id],
    dist:[0,.175,.287,.403,.525,.714,.91,1.095,1.29][id],
    phase:[0,2.7,5.1,3.95,1.1,5.88,3.28,.55,2.29][id],
    tilt:[.1,.02,.04,.41,.44,.05,.46,1.7,.49][id],
    spin:[.006,.009,-.008,.018,.017,.025,.023,-.013,.015][id]
  };
});
let seed=51;
function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const stars=Array.from({length:1900},()=>[rand(),rand(),rand()**4,rand()]);
let w,h,dpr,base,cx,cy,raf=0,visible=true,dirty=true,last=0;
let playing=!reduced.matches, day=0,clock=0,focus=-1,target=-1,flight=0,fold=false;
let yaw=0,tilt=.76,zoom=1,goal=1,spin=0,latitude=0,velocityX=0,velocityY=0;
let hot=-1,screen=[],drawBodies,shift=0;
let opening=reduced.matches?1:0, cruising=true, touring=false, dwell=0;
const tour=$("planet-tour");
function setTour(active){
  touring=active;
  dwell=0;
  tour.setAttribute("aria-pressed",String(active));
  tour.title=active?"Stop planet tour":"Start planet tour";
  tour.setAttribute("aria-label",tour.title);
  tour.innerHTML=icon(active?"M6 6h12v12H6Z":"M7 4l12 8-12 8Z")+
    "<span>"+(active?"Stop tour":"Planet tour")+"</span>";
  if(!active)sync();
}
setTour(false);
tour.onclick=()=>{
  if(touring){visit(-1);return}
  setTour(true);
  playing=true;
  visit(0,true);
  sync();
};
function takeControl(){
  // Preserve the current framing if a drag interrupts the opening sweep.
  if(opening<1){
    const approach=(1-opening)**3;
    yaw-=.86*approach;
    tilt+=.52*approach;
    zoom=goal=zoom*(1+1.8*approach);
    opening=1;
  }
  if(touring)setTour(false);
}
window.addEventListener("themechange",invalidate);
function invalidate(){
  dirty=true;
  if(!raf && visible && !document.hidden)raf=requestAnimationFrame(frame);
}
try{drawBodies=makeGlobes(stage,bodies,invalidate)}catch(e){console.warn("Using shaded planet markers",e)}
function resize(){
  w=stage.clientWidth;h=stage.clientHeight;
  dpr=Math.min(devicePixelRatio||1,2,2100/w);
  sky.width=Math.round(w*dpr);sky.height=Math.round(h*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  invalidate();
}
new ResizeObserver(resize).observe(stage);
new IntersectionObserver(([e])=>{visible=e.isIntersecting;last=0;invalidate()}).observe(root);
document.addEventListener("visibilitychange",()=>{last=0;invalidate()});
function panel(hidden){
  fold=hidden;
  root.classList.toggle("folded",hidden);
  $("fold-panel").setAttribute("aria-expanded",String(!hidden));
  $("fold-panel").title=hidden?"Show panel":"Hide panel";
  $("fold-panel").setAttribute("aria-label",$("fold-panel").title);
  $("encounter-menu").inert=hidden;
  $("planet-info").inert=hidden;
  if(reduced.matches)shift=hidden?1:0;
  invalidate();
}
$("fold-panel").onclick=()=>panel(!fold);
small.onchange=()=>{panel(false);resize()};
function visit(id,automatic=false){
  if(!automatic)takeControl();
  opening=1;
  hot=-1;
  target=id;
  if(id>=0 && (travel===0 || reduced.matches))focus=id;
  flight=id<0?0:1;
  goal=1;
  if(reduced.matches)zoom=goal;
  spin=latitude=velocityX=velocityY=0;
  choose.value=String(id);
  panel(false);
  $("encounter-menu").hidden=id>=0;
  $("planet-info").hidden=id<0;
  if(id>=0){
    const o=bodies[id];
    const period=o.period<1000?fmt(Math.round(o.period))+" days":fmt(+(o.period/365.25).toFixed(1))+" years";
    $("world").innerHTML='<p class="eyebrow">'+o.type+'</p><h2>'+o.name+'</h2><p>'+o.description+'</p>'+
      '<dl><div><dt>Mean radius</dt><dd>'+fmt(o.radius)+' km</dd></div>'+
      (id?'<div><dt>Orbit period</dt><dd>'+period+'</dd></div>':'')+'</dl>';
  }
  $("map-hint").textContent=id<0?"Drag to orbit · Scroll to zoom":"Drag to rotate · Esc to return";
  $("planet-info").scrollTop=0;
  if(reduced.matches)travel=flight;
  invalidate();
}
choose.onchange=()=>visit(+choose.value);
$("back-system").onclick=()=>visit(-1);
$("previous").onclick=()=>visit((target+8)%9);
$("next").onclick=()=>visit((target+1)%9);

function sync(){
  $("play-time").innerHTML=icon(playing?"M8 5v14M16 5v14":"M7 4l12 8-12 8Z");
  $("play-time").title=touring?(playing?"Pause tour":"Resume tour"):(playing?"Pause orbits":"Play orbits");
  $("play-time").setAttribute("aria-label",$("play-time").title);
  invalidate();
}
$("play-time").onclick=()=>{playing=!playing;sync()};
reduced.onchange=()=>{
  if(reduced.matches){
    opening=1;
    takeControl();playing=false;travel=flight;focus=target;
    zoom=goal;velocityX=velocityY=0;shift=Number(fold);sync();
  }
};
slider.oninput=()=>{day=+slider.value;invalidate()};
function scale(factor){
  takeControl();
  goal=clamp(goal*factor,target<0?.4:.53,target<0?5:2.4);
  if(reduced.matches)zoom=goal;
  invalidate();
}
function reset(){
  visit(-1);yaw=0;tilt=.76;cruising=true;invalidate();
}
$("map-plus").onclick=()=>scale(1.34);
$("map-minus").onclick=()=>scale(1/1.34);
$("map-center").onclick=reset;
$("map-expand").hidden=!document.fullscreenEnabled;
$("map-expand").onclick=()=>document.fullscreenElement?document.exitFullscreen():root.requestFullscreen();
document.addEventListener("fullscreenchange",()=>{
  const btn=$("map-expand");
  btn.title=document.fullscreenElement?"Exit full screen":"Full screen";
  btn.setAttribute("aria-label",btn.title);
  btn.innerHTML=icon(document.fullscreenElement?"M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5":"M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5");
  resize();
});

function rotate(dx,dy){
  takeControl();cruising=false;
  if(target>=0){spin+=dx;latitude=clamp(latitude+dy,-1.16,1.16)}
  else{yaw+=dx;tilt=clamp(tilt+dy,-1.68,1.68)}
  invalidate();
}
const pointers=new Map();
let drag=false,pinch=0;
function pick(x,y){
  return screen.map(p=>({...p,d:Math.hypot(p.x-x,p.y-y)}))
    .filter(p=>p.d<Math.max(15,p.r+6)).sort((a,b)=>a.d-b.d)[0]?.id??-1;
}
sky.onpointerdown=e=>{
  if(e.button!==0)return;
  if(touring)setTour(false);
  sky.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
  drag=pointers.size>1;velocityX=velocityY=pinch=0;
};
sky.onpointermove=e=>{
  const point=pointers.get(e.pointerId);
  if(!point){
    hot=target<0?pick(e.offsetX,e.offsetY):-1;
    sky.style.cursor=hot>=0?"pointer":"grab";invalidate();return;
  }
  const dx=e.clientX-point[0],dy=e.clientY-point[1];
  if(!drag&&Math.hypot(dx,dy)<4)return;
  drag=true;
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
  if(pointers.size===2){
    const [a,b]=pointers.values();
    const length=Math.hypot(a[0]-b[0],a[1]-b[1]);
    if(pinch)scale(length/pinch);
    pinch=length;
    return;
  }
  velocityX=dx*.006;velocityY=dy*.006;
  rotate(velocityX,velocityY);
};
sky.onpointerup=e=>{
  pointers.delete(e.pointerId);
  pinch=0;
  if(!drag&&target<0){
    const id=pick(e.offsetX,e.offsetY);
    if(id>=0)visit(id);
  }
};
sky.onlostpointercapture=e=>pointers.delete(e.pointerId);
sky.onpointerleave=()=>{hot=-1;invalidate()};
sky.addEventListener("wheel",e=>{
  if(small.matches&&!e.ctrlKey)return;
  if(!e.ctrlKey&&((goal>=(target<0?4.99:2.39)&&e.deltaY<0)||(goal<=(target<0?.41:.54)&&e.deltaY>0)))return;
  e.preventDefault();
  scale(Math.exp(-clamp(e.deltaY,-180,180)*.0025));
},{passive:false});
sky.onkeydown=e=>{
  const move={ArrowLeft:[-.13,0],ArrowRight:[.13,0],ArrowUp:[0,-.1],ArrowDown:[0,.1]};
  if(move[e.key])rotate(...move[e.key]);
  else if(["+","=","-"].includes(e.key))scale(e.key==="-"?.8:1.25);
  else if(e.code==="Space")$("play-time").click();
  else return;
  e.preventDefault();
};
document.addEventListener("keydown",e=>{
  if(e.key==="Escape" && target>=0 && !$("demo").open){visit(-1);choose.focus({preventScroll:true})}
});
for(const body of bodies){
  body.label.onpointerenter=()=>{hot=body.id;invalidate()};
  body.label.onpointerleave=()=>{hot=-1;invalidate()};
}

// Project the inclined orbits and their markers with the same camera.
let travel=0;
function frame(now){
  raf=0;
  if(!visible||document.hidden)return;
  const dt=Math.min(.05,last?(now-last)/1000:0);
  if(!dirty && dt<.026){raf=requestAnimationFrame(frame);return}
  last=now;dirty=false;
  if(playing){
    day=(day+dt*Number(rate.value))%36525;
    clock+=dt;
    if(!reduced.matches){
      opening=Math.min(1,opening+dt/3.1);
      if(cruising && target<0 && hot<0 && !pointers.size)yaw+=dt*.038;
    }
    if(touring && travel===1 && target===focus){
      dwell+=dt;
      if(!reduced.matches)spin-=dt*.19;
      if(dwell>=4.2){
        dwell=0;
        if(target===bodies.length-1)visit(-1);
        else visit(target+1,true);
      }
    }
  }
  if(!pointers.size && !reduced.matches && Math.abs(velocityX)+Math.abs(velocityY)>.0006){
    const decay=Math.exp(-7*dt);
    velocityX*=decay;velocityY*=decay;
    rotate(velocityX*dt*42,velocityY*dt*42);
  }
  const follow=1-Math.exp(-10*dt);
  zoom+=(goal-zoom)*follow;
  shift+=((fold?1:0)-shift)*follow;
  if(Math.abs(goal-zoom)<.001)zoom=goal;
  if(Math.abs(Number(fold)-shift)<.001)shift=Number(fold);
  const changing=target>=0 && target!==focus;
  const flying=playing||!touring;
  if(flying)travel=clamp(travel+(changing?-dt/.78:flight?dt/1.24:-dt/1.1),0,1);
  if(!travel && changing)focus=target;
  const t=smooth(travel);
  const rail=small.matches?0:($("map-panel").offsetWidth+32)*(1-shift);
  cx=(w+rail)/2;cy=h*.47;
  base=Math.min((w-rail)*.32,(h-120)*.48);
  // One camera projects both the orbit geometry and the WebGL spheres.
  const approach=(1-opening)**3;
  const heading=yaw-.86*approach;
  const pitch=tilt+.52*approach;
  const span=base*zoom*(1+1.8*approach);
  const c=Math.cos(pitch),sn=Math.sin(pitch);
  const orbit=(o,angle)=>{
    const x=Math.cos(angle)*o.dist,z=Math.sin(angle)*o.dist;
    const depth=1/(1-z*sn*.19);
    return [x*depth,z*c*depth,z*sn,depth];
  };
  const angle=o=>o.phase+heading+tau*((day/(o.period||1))%1);
  const points=bodies.map(o=>orbit(o,angle(o)));
  const f=focus<0?0:focus;
  const [fx,fy]=points[f];
  const radius=Math.min(h-128,w-rail-30)*(f===6?.192:.325);
  const factor=Math.pow(radius/(base*bodies[f].size*points[f][3]),t);
  const k=span*factor;
  function project([x,y]){
    // Keep the tracked body between its on-screen start and the center
    // even as the magnification changes by several orders of magnitude.
    return [cx+(x-fx)*k+fx*span*(1-t),cy+(y-fy)*k+fy*span*(1-t)];
  }
  const light=document.documentElement.dataset.theme==="light";
  const field=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.max(w,h)*.8);
  field.addColorStop(0,light?"#fbfdff":"#0b1524");
  field.addColorStop(.55,light?"#e7eff9":"#050a12");
  field.addColorStop(1,light?"#dce7f4":"#030508");
  ctx.fillStyle=field;
  ctx.fillRect(0,0,w,h);
  const starX=(heading+spin)*w*.11,starY=(pitch+latitude)*h*.12;
  for(const [x,y,b,l] of stars){
    const px=((x*w+starX*(.5+l))%w+w)%w,py=((y*h+starY*(.5+l))%h+h)%h;
    const r=.45+b*1.15;
    ctx.fillStyle=light?"#426489":l>.7?"#ffe6c7":"#cee1ff";
    const twinkle=b>.35&&!reduced.matches?.76+.24*Math.sin(clock*(1.4+l*3)+x*88):1;
    ctx.globalAlpha=(.15+.75*b)*Math.min(1,w/780)*twinkle*(light?.54:1);
    ctx.fillRect(px,py,r,r);
  }
  ctx.globalAlpha=1;
  // A brief meteor crosses the background, independent of the orbital time scale.
  if(!reduced.matches && t<.5){
    const pass=Math.floor((clock+4)/7),u=((clock+4)%7)/1.3;
    if(u<1){
      const x=w*(.94-.46*u),y=h*(.09+.12*(pass%3)+.28*u);
      const trail=ctx.createLinearGradient(x,y,x+w*.11,y-h*.067);
      const tint=light?"#275c89":"#d6eeff";
      trail.addColorStop(0,tint);trail.addColorStop(1,tint+"00");
      ctx.globalAlpha=Math.sin(u*Math.PI)*.85*(1-2*t);
      ctx.strokeStyle=trail;ctx.lineWidth=1.6;ctx.beginPath();
      ctx.moveTo(x,y);ctx.lineTo(x+w*.11,y-h*.067);ctx.stroke();
      ctx.globalAlpha=1;
    }
  }
  // Draw a belt between Mars and Jupiter, leaving named orbit lines clear.
  if(t<.7){
    ctx.fillStyle=light?"#465874":"#bfb7aa";
    for(let i=0;i<1050;i++){
      const [a,b,d]=stars[i];
      const [x,y]=project(orbit({dist:.583+.072*b},tau*a+heading+day*.003));
      ctx.globalAlpha=(.14+d*.45)*(1-t);
      ctx.fillRect(x,y,.75+d,.75+d);
    }
    ctx.globalAlpha=1;
  }
  for(const o of bodies.slice(1)){
    ctx.strokeStyle=light?["","#554977","#aa5b13","#146597","#b1401f","#91502c","#936321","#127672","#3156ba"][o.id]:o.color;
    ctx.globalAlpha=(o.id===hot?.95:.42)*(1-t*.66);
    ctx.lineWidth=o.id===hot?1.6:.9;
    ctx.beginPath();
    for(let i=0;i<=280;i++){
      const [x,y]=project(orbit(o,tau*i/280));
      if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y);
    }
    ctx.stroke();
    // Short tapered trails follow each planet along its actual projected path.
    if(t<.42){
      const a=angle(o),extent=.44+.14/o.dist;
      const start=project(orbit(o,a-extent)),end=project(points[o.id]);
      const ink=ctx.strokeStyle;
      const tail=ctx.createLinearGradient(...start,...end);
      tail.addColorStop(0,ink+"00");tail.addColorStop(.75,ink+"a0");tail.addColorStop(1,ink);
      ctx.strokeStyle=tail;
      ctx.globalAlpha=(1-t/.42)*.93;
      ctx.lineWidth=o.id===hot?3.8:2.35;
      ctx.beginPath();
      for(let j=0;j<=30;j++){
        const [x,y]=project(orbit(o,a-extent*(1-j/30)));
        if(!j)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha=1;
  screen=[];
  for(const o of bodies){
    const [x,y]=project(points[o.id]);
    const r=Math.max(o.id===0?9:4.5,o.size*k*points[o.id][3]);
    if(x+r*3<0||x-r*3>w||y+r*3<0||y-r*3>h)continue;
    if(o.id!==f && t>.84)continue;
    screen.push({x,y,r,id:o.id,depth:points[o.id][2]});
  }
  screen.sort((a,b)=>a.depth-b.depth);
  for(const {x,y,r,id} of screen){
    if(id===0){
      const glow=reduced.matches?3.8:3.65+.3*Math.sin(clock*2.2);
      const sun=ctx.createRadialGradient(x,y,0,x,y,r*glow);
      sun.addColorStop(0,"#fffdda");sun.addColorStop(.25,"#ffcc74");sun.addColorStop(.36,"#ff962851");
      sun.addColorStop(.64,"#ff7b1218");sun.addColorStop(1,"#ff850000");
      ctx.fillStyle=sun;ctx.fillRect(x-r*4,y-r*4,r*8,r*8);
    }
    if(id===hot&&target<0){
      ctx.strokeStyle=bodies[id].color;ctx.lineWidth=1.3;
      ctx.beginPath();ctx.arc(x,y,r+6,0,tau);ctx.stroke();
    }
  }
  if(!drawBodies?.(screen,w,h,dpr,clock,spin,latitude)){
    for(const {x,y,r,id} of screen){
      const fill=ctx.createRadialGradient(x-r*.45,y-r*.45,0,x,y,r);
      fill.addColorStop(0,"#fff");fill.addColorStop(.48,bodies[id].color);fill.addColorStop(1,"#11161c");
      ctx.fillStyle=fill;ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();
    }
  }
  layoutNames(t,rail);
  const dayText="Day "+fmt(Math.floor(day));
  if($("days").textContent!==dayText)$("days").textContent=dayText;
  if(!slider.matches(":active"))slider.value=day;
  if(playing||zoom!==goal||shift!==Number(fold)||(flying&&(travel!==flight||changing))||dirty)invalidate();
}
// Put labels in open space around the objects, avoiding controls and other planets.
function layoutNames(t,rail){
  const occupied=screen.map(({x,y,r})=>[x-r-2,y-r-2,x+r+2,y+r+2]);
  const touched=new Set();
  for(const {x,y,id,r} of screen){
    if(t>.28)break;
    const el=bodies[id].label;
    const width=bodies[id].name.length*8.2+15,height=28;
    const dx=r+(id===6?r*1.05:3);
    const choices=[[x+dx,y-14],[x-dx-width,y-14],[x-width/2,y+r+3],[x-width/2,y-r-31],
      [x+dx,y-r-22],[x-width-dx,y+r-7]];
    for(const [a,b] of choices){
      if(a<rail+7||b<(small.matches?54:69)||a+width>w-7||b+height>h-96)continue;
      if(!small.matches&&a+width>w-100&&Math.abs(b-h/2)<116)continue;
      if(occupied.some(([x1,y1,x2,y2])=>a+width>x1&&b+height>y1&&a<x2&&b<y2))continue;
      el.hidden=false;el.style.transform='translate('+a.toFixed(1)+'px,'+b.toFixed(1)+'px)';
      el.style.opacity=1-t/.28;
      occupied.push([a,b,a+width,b+height]);
      touched.add(id);break;
    }
  }
  for(const o of bodies)if(!touched.has(o.id))o.label.hidden=true;
}
resize();sync();
