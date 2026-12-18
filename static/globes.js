// Ray/sphere intersections in orthographic projection, with equirectangular maps.
// The camera projects the centers in solar.js. Draw the most distant disk first.
export function makeGlobes(stage,bodies,invalidate){
  const surface=document.createElement("canvas");
  surface.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  const gl=surface.getContext("webgl",{alpha:true,antialias:false});
  if(!gl)return null;
  const program=gl.createProgram();
  function shader(type,source){
    const sh=gl.createShader(type);
    gl.shaderSource(sh,source);
    gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
    gl.attachShader(program,sh);
    gl.deleteShader(sh);
  }
  shader(gl.VERTEX_SHADER,`
    attribute vec2 corner;
    uniform vec4 disk;
    uniform float extent;
    varying vec2 p;
    void main(){
      p=corner*extent;
      gl_Position=vec4(disk.xy+p*disk.zw,0.,1.);
    }`);
  shader(gl.FRAGMENT_SHADER,`
    precision highp float;
    varying vec2 p;
    uniform sampler2D atlas, clouds;
    uniform float spin, size, tilt, inclination, index, phase;
    uniform vec3 air;
    const float pi=3.14159265;
    mat2 turn(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
    void main(){
      float r=length(p);
      float aa=clamp(.78/size,.001,.15);
      vec2 xy=turn(tilt)*p;
      float z=sqrt(max(.0,1.-r*r));
      vec3 sun=normalize(vec3(-cos(phase),.48,.44+sin(phase)));
      vec4 ringLayer=vec4(0.);
      // The equatorial ring plane can be in front of or behind Saturn.
      if(index==6.){
        float slope=sin(inclination);
        if(abs(slope)<.018)slope=.018;
        float ring=length(vec2(xy.x,xy.y/slope));
        float depth=-xy.y*cos(inclination)/slope;
        if(ring>1.18 && ring<2.31 && (r>=1. || depth>z)){
          float gap=smoothstep(.006,.04,abs(ring-1.94));
          float bands=.86+.075*sin(157.*ring)+.07*sin(84.*ring)+.06*sin(22.*ring);
          float opacity=smoothstep(1.18,1.52,ring)*(1.-smoothstep(2.18,2.31,ring))*gap;
          float bright=ring<1.52?.47:ring<1.92?1.:.78;
          vec3 q=vec3(p,depth);
          float shadow=dot(q,sun)<0.?smoothstep(.92,1.02,length(cross(q,sun))):1.;
          ringLayer=vec4(vec3(.95,.84,.65)*bands*bright*(.38+.62*shadow),opacity);
          if(r>=1.){gl_FragColor=ringLayer;return;}
        }
      }
      if(r>1.+aa)discard;
      vec3 n=normalize(vec3(p,z));
      vec3 local=vec3(xy,z);
      local.yz=turn(-inclination)*local.yz;
      vec2 uv=vec2(.5+atan(local.x,local.z)/(2.*pi)+spin,.5-asin(clamp(local.y,-1.,1.))/pi);
      vec3 color=texture2D(atlas,uv).rgb;
      float alpha=1.-smoothstep(1.-aa,1.+aa,r);
      if(index==0.){
        gl_FragColor=vec4(color*vec3(1.35,1.24,1.10)+vec3(.22,.09,.01),alpha);
        return;
      }
      if(index==3.){
        float cloud=texture2D(clouds,uv+vec2(.18*spin,0.)).r;
        color=mix(color,vec3(.97,.98,1.),min(1.,cloud*1.22));
      }
      float light=dot(n,sun);
      float day=smoothstep(-.085,.18,light);
      vec3 lit=color*(.11+day*(.38+.77*max(light,0.)));
      lit+=air*pow(1.-z,3.5)*(.08+.56*day);
      gl_FragColor=vec4(mix(lit,ringLayer.rgb,ringLayer.a),max(alpha,ringLayer.a));
    }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const u={};
  for(const key of ["disk","extent","spin","size","tilt","inclination","index","phase","air","atlas","clouds"])u[key]=gl.getUniformLocation(program,key);
  const v=gl.getAttribLocation(program,"corner");
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(v);
  gl.vertexAttribPointer(v,2,gl.FLOAT,false,0,0);
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  function map(file,base){
    const tex=gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([...base,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    let requested=false, detailed=false;
    function load(full){
      const img=new Image();
      img.decoding="async";
      img.onload=()=>{
      if(detailed)return;
      detailed=full;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,tex);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      invalidate();
      };
      img.onerror=()=>{if(!full)load(true)};
      img.src="/assets/planets/"+file+(full?".jpg":"-small.webp");
    }
    load(false);
    return {tex,upgrade(){
      if(!requested){requested=true;load(true)}
    }};
  }
  const textures=bodies.map(o=>map(o.file,o.rgb));
  const clouds=map("earth_clouds",[0,0,0]);
  gl.uniform1i(u.clouds,1);
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D,clouds.tex);
  gl.activeTexture(gl.TEXTURE0);
  stage.insertBefore(surface,stage.querySelector("#names"));
  surface.addEventListener("webglcontextlost",invalidate);
  return function draw(objects,w,h,dpr,time,yaw,pitch){
    if(gl.isContextLost())return false;
    if(surface.width!==Math.round(w*dpr)||surface.height!==Math.round(h*dpr)){
      surface.width=Math.round(w*dpr);surface.height=Math.round(h*dpr);
      gl.viewport(0,0,surface.width,surface.height);
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    for(const {x,y,r,id} of objects){
      const body=bodies[id];
      if(r*dpr>62){
        textures[id].upgrade();
        if(id===3)clouds.upgrade();
      }
      gl.bindTexture(gl.TEXTURE_2D,textures[id].tex);
      gl.uniform4f(u.disk,2*x/w-1,1-2*y/h,2*r/w,2*r/h);
      gl.uniform1f(u.extent,id===6?2.36:1.16);
      gl.uniform1f(u.size,r*dpr);
      gl.uniform1f(u.index,id);
      gl.uniform1f(u.tilt,body.tilt);
      gl.uniform1f(u.spin,.05+time*body.spin-yaw/(2*Math.PI));
      gl.uniform1f(u.phase,yaw);
      gl.uniform1f(u.inclination,pitch+(id===6?.34:0));
      gl.uniform3f(u.air,...body.rgb.map(n=>n/255));
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }
    return true;
  };
}
