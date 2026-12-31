// A single point of light in the dark. mode 0: the beginning, mode 1: the end.
vec3 scene(vec2 p,float t){
  bool endMode=uMode>.5;
  float appear=endMode?1.:ss(.6,3.4,t);
  float breathe=1.+.10*sin(t*1.9)+.05*sin(t*4.7+1.);
  // before the bang the point inhales the dark, shrinks, and holds its breath
  float inhale=endMode?0.:ss(5.6,8.2,t);
  float hold=endMode?0.:ss(8.25,8.7,t);
  float I=appear*breathe*(1.+2.2*inhale*inhale)*(1.-.985*hold);
  if(endMode) I*=1.-.55*ss(1.5,7.5,t);
  float r=length(p);
  vec3 col=vec3(0.);
  // core + halo
  float core=.00011/(r*r+.000013);
  float halo=.012/(r+.03)*exp(-r*3.2);
  vec3 tint=mix(vec3(1.,.93,.82),vec3(.8,.9,1.),ss(0.,.25,r));
  col+=I*(core*vec3(1.,.97,.92)*1.6+halo*tint*.55);
  // six faint diffraction spikes
  float a=atan(p.y,p.x);
  float sp=pow(abs(cos(a*3.+.4)),90.)*exp(-r*9.)*.5/(r*60.+1.);
  col+=I*sp*vec3(.9,.95,1.)*2.;
  // dust drifting toward the light
  vec3 dust=vec3(0.);
  for(int L=0;L<3;L++){
    float fl=float(L);
    float sc=22.+fl*17.;
    float pull=(endMode?-.012:.02+.35*inhale*inhale)*(t+fl*3.7);
    float rr=log(r+1e-4)+pull;            // log-polar: uniform inward flow
    vec2 q=vec2(a/TAU*sc*2.,rr*sc*.33)+fl*13.1;
    vec2 id=floor(q);vec2 f=fract(q)-.5;
    vec2 h=hash22(id);
    float d=length((f-(h-.5)*.6)*vec2(1.,2.2+6.*inhale));
    float tw=.5+.5*sin(t*(1.+h.x*2.)+h.y*40.);
    float m=step(.72,hash12(id+3.3));
    dust+=m*tw*smoothstep(.09,.0,d)*vec3(.75,.85,1.)*(.25+.75*h.y);
  }
  float dustFade=ss(.02,.35,r)*exp(-r*.9);
  col+=dust*dustFade*(endMode?.35:(.10+.5*appear))*(1.-hold);
  // deep background: barely-there gradient so the black is not dead
  col+=vec3(.010,.013,.022)*exp(-r*1.6)*appear;
  return col;
}
