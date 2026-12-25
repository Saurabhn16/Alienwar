// Sculpts original creatures as smooth distance fields on the soldier's skeleton. usage: sculpt.mjs <root> <name>
import {NodeIO} from "@gltf-transform/core";import {ALL_EXTENSIONS} from "@gltf-transform/extensions";import {prune} from "@gltf-transform/functions";
import {MeshoptSimplifier} from "meshoptimizer";import * as T from "three";
const [,,S,NAME]=process.argv;await MeshoptSimplifier.ready;
const V=(x,y,z)=>new T.Vector3(x,y,z),hex=h=>{const c=new T.Color(h);return[c.r,c.g,c.b]};
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),doc=await io.read(S+"/out/soldier.glb"),root=doc.getRoot();
const nodes=Object.fromEntries(root.listNodes().map(n=>[n.getName(),n]));

/** Bone length multipliers and extra offsets give each species its own proportions. */
const P={
 arcmantle:{thigh:.95,calf:.94,spine:1.02,neck:.62,up:1.04,fore:1.14,clav:1.5,hip:1.2,hand:1.3},
 hollowmere:{thigh:1.12,calf:1.14,spine:1.05,neck:1.25,up:1.1,fore:1.2,clav:.95,hip:.8,hand:1.3},
 skirr:{thigh:1.06,calf:1.2,spine:.92,neck:1.15,up:.94,fore:1.05,clav:.9,hip:.95,hand:.95},
 tollgar:{thigh:.92,calf:.9,spine:1.08,neck:.6,up:1.08,fore:1.12,clav:1.7,hip:1.3,hand:1.35},
 kilnback:{thigh:.8,calf:.8,spine:.95,neck:.7,up:.98,fore:1.02,clav:1.35,hip:1.35,hand:1.2},
 basaltor:{thigh:.95,calf:.88,spine:1.1,neck:.45,up:1.12,fore:1.15,clav:1.75,hip:1.45,hand:1.5},
}[NAME];
const mul=(n,k)=>{const t=nodes["Bip01 "+n].getTranslation();nodes["Bip01 "+n].setTranslation(t.map(v=>v*k))};
for(const s of ["Spine1","Spine2","Neck"])mul(s,P.spine);mul("Head",P.neck);
for(const s of ["L","R"]){mul(s+" Forearm",P.up);mul(s+" Hand",P.fore);mul(s+" Calf",P.thigh);mul(s+" Foot",P.calf);mul(s+" UpperArm",P.clav);
 const t=nodes[`Bip01 ${s} Thigh`].getTranslation();t[2]*=P.hip;nodes[`Bip01 ${s} Thigh`].setTranslation(t);
 for(const f of [0,1,2,3,4])for(const j of ["","1","2"])mul(`${s} Finger${f}${j}`,P.hand)}
const world=n=>new T.Matrix4().fromArray(n.getWorldMatrix());
// Keep the soles on the ground after changing leg length.
const drop=nodes["Bip01"].getTranslation(),foot0=.099,fy=new T.Vector3().setFromMatrixPosition(world(nodes["Bip01 L Foot"])).y;
nodes["Bip01"].setTranslation([drop[0],drop[1]+(foot0-fy),drop[2]]);
const J=n=>new T.Vector3().setFromMatrixPosition(world(nodes["Bip01 "+n]));
const side=Math.sign(J("L Hand").x);

const prims=[];let col=[.5,.5,.5],em=0,layer=0,gloss=.3,vein=0;
/** Colour, light given off, layer (1 keeps crisp edges), polish, and how strongly glowing veins show. */
const paint=(c,e=0,l=0,g=.3,v=0)=>{col=hex(c);em=e;layer=l;gloss=g;vein=v};
const add=(bone,f,lo,hi)=>prims.push({bone:"Bip01 "+bone,f,lo,hi,col,em,layer,gloss,vein});
const box=(ps,r)=>{const b=new T.Box3().setFromPoints(ps).expandByScalar(r);return[b.min,b.max]};
const hard=[];const solid=(bone,g,m)=>{if(g.index)g=g.toNonIndexed();g.applyMatrix4(m);hard.push({bone:"Bip01 "+bone,g,col,em,gloss})};
/** Tapered limb or muscle. */
function cap(bone,a,b,ra,rb=ra){const ab=b.clone().sub(a),L=ab.lengthSq()||1e-9,q=V();add(bone,p=>{q.copy(p).sub(a);const h=Math.max(0,Math.min(1,q.dot(ab)/L));return q.addScaledVector(ab,-h).length()-(ra+(rb-ra)*h)},...box([a,b],Math.max(ra,rb)))}
/** Ellipsoid, optionally turned (radians). */
function ell(bone,c,r,e=[0,0,0]){if(em>=1)return solid(bone,new T.SphereGeometry(1,12,8),new T.Matrix4().compose(c,new T.Quaternion().setFromEuler(new T.Euler(...e)),V(...r)));const m=new T.Quaternion().setFromEuler(new T.Euler(...e)).invert(),q=V(),k=Math.min(...r);add(bone,p=>{q.copy(p).sub(c).applyQuaternion(m);const u=Math.hypot(q.x/r[0],q.y/r[1],q.z/r[2]),g=Math.hypot(q.x/r[0]**2,q.y/r[1]**2,q.z/r[2]**2);return u<1e-6?-k:u*(u-1)/g},...box([c],Math.max(...r)))}
/** Six-sided column with a flat, tilted end. */
function hexa(bone,a,b,r,tw=0){const ax=b.clone().sub(a),h=ax.length(),g=new T.CylinderGeometry(r*.8,r*.98,h,6,1).toNonIndexed(),P=g.attributes.position;
 for(let i=0;i<P.count;i++)if(P.getY(i)>0)P.setY(i,P.getY(i)+P.getX(i)*.45);const cap=new T.CylinderGeometry(r*.55,r*.8,r*.2,6,1).toNonIndexed(),Q=cap.attributes.position;for(let i=0;i<Q.count;i++)Q.setY(i,Q.getY(i)+h/2+r*.1+Q.getX(i)*.45);
 const m=new T.Matrix4().compose(a.clone().add(b).multiplyScalar(.5),new T.Quaternion().setFromUnitVectors(V(0,1,0),ax.normalize()).multiply(new T.Quaternion().setFromAxisAngle(V(0,1,0),tw)),V(1,1,1));
 for(const x of [g,cap]){x.computeVertexNormals();solid(bone,x,m)}}
/** Bevelled armour plate: a long hexagon with a raised, flat face on both sides of its thinnest direction. */
function facet(bone,c,r,e=[0,0,0]){const o=[0,1,2].sort((a,b)=>r[a]-r[b]),[n,w,l]=o,ring=(k,h)=>[[0,1.12],[.95,.5],[.95,-.55],[0,-1.12],[-.95,-.55],[-.95,.5]].map(([x,y])=>{const v=[0,0,0];v[n]=h*r[n];v[w]=x*k*r[w];v[l]=y*k*r[l];return V(...v)});
 const L=[ring(.62,1),ring(1,.35),ring(1,-.35),ring(.62,-1)],p=[],q=(a,b,c)=>p.push(...a.toArray(),...b.toArray(),...c.toArray());
 for(let i=0;i<3;i++)for(let k=0;k<6;k++){const m=(k+1)%6;q(L[i][k],L[i+1][k],L[i+1][m]);q(L[i][k],L[i+1][m],L[i][m])}for(const i of [0,3])for(let k=1;k<5;k++)i?q(L[i][0],L[i][k+1],L[i][k]):q(L[i][0],L[i][k],L[i][k+1]);
 const g=new T.BufferGeometry();g.setAttribute("position",new T.BufferAttribute(new Float32Array(p),3));g.computeVertexNormals();const P=g.attributes.position,N=g.attributes.normal;
 if(V(N.getX(0),N.getY(0),N.getZ(0)).dot(V(P.getX(0),P.getY(0),P.getZ(0)))<0){for(let t=0;t<P.count;t+=3){const a=[P.getX(t+1),P.getY(t+1),P.getZ(t+1)];P.setXYZ(t+1,P.getX(t+2),P.getY(t+2),P.getZ(t+2));P.setXYZ(t+2,...a)}g.computeVertexNormals()}
 solid(bone,g,new T.Matrix4().compose(c,new T.Quaternion().setFromEuler(new T.Euler(...e)),V(1,1,1)))}
/** Four-sided spike from a to b, wide in the plane it sweeps through. */
function blade(bone,a,b,w,t){const y=b.clone().sub(a),h=y.length();y.normalize();const x=V(1,0,0);if(Math.abs(y.x)>.8)x.set(0,0,1);x.addScaledVector(y,-x.dot(y)).normalize();const z=x.clone().cross(y),g=new T.ConeGeometry(1,h,4,3).toNonIndexed(),m=new T.Matrix4().makeBasis(x.multiplyScalar(t),y,z.multiplyScalar(w)).setPosition(mix(a,b,.5));solid(bone,g,m);hard.at(-1).g.computeVertexNormals()}
/** Pointed six-sided crystal, dark at the root and bright at the tip. */
function crystal(bone,a,dir,l,r){const b=new T.CylinderGeometry(r,r*.72,l*.62,6,3,true).translate(0,l*.31,0).toNonIndexed(),t=new T.ConeGeometry(r,l*.38,6,1,true).translate(r*0,l*.81,0).toNonIndexed(),tw=H1(a)*6;
 for(const g of [b,t]){const P=g.attributes.position,k=new Float32Array(P.count);for(let i=0;i<P.count;i++){const y=P.getY(i)/l;k[i]=.25+1.1*y;if(y>.99)P.setX(i,r*.35)}g.setAttribute("k",new T.BufferAttribute(k,1));solid(bone,g,new T.Matrix4().compose(a,new T.Quaternion().setFromUnitVectors(V(0,1,0),dir.clone().normalize()).multiply(new T.Quaternion().setFromAxisAngle(V(0,1,0),tw)),V(1,1,.8)));hard.at(-1).g.computeVertexNormals()}}
const H1=p=>{const v=Math.sin(p.x*91.7+p.y*47.3+p.z*133.1)*4375.85;return v-Math.floor(v)};
function ring(bone,c,dir,R,r){solid(bone,new T.TorusGeometry(R,r,5,14),new T.Matrix4().compose(c,new T.Quaternion().setFromUnitVectors(V(0,0,1),dir),V(1,1,1)))}
const both=f=>{for(const s of ["L","R"]){const sg=(s==="L"?1:-1)*side;f(s,sg,n=>J(s+" "+n))}};
const at=(v,x,y,z)=>v.clone().add(V(x,y,z)),mix=(a,b,t)=>a.clone().lerp(b,t);
function hands(r,claw=0){both((s,sg,j)=>{const h=j("Hand"),d=j("Finger2").clone().sub(h);ell(s+" Hand",h.clone().addScaledVector(d,.55),[r*2.1,d.length()*.55,r*2.4],[0,0,sg*.75]);cap(s+" Hand",h,h.clone().addScaledVector(d,.8),r*1.7,r*1.9);
 const L0=layer;layer=1;for(const f of [0,1,2,3,4]){const a=j("Finger"+f),b=j(`Finger${f}1`),c=j(`Finger${f}2`),e=c.clone().add(c.clone().sub(b).multiplyScalar(1+claw));cap(`${s} Finger${f}`,a,b,r,r*.92);cap(`${s} Finger${f}1`,b,c,r*.92,r*.82);cap(`${s} Finger${f}2`,c,e,r*.82,claw?r*.25:r*.6)}layer=L0})}
function legs(t,c,a,toe){both((s,sg,j)=>{const th=j("Thigh"),k=j("Calf"),f=j("Foot"),o=j("Toe0");cap(s+" Thigh",at(th,0,.02,0),k,t,c*1.02);ell(s+" Thigh",mix(th,k,.38).add(V(0,0,t*.35)),[t*.8,.19,t*.75]);
 cap(s+" Calf",k,f,c*.9,a); for(const q of [-1,1]){ell(s+" Thigh",mix(th,k,.68).add(V(q*t*.45,0,t*.5)),[t*.36,.085,t*.34]);ell(s+" Calf",mix(k,f,.26).add(V(q*c*.42,0,-c*.6)),[c*.45,.1,c*.45])}ell(s+" Calf",at(k,0,0,c*.75),[c*.5,.045,c*.35]);
 ell(s+" Calf",mix(k,f,.3).add(V(0,0,-c*.45)),[c*.86,.13,c*.8]);cap(s+" Foot",at(f,0,-.01,-.03),at(o,0,-.01,0),a*1.1,toe);cap(s+" Toe0",at(o,0,-.01,0),at(o,0,-.022,.07),toe,toe*.72)})}
const hip=J("Pelvis"),s0=J("Spine"),s1=J("Spine1"),s2=J("Spine2"),nk=J("Neck"),hd=J("Head");

const D={
/** Storm brute: indigo hide, cream ceramic armour, copper coil rods, amber current under the skin. */
arcmantle(){
 const hide="#2b2747",belly="#4b4468",cer="#d9cdb4",cop="#a8562a",glow="#ff9a2e";
 paint(hide,0,0,.35,.75);legs(.122,.088,.06,.055);ell("Pelvis",hip,[.17,.13,.135]);ell("Spine",at(s0,0,.02,0),[.175,.17,.14]);ell("Spine1",at(s1,0,.03,-.01),[.215,.17,.165]);ell("Spine2",at(s2,0,.05,-.03),[.29,.18,.195]);
 paint(belly,0,0,.3,.2);for(let i=0;i<3;i++)both((s,sg)=>ell(i?"Spine1":"Spine",at(s0,sg*.052,.0+i*.075,.115+i*.012),[.05,.036,.04]));
 paint(hide,0,0,.35,.5);ell("Spine2",at(nk,0,-.03,-.05),[.2,.12,.14]);cap("Neck",nk,at(hd,0,.03,.04),.105,.1);
 // Low wedge skull under a ceramic brow, with an underslung jaw
 ell("Head",at(hd,0,.09,.05),[.115,.09,.13]);paint(belly,0,0,.3,0);ell("Head",at(hd,0,.02,.1),[.095,.045,.1]);
 paint(cer,0,1,.7,0);facet("Head",at(hd,0,.155,.075),[.115,.035,.12],[.25,0,0]);blade("Head",at(hd,0,.16,.12),at(hd,0,.25,-.12),.035,.03);
 both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm"),h=j("Hand"),k=j("Calf"),f=j("Foot"),th=j("Thigh"),ax=h.clone().sub(e).normalize();
  paint(hide,0,0,.35,1);ell("Spine2",at(s2,sg*.14,.04,.075),[.14,.105,.09],[0,0,sg*-.2]);cap(s+" Clavicle",at(nk,sg*.06,-.04,-.01),a,.1,.11);ell(s+" UpperArm",a,[.125,.125,.125]);cap(s+" UpperArm",a,e,.09,.074);ell(s+" UpperArm",mix(a,e,.5).add(V(0,0,.045)),[.068,.1,.062]);cap(s+" Forearm",e,h,.09,.07);ell(s+" Forearm",mix(e,h,.35),[.108,.12,.108],[0,0,sg*.75]);
  // Cheek tusks
  paint(cer,0,1,.7,0);blade("Head",at(hd,sg*.085,.03,.1),at(hd,sg*.12,.09,.225),.03,.025);
  // Layered insulator pauldrons, chest, knee and shin plates
  for(let i=0;i<3;i++)facet(s+" UpperArm",at(a,sg*(.035+i*.032),.085-i*.055,-.005),[.15-i*.014,.04,.165-i*.018],[0,0,sg*(-.35-i*.28)]);
  facet("Spine2",at(s2,sg*.15,.1,.125),[.13,.05,.035],[-.45,sg*.45,sg*-.3]);facet("Spine2",at(s2,sg*.185,.0,.13),[.045,.1,.03],[-.05,sg*.75,sg*.25]);facet("Spine1",at(s1,sg*.165,.02,.09),[.04,.08,.03],[0,sg*.95,sg*.2]);facet(s+" Calf",at(k,0,.0,.085),[.065,.085,.045]);facet(s+" Calf",mix(k,f,.46).add(V(0,0,.075)),[.055,.14,.032],[.08,0,0]);facet(s+" Thigh",mix(th,k,.45).add(V(sg*.1,0,.03)),[.035,.15,.085],[0,0,sg*.08]);
  paint(cop,0,1,.9,0);for(const t of [.26,.4,.54,.68,.82])ring(s+" Forearm",mix(e,h,t),ax,.112-t*.03,.015);
  paint(glow,1,1);for(const t of [.33,.47,.61,.75])ring(s+" Forearm",mix(e,h,t),ax,.103-t*.03,.006);
  ell("Head",at(hd,sg*.06,.112,.163),[.03,.011,.018],[0,sg*.4,sg*.3])});
 paint(hide,0,0,.35,.3);hands(.023);
 // Fan of coil rods, wound in copper
 for(const [x,l,b] of [[0,.52,-.4],[.13,.45,-.36],[-.13,.45,-.36],[.25,.33,-.3],[-.25,.33,-.3]]){const a=at(s2,x*.75,.08,-.15),dir=V(x*1.7,1,b*1.5).normalize(),e=a.clone().addScaledVector(dir,l);
  paint("#1a1828",0,1,.5,0);cap("Spine2",a,e,.032,.016);for(let t=.22,i=0;t<.9;t+=.075,i++){paint(i%3?cop:cer,0,1,.9,0);ring("Spine2",mix(a,e,t),dir,.036-t*.014,.012)}paint(glow,1,1);ell("Spine2",e,[.027,.036,.027])}
 // Breastbone current: a stack of open chevrons
 paint(glow,1,1);for(let i=0;i<4;i++)both((s,sg)=>{const y=.1-i*.05,w=.05-i*.009;blade("Spine2",at(s2,0,y-.03,.205-i*.006),at(s2,sg*w,y,.2-i*.006),.012,.012)});
},
/** Drowned phantom: wet black-teal body, manta crown, trailing ribbons, rose light in rippling contour lines. */
hollowmere(){
 const skin="#0b2329",pale="#3b7a76",glow="#ff4fae",veil="#1a1f3a";
 paint(skin,0,0,.85,.55);legs(.076,.05,.034,.03);ell("Pelvis",hip,[.11,.11,.085]);ell("Spine",s0,[.085,.13,.07]);ell("Spine1",s1,[.11,.14,.09]);ell("Spine2",at(s2,0,.05,0),[.175,.14,.115]);
 paint(pale,0,1,.8,0);both((s,sg)=>{for(let i=0;i<5;i++)cap(i<2?"Spine1":"Spine2",at(s1,sg*.02,-.05+i*.055,.093+i*.007),at(s1,sg*(.1+i*.013),-.015+i*.058,.035+i*.006),.011,.006)});
 paint(skin,0,0,.85,.3);cap("Neck",at(nk,0,-.03,0),at(hd,0,.02,.02),.05,.043);
 // Long closed mask under a swept manta crown
 ell("Head",at(hd,0,.11,.05),[.072,.14,.1],[.25,0,0]);paint(pale,0,1,.9,0);ell("Head",at(hd,0,.07,.115),[.04,.1,.034],[.2,0,0]);
 paint(skin,0,0,.9,.9);ell("Head",at(hd,0,.215,-.04),[.24,.03,.14],[.5,0,0]);cap("Head",at(hd,0,.22,-.12),at(hd,0,.12,-.42),.045,.008);
 both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm"),h=j("Hand"),k=j("Calf"),f=j("Foot");
  paint(skin,0,0,.9,.9);ell("Head",at(hd,sg*.25,.215,-.1),[.15,.02,.07],[.5,sg*.5,sg*.35]);cap("Head",at(hd,sg*.35,.25,-.15),at(hd,sg*.45,.36,-.27),.022,.005);
  cap(s+" Clavicle",at(nk,sg*.03,-.04,0),a,.052,.062);cap(s+" UpperArm",a,e,.054,.036);cap(s+" Forearm",e,h,.046,.028);
  paint(pale,0,1,.9,0);blade(s+" UpperArm",at(a,sg*.0,.03,.0),at(a,sg*.13,.16,-.09),.07,.03);blade(s+" Forearm",mix(e,h,.7),mix(e,h,.0).add(V(sg*.03,.04,-.12)),.045,.018);blade(s+" Calf",mix(k,f,.55),mix(k,f,-.05).add(V(0,0,-.13)),.04,.018);
  paint(glow,1,1);for(let i=0;i<3;i++)ell("Head",at(hd,sg*(.03+i*.018),.1+i*.036,.143-i*.012),[.011,.015,.012]);
  // Ribbons from the shoulders and hips, thin and wide
  for(const [x,z,l,b] of [[.16,-.06,.7,"Spine2"],[.09,-.11,.98,"Spine2"],[.1,-.03,.62,"Pelvis"],[.05,-.08,.74,"Pelvis"]]){const t=b==="Pelvis"?at(hip,sg*x,.03,z):at(s2,sg*x,.08,z),m=at(t,sg*.05,-l*.5,-.09),u=at(t,sg*.03,-l,-.06);paint(veil,0,0,.6,1);cap(b,t,m,.034,.028);cap(b,m,u,.028,.005);paint(glow,1,1);ell(b,u,[.007,.02,.007])}
 });
 paint(skin,0,0,.9,.2);hands(.0125,1.1);
 // Slanted gill lights down each side of the breastbone
 paint(glow,1,1);both((s,sg)=>{for(let i=0;i<4;i++)blade("Spine2",at(s2,sg*.022,.07-i*.036,.138-i*.004),at(s2,sg*(.075-i*.008),.095-i*.036,.128-i*.004),.009,.01)});
},
/** Courser: rust-striped sprinter in dark swept shell, with lime-edged fins. */
skirr(){
 const fur="#a8431a",dark="#1b1113",cream="#d6bd8d",glow="#d8ff5a";
 paint(fur,0,0,.3,0);legs(.108,.066,.038,.034);ell("Pelvis",hip,[.135,.115,.11]);ell("Spine",s0,[.1,.13,.085]);ell("Spine1",at(s1,0,0,.005),[.13,.13,.11]);ell("Spine2",at(s2,0,.03,.01),[.18,.15,.14]);
 paint(cream,0,0,.3,0);ell("Spine2",at(s2,0,-.01,.09),[.09,.13,.065]);ell("Spine",at(s0,0,.06,.052),[.065,.16,.05]);
 paint(fur,0,0,.3,0);cap("Neck",at(nk,0,-.04,-.01),at(hd,0,.03,.02),.064,.056);
 // Narrow coursing head: long muzzle, dark mask, swept ears of shell
 ell("Head",at(hd,0,.1,.03),[.078,.085,.115],[.15,0,0]);cap("Head",at(hd,0,.085,.08),at(hd,0,.04,.205),.052,.022);paint(cream,0,0,.3,0);cap("Head",at(hd,0,.04,.07),at(hd,0,.012,.18),.036,.017);
 paint(dark,0,1,.8,0);blade("Head",at(hd,0,.13,.16),at(hd,0,.23,-.2),.05,.04);ell("Head",at(hd,0,.045,.222),[.018,.013,.014]);
 both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm"),h=j("Hand"),k=j("Calf"),f=j("Foot"),th=j("Thigh");
  paint(fur,0,0,.3,0);cap(s+" Clavicle",at(nk,sg*.03,-.04,0),a,.066,.072);cap(s+" UpperArm",a,e,.062,.045);cap(s+" Forearm",e,h,.052,.033);
  const fin=(b,p,q,w,t=.018)=>{paint(dark,0,1,.85,0);blade(b,p,q,w,t);const o=q.clone().sub(p),n=p.clone().addScaledVector(o,.45),l=p.clone().addScaledVector(o,1.03);paint(glow,.42,1);blade(b,n,l,w*.4,t*1.3)};
  fin("Head",at(hd,sg*.05,.14,.0),at(hd,sg*.15,.27,-.33),.06,.026);fin("Head",at(hd,sg*.062,.09,-.02),at(hd,sg*.14,.12,-.27),.042,.02);
  fin(s+" Forearm",mix(e,h,.6),mix(e,h,-.15).add(V(sg*.03,.05,-.2)),.075);fin(s+" Calf",mix(k,f,.6).add(V(0,0,-.02)),mix(k,f,-.05).add(V(sg*.01,.05,-.22)),.075);fin("Pelvis",at(hip,sg*.1,.02,-.03),at(hip,sg*.17,.1,-.24),.06);
  paint(dark,0,1,.75,0);facet(s+" UpperArm",at(a,sg*.03,.035,-.005),[.12,.036,.1],[0,0,sg*-.6]);facet(s+" Thigh",mix(th,k,.38).add(V(sg*.095,0,.015)),[.026,.19,.075],[0,0,sg*.1]);facet(s+" Calf",at(k,0,.02,.068),[.05,.075,.034]);facet(s+" Calf",mix(k,f,.48).add(V(0,0,.045)),[.042,.17,.026]);facet(s+" Foot",at(f,0,-.015,.06),[.036,.022,.085],[.35,0,0]);facet(s+" Forearm",mix(e,h,.5).add(V(0,.02,.02)),[.12,.026,.045],[0,0,sg*-.75]);
  facet("Spine2",at(s2,sg*.1,.1,.115),[.11,.04,.026],[-.45,sg*.45,sg*-.35]);facet("Spine2",at(s2,sg*.15,-.02,.09),[.036,.12,.03],[0,sg*.9,sg*.25]);facet("Pelvis",at(hip,sg*.1,.03,.075),[.035,.1,.028],[0,sg*.6,sg*-.45]);
  paint(glow,.42,1);for(const [t,y] of [[.3,.02],[.55,.0]])blade(s+" Thigh",mix(th,k,t).add(V(sg*.122,y+.07,.015)),mix(th,k,t).add(V(sg*.118,y-.09,.015)),.014,.008);blade("Spine2",at(s2,sg*.03,.03,.158),at(s2,sg*.115,.13,.135),.012,.012);
  paint(glow,1,1);ell("Head",at(hd,sg*.056,.105,.115),[.012,.011,.034],[0,sg*.4,sg*.35])});
 paint(dark,0,1,.8,0);for(const [b,c,y,z,l] of [["Spine2",s2,.12,-.1,.2],["Spine2",s2,.01,-.11,.17],["Spine1",s1,.02,-.09,.15],["Spine",s0,.03,-.07,.12]]){facet(b,at(c,0,y-.02,z),[.075,.06,.035],[.2,0,0]);blade(b,at(c,0,y,z),at(c,0,y+.06,z-l),.05,.03)}
 hands(.0155,.6);
},
/** Geode titan: a walking stack of basalt columns, split open by rose crystal. */
basaltor(){
 const rock="#25262d",lite="#54505a",geo="#ff5f86",cry="#d8466f";
 const cr=(b,a,d,l,r)=>{paint(cry,.3,1,1,0);crystal(b,a,V(...d),l,r)};
 paint(rock,0,0,.2,.55);legs(.135,.105,.09,.075);ell("Pelvis",hip,[.18,.14,.15]);ell("Spine",at(s0,0,.02,0),[.17,.17,.145]);ell("Spine1",at(s1,0,.03,0),[.25,.17,.19]);ell("Spine2",at(s2,0,.05,0),[.36,.19,.22]);
 cap("Neck",nk,at(hd,0,.03,.04),.12,.1);ell("Head",at(hd,0,.07,.05),[.095,.1,.1]);
 // Helm of columns: brow, cheeks and a jaw block
 paint(lite,0,1,.35,0);hexa("Head",at(hd,0,.09,-.02),at(hd,0,.15,.145),.066,.5);hexa("Head",at(hd,0,-.02,.07),at(hd,0,.01,.15),.052,.1);
 both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm"),h=j("Hand"),k=j("Calf"),f=j("Foot"),th=j("Thigh"),ax=h.clone().sub(e).normalize();
  paint(lite,0,1,.35,0);hexa("Head",at(hd,sg*.08,.02,.03),at(hd,sg*.075,.12,.09),.036,.2);
  paint(rock,0,0,.2,1);cap(s+" Clavicle",at(nk,sg*.08,-.05,0),a,.14,.14);ell(s+" UpperArm",a,[.155,.15,.155]);cap(s+" UpperArm",a,e,.11,.092);cap(s+" Forearm",e,h,.11,.12);
  [[.0,.15,-.02,.07],[.1,.1,.03,.062],[-.09,.13,-.07,.058],[.03,.11,-.13,.058],[.04,.1,.1,.056],[.15,.03,-.06,.052]].forEach(([x,l,z,r],i)=>{paint(i%2?lite:rock,0,1,.35,0);const b=at(a,sg*x,.02,z);hexa(s+" UpperArm",b,at(b,sg*(.05+x*.5),l+.06,z*.35),r,i*.4)});
  // One big cluster on each shoulder, leaning out and back
  cr(s+" UpperArm",at(a,sg*.05,.1,-.05),[sg*.45,1,-.35],.34,.05);cr(s+" UpperArm",at(a,sg*.11,.08,.0),[sg*.95,.9,.0],.25,.04);cr(s+" UpperArm",at(a,sg*.0,.1,-.1),[sg*.1,.9,-.8],.25,.038);cr(s+" UpperArm",at(a,sg*.09,.09,.07),[sg*.7,.8,.55],.18,.03);
  for(let i=0;i<6;i++){const t=i/6*Math.PI*2,u=V(0,0,1).cross(ax).normalize(),w=ax.clone().cross(u),o=u.multiplyScalar(Math.cos(t)*.092).add(w.multiplyScalar(Math.sin(t)*.092));paint(i%2?rock:lite,0,1,.35,0);hexa(s+" Forearm",mix(e,h,.14+(i%3)*.08).add(o),mix(e,h,.88+(i%2)*.12).add(o),.05,i)}
  for(const [t,z,l,r] of [[.62,-.03,.24,.034],[.42,-.05,.2,.03],[.25,-.02,.15,.026]])cr(s+" Forearm",mix(e,h,t).add(V(sg*.05,.07,z)),[sg*-.1,1,-.5+z],l,r);
  paint(lite,0,1,.35,0);hexa(s+" Calf",mix(k,f,-.08).add(V(0,0,.07)),mix(k,f,.75).add(V(0,0,.062)),.064,.3);hexa(s+" Calf",mix(k,f,.1).add(V(sg*.07,0,.01)),mix(k,f,.85).add(V(sg*.06,0,.01)),.05,.1);hexa(s+" Thigh",mix(th,k,.15).add(V(sg*.09,0,.05)),mix(th,k,.7).add(V(sg*.06,0,.055)),.064,.6);
  cr(s+" Calf",mix(k,f,.1).add(V(sg*.06,0,.05)),[sg*.5,1,.3],.14,.024);
  paint(lite,0,1,.35,0);hexa("Spine2",at(s2,sg*.2,.12,.13),at(s2,sg*.21,-.02,.2),.09,.2);hexa("Spine2",at(s2,sg*.1,.15,.13),at(s2,sg*.13,.08,.21),.062,.5);hexa("Spine1",at(s1,sg*.12,.08,.12),at(s1,sg*.1,-.05,.17),.066,.7);hexa("Spine",at(s0,sg*.07,.05,.09),at(s0,sg*.06,-.06,.125),.05,.3);
  paint(geo,1,1);ell("Head",at(hd,sg*.04,.075,.147),[.024,.01,.016],[0,0,sg*.25])});
 [[0,.02,.26,.078],[.14,0,.2,.07],[-.14,0,.2,.07],[.07,-.1,.18,.062],[-.07,-.1,.18,.062]].forEach(([x,y,l,r],i)=>{paint(i%2?lite:rock,0,1,.35,0);const b=at(s2,x,y,-.12);hexa("Spine2",b,at(b,x*.7,l*.85,-l*.55),r,i*.5)});
 for(const [x,y,l,r] of [[.03,.1,.36,.045],[-.07,.08,.28,.038],[.12,.05,.26,.036],[-.15,.03,.2,.03]])cr("Spine2",at(s2,x,y,-.17),[x*1.6,.8,-.75],l,r);
 // The split: a jagged seam of crystal from collar to ribs
 paint("#5a1c38",0,1,.8,0);ell("Spine2",at(s2,0,.01,.185),[.075,.15,.05],[0,0,.2]);
 for(const [x,y,dx,dy,l,r] of [[.02,.09,.3,.5,.12,.024],[-.02,.05,-.5,.2,.1,.022],[.015,.0,.45,-.1,.13,.028],[-.025,-.04,-.4,-.3,.11,.022],[.0,-.085,.15,-.6,.1,.02],[-.01,.02,-.1,.1,.1,.026]]){paint(geo,.75,1,1,0);crystal("Spine2",at(s2,x,y,.195),V(dx,dy,.9),l,r)}
 paint(rock,0,0,.2,.6);hands(.036);
}};
Object.assign(D,{
/** Siege ram: sage hide, curled horns, and bronze bells over both forearms that ring with teal light. */
tollgar(){
 const hide="#4a5a40",dark="#1d2420",bronze="#8f6a2f",horn="#cbb88e",glow="#3fe8c8";
 paint(hide,0,0,.25,.5);legs(.14,.1,.075,.065);ell("Pelvis",hip,[.19,.14,.15]);ell("Spine",at(s0,0,.02,0),[.19,.17,.155]);ell("Spine1",at(s1,0,.03,-.01),[.25,.18,.195]);ell("Spine2",at(s2,0,.05,-.03),[.35,.2,.225]);
 paint(dark,0,0,.25,.4);ell("Spine2",at(s2,0,.14,-.13),[.27,.13,.14]);ell("Spine",at(s0,0,.03,.09),[.12,.17,.075]);
 // Heavy lowered head: broad brow plate, long blunt muzzle
 paint(hide,0,0,.25,0);cap("Neck",nk,at(hd,0,.02,.05),.14,.115);ell("Head",at(hd,0,.07,.06),[.105,.1,.13]);cap("Head",at(hd,0,.05,.12),at(hd,0,-.01,.215),.075,.058);paint(bronze,0,1,.85,0);facet("Head",at(hd,0,.068,.2),[.045,.022,.095],[.5,0,0]);ring("Head",at(hd,0,-.045,.268),V(1,0,.2).normalize(),.026,.007);
 paint(bronze,0,1,.85,0);facet("Head",at(hd,0,.15,.125),[.085,.1,.03],[-.75,0,0]);
 both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm"),h=j("Hand"),k=j("Calf"),f=j("Foot"),th=j("Thigh"),ax=h.clone().sub(e).normalize();
  paint(hide,0,0,.25,.9);ell("Spine2",at(s2,sg*.16,.03,.1),[.155,.115,.09],[0,0,sg*-.2]);cap(s+" Clavicle",at(nk,sg*.07,-.05,-.01),a,.13,.14);ell(s+" UpperArm",a,[.155,.15,.155]);cap(s+" UpperArm",a,e,.112,.092);ell(s+" UpperArm",mix(a,e,.5).add(V(0,0,.055)),[.08,.11,.07]);cap(s+" Forearm",e,h,.1,.085);
  // Horns: one and a quarter turns, ridged
  const N=15,P=i=>{const u=i/N,t=u*6.6,r=.125-.045*u;return at(hd,sg*(.075+.15*u),.05+Math.cos(t)*r,-.02-Math.sin(t)*r)};
  paint(horn,0,1,.45,0);for(let i=0;i<N;i++)cap("Head",P(i),P(i+1),.056*(1-i/N*.8),.056*(1-(i+1)/N*.8));
  paint(dark,0,1,.4,0);for(let i=1;i<N-3;i++)ring("Head",P(i),P(i+1).sub(P(i-1)).normalize(),.0565*(1-i/N*.8),.006);
  // The bells
  const bell=(t0,t1,r0,r1)=>{const p=mix(e,h,t0),q=mix(e,h,t1),l=p.distanceTo(q);for(const inner of [0,1]){const k=inner*.012,g=new T.CylinderGeometry(r1-k,r0-k,l,10,1,true).toNonIndexed();if(inner){for(const A of [g.attributes.position])for(let i=0;i<A.count;i+=3){const b=[A.getX(i+1),A.getY(i+1),A.getZ(i+1)];A.setXYZ(i+1,A.getX(i+2),A.getY(i+2),A.getZ(i+2));A.setXYZ(i+2,...b)}g.computeVertexNormals()}solid(s+" Forearm",g,new T.Matrix4().compose(mix(p,q,.5),new T.Quaternion().setFromUnitVectors(V(0,1,0),ax),V(1,1,1)))}};
  paint(bronze,0,1,.85,0);bell(.02,.14,.095,.14);bell(.14,.62,.14,.15);bell(.62,.92,.15,.195);for(const [t,r] of [[.14,.142],[.62,.152],[.93,.194]])ring(s+" Forearm",mix(e,h,t),ax,r,.014);
  paint(glow,.8,1);for(const [t,r] of [[.3,.145],[.46,.148]])ring(s+" Forearm",mix(e,h,t),ax,r,.0075);ring(s+" Forearm",mix(e,h,.9),ax,.165,.012);
  paint(bronze,0,1,.85,0);facet(s+" UpperArm",at(a,sg*.05,.1,-.005),[.17,.045,.17],[0,0,sg*-.4]);facet(s+" UpperArm",at(a,sg*.115,.02,0),[.13,.04,.145],[0,0,sg*-.95]);
  facet("Spine2",at(s2,sg*.13,.09,.165),[.14,.06,.035],[-.4,sg*.4,sg*-.3]);facet("Spine2",at(s2,sg*.1,-.03,.205),[.09,.075,.03],[0,sg*.35,sg*-.15]);facet("Spine1",at(s1,sg*.075,.0,.19),[.07,.06,.028],[.05,sg*.35,0]);facet(s+" Thigh",mix(th,k,.45).add(V(sg*.125,0,.02)),[.03,.17,.1],[0,0,sg*.08]);
  facet(s+" Calf",at(k,0,.01,.1),[.08,.09,.045]);facet(s+" Calf",mix(k,f,.5).add(V(0,0,.082)),[.065,.15,.035]);facet("Pelvis",at(hip,sg*.13,-.03,.1),[.07,.12,.035],[0,sg*.6,sg*.15]);
  paint(dark,0,1,.5,0);facet(s+" Foot",at(f,0,-.045,.09),[.075,.04,.12]);
  paint(glow,1,1);ell("Head",at(hd,sg*.075,.085,.15),[.012,.012,.022],[0,sg*.5,sg*-.3])});
 // Spine ridge
 paint(bronze,0,1,.85,0);for(const [b,c,y,z] of [["Spine2",s2,.17,-.24],["Spine2",s2,.05,-.25],["Spine1",s1,.03,-.2],["Spine",s0,.02,-.15]])facet(b,at(c,0,y,z),[.085,.07,.04],[.25,0,0]);
 paint(dark,0,0,.25,.3);hands(.03);
},
/** Walking kiln: soot-black skin under glazed white tiles, chimney pots along the back, blue fire within. */
kilnback(){
 const soot="#1c1d24",tile="#dfe3e2",cobalt="#27457f",clay="#6d5c50",glow="#4f8dff";
 paint(soot,0,0,.35,.8);legs(.125,.095,.075,.07);ell("Pelvis",hip,[.21,.15,.18]);ell("Spine",at(s0,0,.02,.01),[.23,.18,.2]);ell("Spine1",at(s1,0,.03,0),[.26,.18,.21]);ell("Spine2",at(s2,0,.04,-.01),[.29,.17,.2]);
 cap("Neck",at(nk,0,-.02,0),at(hd,0,.03,.05),.13,.125);
 // Broad flat newt's head, with a stove-door mouth
 ell("Head",at(hd,0,.065,.1),[.165,.075,.16]);ell("Head",at(hd,0,.02,.13),[.15,.05,.14]);
 paint(tile,0,1,.95,0);facet("Head",at(hd,0,.125,.09),[.14,.025,.15],[.12,0,0]);paint(cobalt,0,1,.95,0);facet("Head",at(hd,0,.148,.07),[.055,.018,.1],[.12,0,0]);
 // Long tail, tiled above
 const tl=[at(hip,0,.0,-.12),at(hip,0,-.12,-.32),at(hip,0,-.3,-.5),at(hip,0,-.42,-.72)];paint(soot,0,0,.35,1);cap("Pelvis",tl[0],tl[1],.12,.085);cap("Pelvis",tl[1],tl[2],.085,.055);cap("Pelvis",tl[2],tl[3],.055,.018);
 [[.0,0,.11],[.55,0,.095],[.1,1,.08],[.6,1,.065],[.15,2,.05]].forEach(([t,i,r],n)=>{paint(n%2?cobalt:tile,0,1,.95,0);facet("Pelvis",mix(tl[i],tl[i+1],t).add(V(0,r*.75,-r*.35)),[r,r*.25,r*.95],[-.6,0,0])});
 both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm"),h=j("Hand"),k=j("Calf"),f=j("Foot"),th=j("Thigh");
  paint(soot,0,0,.35,1);cap(s+" Clavicle",at(nk,sg*.06,-.05,0),a,.11,.115);ell(s+" UpperArm",a,[.12,.12,.12]);cap(s+" UpperArm",a,e,.088,.075);cap(s+" Forearm",e,h,.088,.068);
  paint(tile,0,1,.95,0);for(let i=0;i<3;i++){paint(i===1?cobalt:tile,0,1,.95,0);facet(s+" UpperArm",at(a,sg*(.03+i*.035),.09-i*.055,0),[.125-i*.01,.03,.14-i*.015],[0,0,sg*(-.35-i*.3)])}
  paint(tile,0,1,.95,0);facet(s+" Forearm",mix(e,h,.4).add(V(sg*.03,.065,0)),[.16,.028,.085],[0,0,sg*-.75]);facet(s+" Thigh",mix(th,k,.45).add(V(sg*.105,0,.03)),[.028,.15,.095]);facet(s+" Calf",mix(k,f,.35).add(V(0,0,.09)),[.07,.14,.03]);paint(cobalt,0,1,.95,0);facet(s+" Calf",at(k,0,.02,.1),[.065,.07,.035]);
  // Tiles lapping round the ribs, open at the belly
  for(let r=0;r<3;r++)for(let c=0;c<2;c++){const q=.95+c*.75;paint((r+c)%2?cobalt:tile,0,1,.95,0);const o=[s2,s1,s0][r],w=[.28,.255,.23][r],d=[.2,.21,.2][r];facet(["Spine2","Spine1","Spine"][r],at(o,sg*Math.sin(q)*w,.03,Math.cos(q)*d),[.085,.085,.026],[0,sg*q,0])}
  paint(glow,1,1);ell("Head",at(hd,sg*.125,.09,.17),[.02,.013,.026],[0,sg*.6,0]);for(let i=0;i<3;i++)ell("Head",at(hd,sg*(.022+i*.04),.035-i*.002,.262-i*i*.007),[.008,.02,.012]);
  paint(clay,0,1,.4,0);cap("Spine",at(s0,sg*.095,-.06,.175),at(s1,sg*.095,.07,.185),.016,.016)});
 // Firebox grate in the belly
 paint(glow,1,1);for(let i=0;i<4;i++)ell("Spine",at(s0,0,-.03+i*.045,.205),[.075,.011,.014]);
 // Three chimney pots, each with fire standing in it
 for(const [x,y,z,l,r] of [[0,.12,-.14,.34,.075],[.14,.08,-.13,.24,.06],[-.14,.08,-.13,.27,.06]]){const a=at(s2,x,y,z),d=V(x*1.1,1,-.42).normalize(),q=new T.Quaternion().setFromUnitVectors(V(0,1,0),d),put=(t,g)=>solid("Spine2",g,new T.Matrix4().compose(a.clone().addScaledVector(d,t),q,V(1,1,1)));
  paint(clay,0,1,.5,0);put(l*.4,new T.CylinderGeometry(r*.82,r*1.1,l*.8,10,1,true));paint(tile,0,1,.95,0);ring("Spine2",a.clone().addScaledVector(d,l*.3),d,r*1.05,.013);paint(cobalt,0,1,.95,0);ring("Spine2",a.clone().addScaledVector(d,l*.55),d,r*.96,.011);paint(tile,0,1,.95,0);ring("Spine2",a.clone().addScaledVector(d,l*.8),d,r*.92,.02);
  paint(glow,1,1);crystal("Spine2",a.clone().addScaledVector(d,l*.6),d,l*.62,r*.6)}
 paint(soot,0,0,.35,.6);hands(.024);
}});
const torso=(w,d,k=1)=>both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm");ell("Spine2",at(s2,sg*w*.42,.045,d),[w*.42,.075*k,.05],[0,0,sg*-.25]);ell("Spine2",at(s2,sg*w*.5,.02,-d*.85),[w*.36,.13,.05]);for(let i=0;i<3;i++)ell(i?"Spine1":"Spine",at(s0,sg*w*.2,.04+i*.075,d*.93),[w*.17,.034,.035]);
 ell(s+" UpperArm",mix(a,e,.55).add(V(0,0,w*.18)),[w*.2,.085,w*.2]);ell(s+" UpperArm",mix(a,e,.5).add(V(0,0,-w*.18)),[w*.19,.1,w*.19])});
D[NAME]();
if(NAME==="skirr"){paint("#a8431a");torso(.17,.115)}if(NAME==="hollowmere"){paint("#0b2329",0,0,.85,.5);torso(.15,.082,.8)}if(NAME==="arcmantle"){paint("#2b2747",0,0,.35,.8);both((s,sg)=>ell("Spine2",at(s2,sg*.15,.02,-.17),[.12,.13,.06]))}

// ---- field on a grid; two layers so soft tissue blends while plates keep crisp edges
const STEP=.0088,K=[NAME==="basaltor"?60:88,260],PAD=.09;
const bb=new T.Box3();for(const p of prims){bb.expandByPoint(p.lo);bb.expandByPoint(p.hi)}bb.expandByScalar(.05);
const n=bb.getSize(V()).divideScalar(STEP).ceil().toArray().map(v=>v+1),N=n[0]*n[1]*n[2],acc=[new Float32Array(N),new Float32Array(N)],q=V();
const id=(x,y,z)=>x+n[0]*(y+n[1]*z);
for(const p of prims){const a=p.lo.clone().subScalar(PAD).sub(bb.min).divideScalar(STEP).floor().toArray(),b=p.hi.clone().addScalar(PAD).sub(bb.min).divideScalar(STEP).ceil().toArray(),A=acc[p.layer],k=K[p.layer];
 for(let z=Math.max(0,a[2]);z<Math.min(n[2],b[2]);z++)for(let y=Math.max(0,a[1]);y<Math.min(n[1],b[1]);y++)for(let x=Math.max(0,a[0]);x<Math.min(n[0],b[0]);x++){q.set(bb.min.x+x*STEP,bb.min.y+y*STEP,bb.min.z+z*STEP);A[id(x,y,z)]+=Math.exp(-k*Math.max(-.12,p.f(q)))}}
const fld=new Float32Array(N);for(let i=0;i<N;i++){const s=l=>acc[l][i]>1e-12?-Math.log(acc[l][i])/K[l]:.1;fld[i]=Math.min(s(0),s(1),.1)}
// ---- surface nets
const vid=new Int32Array(N).fill(-1),pos=[],tri=[];const C=[];for(let i=0;i<8;i++)C.push([i&1,i>>1&1,i>>2]);const E=[];for(let i=0;i<8;i++)for(const b of [1,2,4])if(!(i&b))E.push([i,i|b]);
for(let z=0;z<n[2]-1;z++)for(let y=0;y<n[1]-1;y++)for(let x=0;x<n[0]-1;x++){const f=C.map(c=>fld[id(x+c[0],y+c[1],z+c[2])]);let m=0;f.forEach((v,i)=>{if(v<0)m|=1<<i});if(m===0||m===255)continue;
 let c=0,sx=0,sy=0,sz=0;for(const[a,b]of E)if((f[a]<0)!==(f[b]<0)){const t=f[a]/(f[a]-f[b]);sx+=C[a][0]+t*(C[b][0]-C[a][0]);sy+=C[a][1]+t*(C[b][1]-C[a][1]);sz+=C[a][2]+t*(C[b][2]-C[a][2]);c++}
 vid[id(x,y,z)]=pos.length/3;pos.push(bb.min.x+(x+sx/c)*STEP,bb.min.y+(y+sy/c)*STEP,bb.min.z+(z+sz/c)*STEP)}
const st=[1,n[0],n[0]*n[1]];
for(let z=1;z<n[2]-1;z++)for(let y=1;y<n[1]-1;y++)for(let x=1;x<n[0]-1;x++){const i=id(x,y,z),a=fld[i]<0;for(let d=0;d<3;d++){if(a===(fld[i+st[d]]<0))continue;const u=st[(d+1)%3],v=st[(d+2)%3],Q=[vid[i],vid[i-u],vid[i-u-v],vid[i-v]];if(Q.some(k=>k<0))continue;a?tri.push(Q[0],Q[1],Q[2],Q[0],Q[2],Q[3]):tri.push(Q[0],Q[2],Q[1],Q[0],Q[3],Q[2])}}
const H=(x,y,z,s)=>{const v=Math.sin(x*127.1+y*311.7+z*74.7+s*19.3)*43758.5453;return v-Math.floor(v)};
const cells=(p,c)=>{const x=p.x/c,y=p.y/c,z=p.z/c,X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z);let a=9,b=9,h=0;for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)for(let k=-1;k<2;k++){const u=X+i,v=Y+j,w=Z+k,d=Math.hypot(u+H(u,v,w,0)-x,v+H(u,v,w,1)-y,w+H(u,v,w,2)-z);if(d<a){b=a;a=d;h=H(u,v,w,3)}else if(d<b)b=d}return[b-a,h]};
const vn=(x,y,z)=>{const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z),f=t=>t*t*(3-2*t),a=f(x-X),b=f(y-Y),c=f(z-Z);let r=0;for(let i=0;i<8;i++){const I=i&1,J=i>>1&1,L=i>>2;r+=H(X+I,Y+J,Z+L,5)*(I?a:1-a)*(J?b:1-b)*(L?c:1-c)}return r};
const relief={arcmantle:p=>{const[e]=cells(p,.036);return -.0042*Math.min(1,e*2.6)+.002},hollowmere:p=>.0022*Math.sin(p.y*170+vn(p.x*20,p.y*9,p.z*20)*5),skirr:p=>.0016*(vn(p.x*60,p.y*22,p.z*60)-.5)*2,tollgar:p=>.003*(vn(p.x*26,p.y*14,p.z*26)-.5)*2,kilnback:p=>.0022*(vn(p.x*30,p.y*30,p.z*30)-.5)*2,basaltor:p=>{const[e,h]=cells(p,.085);return .013*Math.exp(-e*9)-.009*h}}[NAME];
/** Painted markings, multiplied into the base colour. */
const marks={arcmantle:p=>{const[e,h]=cells(p,.036);return(.55+.45*Math.min(1,e*3))*(.8+.4*h)*(.75+.5*vn(p.x*7,p.y*7,p.z*7))},
 hollowmere:p=>.55+.9*vn(p.x*11,p.y*6,p.z*11)**2*1.6,
 skirr:(p,b)=>{const limb=/Thigh|Calf|UpperArm|Forearm|Spine|Pelvis/.test(b),back=Math.max(0,Math.min(1,.62-p.z*4)),w=Math.sin(p.y*(/Arm|arm/.test(b)?95:72)+Math.abs(p.x)*22+vn(p.x*9,p.y*6,p.z*9)*4.5);return(limb&&w>.38?1-.82*Math.min(1,(w-.38)*6)*(/Spine|Pelvis/.test(b)?back:1):1)*(.8+.4*vn(p.x*25,p.y*25,p.z*25))*(/Calf|Foot|Toe/.test(b)?.1+.9*Math.max(0,Math.min(1,(p.y-.2)/.32)):/Forearm|Hand|Finger/.test(b)?.25:1)},
 tollgar:p=>(p.y<.45?.35+.65*Math.max(0,(p.y-.15)/.3):1)*(p.z<-.05?.6:1)*(.6+.6*vn(p.x*8,p.y*6,p.z*8))*(.75+.4*vn(p.x*34,p.y*17,p.z*34)),kilnback:p=>.6+.7*vn(p.x*12,p.y*12,p.z*12),
 basaltor:p=>{const[e,h]=cells(p,.085);return(.35+.65*Math.min(1,e*4))*(.7+.65*h)}}[NAME];
// exact field for projection, normals, colour and weights
const exact=p=>{let a=0,b=0;for(const r of prims){if(p.x<r.lo.x-PAD||p.x>r.hi.x+PAD||p.y<r.lo.y-PAD||p.y>r.hi.y+PAD||p.z<r.lo.z-PAD||p.z>r.hi.z+PAD)continue;const e=Math.exp(-K[r.layer]*Math.max(-.12,r.f(p)));r.layer?b+=e:a+=e}return Math.min(a>1e-12?-Math.log(a)/K[0]:.1,b>1e-12?-Math.log(b)/K[1]:.1,.1)};
const full=p=>{const d=exact(p);return Math.abs(d)<.05?d+relief(p):d};
const grad=(p,h=.003)=>{const g=V();for(const k of ["x","y","z"]){const o=p[k];p[k]=o+h;g[k]=full(p);p[k]=o-h;g[k]-=full(p);p[k]=o}return g.normalize()};
let P0=new Float32Array(pos),I0=new Uint32Array(tri);
const lod=(count,err)=>{const[ix]=MeshoptSimplifier.simplify(I0,P0,3,count*3,err,[]);const re=new Map(),pp=[],ii=new Uint32Array(ix.length);ix.forEach((v,i)=>{if(!re.has(v)){re.set(v,pp.length/3);pp.push(P0[v*3],P0[v*3+1],P0[v*3+2])}ii[i]=re.get(v)});return{p:new Float32Array(pp),i:ii}};
const joints=root.listSkins()[0].listJoints(),ji=new Map(joints.map((j,i)=>[j.getName(),i])),buf=root.listBuffers()[0],skin=root.listSkins()[0];
const ibm=new Float32Array(joints.length*16);joints.forEach((j,i)=>ibm.set(world(j).invert().elements,i*16));
root.listMeshes().forEach(m=>m.dispose());root.listMaterials().forEach(m=>m.dispose());root.listAnimations().forEach(a=>a.dispose());root.listTextures().forEach(t=>t.dispose());
root.listNodes().filter(x=>/^soldier/.test(x.getName())).forEach(x=>x.dispose());
skin.setInverseBindMatrices(doc.createAccessor("ibm",buf).setType("MAT4").setArray(ibm));
const mat=doc.createMaterial(NAME).setRoughnessFactor(.6).setMetallicFactor(0);
const build=(name,{p,i})=>{const c=p.length/3;let nor=new Float32Array(p.length),co=new Float32Array(c*4),uv=new Float32Array(c*2),jo=new Uint8Array(c*4),we=new Float32Array(c*4),v=V(),w=V();
 for(let k=0;k<c;k++){v.fromArray(p,k*3);let g=grad(v);for(let r=0;r<2;r++){v.addScaledVector(g,-Math.max(-.008,Math.min(.008,full(v))))}g=grad(v);v.toArray(p,k*3);g.toArray(nor,k*3);
  let ao=0;for(const h of [.02,.05,.085]){w.copy(v).addScaledVector(g,h);ao+=Math.min(1,Math.max(0,exact(w)/h))/3}ao=.3+.7*Math.min(1,ao*1.05);
  const bw=new Map();let cs=0,cr=0,cg=0,cb=0,cp=0,cv=0;for(const r of prims){const d=r.f(v);if(d>.09)continue;const a=Math.exp(-38*Math.max(d,-.03));bw.set(r.bone,(bw.get(r.bone)||0)+a);const t=Math.exp(-(r.layer?420:260)*Math.max(d,-.02))*(r.layer?6:1);cs+=t;cr+=t*r.col[0];cg+=t*r.col[1];cb+=t*r.col[2];cp+=t*r.gloss;cv+=t*r.vein}
  if(!cs){bw.set("Bip01 Spine",1);cs=1}
  uv.set([cp/cs,cv/cs],k*2);const e=0,m=ao*marks(v,[...bw].sort((a,b)=>b[1]-a[1])[0][0]);co.set([cr/cs*m,cg/cs*m,cb/cs*m,e],k*4);
  const top=[...bw].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=top.reduce((a,b)=>a+b[1],0);top.forEach(([b,a],x)=>{jo[k*4+x]=ji.get(b);we[k*4+x]=a/sum})}
 for(const h of hard){const G=h.g.attributes,o=p.length/3,m=G.position.count;if(/lod1/.test(name)&&h.em<1&&m>300)continue;const cat=(a,b)=>{const r=new a.constructor(a.length+b.length);r.set(a);r.set(b,a.length);return r};
  const C2=new Float32Array(m*4),J2=new Uint8Array(m*4),W2=new Float32Array(m*4),U2=new Float32Array(m*2),K1=G.k;for(let k=0;k<m;k++){v.fromBufferAttribute(G.position,k);w.fromBufferAttribute(G.normal,k);const a=h.em>.5?1:(.35+.65*Math.min(1,Math.max(0,exact(v.clone().addScaledVector(w,.03))/.035)))*(.8+.35*H(Math.round(w.x*4),Math.round(w.y*4),Math.round(w.z*4),2));const kk=K1?K1.getX(k):1;C2.set([h.col[0]*a*kk,h.col[1]*a*kk,h.col[2]*a*kk,Math.min(1,h.em*kk)],k*4);U2.set([h.gloss,0],k*2);J2[k*4]=ji.get(h.bone);W2[k*4]=1}
  p=cat(p,G.position.array);nor=cat(nor,G.normal.array);co=cat(co,C2);uv=cat(uv,U2);jo=cat(jo,J2);we=cat(we,W2);i=cat(i,Uint32Array.from({length:m},(_,k)=>o+k))}
 const A=(t,a)=>doc.createAccessor("",buf).setType(t).setArray(a),pr=doc.createPrimitive().setMaterial(mat).setIndices(A("SCALAR",i)).setAttribute("POSITION",A("VEC3",p)).setAttribute("NORMAL",A("VEC3",nor)).setAttribute("COLOR_0",A("VEC4",co)).setAttribute("TEXCOORD_0",A("VEC2",uv)).setAttribute("JOINTS_0",A("VEC4",jo)).setAttribute("WEIGHTS_0",A("VEC4",we));
 root.listScenes()[0].addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(pr)).setSkin(skin));return i.length/3};
const a=build("alien_lod0",lod(24000,.002)),b=build("alien_lod1",lod(3600,.03));
await doc.transform(prune({keepLeaves:true,keepAttributes:true}));await io.write(`${S}/out/${NAME}.glb`,doc);
console.log(NAME,"raw",tri.length/3,"lod0",a,"lod1",b,"height",bb.max.y.toFixed(2),"hip",nodes["Bip01"].getTranslation()[1].toFixed(3),"joints",joints.length);
