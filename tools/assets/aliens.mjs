// Sculpts original creatures as smooth distance fields on the soldier's skeleton. usage: sculpt.mjs <root> <name>
import {NodeIO} from "@gltf-transform/core";import {ALL_EXTENSIONS} from "@gltf-transform/extensions";import {prune} from "@gltf-transform/functions";
import {MeshoptSimplifier} from "meshoptimizer";import * as T from "three";
const [,,S,NAME]=process.argv;await MeshoptSimplifier.ready;
const V=(x,y,z)=>new T.Vector3(x,y,z),hex=h=>{const c=new T.Color(h);return[c.r,c.g,c.b]};
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),doc=await io.read(S+"/out/soldier.glb"),root=doc.getRoot();
const nodes=Object.fromEntries(root.listNodes().map(n=>[n.getName(),n]));

/** Bone length multipliers and extra offsets give each species its own proportions. */
const P={
 arcmantle:{thigh:.86,calf:.84,spine:.98,neck:.6,up:1.02,fore:1.14,clav:1.3,hip:1.25,hand:1.25},
 hollowmere:{thigh:1.12,calf:1.14,spine:1.05,neck:1.25,up:1.1,fore:1.2,clav:.95,hip:.8,hand:1.3},
 skirr:{thigh:1.06,calf:1.2,spine:.92,neck:1.15,up:.94,fore:1.05,clav:.9,hip:.95,hand:.95},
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

const prims=[];let col=[.5,.5,.5],em=0,layer=0;
const paint=(c,e=0,l=0)=>{col=hex(c);em=e;layer=l};
const add=(bone,f,lo,hi)=>prims.push({bone:"Bip01 "+bone,f,lo,hi,col,em,layer});
const box=(ps,r)=>{const b=new T.Box3().setFromPoints(ps).expandByScalar(r);return[b.min,b.max]};
const hard=[];const solid=(bone,g,m)=>{g=g.toNonIndexed();g.applyMatrix4(m);hard.push({bone:"Bip01 "+bone,g,col,em})};
/** Tapered limb or muscle. */
function cap(bone,a,b,ra,rb=ra){const ab=b.clone().sub(a),L=ab.lengthSq()||1e-9,q=V();add(bone,p=>{q.copy(p).sub(a);const h=Math.max(0,Math.min(1,q.dot(ab)/L));return q.addScaledVector(ab,-h).length()-(ra+(rb-ra)*h)},...box([a,b],Math.max(ra,rb)))}
/** Ellipsoid, optionally turned (radians). */
function ell(bone,c,r,e=[0,0,0]){if(em>=1)return solid(bone,new T.SphereGeometry(1,12,8),new T.Matrix4().compose(c,new T.Quaternion().setFromEuler(new T.Euler(...e)),V(...r)));const m=new T.Quaternion().setFromEuler(new T.Euler(...e)).invert(),q=V(),k=Math.min(...r);add(bone,p=>{q.copy(p).sub(c).applyQuaternion(m);const u=Math.hypot(q.x/r[0],q.y/r[1],q.z/r[2]),g=Math.hypot(q.x/r[0]**2,q.y/r[1]**2,q.z/r[2]**2);return u<1e-6?-k:u*(u-1)/g},...box([c],Math.max(...r)))}
/** Six-sided column with a flat, tilted end. */
function hexa(bone,a,b,r,tw=0){const ax=b.clone().sub(a),h=ax.length(),g=new T.CylinderGeometry(r*.8,r*.98,h,6,1).toNonIndexed(),P=g.attributes.position;
 for(let i=0;i<P.count;i++)if(P.getY(i)>0)P.setY(i,P.getY(i)+P.getX(i)*.45);const cap=new T.CylinderGeometry(r*.55,r*.8,r*.2,6,1).toNonIndexed(),Q=cap.attributes.position;for(let i=0;i<Q.count;i++)Q.setY(i,Q.getY(i)+h/2+r*.1+Q.getX(i)*.45);
 const m=new T.Matrix4().compose(a.clone().add(b).multiplyScalar(.5),new T.Quaternion().setFromUnitVectors(V(0,1,0),ax.normalize()).multiply(new T.Quaternion().setFromAxisAngle(V(0,1,0),tw)),V(1,1,1));
 for(const x of [g,cap]){x.computeVertexNormals();solid(bone,x,m)}}
function ring(bone,c,dir,R,r){solid(bone,new T.TorusGeometry(R,r,6,18),new T.Matrix4().compose(c,new T.Quaternion().setFromUnitVectors(V(0,0,1),dir),V(1,1,1)))}
function _hexaField(bone,a,b,r,tw=0){const ax=b.clone().sub(a),h=ax.length()/2,c=a.clone().add(b).multiplyScalar(.5),m=new T.Quaternion().setFromUnitVectors(ax.normalize(),V(0,1,0)),q=V();
 add(bone,p=>{q.copy(p).sub(c).applyQuaternion(m);let d=-9;for(let i=0;i<3;i++){const t=tw+i*Math.PI/3;d=Math.max(d,Math.abs(q.x*Math.cos(t)+q.z*Math.sin(t))-r)}return Math.max(d,Math.abs(q.y+q.x*.25)-h)},...box([a,b],r*1.3))}
const both=f=>{for(const s of ["L","R"]){const sg=(s==="L"?1:-1)*side;f(s,sg,n=>J(s+" "+n))}};
const at=(v,x,y,z)=>v.clone().add(V(x,y,z)),mix=(a,b,t)=>a.clone().lerp(b,t);
function hands(r,claw=0){both((s,sg,j)=>{const h=j("Hand"),d=j("Finger2").clone().sub(h);ell(s+" Hand",h.clone().addScaledVector(d,.55),[r*2.1,d.length()*.55,r*2.4],[0,0,sg*.75]);cap(s+" Hand",h,h.clone().addScaledVector(d,.8),r*1.7,r*1.9);
 const L0=layer;layer=1;for(const f of [0,1,2,3,4]){const a=j("Finger"+f),b=j(`Finger${f}1`),c=j(`Finger${f}2`),e=c.clone().add(c.clone().sub(b).multiplyScalar(1+claw));cap(`${s} Finger${f}`,a,b,r,r*.92);cap(`${s} Finger${f}1`,b,c,r*.92,r*.82);cap(`${s} Finger${f}2`,c,e,r*.82,claw?r*.25:r*.6)}layer=L0})}
function legs(t,c,a,toe){both((s,sg,j)=>{const th=j("Thigh"),k=j("Calf"),f=j("Foot"),o=j("Toe0");cap(s+" Thigh",at(th,0,.02,0),k,t,c*1.02);ell(s+" Thigh",mix(th,k,.38).add(V(0,0,t*.35)),[t*.8,.19,t*.75]);
 cap(s+" Calf",k,f,c*.9,a); for(const q of [-1,1]){ell(s+" Thigh",mix(th,k,.68).add(V(q*t*.45,0,t*.5)),[t*.36,.085,t*.34]);ell(s+" Calf",mix(k,f,.26).add(V(q*c*.42,0,-c*.6)),[c*.45,.1,c*.45])}ell(s+" Calf",at(k,0,0,c*.75),[c*.5,.045,c*.35]);
 ell(s+" Calf",mix(k,f,.3).add(V(0,0,-c*.45)),[c*.86,.13,c*.8]);cap(s+" Foot",at(f,0,-.01,-.03),at(o,0,-.01,0),a*1.1,toe);cap(s+" Toe0",at(o,0,-.01,0),at(o,0,-.022,.07),toe,toe*.72)})}
const hip=J("Pelvis"),s0=J("Spine"),s1=J("Spine1"),s2=J("Spine2"),nk=J("Neck"),hd=J("Head");

const D={
arcmantle(){
 const hide="#4a2918",belly="#8a673c",cer="#d8cfba",glow="#ff9a2e";
 paint(hide);legs(.125,.088,.062,.055);ell("Pelvis",hip,[.21,.15,.17]);ell("Spine",at(s0,0,.02,.0),[.235,.17,.185]);ell("Spine1",at(s1,0,.03,-.01),[.255,.17,.2]);ell("Spine2",at(s2,0,.05,-.03),[.29,.19,.21]);
 paint(belly);ell("Spine",at(s0,0,.02,.09),[.16,.16,.13]);ell("Spine1",at(s1,0,.02,.1),[.18,.14,.12]);ell("Spine2",at(s2,0,.0,.1),[.19,.13,.11]);
 paint(hide);ell("Spine2",at(nk,0,-.03,-.04),[.2,.12,.15]);cap("Neck",nk,at(hd,0,.03,.05),.12,.12);
 // Broad flat skull with a heavy jaw
 ell("Head",at(hd,0,.09,.07),[.165,.085,.15]);paint(belly);ell("Head",at(hd,0,.035,.1),[.14,.055,.125]);paint(hide);ell("Head",at(hd,0,.135,.02),[.12,.06,.13]);
 both((s,sg,j)=>{paint(hide);const a=j("UpperArm"),e=j("Forearm"),h=j("Hand");ell("Spine2",at(s2,sg*.15,.05,.06),[.13,.1,.1]);cap(s+" Clavicle",at(nk,sg*.06,-.03,-.01),a,.11,.115);ell(s+" UpperArm",a,[.12,.12,.12]);cap(s+" UpperArm",a,e,.088,.075);cap(s+" Forearm",e,h,.085,.066);ell(s+" Forearm",mix(e,h,.42),[.1,.13,.1],[0,0,sg*.75]);
  paint(cer,0,1);const ax=h.clone().sub(e).normalize();for(const t of [.3,.48,.66,.84]){const c=mix(e,h,t);ring(s+" Forearm",c,ax,.092-t*.02,.0115)}
  paint(glow,1,1);for(const [x,y,z,r] of [[.075,.115,.185,.017],[.112,.095,.15,.014]])ell("Head",at(hd,sg*x,y,z),[r,r,r]);
  paint(glow,1,1);ell(s+" Forearm",mix(e,h,.57),[.062,.03,.062])});
 paint(hide);hands(.021);
 // Fan of insulated coil rods
 for(const [x,l,b] of [[0,.5,-.35],[.13,.44,-.32],[-.13,.44,-.32],[.25,.32,-.25],[-.25,.32,-.25]]){const a=at(s2,x*.75,.1,-.15),dir=V(x*1.7,1,b*1.5).normalize(),e=a.clone().addScaledVector(dir,l);
  paint("#3a2a22",0,1);cap("Spine2",a,e,.03,.018);paint(cer,0,1);for(let t=.26;t<.9;t+=.085){const c=mix(a,e,t);ring("Spine2",c,dir,.034-t*.012,.013)}paint(glow,1,1);ell("Spine2",e,[.03,.03,.03])}
 paint(glow,1,1);for(let i=0;i<3;i++)ell("Spine1",at(s1,0,.09-i*.075,.215-i*.006),[.05-i*.008,.011,.02]);
},
hollowmere(){
 const skin="#0d2429",pale="#2f5f5e",glow="#ff4fae",veil="#141b2c";
 paint(skin);legs(.072,.05,.036,.032);ell("Pelvis",hip,[.115,.12,.09]);ell("Spine",s0,[.1,.13,.08]);ell("Spine1",s1,[.115,.14,.095]);ell("Spine2",at(s2,0,.05,0),[.165,.15,.115]);
 paint(pale);for(let i=0;i<4;i++)ell(i<2?"Spine1":"Spine2",at(s1,0,-.03+i*.065,.075+i*.006),[.085+i*.012,.016,.035]);
 paint(skin);cap("Neck",at(nk,0,-.03,0),at(hd,0,.02,.02),.05,.045);
 // Long skull under a manta-like crest
 ell("Head",at(hd,0,.11,.05),[.075,.135,.1],[.25,0,0]);paint(pale);ell("Head",at(hd,0,.03,.1),[.045,.07,.045],[.4,0,0]);paint(skin);
 ell("Head",at(hd,0,.205,-.03),[.27,.028,.13],[.5,0,0]);ell("Head",at(hd,0,.2,-.13),[.05,.03,.2],[.55,0,0]);
 both((s,sg,j)=>{paint(skin);const a=j("UpperArm"),e=j("Forearm"),h=j("Hand");ell("Head",at(hd,sg*.25,.2,-.09),[.13,.018,.055],[.5,sg*.5,sg*.3]);
  cap(s+" Clavicle",at(nk,sg*.03,-.04,0),a,.052,.06);cap(s+" UpperArm",a,e,.05,.038);cap(s+" Forearm",e,h,.044,.03);
  paint(glow,1,1);for(let i=0;i<3;i++)ell("Head",at(hd,sg*(.028+i*.018),.1+i*.034,.143-i*.012),[.0105,.013,.012]);
  for(const t of [.25,.45,.65,.85])ell(s+" Forearm",mix(e,h,t).add(V(sg*.012,0,.038-t*.006)),[.0085,.0085,.008]);for(const t of [.3,.5,.7])ell(s+" Thigh",mix(j("Thigh"),j("Calf"),t).add(V(sg*.045,0,.045)),[.009,.013,.012]);
  // Ragged veils from the shoulders and hips
  paint(veil,0,0);for(const [x,z,l,b] of [[.15,-.07,.62,"Spine2"],[.07,-.115,.86,"Spine2"],[.1,-.06,.6,"Pelvis"]]){const t=b==="Pelvis"?at(hip,sg*x,.02,z):at(s2,sg*x,.08,z);cap(b,t,at(t,sg*.03,-l*.5,-.05),.036,.03);cap(b,at(t,sg*.03,-l*.5,-.05),at(t,sg*.05,-l,-.04),.03,.007)}
 });
 paint(skin);hands(.0125,.9);paint(glow,1,1);for(let i=0;i<5;i++)ell("Spine2",at(s1,0,.27-i*.05,.112-i*.004),[.009,.014,.012]);
},
skirr(){
 const fur="#7d3516",dark="#23110c",cream="#b7a37c",glow="#d8ff5a";
 paint(fur);legs(.108,.066,.04,.036);ell("Pelvis",hip,[.15,.12,.12]);ell("Spine",s0,[.12,.13,.095]);ell("Spine1",at(s1,0,0,.005),[.135,.13,.11]);ell("Spine2",at(s2,0,.03,.01),[.17,.15,.14]);
 paint(cream);ell("Spine2",at(s2,0,-.01,.09),[.1,.13,.07]);ell("Spine",at(s0,0,.06,.055),[.075,.16,.055]);
 paint(fur);cap("Neck",at(nk,0,-.04,-.01),at(hd,0,.03,.02),.066,.058);
 // Narrow wedge of a head
 ell("Head",at(hd,0,.1,.03),[.082,.09,.115],[.15,0,0]);cap("Head",at(hd,0,.085,.08),at(hd,0,.045,.185),.056,.026);paint(cream);cap("Head",at(hd,0,.045,.07),at(hd,0,.02,.165),.04,.02);
 both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm"),h=j("Hand"),k=j("Calf"),f=j("Foot"),th=j("Thigh");
  paint(fur);cap(s+" Clavicle",at(nk,sg*.03,-.04,0),a,.066,.07);cap(s+" UpperArm",a,e,.06,.046);cap(s+" Forearm",e,h,.05,.034);
  paint(dark);cap("Head",at(hd,sg*.05,.15,0),at(hd,sg*.12,.25,-.2),.034,.022);cap("Head",at(hd,sg*.12,.25,-.2),at(hd,sg*.15,.24,-.36),.022,.006);
  cap(s+" Forearm",mix(e,h,.15),mix(e,h,.1).add(V(sg*.03,.05,-.17)),.03,.006);cap(s+" Forearm",mix(e,h,.4),mix(e,h,.35).add(V(sg*.02,.03,-.12)),.024,.005);
  cap(s+" Calf",mix(k,f,.12),mix(k,f,.0).add(V(0,.06,-.17)),.034,.006);cap(s+" Foot",at(f,0,0,-.03),at(f,0,.05,-.13),.026,.006);
  paint(glow,1,1);ell("Head",at(hd,sg*.058,.108,.112),[.013,.012,.027],[0,sg*.45,sg*.35]);ell(s+" Calf",mix(k,f,.5).add(V(sg*.05,0,.008)),[.01,.075,.012])});
 paint(dark);cap("Spine2",at(s2,0,.1,-.1),at(s2,0,.13,-.26),.04,.007);cap("Spine1",at(s1,0,.08,-.09),at(s1,0,.09,-.22),.034,.006);cap("Spine",at(s0,0,.05,-.07),at(s0,0,.05,-.17),.03,.006);
 paint(dark);hands(.0155,.5);
},
basaltor(){
 const rock="#2b2a2c",lite="#4a4644",geo="#ff5f86",geoD="#8a2f55";
 paint(rock);legs(.135,.105,.09,.075);ell("Pelvis",hip,[.22,.15,.17]);ell("Spine",at(s0,0,.02,0),[.21,.17,.165]);ell("Spine1",at(s1,0,.03,0),[.26,.18,.2]);ell("Spine2",at(s2,0,.05,0),[.35,.2,.225]);
 cap("Neck",nk,at(hd,0,.03,.04),.12,.1);paint(lite);ell("Head",at(hd,0,.07,.07),[.1,.1,.105]);
 paint(lite,0,1);hexa("Head",at(hd,0,.085,.0),at(hd,0,.145,.15),.062,.5);hexa("Head",at(hd,0,-.01,.09),at(hd,0,.025,.16),.05,.1);
 both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm"),h=j("Hand"),k=j("Calf"),f=j("Foot"),th=j("Thigh"),ax=h.clone().sub(e).normalize();
  paint(rock);cap(s+" Clavicle",at(nk,sg*.08,-.05,0),a,.14,.14);ell(s+" UpperArm",a,[.155,.15,.155]);cap(s+" UpperArm",a,e,.108,.092);cap(s+" Forearm",e,h,.105,.115);
  // Columns stacked over shoulders, forearms and shins
  [[.0,.17,-.02,.066],[.1,.12,.02,.058],[-.09,.16,-.07,.056],[.03,.13,-.13,.056],[.03,.12,.09,.052],[.15,.04,-.06,.05]].forEach(([x,l,z,r],i)=>{paint(i%2?lite:rock,0,1);const b=at(a,sg*x,.02,z);hexa(s+" UpperArm",b,at(b,sg*(.05+x*.5),l+.06,z*.35),r,i*.4)});
  for(let i=0;i<5;i++){const t=i/5*Math.PI*2,u=V(0,0,1).cross(ax).normalize(),w=ax.clone().cross(u),o=u.multiplyScalar(Math.cos(t)*.085).add(w.multiplyScalar(Math.sin(t)*.085));paint(i%2?rock:lite,0,1);hexa(s+" Forearm",mix(e,h,.18+(i%3)*.07).add(o),mix(e,h,.92+(i%2)*.1).add(o),.046,i)}
  paint(lite,0,1);hexa(s+" Calf",mix(k,f,-.08).add(V(0,0,.07)),mix(k,f,.75).add(V(0,0,.062)),.062,.3);hexa(s+" Thigh",mix(th,k,.15).add(V(sg*.09,0,.05)),mix(th,k,.7).add(V(sg*.06,0,.055)),.06,.6);
  paint(geo,1,1);ell(s+" Forearm",mix(e,h,.6).add(V(0,0,.115)),[.03,.07,.03],[0,0,sg*.75]);ell("Head",at(hd,sg*.042,.075,.168),[.019,.0095,.014],[0,0,sg*.25])});
 paint(rock,0,1);[[0,.02,.3,.075],[.13,0,.22,.068],[-.13,0,.24,.068],[.07,-.1,.2,.06],[-.07,-.1,.2,.06]].forEach(([x,y,l,r],i)=>{paint(i%2?lite:rock,0,1);const b=at(s2,x,y,-.12);hexa("Spine2",b,at(b,x*.7,l*.85,-l*.55),r,i*.5)});
 // Split chest geode
 paint(geoD,.25,1);ell("Spine2",at(s2,0,.0,.2),[.1,.125,.05],[0,0,.25]);paint(geo,1,1);[[0,.05,.0],[.04,-.02,.5],[-.035,-.03,-.5],[.01,-.075,.2],[-.03,.04,.8]].forEach(([x,y,t])=>{const b=at(s2,x,y,.2);hexa("Spine2",b,at(b,Math.sin(t)*.04,Math.cos(t)*.03,.06),.018,t)});
 paint(lite,0,1);both((s,sg)=>{hexa("Spine2",at(s2,sg*.17,.1,.14),at(s2,sg*.2,-.02,.2),.085,.2);hexa("Spine1",at(s1,sg*.1,.08,.14),at(s1,sg*.09,-.04,.185),.062,.7)});
 paint(rock);hands(.036);
}};
const torso=(w,d,k=1)=>both((s,sg,j)=>{const a=j("UpperArm"),e=j("Forearm");ell("Spine2",at(s2,sg*w*.42,.045,d),[w*.42,.075*k,.05],[0,0,sg*-.25]);ell("Spine2",at(s2,sg*w*.5,.02,-d*.85),[w*.36,.13,.05]);for(let i=0;i<3;i++)ell(i?"Spine1":"Spine",at(s0,sg*w*.2,.04+i*.075,d*.93),[w*.17,.034,.035]);
 ell(s+" UpperArm",mix(a,e,.55).add(V(0,0,w*.18)),[w*.2,.085,w*.2]);ell(s+" UpperArm",mix(a,e,.5).add(V(0,0,-w*.18)),[w*.19,.1,w*.19])});
D[NAME]();
if(NAME==="skirr"){paint("#7d3516");torso(.17,.115);paint("#23110c")}if(NAME==="hollowmere"){paint("#0d2429");torso(.15,.082,.8)}if(NAME==="arcmantle"){paint("#4a2918");both((s,sg,j)=>{ell("Spine2",at(s2,sg*.15,.02,-.17),[.12,.13,.06]);ell(s+" UpperArm",mix(j("UpperArm"),j("Forearm"),.5).add(V(0,0,.045)),[.065,.1,.06])})}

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
const relief={arcmantle:p=>{const[e]=cells(p,.036);return -.0042*Math.min(1,e*2.6)+.002},hollowmere:p=>.0022*Math.sin(p.y*170+vn(p.x*20,p.y*9,p.z*20)*5),skirr:p=>.0016*(vn(p.x*60,p.y*22,p.z*60)-.5)*2,basaltor:p=>{const[e,h]=cells(p,.085);return .013*Math.exp(-e*9)-.009*h}}[NAME];
/** Painted markings, multiplied into the base colour. */
const marks={arcmantle:p=>{const[e,h]=cells(p,.036);return(.55+.45*Math.min(1,e*3))*(.8+.4*h)*(.75+.5*vn(p.x*7,p.y*7,p.z*7))},
 hollowmere:p=>.55+.9*vn(p.x*11,p.y*6,p.z*11)**2*1.6,
 skirr:(p,b)=>{const limb=/Thigh|Calf|UpperArm|Forearm|Spine|Pelvis/.test(b),back=Math.max(0,Math.min(1,.62-p.z*4)),w=Math.sin(p.y*(/Arm|arm/.test(b)?95:72)+Math.abs(p.x)*22+vn(p.x*9,p.y*6,p.z*9)*4.5);return(limb&&w>.38?1-.82*Math.min(1,(w-.38)*6)*(/Spine|Pelvis/.test(b)?back:1):1)*(.8+.4*vn(p.x*25,p.y*25,p.z*25))},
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
const build=(name,{p,i})=>{const c=p.length/3;let nor=new Float32Array(p.length),co=new Float32Array(c*4),jo=new Uint8Array(c*4),we=new Float32Array(c*4),v=V(),w=V();
 for(let k=0;k<c;k++){v.fromArray(p,k*3);let g=grad(v);for(let r=0;r<2;r++){v.addScaledVector(g,-Math.max(-.008,Math.min(.008,full(v))))}g=grad(v);v.toArray(p,k*3);g.toArray(nor,k*3);
  let ao=0;for(const h of [.02,.05,.085]){w.copy(v).addScaledVector(g,h);ao+=Math.min(1,Math.max(0,exact(w)/h))/3}ao=.3+.7*Math.min(1,ao*1.05);
  const bw=new Map();let cs=0,cr=0,cg=0,cb=0,ce=0;for(const r of prims){const d=r.f(v);if(d>.09)continue;const a=Math.exp(-38*Math.max(d,-.03));bw.set(r.bone,(bw.get(r.bone)||0)+a);const t=Math.exp(-(r.layer?420:260)*Math.max(d,-.02))*(r.layer?6:1);cs+=t;cr+=t*r.col[0];cg+=t*r.col[1];cb+=t*r.col[2];ce+=t*r.em}
  if(!cs){bw.set("Bip01 Spine",1);cs=1}
  const e=0,m=ao*marks(v,[...bw].sort((a,b)=>b[1]-a[1])[0][0]);co.set([cr/cs*m,cg/cs*m,cb/cs*m,e],k*4);
  const top=[...bw].sort((a,b)=>b[1]-a[1]).slice(0,4),sum=top.reduce((a,b)=>a+b[1],0);top.forEach(([b,a],x)=>{jo[k*4+x]=ji.get(b);we[k*4+x]=a/sum})}
 for(const h of hard){const G=h.g.attributes,o=p.length/3,m=G.position.count;if(/lod1/.test(name)&&h.em<1&&m>300)continue;const cat=(a,b)=>{const r=new a.constructor(a.length+b.length);r.set(a);r.set(b,a.length);return r};
  const C2=new Float32Array(m*4),J2=new Uint8Array(m*4),W2=new Float32Array(m*4);for(let k=0;k<m;k++){v.fromBufferAttribute(G.position,k);w.fromBufferAttribute(G.normal,k);const a=h.em?1:(.35+.65*Math.min(1,Math.max(0,exact(v.clone().addScaledVector(w,.03))/.035)))*(.8+.35*H(Math.round(w.x*4),Math.round(w.y*4),Math.round(w.z*4),2));C2.set([h.col[0]*a,h.col[1]*a,h.col[2]*a,h.em],k*4);J2[k*4]=ji.get(h.bone);W2[k*4]=1}
  p=cat(p,G.position.array);nor=cat(nor,G.normal.array);co=cat(co,C2);jo=cat(jo,J2);we=cat(we,W2);i=cat(i,Uint32Array.from({length:m},(_,k)=>o+k))}
 const A=(t,a)=>doc.createAccessor("",buf).setType(t).setArray(a),pr=doc.createPrimitive().setMaterial(mat).setIndices(A("SCALAR",i)).setAttribute("POSITION",A("VEC3",p)).setAttribute("NORMAL",A("VEC3",nor)).setAttribute("COLOR_0",A("VEC4",co)).setAttribute("JOINTS_0",A("VEC4",jo)).setAttribute("WEIGHTS_0",A("VEC4",we));
 root.listScenes()[0].addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(pr)).setSkin(skin));return i.length/3};
const a=build("alien_lod0",lod(24000,.002)),b=build("alien_lod1",lod(3600,.03));
await doc.transform(prune({keepLeaves:true}));await io.write(`${S}/out/${NAME}.glb`,doc);
console.log(NAME,"raw",tri.length/3,"lod0",a,"lod1",b,"height",bb.max.y.toFixed(2),"hip",nodes["Bip01"].getTranslation()[1].toFixed(3),"joints",joints.length);
