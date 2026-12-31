// A world seen from orbit, with single-scattering atmosphere.
// mode 0: first sunrise and descent.  mode 1: pull-back from the lit night side.
const float RP=1.,RA=1.035;
const vec3 SUN=vec3(0.,0.,1.);
const vec3 BR=vec3(4.0,9.6,23.5);
const float BM=3.0,HR=.0070,HM=.0024;
const float SUNI=22.;

vec2 sph(vec3 ro,vec3 rd,float r){
  float b=dot(ro,rd),c=dot(ro,ro)-r*r,h=b*b-c;
  if(h<0.) return vec2(1e9,-1e9);
  h=sqrt(h);return vec2(-b-h,-b+h);
}
vec2 lightDepth(vec3 p){
  float t1=sph(p,SUN,RA).y; float dt=t1/6.; vec2 od=vec2(0.);
  for(int i=0;i<6;i++){
    vec3 q=p+SUN*(float(i)+.5)*dt; float h=max(length(q)-RP,0.);
    od+=vec2(exp(-h/HR),exp(-h/HM))*dt;
  }
  return od;
}
float shadowed(vec3 p){
  float s=dot(p,SUN); if(s>0.) return 1.;
  float d=length(p-SUN*s);
  return ss(RP*.994,RP*1.004,d);
}
vec3 atmosphere(vec3 ro,vec3 rd,float tmax,out vec3 trans){
  trans=vec3(1.);
  vec2 ta=sph(ro,rd,RA); if(ta.y<0.||ta.x>1e8) return vec3(0.);
  float t0=max(ta.x,0.),t1=min(ta.y,tmax); if(t1<=t0) return vec3(0.);
  const int N=18; float dt=(t1-t0)/float(N);
  vec3 sR=vec3(0.),sM=vec3(0.); float oR=0.,oM=0.;
  float j=rnd(gl_FragCoord.xy);
  for(int i=0;i<N;i++){
    vec3 p=ro+rd*(t0+(float(i)+j)*dt); float h=max(length(p)-RP,0.);
    float dR=exp(-h/HR)*dt,dM=exp(-h/HM)*dt; oR+=dR;oM+=dM;
    float sh=shadowed(p);
    if(sh>.001){
      vec2 ol=lightDepth(p);
      vec3 att=exp(-(BR*(oR+ol.x)+BM*1.1*(oM+ol.y)))*sh;
      sR+=att*dR; sM+=att*dM;
    }
  }
  float mu=dot(rd,SUN);
  float pR=3./(16.*PI)*(1.+mu*mu);
  float g=.78; float pM=3./(8.*PI)*((1.-g*g)*(1.+mu*mu))/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  trans=exp(-(BR*oR+BM*1.1*oM));
  return SUNI*(sR*BR*pR+sM*BM*pM);
}
// surface description at unit position n
void surface(vec3 n,float detail,out vec3 alb,out float land,out float cloud,out float spec,out float h){
  vec3 q=n*2.1+vec3(1.7,4.2,.9);
  q+=.35*vec3(vnoise(n*3.+5.),vnoise(n*3.+9.),vnoise(n*3.+17.));
  h=fbm3(q,8);
  float shore=.52;
  land=ss(shore-.004,shore+.012,h);
  float lat=abs(n.y);
  float dry=fbm3(n*5.+20.,4);
  float tex=fbm3(n*46.+7.,4);
  vec3 veg=mix(vec3(.012,.05,.012),vec3(.05,.085,.02),dry)*(.55+.9*tex);
  vec3 sand=vec3(.19,.135,.06)*(.7+.6*tex);
  vec3 rock=vec3(.16,.13,.11);
  vec3 lc=mix(veg,sand,ss(.60,.74,dry+.22*(1.-lat*2.)));
  lc=mix(lc,rock,ss(.62,.72,h));
  lc=mix(lc,vec3(.75),ss(.70,.76,h+lat*.12));
  vec3 sea=mix(vec3(.004,.022,.06),vec3(.01,.07,.11),ss(shore-.10,shore,h));
  alb=mix(sea,lc,land);
  float ice=ss(.80,.88,lat+.08*(h-.5));
  alb=mix(alb,vec3(.8,.84,.88),ice); land=max(land,ice);
  spec=(1.-land);
  // clouds: swirled, with a second finer layer
  vec3 c=n*3.2+vec3(0.,uG*.004,0.);
  c+=.6*vec3(vnoise(n*2.5+31.),vnoise(n*2.5+41.),vnoise(n*2.5+51.));
  float cl=fbm3(c,5);
  vec3 c3=n*11.+c*1.7; c3+=1.2*vec3(cl,-cl,cl*.5);
  float fine=fbm3(c3,5);
  cloud=ss(.50,.68,cl*.62+fine*.50-.06)*.96;
}
vec3 scene(vec2 p,float t){
  bool back=uMode>.5;
  vec3 ro,ta; float fl=1.25,roll=0.,expo=1.;
  if(!back){
    float d=mix(2.6,1.16,ss(3.6,10.6,t));
    float th=.292+.028*t+.062*sq(max(t-4.4,0.));
    ro=d*normalize(vec3(sin(th),.10+.02*t,-cos(th)));
    float ph=acos(1./d)*mix(1.,.10,ss(4.2,9.2,t))+.06;
    vec3 tg=normalize(vec3(sin(th+ph),.02,-cos(th+ph)));
    ta=tg*mix(1.0,1.0,0.);
    roll=-.30+.035*t;
    fl=mix(1.5,1.05,ss(3.,10.,t));
    expo=1.+2.5*sq(ss(9.4,10.5,t));
  } else {
    float d=1.05+.55*(exp(t*.60)-1.);
    float th=mix(.34,.09,ss(0.,8.,t));
    ro=d*normalize(vec3(sin(th),.05,-cos(th)));
    vec3 toSun=ro+SUN*d*2.;
    ta=mix(vec3(0.),toSun,ss(2.5,8.,t)*.9);
    roll=.5-.055*t;
    fl=1.2;
  }
  mat3 cm=camMat(ro,ta,roll);
  vec3 rd=normalize(cm*vec3(p,fl));
  vec3 col=stars(rd)*.8;
  float mu=dot(rd,SUN);
  vec2 tp=sph(ro,rd,RP);
  bool hit=tp.x>0.&&tp.x<1e8;
  vec3 trans; vec3 insc=atmosphere(ro,rd,hit?tp.x:1e9,trans);
  if(hit){
    vec3 pos=ro+rd*tp.x; vec3 n=normalize(pos);
    vec3 alb;float land,cloud,spec,hh; surface(n,1.,alb,land,cloud,spec,hh);
    float nl=dot(n,SUN);
    vec2 ol=lightDepth(n*1.0005);
    vec3 sunT=exp(-(BR*ol.x+BM*1.1*ol.y))*ss(-.02,.05,nl);
    float dif=max(nl,0.);
    // cloud shadow: sample the deck a little toward the sun
    vec3 a2;float l2,c2,s2,h2; surface(normalize(n+SUN*.012),0.,a2,l2,c2,s2,h2);
    float csh=1.-.6*c2*(1.-cloud);
    float relief=1.+land*clamp((hh-h2)*26.,-.6,.9);
    vec3 surf=alb*dif*csh*relief;
    vec3 hv=normalize(SUN-rd);
    surf+=spec*(1.-cloud)*pow(max(dot(n,hv),0.),90.)*1.3*csh;
    vec3 cc=vec3(.92)*(dif*.9+.06)*(1.-.35*ss(.2,.9,cloud)*(1.-sat(c2-cloud+.5)));
    surf=mix(surf,cc,cloud);
    vec3 lit=surf*sunT*SUNI*.17;
    // night side
    if(back){
      float pop=fbm3(n*9.+3.,4);
      float net=fbm3(n*70.,3);
      float pts=pow(vnoise(n*420.),3.);
      float glow=land*ss(.50,.80,pop)*(ss(.52,.70,net)*.16+pts*pts*3.2);
      float night=ss(.06,-.12,nl);
      lit+=vec3(1.,.62,.28)*glow*night*(1.-cloud*.85)*1.7*exp(-t*.0);
    }
    lit+=alb*vec3(.004,.006,.012);     // a breath of starlight so the night side is not a hole
    col=lit*trans+insc;
  } else {
    // the sun itself, reddened by whatever air lies in front of it
    float disc=ss(.99990,.99997,mu);
    vec3 sun=vec3(1.,.96,.9)*(disc*400.+pow(max(mu,0.),3000.)*14.+pow(max(mu,0.),200.)*.9+pow(max(mu,0.),18.)*.08);
    col=col*trans+sun*trans+insc;
  }
  return col*expo;
}
