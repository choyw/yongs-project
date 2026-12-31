// The land rising toward the light: alpine range above a sea of cloud, day sliding to dusk.
const float SC=3.1;
vec3 SUND,SUNC;
float terr(vec2 p,int oct){
  p*=.21; float a=0.,b=1.; vec2 d=vec2(0.);
  for(int i=0;i<oct;i++){
    vec3 n=vnoised(p); d+=n.yz; a+=b*n.x/(1.+dot(d,d)); b*=.47; p=M2*p*2.03;
  }
  return a*SC;
}
float camH(float z,float x){ return terr(vec2(x,z),5); }
vec3 skyCol(vec3 rd){
  float y=max(rd.y,0.);
  float mu=max(dot(rd,SUND),0.);
  float low=1.-ss(.05,.40,SUND.y);            // 0 day .. 1 dusk
  vec3 zen=mix(vec3(.07,.20,.50),vec3(.03,.06,.20),low);
  vec3 hor=mix(vec3(.45,.60,.80),vec3(.95,.42,.20),low);
  vec3 c=mix(hor,zen,pow(y,.45));
  c+=mix(vec3(1.,.8,.55),vec3(1.,.38,.10),low)*(pow(mu,5.)*.35+pow(mu,40.)*.6);
  // high cirrus
  if(rd.y>.01){
    vec2 uv=rd.xz/(rd.y+.10)*.9+vec2(uT*.01,0.);
    float ci=fbm2(uv*vec2(.7,2.2)+fbm2(uv,3)*1.5,5);
    ci=ss(.50,.85,ci)*ss(.01,.20,rd.y);
    c=mix(c,mix(vec3(.9,.9,.95),SUNC*1.3,.5+.5*low)*(.6+.8*pow(mu,3.)),ci*.55);
  }
  return c;
}
float mist(vec3 p){
  // cloud sea: a soft slab whose top billows
  float top=1.50+.22*sin(p.x*.23+1.)*sin(p.z*.19);
  float n=fbm3(vec3(p.x*.55,p.y*1.2,p.z*.55)+vec3(uT*.05,0.,uT*.03),4);
  return sat((top-p.y)*1.9+(n-.5)*1.9)*ss(-.6,.4,p.y);
}
vec3 scene(vec2 p,float t){
  float el=mix(.46,.085,ss(0.,12.,t));
  SUND=normalize(vec3(-.52,el,.68));
  float low=1.-ss(.05,.40,SUND.y);
  SUNC=mix(vec3(1.,.86,.68),vec3(1.,.42,.16),low)*mix(6.,4.2,low);
  float z=4.+t*1.55; float x=1.6+.9*sin(t*.12);
  // smooth maximum of the ground ahead keeps the flight above the ridges without jolts
  float sm=0.; for(int i=0;i<9;i++){ sm+=exp(3.*camH(z-1.5+float(i)*.9,x)); }
  float gh=log(sm/9.)/3.;
  vec3 ro=vec3(x,gh+.95+.12*sin(t*.3),z);
  vec3 ta=ro+vec3(-.28+.10*sin(t*.2),-.20+.10*ss(6.,12.,t),1.);
  mat3 cm=camMat(ro,ta,.05*sin(t*.25+1.));
  vec3 rd=normalize(cm*vec3(p,1.25));
  // --- terrain
  float tt=.2; bool hit=false; float FAR=70.;
  for(int i=0;i<120;i++){
    vec3 q=ro+rd*tt;
    float h=q.y-terr(q.xz,7);
    if(h<.0018*tt){hit=true;break;}
    tt+=.40*h+.002*tt;
    if(tt>FAR||q.y>SC*1.3&&rd.y>0.) break;
  }
  vec3 sky=skyCol(rd);
  vec3 sunDisc=SUNC*(ss(.9997,.99985,dot(rd,SUND))*12.+pow(max(dot(rd,SUND),0.),700.)*1.2);
  vec3 col=sky+sunDisc;
  if(hit){
    vec3 pos=ro+rd*tt;
    float e=.0015*tt+.002;
    float h0=terr(pos.xz,12);
    vec3 n=normalize(vec3(h0-terr(pos.xz+vec2(e,0.),12),e,h0-terr(pos.xz+vec2(0.,e),12)));
    // soft shadow
    float sh=1.; float st=.08;
    for(int i=0;i<28;i++){
      vec3 q=pos+n*.02+SUND*st; float h=q.y-terr(q.xz,6);
      sh=min(sh,10.*h/st); if(sh<.01||q.y>SC*1.25) break; st+=max(h*.7,.05+.01*st);
    }
    sh=sat(sh);
    float nz=fbm2(pos.xz*3.,4), nz2=vnoise(pos.xz*17.);
    // materials
    float strata=.5+.5*sin(pos.y*26.+nz*9.);
    vec3 rock=mix(vec3(.085,.075,.07),vec3(.19,.155,.125),nz)*(.8+.3*strata);
    float slope=n.y;
    float green=ss(2.1,1.45,pos.y+nz*.5)*ss(.60,.80,slope);
    vec3 veg=mix(vec3(.018,.045,.012),vec3(.055,.075,.02),nz2);
    vec3 alb=mix(rock,veg,green);
    float snow=ss(2.05,2.5,pos.y+nz*.6)*ss(.50,.72,slope+nz2*.12);
    alb=mix(alb,vec3(.82,.84,.88),snow);
    float dif=max(dot(n,SUND),0.);
    vec3 amb=mix(vec3(.10,.17,.30),vec3(.05,.06,.14),low)*(.45+.55*n.y);
    vec3 bounce=SUNC*.035*max(dot(n,normalize(vec3(-SUND.x,0.,-SUND.z))),0.);
    vec3 lit=alb*(SUNC*dif*sh+amb*1.4+bounce);
    // snow sparkle / sheen facing the sun
    vec3 hv=normalize(SUND-rd);
    lit+=snow*SUNC*pow(max(dot(n,hv),0.),40.)*.18*sh;
    // aerial perspective
    float fa=1.-exp(-tt*.022);
    vec3 fc=mix(sky,skyCol(normalize(vec3(rd.x,.03,rd.z))),.7);
    col=mix(lit,fc,fa);
  }
  // --- cloud sea in the valleys (marched in front of the terrain hit)
  float tEnd=hit?tt:FAR;
  float jit=rnd(gl_FragCoord.xy);
  float T=1.; vec3 acc=vec3(0.);
  // only march where the ray is below the slab top
  float yTop=1.95;
  float ta0=0.,tb0=tEnd;
  if(ro.y>yTop){ if(rd.y>=0.) tb0=-1.; else ta0=(yTop-ro.y)/rd.y; }
  else if(rd.y>0.) tb0=min(tb0,(yTop-ro.y)/rd.y);
  if(tb0>ta0){
    tb0=min(tb0,ta0+38.);
    const int NS=22; float dt=(tb0-ta0)/float(NS);
    for(int i=0;i<NS;i++){
      float ts=ta0+(float(i)+jit)*dt; vec3 q=ro+rd*ts;
      float d=mist(q);
      if(d>.01){
        float d2=mist(q+SUND*.45);
        float li=exp(-d2*1.7);
        vec3 c=mix(vec3(.30,.36,.50)*mix(1.,.42,low),SUNC*.42,li)+SUNC*.12*pow(max(dot(rd,SUND),0.),4.)*li;
        float fa=1.-exp(-ts*.022);
        c=mix(c,sky,fa*.8);
        float a=1.-exp(-d*dt*2.6);
        acc+=T*a*c; T*=1.-a; if(T<.02) break;
      }
    }
  }
  col=col*T+acc;
  return col*.9;
}
