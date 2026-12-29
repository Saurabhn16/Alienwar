import * as THREE from "three";

const SHAPE = new THREE.PlaneGeometry(1, 1, 1, 6).translate(0, 0.5, 0);
const VERTEX = /* glsl */ `
uniform vec2 uSize;uniform vec3 uTrail;varying vec2 vUv;
void main(){
 vUv=uv;vec4 at=modelMatrix*vec4(0.,0.,0.,1.);
 // Turns to face the camera but always burns upwards, and streams behind when he moves.
 vec3 side=normalize(cross(vec3(0.,1.,0.),cameraPosition-at.xyz));
 at.xyz+=side*position.x*uSize.x+vec3(0.,1.,0.)*position.y*uSize.y*(1.-.35*min(1.,length(uTrail)))+uTrail*position.y*position.y*uSize.y;
 gl_Position=projectionMatrix*viewMatrix*at;
}`;
const FRAGMENT = /* glsl */ `
uniform float uTime,uSeed,uPower,uCold;varying vec2 vUv;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){
 float x=vUv.x*2.-1.,y=vUv.y,t=uTime*1.9;
 vec2 q=vec2(x*1.5+uSeed*7.,y*2.1-t);
 float a=n(q*1.4)*.6+n(q*3.1+vec2(0.,-t*.6))*.4;
 x+=(a-.5)*1.1*y+(n(vec2(uSeed*3.,uTime*1.3))-.5)*.5*y*y;
 // A round foot that narrows to licking tips
 float wide=.78*sqrt(clamp(y*5.,0.,1.))*(1.-y*.82),edge=1.-abs(x)/max(wide,.02);
 float body=clamp(edge*1.5+(a-.55)*1.5*(.35+y),0.,1.)*smoothstep(1.,.62,y+(1.-a)*.35)*smoothstep(0.,.1,y);
 vec3 c=mix(vec3(.75,.07,.005),vec3(1.25,.36,.03),smoothstep(.15,.65,body));c=mix(c,vec3(1.7,.85,.16),smoothstep(.7,1.,body)*(1.-y));
 c=mix(c,vec3(c.b*.7+c.g*.22,c.g*.55+c.b*.6,c.r*.95+c.b*.3),uCold);
 gl_FragColor=vec4(c*body*uPower,1.);
}`;

/** A tongue of fire that sits on a bone. Additive, so it needs no sorting. */
export class Flame {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(private readonly width: number, private readonly height: number, cold = false) {
    this.mesh = new THREE.Mesh(SHAPE, new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uSize: { value: new THREE.Vector2(width, height) }, uTrail: { value: new THREE.Vector3() }, uTime: { value: 0 }, uSeed: { value: Math.random() }, uPower: { value: 1 }, uCold: { value: cold ? 1 : 0 } },
    }));
    this.mesh.frustumCulled = false; // its corners are placed by the shader
  }

  /** `power` 1 is an ordinary flame; more makes it taller and brighter. */
  update(time: number, trail: THREE.Vector3, power: number) {
    const u = this.mesh.material.uniforms, size = Math.sqrt(Math.max(0, power));
    this.mesh.visible = power > 0.02;
    u.uTime.value = time;
    u.uTrail.value.copy(trail);
    u.uPower.value = Math.min(1.25, power);
    u.uSize.value.set(this.width * size, this.height * size);
  }

  dispose() { this.mesh.material.dispose(); }
}
