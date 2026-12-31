#version 300 es
precision highp float;
uniform vec2 uRes;
uniform float uT;     // scene-local time (s)
uniform float uG;     // global time (s)
uniform float uD;     // scene duration
uniform vec2 uJit;    // subpixel jitter
uniform float uW;     // accumulation weight
uniform float uSeed;  // per-sample random seed
uniform float uMode;
uniform sampler2D uNoise;
out vec4 fragColor;

#define PI 3.14159265359
#define TAU 6.28318530718
float sat(float x){return clamp(x,0.,1.);}
float sq(float x){return x*x;}
float ss(float a,float b,float x){return smoothstep(a,b,x);}

float hash11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float hash13(vec3 p3){p3=fract(p3*.1031);p3+=dot(p3,p3.zyx+31.32);return fract((p3.x+p3.y)*p3.z);}
vec2 hash22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
vec3 hash32(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yxz+33.33);return fract((p3.xxy+p3.yzz)*p3.zyx);}
vec3 hash33(vec3 p3){p3=fract(p3*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yxz+33.33);return fract((p3.xxy+p3.yxx)*p3.zyx);}

// texture-backed value noise (one bilinear fetch per evaluation)
float vnoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return textureLod(uNoise,(i+f+.5)/256.,0.).b;
}
float vnoise(vec3 p){
  vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  vec2 uv=i.xy+vec2(37.,17.)*i.z+f.xy;
  vec2 rg=textureLod(uNoise,(uv+.5)/256.,0.).rg;
  return mix(rg.x,rg.y,f.z);
}
// value noise with analytic derivatives (for terrain)
vec3 vnoised(vec2 p){
  vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);vec2 du=6.*f*(1.-f);
  float a=texelFetch(uNoise,ivec2(i)&255,0).b,b=texelFetch(uNoise,ivec2(i+vec2(1,0))&255,0).b;
  float c=texelFetch(uNoise,ivec2(i+vec2(0,1))&255,0).b,d=texelFetch(uNoise,ivec2(i+vec2(1,1))&255,0).b;
  return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y,du*(vec2(b-a,c-a)+(a-b-c+d)*u.yx));
}
const mat2 M2=mat2(.8,.6,-.6,.8);
const mat3 M3=mat3(0.00,0.80,0.60,-0.80,0.36,-0.48,-0.60,-0.48,0.64);
float fbm2(vec2 p,int oct){float a=.5,s=0.;for(int i=0;i<oct;i++){s+=a*vnoise(p);p=M2*p*2.02;a*=.5;}return s;}
float fbm3(vec3 p,int oct){float a=.5,s=0.;for(int i=0;i<oct;i++){s+=a*vnoise(p);p=M3*p*2.03;a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
mat3 camMat(vec3 ro,vec3 ta,float roll){
  vec3 w=normalize(ta-ro);vec3 up=vec3(sin(roll),cos(roll),0.);
  vec3 u=normalize(cross(w,up));vec3 v=cross(u,w);return mat3(u,v,w);
}
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
// per-pixel, per-sample random
float rnd(vec2 fc){return hash13(vec3(fc,uSeed*61.7));}

// background star field on the direction sphere
vec3 starLayer(vec3 rd,float scale,float dens,float seed){
  vec3 p=rd*scale;vec3 id=floor(p);vec3 f=fract(p)-.5;
  vec3 h=hash33(id+seed);
  vec3 o=(h-.5)*.7;
  float d=length(f-o);
  float m=step(1.-dens,hash13(id*1.7+seed+3.1));
  float b=pow(hash13(id*2.3+seed+7.7),9.)*5.+.12;
  float s=scale*1.15/uRes.y;
  float core=b*exp(-d*d/(s*s));
  vec3 tint=mix(vec3(1.,.82,.62),vec3(.65,.8,1.),h.x);
  tint=mix(vec3(1.),tint,.55);
  return m*core*tint;
}
vec3 stars(vec3 rd){
  return starLayer(rd,38.,.05,0.)+starLayer(rd,70.,.06,11.)*.5+starLayer(rd,130.,.08,23.)*.22;
}
