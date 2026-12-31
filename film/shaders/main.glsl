
void main(){
  vec2 p=(gl_FragCoord.xy+uJit-.5*uRes)/uRes.y;
  vec3 c=scene(p,uT);
  if(!(c.x==c.x&&c.y==c.y&&c.z==c.z)) c=vec3(0.);
  c=clamp(c,0.,40.);
  fragColor=vec4(c*uW,1.);
}
