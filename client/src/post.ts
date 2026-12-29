import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";

const VERTEX = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}";
const DEPTH = /* glsl */ `varying vec2 vUv;uniform sampler2D tDepth;uniform mat4 uUnproject,uProject;
vec3 placeAt(vec2 uv){vec4 p=uUnproject*vec4(vec3(uv,texture2D(tDepth,uv).r)*2.-1.,1.);return p.xyz/p.w;}
float noise(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;

/** How much sky each point can see, from the depth of what is around it. Worked out at half size. */
const SHADE = /* glsl */ `${DEPTH}uniform vec2 uTexel;
void main(){
  if(texture2D(tDepth,vUv).r>=1.){gl_FragColor=vec4(1.);return;}
  vec3 p=placeAt(vUv);float far=-p.z;if(far>60.){gl_FragColor=vec4(1.);return;}
  // The flatter side of each pixel gives the truer slope next to an edge.
  vec3 l=p-placeAt(vUv-vec2(uTexel.x,0)),r=placeAt(vUv+vec2(uTexel.x,0))-p,d=p-placeAt(vUv-vec2(0,uTexel.y)),u=placeAt(vUv+vec2(0,uTexel.y))-p;
  vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u));
  float reach=min(.85*uProject[1][1]*.5/far,.16),turn=noise(gl_FragCoord.xy)*6.2832,sum=0.,aspect=uTexel.x/uTexel.y;
  for(int i=0;i<TAPS;i++){
    float k=(float(i)+.5)/float(TAPS),a=turn+float(i)*2.39996;vec3 v=placeAt(vUv+vec2(cos(a)*aspect,sin(a))*reach*k)-p;
    float away=dot(v,v);sum+=max(0.,dot(v,n)-.012-far*.0012)/(away+.02)*smoothstep(1.1,.2,away);
  }
  gl_FragColor=vec4(mix(clamp(1.-sum*.62/float(TAPS)*2.,0.,1.),1.,smoothstep(38.,60.,far)));
}`;

/** Puts the shading on the picture and lets standing water mirror what the camera sees. Water is marked in the picture's alpha. */
const APPLY = /* glsl */ `${DEPTH}uniform sampler2D tDiffuse,tShade;uniform vec2 uTexel;uniform vec3 uUp;uniform float uTime;uniform mat4 uWorld;
void main(){
  vec4 c=texture2D(tDiffuse,vUv);float depth=texture2D(tDepth,vUv).r;
  if(depth>=1.){gl_FragColor=vec4(c.rgb,1.);return;}
  vec3 p=placeAt(vUv);float sum=0.,weight=0.;
  for(int x=-1;x<=2;x++)for(int y=-1;y<=2;y++){vec2 at=vUv+(vec2(x,y)-.5)*uTexel;float w=1./(.02+abs(placeAt(at).z-p.z)/(1.-p.z*.03));sum+=texture2D(tShade,at).r*w;weight+=w;}
  float shade=sum/weight,light=dot(c.rgb,vec3(.2126,.7152,.0722));
  // Direct sun reaches into corners, so what is bright is darkened less, and warm light bounces in them.
  c.rgb*=mix(vec3(1.),pow(vec3(shade),vec3(1.35,1.5,1.6)),mix(1.,.55,smoothstep(.5,2.,light)));
  float wet=clamp(1.-c.a,0.,1.);
  if(wet>.04){
    vec3 at=(uWorld*vec4(p,1.)).xyz,look=normalize(p);
    vec3 up=normalize(uUp+(viewMatrix*vec4(sin(at.x*9.+uTime*1.1)*cos(at.z*7.-uTime*.8),0.,cos(at.x*6.-uTime*.9)*sin(at.z*11.+uTime),0.)).xyz*.012);
    vec3 dir=reflect(look,up);float t=.12,grow=1.22,start=noise(gl_FragCoord.xy);vec3 found=vec3(0.);float hit=0.;
    t*=1.+start*.22;
    for(int i=0;i<30;i++){
      vec3 q=p+dir*t;vec4 s=uProject*vec4(q,1.);vec2 uv=s.xy/s.w*.5+.5;
      if(s.w<=0.||uv.x<0.||uv.x>1.||uv.y<0.||uv.y>1.)break;
      float gap=placeAt(uv).z-q.z;
      if(gap>0.&&gap<.25+t*.24&&texture2D(tDepth,uv).r<1.){found=texture2D(tDiffuse,uv).rgb;vec2 e=smoothstep(vec2(0.),vec2(.09),uv)*smoothstep(vec2(0.),vec2(.09),1.-uv);hit=e.x*e.y;break;}
      t*=grow;
    }
    float mirror=.12+.88*pow(1.-clamp(dot(-look,up),0.,1.),2.6);
    c.rgb=mix(c.rgb,mix(c.rgb*.22,min(found,vec3(1.6)),mirror),hit*wet);
  }
  gl_FragColor=vec4(c.rgb,1.);
}`;

/** Contact shading and reflections in puddles, both from the depth of the finished picture. */
export class GroundingPass extends Pass {
  private readonly shade = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RedFormat, depthBuffer: false });
  private readonly shared = { tDepth: { value: null as THREE.Texture | null }, uUnproject: { value: new THREE.Matrix4() }, uProject: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2() } };
  private readonly look = new THREE.ShaderMaterial({ uniforms: this.shared, vertexShader: VERTEX, fragmentShader: SHADE, defines: { TAPS: 11 }, depthTest: false, depthWrite: false });
  private readonly apply = new THREE.ShaderMaterial({
    uniforms: { ...this.shared, tDiffuse: { value: null }, tShade: { value: this.shade.texture }, uUp: { value: new THREE.Vector3() }, uTime: { value: 0 }, uWorld: { value: new THREE.Matrix4() } },
    vertexShader: VERTEX, fragmentShader: APPLY.replaceAll("viewMatrix", "uView").replace("uniform float uTime;", "uniform float uTime;uniform mat4 uView;"), depthTest: false, depthWrite: false,
  });
  private readonly quad = new FullScreenQuad();

  constructor(private readonly camera: THREE.Camera) {
    super();
    this.apply.uniforms.uView = { value: camera.matrixWorldInverse };
  }

  setSize(w: number, h: number) {
    const x = Math.max(1, Math.round(w / 2)), y = Math.max(1, Math.round(h / 2));
    this.shade.setSize(x, y);
    this.shared.uTexel.value.set(1 / x, 1 / y);
  }

  render(gl: THREE.WebGLRenderer, out: THREE.WebGLRenderTarget, picture: THREE.WebGLRenderTarget, dt: number) {
    const { shared, apply, quad, camera } = this;
    shared.tDepth.value = picture.depthTexture;
    shared.uProject.value.copy(camera.projectionMatrix);
    shared.uUnproject.value.copy(camera.projectionMatrixInverse);
    apply.uniforms.uWorld.value.copy(camera.matrixWorld);
    apply.uniforms.uUp.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse);
    apply.uniforms.uTime.value += dt;
    apply.uniforms.tDiffuse.value = picture.texture;
    gl.setRenderTarget(this.shade);
    quad.material = this.look;
    quad.render(gl);
    gl.setRenderTarget(this.renderToScreen ? null : out);
    quad.material = apply;
    quad.render(gl);
  }

  dispose() { this.shade.dispose(); this.look.dispose(); this.apply.dispose(); this.quad.dispose(); }
}
