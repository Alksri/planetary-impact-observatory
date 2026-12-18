// A perspective particle field aligned with the impact in the cover artwork.
(() => {
  const canvas=document.querySelector('#ejecta');
  const ctx=canvas.getContext('2d'), toggle=document.querySelector('#motion');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let running=!reduce.matches, visible=true, raf=0, last=0, time=0;
  let w,h,cx,cy,span,shift=0,target=0;
  let state=43;
  const rand=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  const rocks=Array.from({length:16},()=>({
    p:rand(),speed:.052+rand()*.052,angle:(rand()<.5?2.44:-.62)+(rand()-.5)*.84,
    depth:rand()*.63,radius:.002+rand()**2*.009,spin:rand()*2.5-1.25,
    axes:[.7+rand()*.6,.55+rand()*.46,.65+rand()*.43]
  }));
  const embers=Array.from({length:225},()=>({
    p:rand(),speed:.12+rand()*.38,angle:(rand()<.54?2.45:-.58)+(rand()-.5)*(rand()<.73?.55:1.9),
    depth:rand()*.54,radius:.32+rand()*1.06
  }));
  function resize(){
    const d=Math.min(1.6,devicePixelRatio||1);
    w=canvas.clientWidth; h=canvas.clientHeight;
    canvas.width=w*d;canvas.height=h*d;ctx.setTransform(d,0,0,d,0,0);
    const mobile=innerWidth<=700;
    const ratio=2.25;
    span=mobile?h*ratio:Math.max(w,h*ratio);
    const anchor=mobile?.95:innerWidth<=850?.21:innerWidth<=1140?.36:.5;
    cx=(w-span)*anchor+.61*span;
    cy=(h-span/ratio)*(mobile?0:innerWidth<=1140?.5:.34)+.36*span/ratio;
    draw();
  }
  // Six irregular vertices make a tumbling stone with eight lit facets.
  const faces=[[0,2,4],[2,1,4],[1,3,4],[3,0,4],[2,0,5],[1,2,5],[3,1,5],[0,3,5]];
  function stone(o,x,y,size){
    const a=time*o.spin+o.angle,b=a*.73;
    const [i,j,k]=o.axes;
    const vertices=[[i,0,0],[-i,.12,.14],[.17,j,0],[0,-j,0],[.11,0,k],[0,.18,-k]].map(([u,v,z])=>{
      const q=u*Math.cos(a)-z*Math.sin(a),t=u*Math.sin(a)+z*Math.cos(a);
      return [q,v*Math.cos(b)-t*Math.sin(b),v*Math.sin(b)+t*Math.cos(b)];
    });
    for(const face of faces){
      const [A,B,C]=face.map(i=>vertices[i]);
      const [u,v,r]=B.map((n,i)=>n-A[i]),[l,m,t]=C.map((n,i)=>n-A[i]);
      const nx=v*t-r*m,ny=r*l-u*t,nz=u*m-v*l;
      if(nz<=0)continue;
      const light=Math.max(0,(-nx*Math.cos(o.angle)-ny*Math.sin(o.angle)-.21*nz)/Math.hypot(nx,ny,nz));
      ctx.fillStyle='rgb('+(14+228*light)+','+(13+106*light)+','+(14+49*light)+')';
      ctx.beginPath();ctx.moveTo(x+A[0]*size,y+A[1]*size);
      ctx.lineTo(x+B[0]*size,y+B[1]*size);ctx.lineTo(x+C[0]*size,y+C[1]*size);
      ctx.closePath();ctx.fill();
    }
  }
  function draw(){
    ctx.clearRect(0,0,w,h);
    if(!running && !time)return;
    for(const group of [embers,rocks]){
      for(const o of group){
        const p=(time*o.speed+o.p)%1;
        const depth=1/(1-p*o.depth);
        const dist=(.024+.32*p)*span*depth;
        const vx=Math.cos(o.angle),vy=Math.sin(o.angle);
        const x=cx+vx*dist+shift*(depth-1)*38, y=cy+vy*dist+span*.016*p*p;
        if(x<0||x>w+20||y<0||y>h)continue;
        const mask=innerWidth<=700?Math.min(1,(h*.79-y)/40):Math.min(1,(x-w*.37)/(w*.11));
        if(mask<=0)continue;
        ctx.globalAlpha=mask*Math.min(1,p*8,(1-p)*5);
        if(group===rocks){stone(o,x,y,o.radius*span*depth);continue;}
        const len=span*.012*o.speed*depth*depth;
        ctx.lineCap='round';
        ctx.beginPath();ctx.moveTo(x-vx*len,y-vy*len);ctx.lineTo(x,y);
        ctx.strokeStyle='rgba(255,87,10,.34)';ctx.lineWidth=o.radius*depth*2.8;ctx.stroke();
        ctx.strokeStyle=p>.56?'#ff8138':'#ffda91';ctx.lineWidth=o.radius*depth*.88;ctx.stroke();
      }
    }
    ctx.globalAlpha=1;
  }
  function tick(now){
    if(now-last>32){
      time+=Math.min(.06,(now-last)/1000);
      last=now;shift+=(target-shift)*.055;draw();
    }
    raf=requestAnimationFrame(tick);
  }
  function sync(){
    cancelAnimationFrame(raf);
    toggle.setAttribute('aria-label',running?'Pause background motion':'Play background motion');
    toggle.title=toggle.getAttribute('aria-label');
    toggle.classList.toggle('stopped',!running);
    if(running && visible && !document.hidden && !document.querySelector('#demo').open){
      last=performance.now();raf=requestAnimationFrame(tick);
    }
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync()}).observe(canvas);
  new MutationObserver(sync).observe(document.querySelector('#demo'),{attributes:true,attributeFilter:['open']});
  toggle.onclick=()=>{running=!running;sync()};
  reduce.onchange=()=>{running=!reduce.matches;sync()};
  document.addEventListener('visibilitychange',sync);
  canvas.parentElement.addEventListener('pointermove',e=>{target=e.clientX/w-.5});
  resize();sync();
})();
