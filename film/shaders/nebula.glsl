// The bang, and a flight through the newborn nebula.
// The gas is built from depth-sorted sheets of domain-warped noise that
// scale past the camera, lit from the young cluster at the vanishing point.
vec3 palette(float x){
  vec3 a=vec3(.05,.12,.50),b=vec3(.04,.50,.60),c=vec3(.80,.12,.40),d=vec3(1.,.50,.14);
  x=sat(x);
  return x<.33?mix(a,b,x/.33):x<.66?mix(b,c,(x-.33)/.33):mix(c,d,(x-.66)/.34);
}
// returns density (x), hue driver (y)
vec2 sheet(vec2 q,float seed,int oct){
  vec2 o=vec2(seed*17.3,seed*9.1);
  vec2 w=vec2(fbm2(q*.9+o,3),fbm2(q*.9+o+vec2(5.2,1.3),3));
  float n=fbm2(q+2.4*(w-.45)+o*1.7,oct);
  float big=vnoise(q*.33+o*.5+3.);
  float thin=ss(7.,13.,uT)*.20;
  float d=ss(.60+thin,.93+thin,n*.86+big*.46-.06);
  return vec2(d,w.x*.9+big*.5);
}
vec3 scene(vec2 p,float t){
  float roll=.22*sin(t*.21)+.55*exp(-t*.45);
  p=rot(roll)*p;
  vec2 c0=vec2(.06*sin(t*.31),.04*sin(t*.23+1.));   // vanishing point = cluster
  vec2 pc=p-c0;
  float r=length(pc),ang=atan(pc.y,pc.x);
  float fl=mix(.6,1.05,ss(0.,5.,t));
  vec3 rd=normalize(vec3(p,fl));
  vec3 col=stars(rd)*.9;
  // cluster core
  float core=.00035/(r*r+.00004)+.02/(r+.04)*exp(-r*4.);
  col+=vec3(1.,.92,.82)*core*1.6;
  // --- sheets, far to near
  float z=6.2*(1.-exp(-t*.55))+.16*t;      // camera travel in sheet units
  const float NL=7.;
  for(float i=NL-1.;i>=0.;i--){
    float ph=i-z; float cyc=floor(ph/NL); float depth=ph-cyc*NL;   // 0..NL, 0 = at the lens
    float seed=i+cyc*NL*1.37;
    float dsc=.22+depth*.62;
    vec2 q=rot(seed*2.4)*(pc*dsc*2.1)+vec2(seed*3.7,seed*1.9);
    float fade=ss(0.,.55,depth)*ss(NL,NL-1.6,depth);
    if(fade<.002) continue;
    int oct=depth<1.5?5:7;
    vec2 s=sheet(q,seed,oct);
    // relief: compare with the density a little closer to the light
    vec2 toL=-normalize(pc+1e-4);
    vec2 q2=rot(seed*2.4)*((pc+toL*.035/dsc)*dsc*2.1)+vec2(seed*3.7,seed*1.9);
    float d2=sheet(q2,seed,4).x;
    float rim=sat((s.x-d2)*5.);          // faces turned toward the cluster
    float shade=sat(1.-(d2-s.x)*3.);
    float hole=ss(.05,.5+.25*sin(seed*5.),r*(1.+.25*depth));
    float den=s.x*hole*fade;
    float hue=fract(seed*.37)*.75-.22+s.y*.62+.12*den;
    vec3 em=palette(hue); em=pow(em,vec3(1.3))*1.6;
    float atten=1./(1.+r*r*5.);
    vec3 lit=vec3(1.,.78,.55)*(rim*2.4+.06)*atten*.75;
    vec3 c=em*(.05+.34*s.x*s.x)*shade+lit*mix(vec3(1.),em,.6)+vec3(.015,.04,.10)*s.x;
    c+=vec3(.2,.9,.85)*ss(.0,.25,s.x)*ss(.55,.25,s.x)*.10;      // thin ionised fringe
    c*=mix(1.,.10,ss(.80,1.,s.x)*.9);                           // dense cores: dark dust
    c*=mix(.5,1.,ss(0.,2.5,depth));                              // nearest sheets are in shadow
    float a=den*.92;
    col=col*(1.-a)+c*a;
  }
  // ---- the bang itself
  float rr0=length(p),a0=atan(p.y,p.x);
  float flash=exp(-t*2.1);
  col+=vec3(1.25,1.08,.92)*flash*flash*9.*(1./(1.+rr0*rr0*(1.+t*14.)));
  vec3 sparks=vec3(0.);
  for(int L=0;L<3;L++){
    float f=float(L); float sc=46.+f*23.;
    float rr=log(rr0+1e-3)-(2.6-f*.5)*(1.-exp(-t*.8));
    vec2 q=vec2(a0/TAU*sc,rr*3.2)+f*9.7;
    vec2 id=floor(q);vec2 fr=fract(q)-.5;vec2 h=hash22(id);
    float m=step(.55,hash12(id+1.7));
    float d=length((fr-vec2((h.x-.5)*.6,0.))*vec2(1.,.16));
    sparks+=m*smoothstep(.07,0.,d)*mix(vec3(1.,.75,.5),vec3(.7,.85,1.),h.y)*(.4+h.y);
  }
  col+=sparks*3.5*exp(-t*.75)*ss(0.02,.25,rr0);
  float R=.25+t*.62; float ring=exp(-sq((rr0-R)*(7.-t)))*exp(-t*1.1);
  col+=vec3(.7,.85,1.)*ring*1.6;
  return col;
}
