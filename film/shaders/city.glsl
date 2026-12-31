// "We became light ourselves": a night flight down an endless avenue, then up and out.
const float M=.21;            // half street width
float PIX;
float bh(vec2 c){
  float r=hash12(c+.5);
  float dt=vnoise(c*.085+3.7);
  float h=.30+4.6*pow(r,2.4)*(.25+1.6*dt*dt);
  if(hash12(c+7.7)<.06) h=.015;          // plazas
  return h;
}
// 0 = sky, 1 = wall/roof, 2 = ground
int trace(vec3 ro,vec3 rd,int maxc,out float t,out vec3 n,out vec2 cell,out float H){
  vec3 d=rd; d.x=abs(d.x)<1e-5?1e-5:d.x; d.z=abs(d.z)<1e-5?1e-5:d.z; d.y=abs(d.y)<1e-5?1e-5:d.y;
  vec2 c=floor(ro.xz); vec2 s=sign(d.xz);
  vec2 td=abs(1./d.xz); vec2 tm=((c+max(s,0.))-ro.xz)/d.xz;
  vec3 inv=1./d;
  for(int i=0;i<maxc;i++){
    H=bh(c);
    float tex=min(tm.x,tm.y);
    // main volume
    vec3 bmin=vec3(c.x+M,0.,c.y+M),bmax=vec3(c.x+1.-M,H,c.y+1.-M);
    vec3 t0=(bmin-ro)*inv,t1=(bmax-ro)*inv; vec3 tn=min(t0,t1),tf=max(t0,t1);
    float tN=max(max(tn.x,tn.y),tn.z),tF=min(min(tf.x,tf.y),tf.z);
    float best=1e9; vec3 bn=vec3(0.);
    if(tN<tF&&tN>0.){best=tN; bn=(tn.x>tn.y&&tn.x>tn.z)?vec3(-s.x,0.,0.):(tn.y>tn.z?vec3(0.,-sign(d.y),0.):vec3(0.,0.,-s.y));}
    // set-back crown on taller towers
    if(H>1.6){
      float k=.09+.10*hash12(c+3.3); float H2=H*(1.18+.25*hash12(c+5.1));
      bmin=vec3(c.x+M+k,H,c.y+M+k);bmax=vec3(c.x+1.-M-k,H2,c.y+1.-M-k);
      t0=(bmin-ro)*inv;t1=(bmax-ro)*inv;tn=min(t0,t1);tf=max(t0,t1);
      tN=max(max(tn.x,tn.y),tn.z);tF=min(min(tf.x,tf.y),tf.z);
      if(tN<tF&&tN>0.&&tN<best){best=tN; bn=(tn.x>tn.y&&tn.x>tn.z)?vec3(-s.x,0.,0.):(tn.y>tn.z?vec3(0.,-sign(d.y),0.):vec3(0.,0.,-s.y));}
    }
    if(best<1e8){t=best;n=bn;cell=c;return 1;}
    if(d.y<0.){float tg=-ro.y*inv.y; if(tg<=tex){t=tg;n=vec3(0.,1.,0.);cell=c;return 2;}}
    if(tm.x<tm.y){c.x+=s.x;tm.x+=td.x;}else{c.y+=s.y;tm.y+=td.y;}
  }
  t=1e9;return 0;
}
vec3 skyC(vec3 rd){
  float y=max(rd.y,0.);
  vec3 c=mix(vec3(.085,.055,.095),vec3(.003,.005,.014),pow(y,.38));
  c+=stars(rd)*.25*ss(.1,.5,y);
  return c;
}
vec3 facade(vec3 pos,vec3 n,vec2 cell,float dist,vec3 rd){
  if(n.y>.5){
    // roof: dark, with a few service lights
    vec2 f=fract(pos.xz*9.); float l=step(.985,hash12(floor(pos.xz*9.)+cell));
    return vec3(.006,.007,.010)+l*vec3(1.,.5,.3)*ss(.5,.0,length(f-.5))*1.5;
  }
  bool xf=abs(n.x)>.5;
  float u=xf?pos.z:pos.x,v=pos.y;
  float hb=hash12(cell+.31),hb2=hash12(cell+9.1),hb3=hash12(cell+4.4);
  float ww=mix(.020,.040,hb),fh=mix(.032,.048,hb2);
  vec2 g=vec2(u/ww,v/fh);vec2 id=floor(g),f=fract(g);
  float side=xf?17.:0.;
  float wid=hash12(id+cell*13.7+side);
  float litFrac=mix(.10,.50,hash12(cell+2.2));
  float on=step(1.-litFrac,wid);
  float band=step(.94,hash12(vec2(id.y,cell.x*7.+cell.y*3.)));
  on=max(on,band);
  float m=ss(.07,.17,f.x)*ss(.93,.83,f.x)*ss(.14,.26,f.y)*ss(.90,.78,f.y);
  float fw=dist*PIX/ww;
  float lod=sat(fw*.8-.25);
  m=mix(m,.5,lod); on=mix(on,max(litFrac,band),sat(fw*.5-.6));
  float hc=hash12(id.yx+cell+1.3);
  vec3 wc=mix(vec3(1.,.58,.24),vec3(1.,.80,.52),sat(hc*2.2));
  wc=mix(wc,vec3(.68,.85,1.),step(.74+.2*hb3,hc));
  wc=mix(wc,hb>.5?vec3(.35,.9,.85):vec3(1.,.35,.6),step(.975,hc));
  wc=mix(wc,mix(vec3(1.,.82,.55),vec3(.6,.85,1.),step(.5,hb3)),.4*step(.6,hb));
  float inten=.10+3.6*pow(hash12(id+cell+5.+side),3.2);
  inten*=mix(.55,1.25,f.y);
  // subtle interior variation inside a lit pane
  inten*=.7+.6*vnoise(vec2(u,v)*320.);
  vec3 em=wc*on*m*inten;
  // street-level shop fronts
  float shop=ss(.065,.045,v)*ss(.004,.012,v);
  vec3 sc=mix(vec3(1.,.55,.2),vec3(.3,.8,1.),step(.6,hash12(floor(vec2(u*11.,0.))+cell)));
  em+=shop*sc*(1.0+1.5*hash12(floor(vec2(u*11.,1.))+cell))*step(.25,hash12(floor(vec2(u*11.,2.))+cell))*ss(.04,.12,fract(u*11.))*ss(.96,.88,fract(u*11.));
  // neon blade signs on some corners
  if(hb3>.80){
    float uu=fract(u)-M; float sg=ss(.012,.02,uu)*ss(.045,.037,uu)*ss(.12,.16,v)*ss(.95,.85,v/max(bh(cell)*.55,.3));
    vec3 nc=hb>.5?vec3(1.,.12,.45):vec3(.1,.85,1.);
    em+=nc*sg*(3.2+.6*sin(uG*9.+hb*40.));
  }
  float fr=pow(1.-max(dot(n,-rd),0.),4.);
  vec3 glass=vec3(.010,.013,.022)*(1.+1.5*m*(1.-on));
  vec3 base=glass+vec3(.045,.030,.028)*exp(-pos.y*1.4)+fr*(skyC(reflect(rd,n))*.7+vec3(.05,.035,.04));
  return base+em;
}
vec3 ground(vec3 pos,vec3 rd,float dist,float t){
  vec2 f=fract(pos.xz); vec2 dd=min(f,1.-f);         // distance to street centre lines
  vec3 col=vec3(.010,.011,.014);
  vec3 em=vec3(0.);
  // traffic: two lanes per street, each direction
  for(int a=0;a<2;a++){
    float dc=a==0?dd.x:dd.y; if(dc>M) continue;
    float lat=a==0?f.x:f.y; float along=a==0?pos.z:pos.x; float sid=a==0?floor(pos.x+.5):floor(pos.z+.5)+50.;
    float sx=lat>.5?lat-1.:lat;                       // signed offset from centre line
    for(int l=0;l<2;l++){
      float off=l==0?.07:-.07; float dir=l==0?1.:-1.;
      float q=along*1.15-dir*t*(1.5+.4*hash11(sid+float(l)))+hash11(sid*3.+float(l))*20.;
      float cid=floor(q); float fr=fract(q);
      float has=step(.42,hash12(vec2(cid,sid+float(l)*7.)));
      float lg=exp(-sq((sx-off)/.016))*exp(-sq((fr-.5)/.07));
      vec3 lc=(dir>0.)==(rd[a==0?2:0]>0.)?vec3(1.,.10,.05)*2.2:vec3(1.,.93,.80)*3.2;
      em+=has*lg*lc;
    }
    // dashed centre line
    col+=vec3(.05)*ss(.006,.003,abs(sx))*step(.5,fract(along*4.));
  }
  // lamp pools along the kerbs
  vec2 lp=vec2(dd.x<dd.y?(f.x<.5?M-.02:1.-M+.02):(floor(f.x*2.)+.5)/2.,dd.x<dd.y?(floor(f.y*2.)+.5)/2.:(f.y<.5?M-.02:1.-M+.02));
  float ld=length(f-lp);
  em+=vec3(1.,.62,.30)*exp(-ld*ld/.0035)*.55;
  return col+em;
}
vec3 scene(vec2 p,float t){
  PIX=1./(uRes.y*1.1);
  // camera
  float up=ss(8.5,16.,t);
  vec3 ro=vec3(.05*sin(t*.5),.26+.085*t+10.5*up*up,t*2.15+.5);
  vec3 ta=ro+vec3(.06*sin(t*.31+1.),mix(.16,-1.9,ss(9.5,16.,t)),1.);
  mat3 cm=camMat(ro,ta,.07*sin(t*.33)+.9*sq(ss(11.,16.,t)));
  vec3 rd=normalize(cm*vec3(p,1.1));
  float tt;vec3 n;vec2 cell;float H;
  int k=trace(ro,rd,72,tt,n,cell,H);
  vec3 col;
  vec3 sk=skyC(rd);
  if(k==0){col=sk;}
  else{
    vec3 pos=ro+rd*tt;
    if(k==1) col=facade(pos,n,cell,tt,rd);
    else{
      col=ground(pos,rd,tt,t);
      // wet asphalt: one mirror bounce with rippled normal
      vec2 rp=vec2(vnoise(pos.xz*60.),vnoise(pos.xz*60.+7.))-.5;
      vec3 gn=normalize(vec3(rp.x*.10,1.,rp.y*.10));
      vec3 R=reflect(rd,gn); R.y=abs(R.y);
      float t2;vec3 n2;vec2 c2;float H2;
      int k2=trace(pos+vec3(0.,.002,0.),R,22,t2,n2,c2,H2);
      vec3 rc=k2==1?facade(pos+R*t2,n2,c2,tt+t2,R):skyC(R);
      float fr=.06+.7*pow(1.-max(dot(gn,-rd),0.),3.);
      col+=rc*fr*exp(-t2*.12);
    }
    // haze glowing with the city's own light
    float fa=1.-exp(-tt*.038);
    vec3 fc=mix(vec3(.11,.07,.10),vec3(.05,.05,.10),sat(rd.y*2.+.3));
    col=mix(col,fc,fa);
  }
  // beacons on the tallest towers (analytic glow)
  // sampled on a coarse lattice ahead of the camera
  vec2 bc=floor(ro.xz);
  for(int j=-2;j<=2;j++)for(int i=0;i<5;i++){
    vec2 c=bc+vec2(float(j),float(i)+1.);
    float h=bh(c); if(h<3.0) continue;
    float h2=h*(1.18+.25*hash12(c+5.1));
    vec3 bp=vec3(c.x+.5,h2+.04,c.y+.5);
    vec3 v=bp-ro; float along=dot(v,rd); if(along<0.||along>tt) continue;
    float d2=dot(v,v)-along*along;
    float blink=ss(.6,1.,sin(uG*3.2+hash12(c)*30.));
    col+=vec3(1.,.08,.04)*blink*.00035/(d2+.00004);
  }
  col*=1.+2.5*exp(-t*3.);          // hit on the cut
  return col*1.25;
}
