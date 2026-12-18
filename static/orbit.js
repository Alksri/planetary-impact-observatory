// Native WebGL, rendered into the replay's canvas before the contact flash.
function createOrbitRenderer() {
  const surface = document.createElement('canvas');
  const gl = surface.getContext('webgl', {alpha:true, antialias:true, premultipliedAlpha:true});
  if (!gl) return null;
  function program(vertex, fragment) {
    const p = gl.createProgram();
    for(const [type, source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader = gl.createShader(type);
      gl.shaderSource(shader,source);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p,shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(p,0,'position');
    gl.linkProgram(p);
    if(!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const u = {};
    for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
      const key = gl.getActiveUniform(p,i).name;
      u[key] = gl.getUniformLocation(p,key);
    }
    return {p,u};
  }
  // Right-handed camera in units of target radii; +Z is towards the viewer.
  const projection = `
    uniform mat3 view;
    uniform vec2 scale;
    uniform float distanceToEye;
    vec4 project(vec3 point){
      vec3 v = view * point;
      float w = distanceToEye - v.z;
      return vec4(v.xy*scale*distanceToEye, 1.02*w-0.8, w);
    }`;
  const body = program(`
    attribute vec3 position;
    uniform vec3 center;
    uniform float radius, spin;
    varying vec3 normal, local;
    ${projection}
    void main(){
      local = position;
      float c=cos(spin), s=sin(spin);
      vec3 n=vec3(c*position.x+s*position.z,position.y,c*position.z-s*position.x);
      normal = view*n;
      gl_Position = project(center + n*radius);
    }`,`
    precision highp float;
    uniform sampler2D lattice;
    uniform float kind, heat, shell;
    uniform vec3 scar, eye;
    varying vec3 normal, local;
    // Interpolate the two adjacent slices of a periodic 3D noise field.
    float noise3(vec3 p){
      vec3 i=floor(p), f=fract(p);
      f=f*f*(3.0-2.0*f);
      vec2 uv=i.xy+f.xy+vec2(37.,17.)*i.z;
      vec2 pair=texture2D(lattice,(uv+0.5)/256.0).rg;
      return mix(pair.x,pair.y,f.z);
    }
    float terrain(vec3 p){
      float v=0., a=.51;
      for(int i=0;i<6;i++){
        v+=a*noise3(p);
        p=p.yzx*2.11+vec3(1.7,5.5,9.2);
        a*=.50;
      }
      return v;
    }
    void main(){
      vec3 n=normalize(normal);
      vec3 v=normalize(eye-n);
      vec3 sun=normalize(vec3(-.70,.54,.39));
      float incidence=dot(n,sun);
      float diffuse=smoothstep(-.16,.84,incidence);
      float edge=1.-clamp(dot(n,v),0.,1.);
      vec3 air=kind<.5?vec3(.18,.54,1.):kind<1.5?vec3(1.,.31,.07):vec3(.48,.77,1.);
      if(shell>.5){
        float a=.36*pow(1.-edge,2.)*(.28+diffuse);
        gl_FragColor=vec4(air*a,a);
        return;
      }
      vec3 p=normalize(local);
      float land=terrain(p*3.7);
      float rough=terrain(p*28.+land*3.);
      float grain=noise3(p*245.);
      float cloud=terrain(p*9.+land*3.5+rough*.27);
      float spec=pow(max(0.,dot(reflect(-sun,n),v)),25.);
      vec3 albedo;
      float emission=0.;
      if(kind<.5){
        float coast=smoothstep(.515,.545,land+rough*.065);
        vec3 sea=mix(vec3(.012,.075,.18),vec3(.065,.40,.61),smoothstep(.22,.55,land));
        vec3 soil=mix(vec3(.08,.19,.14),vec3(.73,.57,.35),rough);
        albedo=mix(sea,soil,coast);
        float vapor=smoothstep(.47,.67,cloud*.82+rough*.18);
        albedo=mix(albedo,vec3(.98,.99,1.),max(vapor,smoothstep(.84,1.,abs(p.y)+land*.065)));
        albedo+=.36*spec*(1.-coast);
      }else if(kind>3.5){
        float band=sin(38.*p.y+3.4*land+1.6*rough)+.45*sin(105.*p.y+cloud*7.);
        albedo=mix(vec3(.47,.21,.10),vec3(.98,.85,.68),clamp(.51+.32*band,0.,1.));
      }else if(kind>2.5){
        albedo=vec3(.52,.53,.56)*(.4+rough)+spec*.68;
      }else if(kind>1.5){
        albedo=mix(vec3(.10,.38,.60),vec3(.95,1.,1.),smoothstep(.24,.69,land+rough*.14));
      }else{
        albedo=mix(vec3(.105,.075,.066),vec3(.65,.43,.29),smoothstep(.28,.78,rough));
        emission=.56;
      }
      albedo*=.67+.49*rough+.18*grain;
      vec3 rgb=albedo*(.075+1.19*diffuse);
      float cracks=abs(land+.23*rough+.07*cloud-.635);
      float lava=(.19*exp(-26.*cracks)+1.5*exp(-190.*cracks))*(.4+rough);
      float intensity=heat*(.075+lava)+emission*lava;
      float strike=max(0.,dot(n,scar));
      intensity+=heat*pow(strike,11.)*(.42+rough+lava);
      rgb+=vec3(1.,.23,.032)*intensity+vec3(1.,.68,.22)*max(intensity-.84,0.);
      rgb+=air*pow(edge,3.6)*(.19+1.05*diffuse);
      gl_FragColor=vec4(rgb,1.);
    }`);
  const debris = program(`
    attribute vec3 position;
    attribute vec2 data;
    varying float fire;
    ${projection}
    void main(){
      gl_Position=project(position);
      gl_PointSize=clamp(data.x*distanceToEye/gl_Position.w,1.,60.);
      fire=data.y;
    }`,`
    precision mediump float;
    varying float fire;
    void main(){
      vec2 q=gl_PointCoord*2.-1.;
      float r=length(q);
      float core=1.-smoothstep(.065,.32,r);
      float glow=pow(max(0.,1.-r),3.)*fire;
      vec3 hot=mix(vec3(.57,.54,.50),vec3(1.,.85,.60),fire);
      gl_FragColor=vec4(hot*core+vec3(1.,.29,.04)*glow,core+glow);
    }`);
  let seed=89731;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const texels=new Uint8Array(256*256*4);
  for(let i=0;i<texels.length;i+=4) texels[i]=random()*256;
  for(let i=0;i<65536;i++) texels[4*i+1]=texels[4*((((i>>8)+17)&255)*256+((i+37)&255))];
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,texels);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  const vertices=[], triangles=[];
  for(let y=0;y<=64;y++){
    const a=Math.PI*y/64;
    for(let x=0;x<=96;x++){
      const b=Math.PI*2*x/96;
      vertices.push(Math.sin(a)*Math.cos(b),Math.cos(a),Math.sin(a)*Math.sin(b));
      if(x<96 && y<64){
        const k=y*97+x;
        triangles.push(k,k+1,k+97,k+1,k+98,k+97);
      }
    }
  }
  const mesh=gl.createBuffer(), points=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,mesh);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(triangles),gl.STATIC_DRAW);
  const info=gl.getAttribLocation(debris.p,'data');
  const spray=new Float32Array(5*6500);
  const dust=Array.from({length:1500},()=>[random()*Math.PI*2,random(),random()-.5,random()]);

  return function draw(ctx,S,W,H,dpr,yaw,pitch,zoom){
    if(gl.isContextLost()) throw Error('WebGL context lost');
    const quality=Math.min(1.6,dpr,1600/W);
    const w=Math.round(W*quality), h=Math.round(H*quality);
    if(surface.width!==w||surface.height!==h){surface.width=w;surface.height=h;}
    const unit=S.r2, size=S.z*unit*zoom, D=Math.max(10,2.9*Math.min(W,H)/size);
    const panX=S.focusX/unit, panY=S.focusY/unit;
    const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.cos(pitch),b=Math.sin(pitch);
    const view=[c,b*s,-a*s, 0,a,b, s,-b*c,a*c];
    function use(shader){
      gl.useProgram(shader.p);
      gl.uniformMatrix3fv(shader.u.view,false,view);
      gl.uniform1f(shader.u.distanceToEye,D);
      gl.uniform2f(shader.u.scale,2*size/W,2*size/H);
    }
    gl.viewport(0,0,w,h);
    gl.clearColor(0,0,0,0);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.enableVertexAttribArray(0);
    gl.bindBuffer(gl.ARRAY_BUFFER,mesh);
    gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
    use(body);
    const u=body.u;
    const ed=S.ejectDir;
    gl.uniform3f(u.scar,c*ed.x,b*s*ed.x-a*ed.y,-a*s*ed.x-b*ed.y);
    const energy=S.impacted ? Math.exp(-S.ti*.46) : 0;
    for(const o of S.bodies){
      if(o.role==='fragment')continue;
      const small=o.role==='impactor' || (o.src && o===S.bodies[1]);
      const material=small?S.f._comp1:S.f._comp2;
      const kind=material==='ice'?2:material==='iron'?3:small?1:
        unit>40000?4:unit>3000?0:1;
      const r=Math.max(o.r/unit,(o.minPx||0)/size);
      const x=o.x/unit-panX,y=panY-o.y/unit,z=(o.z||0)/unit;
      gl.uniform3f(u.center,x,y,z);
      gl.uniform3f(u.eye,-c*x-s*z,-b*s*x-a*y+b*c*z,D+a*s*x-b*y-a*c*z);
      gl.uniform1f(u.kind,kind);
      gl.uniform1f(u.spin,S.t*(small?-.49:.22)+.4);
      gl.uniform1f(u.heat,energy*({BOUNCE:.04,CRATERING:.14,MERGE:.63,ACCRETION:.88}[S.regime]??1.45));
      gl.uniform1f(u.radius,r);
      gl.uniform1f(u.shell,0);
      gl.drawElements(gl.TRIANGLES,triangles.length,gl.UNSIGNED_SHORT,0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.uniform1f(u.shell,1);
      gl.uniform1f(u.radius,r*1.072);
      gl.drawElements(gl.TRIANGLES,triangles.length,gl.UNSIGNED_SHORT,0);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }
    let k=0;
    function particle(x,y,z,diameter,temp){
      spray[k++]=x-panX; spray[k++]=y+panY; spray[k++]=z;
      spray[k++]=diameter*quality; spray[k++]=temp;
    }
    for(const o of S.parts){
      for(let i=0;i<7;i++){
        const t=i*.009;
        particle((o.x-t*o.vx)/unit,(t*o.vy-o.y)/unit,(o.z-t*o.vz)/unit,
          o.rs*(1-i*.135)*(3.1+2*energy),(.40+.60*energy)*o.heat);
      }
    }
    // Fine incandescent dust is visual only; it carries no simulated mass.
    if(S.impacted && S.regime!=='BOUNCE'){
      const disk=S.regime==='ACCRETION';
      const crater=S.regime==='CRATERING';
      const time=S.ti;
      for(const [angle,r,hue,tint] of dust){
        const fade=disk?Math.min(1,time*3):Math.max(0,1-time/(1.2+1.7*r));
        if(fade<.02)continue;
        if(disk){
          const radius=(1.13+1.90*r*r)*S.remRef/unit;
          const az=angle+time*2.6/Math.pow(radius,1.5);
          particle(Math.cos(az)*radius,Math.sin(az)*radius,hue*.16,(1+4*tint)*fade,.28+.72*energy);
        }else{
          const range=(crater?.48:1)*(1.2+r*3.1)*time;
          const theta=crater?Math.atan2(-ed.y,ed.x)+(angle-Math.PI)*.33:angle;
          particle(ed.x+Math.cos(theta)*range,-ed.y+Math.sin(theta)*range,hue*range*1.6,(2+6*tint)*fade,fade);
        }
      }
    }
    if(k){
      use(debris);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE,gl.ONE);
      gl.depthMask(false);
      gl.bindBuffer(gl.ARRAY_BUFFER,points);
      gl.bufferData(gl.ARRAY_BUFFER,spray.subarray(0,k),gl.DYNAMIC_DRAW);
      gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0);
      gl.enableVertexAttribArray(info);
      gl.vertexAttribPointer(info,2,gl.FLOAT,false,20,12);
      gl.drawArrays(gl.POINTS,0,k/5);
      gl.disableVertexAttribArray(info);
      gl.disable(gl.BLEND);gl.depthMask(true);
    }
    ctx.drawImage(surface,0,0,W,H);
    const fx=ed.x-panX,fy=ed.y-panY;
    const factor=size*D/(D+a*s*fx+b*fy);
    return {x:W/2+c*fx*factor,y:H/2-(b*s*fx-a*fy)*factor,scale:factor/unit};
  };
}
