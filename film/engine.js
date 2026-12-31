// Browser-side renderer: accumulates jittered scene samples into an HDR buffer,
// then runs bloom, anamorphic streak, lens, tonemap, titles and grain.
const E = {};
const VS = `#version 300 es
in vec2 a; void main(){gl_Position=vec4(a,0.,1.);}`;
const POST_HEAD = `#version 300 es
precision highp float;
uniform sampler2D uA; uniform sampler2D uB; uniform sampler2D uC; uniform sampler2D uTxt;
uniform vec2 uRes; uniform vec2 uSrcRes; uniform float uFrame; uniform vec4 uP;
out vec4 o;
float hash13(vec3 p3){p3=fract(p3*.1031);p3+=dot(p3,p3.zyx+31.32);return fract((p3.x+p3.y)*p3.z);}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
`;
const FS_DOWN = POST_HEAD + `
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; vec2 t=1./uSrcRes;
  vec3 a=texture(uA,uv+t*vec2(-2,-2)).rgb, b=texture(uA,uv+t*vec2(0,-2)).rgb, c=texture(uA,uv+t*vec2(2,-2)).rgb;
  vec3 d=texture(uA,uv+t*vec2(-2,0)).rgb, e=texture(uA,uv).rgb, f=texture(uA,uv+t*vec2(2,0)).rgb;
  vec3 g=texture(uA,uv+t*vec2(-2,2)).rgb, h=texture(uA,uv+t*vec2(0,2)).rgb, i=texture(uA,uv+t*vec2(2,2)).rgb;
  vec3 j=texture(uA,uv+t*vec2(-1,-1)).rgb, k=texture(uA,uv+t*vec2(1,-1)).rgb, l=texture(uA,uv+t*vec2(-1,1)).rgb, m=texture(uA,uv+t*vec2(1,1)).rgb;
  vec3 r=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125;
  o=vec4(max(r,0.),1.);
}`;
const FS_UP = POST_HEAD + `
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; vec2 t=1./uSrcRes;
  vec3 s=texture(uA,uv).rgb*4.;
  s+=(texture(uA,uv+t*vec2(1,0)).rgb+texture(uA,uv+t*vec2(-1,0)).rgb+texture(uA,uv+t*vec2(0,1)).rgb+texture(uA,uv+t*vec2(0,-1)).rgb)*2.;
  s+=texture(uA,uv+t*vec2(1,1)).rgb+texture(uA,uv+t*vec2(-1,1)).rgb+texture(uA,uv+t*vec2(1,-1)).rgb+texture(uA,uv+t*vec2(-1,-1)).rgb;
  o=vec4(s/16.*uP.x+texture(uB,uv).rgb*uP.y,1.);
}`;
const FS_STREAK = POST_HEAD + `
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float t=uP.x/uSrcRes.x;
  vec3 s=vec3(0.);float ws=0.;
  for(int i=-9;i<=9;i++){
    float x=float(i); float w=exp(-x*x/20.);
    vec3 c=texture(uA,uv+vec2(x*t,0.)).rgb;
    if(uP.y>.5){float l=luma(c); c*=smoothstep(1.0,5.0,l);}
    s+=c*w; ws+=w;
  }
  o=vec4(s/ws,1.);
}`;
const FS_FINAL = POST_HEAD + `
vec3 aces(vec3 x){
  const mat3 mi=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
  const mat3 mo=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  x=mi*x;
  vec3 a=x*(x+.0245786)-.000090537; vec3 b=x*(.983729*x+.4329510)+.238081;
  return clamp(mo*(a/b),0.,1.);
}
vec3 srgb(vec3 c){return mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes;
  vec2 c=uv-.5; float asp=uRes.x/uRes.y; vec2 cc=vec2(c.x*asp,c.y);
  float r2=dot(cc,cc);
  vec2 dir=c*(1.-.010*r2);
  float ca=.0026*r2+.0002;
  vec3 col;
  col.r=texture(uA,.5+dir*(1.+ca)).r;
  col.g=texture(uA,.5+dir).g;
  col.b=texture(uA,.5+dir*(1.-ca)).b;
  vec3 bloom=texture(uB,.5+dir).rgb;
  vec3 streak=texture(uC,.5+dir).rgb;
  col=mix(col,bloom,uP.x);
  col+=streak*vec3(.45,.68,1.)*uP.y;
  // vignette
  col*=mix(1.,.0,smoothstep(.25,2.6,r2)*.75);
  col*=uP.z; // global fade / exposure
  col=aces(col*1.0);
  col=srgb(col);
  // titles (premultiplied, display-referred)
  vec4 t=texture(uTxt,vec2(uv.x,1.-uv.y));
  col=col*(1.-t.a)+t.rgb;
  // film grain, strongest in the mid-tones
  float n=hash13(vec3(gl_FragCoord.xy,uFrame))+hash13(vec3(gl_FragCoord.yx+17.3,uFrame+3.7))-1.;
  float l=luma(col);
  col+=n*uP.w*(.35+.65*sin(clamp(l,0.,1.)*3.14159));
  o=vec4(col,1.);
}`;

function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
function smooth(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
function frand(n) { let x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

E.init = async function (cfg) {
  const W = cfg.W, H = cfg.H;
  E.W = W; E.H = H; E.cfg = cfg;
  const canvas = document.getElementById('gl'); canvas.width = W; canvas.height = H;
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  E.gl = gl;
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('no float buffers');
  gl.getExtension('OES_texture_float_linear');
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const compile = (type, src, label) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(s);
      throw new Error('compile ' + label + ':\n' + log);
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VS, 'vs');
  const program = (fsSrc, label) => {
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc, label));
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link ' + label + ': ' + gl.getProgramInfoLog(p));
    const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    return { p, u };
  };
  E.scenes = {};
  for (const name of Object.keys(cfg.shaders)) {
    E.scenes[name] = program(cfg.common + '\n#line 1\n' + cfg.shaders[name] + cfg.main, name);
  }
  E.pDown = program(FS_DOWN, 'down'); E.pUp = program(FS_UP, 'up'); E.pStreak = program(FS_STREAK, 'streak'); E.pFinal = program(FS_FINAL, 'final');
  const target = (w, h) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    return { t, f, w, h };
  };
  E.hdr = target(W, H);
  E.down = []; E.up = [];
  let w = W, h = H;
  for (let i = 0; i < 7; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); E.down.push(target(w, h)); E.up.push(target(w, h)); }
  E.stA = target(E.down[1].w, E.down[1].h); E.stB = target(E.down[1].w, E.down[1].h);
  // tileable noise lookup: R = random, G = R shifted by (37,17) so one fetch yields two z-slices
  {
    const N = 256, d = new Float32Array(N * N * 4);
    let seed = 1234567;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const R = new Float32Array(N * N), B = new Float32Array(N * N), A = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) { R[i] = rand(); B[i] = rand(); A[i] = rand(); }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      d[i] = R[y * N + x]; d[i + 1] = R[((y + 17) % N) * N + ((x + 37) % N)]; d[i + 2] = B[y * N + x]; d[i + 3] = A[y * N + x];
    }
    E.noise = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, E.noise);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, N, N, 0, gl.RGBA, gl.FLOAT, d);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  }
  // titles
  E.tc = document.createElement('canvas'); E.tc.width = W; E.tc.height = H;
  E.tx = E.tc.getContext('2d');
  E.txt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, E.txt);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  await document.fonts.load('400 30px KO', '빛'); await document.fonts.load('700 30px KO', '빛'); await document.fonts.load('500 30px EN', 'Light');
  await document.fonts.ready;
  return 'ok ' + W + 'x' + H;
};

E.drawTitles = function (g) {
  const ctx = E.tx, W = E.W, H = E.H, k = H / 804;
  ctx.clearRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const c of TL.CAPTIONS) {
    if (g < c.a || g > c.b) continue;
    const tin = smooth((g - c.a) / 1.6), tout = 1 - smooth((g - (c.b - 1.3)) / 1.3);
    const al = tin * tout; if (al <= 0.001) continue;
    const prog = (g - c.a) / (c.b - c.a);
    const blur = (1 - tin) * 7 * k + (1 - tout) * 5 * k;
    const koSize = (c.title ? 58 : 31) * k, enSize = (c.title ? 17 : 14) * k;
    const yKo = (c.title ? 0.665 : 0.800) * H, yEn = yKo + (c.title ? 76 : 39) * k;
    const sp = (c.title ? 0.42 : 0.16) + 0.10 * (1 - tin) + 0.035 * prog;
    ctx.save();
    { // soft shade behind the lines so they hold on bright plates
      const cy = (yKo + yEn) / 2, rx = (c.title ? 520 : 470) * k, ry = (c.title ? 120 : 70) * k;
      ctx.save(); ctx.translate(W / 2, cy); ctx.scale(1, ry / rx);
      const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      gr.addColorStop(0, `rgba(0,0,0,${0.42 * al})`); gr.addColorStop(0.55, `rgba(0,0,0,${0.22 * al})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.fillRect(-rx, -rx, 2 * rx, 2 * rx); ctx.restore();
    }
    ctx.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none';
    // soft dark halo for legibility on bright plates
    ctx.shadowColor = `rgba(0,0,0,${0.55 * al})`; ctx.shadowBlur = 22 * k;
    ctx.font = `${c.title ? 700 : 400} ${koSize}px KO`;
    ctx.letterSpacing = `${(sp * koSize).toFixed(2)}px`;
    ctx.fillStyle = `rgba(250,244,232,${0.96 * al})`;
    // letterSpacing adds a trailing gap; nudge to keep optical centring
    ctx.fillText(c.ko, W / 2 + sp * koSize / 2, yKo);
    ctx.font = `500 ${enSize}px EN`;
    const sp2 = 0.36 + 0.08 * (1 - tin) + 0.03 * prog;
    ctx.letterSpacing = `${(sp2 * enSize).toFixed(2)}px`;
    ctx.fillStyle = `rgba(236,228,214,${0.74 * al})`;
    ctx.fillText(c.en.toUpperCase(), W / 2 + sp2 * enSize / 2, yEn);
    if (c.title) {
      // hairline between title and subtitle
      ctx.shadowBlur = 0; ctx.filter = 'none';
      const lw = 150 * k * smooth((g - c.a - 0.6) / 2.2);
      ctx.fillStyle = `rgba(236,228,214,${0.55 * al})`;
      ctx.fillRect(W / 2 - lw, yKo + 50 * k, 2 * lw, Math.max(1, k));
    }
    ctx.restore();
  }
};

E.sceneWeights = function (g) {
  const out = [];
  for (const s of TL.SCENES) {
    if (g < s.a || g >= s.b) continue;
    let w = 1;
    if (s.fin > 0) w *= smooth((g - s.a) / s.fin);
    if (s.fout > 0) w *= 1 - smooth((g - (s.b - s.fout)) / s.fout);
    if (w > 0.0005) out.push({ s, w });
  }
  return out;
};

E.render = function (frame, spp, opts) {
  opts = opts || {};
  const gl = E.gl, W = E.W, H = E.H, fps = TL.FPS;
  if (!spp) { spp = 1; for (const a of E.sceneWeights(frame / fps).concat(E.sceneWeights((frame + 0.5) / fps))) spp = Math.max(spp, a.s.spp || 2); }
  const quad = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
  // --- accumulate scene samples
  gl.bindFramebuffer(gl.FRAMEBUFFER, E.hdr.f); gl.viewport(0, 0, W, H);
  gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  const shutter = 0.5;
  for (let k = 0; k < spp; k++) {
    const idx = frame * 16 + k + 1;
    const r = frand(idx * 1.37);
    const g = (frame + shutter * ((k + r) / spp)) / fps;
    const jx = halton(idx, 2) - 0.5, jy = halton(idx, 3) - 0.5;
    const act = E.sceneWeights(g);
    let tot = 0; for (const a of act) tot += a.w;
    for (const a of act) {
      const pr = E.scenes[a.s.name]; if (!pr) continue;
      gl.useProgram(pr.p);
      const u = pr.u;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, E.noise); gl.uniform1i(u.uNoise, 0);
      gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uT, g - a.s.a); gl.uniform1f(u.uG, g); gl.uniform1f(u.uD, a.s.b - a.s.a);
      gl.uniform2f(u.uJit, spp > 1 ? jx : 0, spp > 1 ? jy : 0);
      gl.uniform1f(u.uW, a.w / spp); gl.uniform1f(u.uSeed, frand(idx * 3.11) * 97.0); gl.uniform1f(u.uMode, a.s.mode || 0);
      quad();
    }
  }
  gl.disable(gl.BLEND);
  if (opts.sceneOnly) { gl.finish(); return; }
  const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); };
  // --- bloom pyramid
  const N = E.down.length;
  gl.useProgram(E.pDown.p); gl.uniform1i(E.pDown.u.uA, 0);
  let src = E.hdr;
  for (let i = 0; i < N; i++) {
    const d = E.down[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, d.f); gl.viewport(0, 0, d.w, d.h);
    bind(0, src.t); gl.uniform2f(E.pDown.u.uRes, d.w, d.h); gl.uniform2f(E.pDown.u.uSrcRes, src.w, src.h); quad(); src = d;
  }
  gl.useProgram(E.pUp.p); gl.uniform1i(E.pUp.u.uA, 0); gl.uniform1i(E.pUp.u.uB, 1);
  let coarse = E.down[N - 1];
  for (let i = N - 2; i >= 0; i--) {
    const d = E.up[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, d.f); gl.viewport(0, 0, d.w, d.h);
    bind(0, coarse.t); bind(1, E.down[i].t);
    gl.uniform2f(E.pUp.u.uRes, d.w, d.h); gl.uniform2f(E.pUp.u.uSrcRes, coarse.w, coarse.h);
    gl.uniform4f(E.pUp.u.uP, 1.0, 1.0, 0, 0); quad(); coarse = d;
  }
  // --- anamorphic streak from the quarter-res level
  gl.useProgram(E.pStreak.p); gl.uniform1i(E.pStreak.u.uA, 0);
  const sres = [E.stA.w, E.stA.h];
  const streakPass = (srcT, dst, stride, bp) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, dst.w, dst.h); bind(0, srcT.t);
    gl.uniform2f(E.pStreak.u.uRes, dst.w, dst.h); gl.uniform2f(E.pStreak.u.uSrcRes, srcT.w, srcT.h);
    gl.uniform4f(E.pStreak.u.uP, stride * (dst.w / 480), bp, 0, 0); quad();
  };
  streakPass(E.down[1], E.stA, 1.0, 1); streakPass(E.stA, E.stB, 3.2, 0); streakPass(E.stB, E.stA, 9.0, 0);
  // --- titles
  const g0 = frame / fps;
  E.drawTitles(g0);
  gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, E.txt);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, E.tc);
  // --- final composite
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
  gl.useProgram(E.pFinal.p);
  bind(0, E.hdr.t); bind(1, coarse.t); bind(2, E.stA.t);
  const u = E.pFinal.u;
  gl.uniform1i(u.uA, 0); gl.uniform1i(u.uB, 1); gl.uniform1i(u.uC, 2); gl.uniform1i(u.uTxt, 3);
  gl.uniform2f(u.uRes, W, H); gl.uniform1f(u.uFrame, frame % 1024);
  const fade = smooth(g0 / 1.2) * (1 - smooth((g0 - (TL.DURATION - 1.6)) / 1.5));
  gl.uniform4f(u.uP, 0.11 / (N * 0.5), 0.30, fade, opts.grain === undefined ? 0.045 : opts.grain);
  quad();
};

E.pixelsB64 = function () {
  const gl = E.gl, W = E.W, H = E.H;
  if (!E.px) E.px = new Uint8Array(W * H * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, E.px);
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < E.px.length; i += CH) s += String.fromCharCode.apply(null, E.px.subarray(i, i + CH));
  return btoa(s);
};
E.png = function () { return document.getElementById('gl').toDataURL('image/png'); };
