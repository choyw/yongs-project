// First morning over open water.
const float DEPTH=1.05;
vec3 SUND;
float waves(vec2 p,int it,float tm){
  float f=.62,w=1.,sum=0.,ws=0.,ph=0.;
  for(int i=0;i<it;i++){
    vec2 d=vec2(sin(ph),cos(ph));
    float x=dot(d,p)*f+tm*(1.1+.35*float(i&3));
    float wv=exp(sin(x)-1.);
    float dx=-wv*cos(x);
    p+=d*dx*w*.42;
    sum+=wv*w;ws+=w;
    w*=.80;f*=1.19;ph+=12.37;
  }
  return sum/ws;
}
float cloudDen(vec2 uv){
  vec2 w=vec2(fbm2(uv*.7+3.,3),fbm2(uv*.7+9.,3));
  float n=fbm2(uv+1.6*w,6);
  return ss(.44,.78,n);
}
vec3 sky(vec3 rd,bool clouds,float tm,float sunOn){
  float y=max(rd.y,0.);
  float mu=max(dot(rd,SUND),0.);
  vec3 sh=normalize(vec3(SUND.x,0.,SUND.z));
  float az=max(dot(normalize(vec3(rd.x,0.,rd.z)+1e-5),sh),0.);
  vec3 zen=vec3(.022,.075,.24);
  vec3 hor=mix(vec3(.20,.30,.48),vec3(1.05,.42,.13),pow(az,4.));
  hor=mix(hor,vec3(1.7,.85,.30),pow(az,40.));
  vec3 col=mix(hor,zen,pow(y,.50));
  col=mix(col,vec3(.50,.30,.34),.35*exp(-y*9.)*(1.-pow(az,4.)));   // rosy belt opposite the sun
  col+=vec3(1.,.40,.10)*pow(mu,8.)*.45*(1.-y);
  if(clouds&&rd.y>.004){
    vec2 uv=rd.xz/(rd.y+.06)*.55+vec2(.012,.02)*tm;
    float d=cloudDen(uv);
    if(d>.001){
      vec2 ls=normalize(SUND.xz)*.22;
      float d2=cloudDen(uv+ls);
      float lit=sat(1.-d2*1.15)*.75+sat(d-d2)*1.2;
      vec3 dark=vec3(.075,.075,.15);
      vec3 bright=mix(vec3(1.15,.50,.24),vec3(1.7,1.0,.55),pow(mu,3.));
      vec3 cc=mix(dark,bright,sat(lit)*sat(lit))*(.40+1.0*pow(az,2.));
      cc+=vec3(1.6,.8,.35)*pow(mu,10.)*(1.-d)*1.2;     // translucent edges near the sun
      float fade=ss(.004,.16,rd.y);
      col=mix(col,cc,d*.9*fade);
    }
  }
  // sun
  float m=dot(rd,SUND);
  col+=sunOn*vec3(1.,.74,.40)*(ss(.99965,.99985,m)*90.+pow(max(m,0.),900.)*5.+pow(max(m,0.),70.)*.45);
  return col;
}
vec3 scene(vec2 p,float t){
  float el=mix(.030,.185,ss(-2.,18.,t));
  SUND=normalize(vec3(.20,el,1.));
  float tm=t*1.15;
  vec3 ro=vec3(.25*sin(t*.21),1.55+.75*ss(2.,16.,t)+.06*sin(t*.9),t*2.6);
  vec3 ta=ro+vec3(.10+.05*sin(t*.17),mix(-.30,-.04,ss(0.,14.,t)),1.);
  mat3 cm=camMat(ro,ta,.035*sin(t*.37));
  vec3 rd=normalize(cm*vec3(p,1.35));
  vec3 col;
  if(rd.y>=0.){
    col=sky(rd,true,t,1.);
  } else {
    // march the height field between y=0 and y=-DEPTH
    float t0=-ro.y/rd.y, t1=-(ro.y+DEPTH)/rd.y;
    vec3 pos=ro+rd*t0; float tt=t0;
    for(int i=0;i<56;i++){
      float h=waves(pos.xz,10,tm)*DEPTH-DEPTH;
      float dh=pos.y-h;
      if(dh<.008*(1.+tt*.06)) break;
      tt+=dh*.72;
      tt=min(tt,t1);
      pos=ro+rd*tt;
    }
    float dist=tt;
    float e=.012+dist*.0035;
    float h0=waves(pos.xz,26,tm),hx=waves(pos.xz+vec2(e,0.),26,tm),hz=waves(pos.xz+vec2(0.,e),26,tm);
    vec3 n=normalize(vec3((h0-hx)*DEPTH,e,(h0-hz)*DEPTH));
    n=normalize(mix(n,vec3(0.,1.,0.),ss(8.,140.,dist)*.86));
    float ndv=max(dot(n,-rd),0.);
    float F=.03+.97*pow(1.-ndv,5.);
    vec3 R=reflect(rd,n);R.y=abs(R.y)+.002;R=normalize(R);
    vec3 refl=sky(R,true,t,1.);
    refl=min(refl,vec3(22.));
    // body colour + light scattered through the crests
    vec3 deep=vec3(.002,.018,.034);
    float crest=ss(.35,.95,h0);
    float thru=pow(max(dot(rd,SUND),0.),3.)*crest;
    vec3 body=deep+vec3(.02,.16,.15)*crest*.5+vec3(.10,.38,.28)*thru*.9;
    body*=.55+1.4*el*4.;
    col=mix(body,refl,F);
    // aerial perspective toward the horizon
    vec3 hz2=sky(normalize(vec3(rd.x,.012,rd.z)),false,t,0.);
    col=mix(col,hz2,1.-exp(-dist*.0065));
  }
  col*=1.+3.2*sq(1.-ss(0.,1.3,t));
  return col*.80;
}
