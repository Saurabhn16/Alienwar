// operator.mjs <operator.glb> <motion.glb> <out.glb>
// Moves the "FSB Operator" (Mixamo rig) onto the game's skeleton and motion capture, drops its insignia and weapon,
// thins it, and packs its materials into one atlas so that a soldier is a single draw call.
// <motion.glb> is the Rocketbox soldier that soldier.mjs and pack.mjs make: only its bones and clips are used.
import {io,V,M,thin,merge,primitive,sheet,save} from "./lib.mjs";import {weldPrimitive} from "@gltf-transform/functions";import * as T from "three";import sharp from "sharp";
const [,,SRC,MOTION,OUT]=process.argv;
const SIZE=0.975; // metres per unit: brings the helmet to 1.83 m, inside the 1.9 m hit box
const FINGERS=["Thumb","Index","Middle","Ring","Pinky"],MAP={Hips:"Pelvis",Spine:"Spine",Spine1:"Spine1",Spine2:"Spine2",Neck:"Neck",Head:"Head",HeadTop_End:"Head"};
for(const [a,b] of [["Left","L"],["Right","R"]]){for(const [x,y] of [["Shoulder","Clavicle"],["Arm","UpperArm"],["ForeArm","Forearm"],["Hand","Hand"],["UpLeg","Thigh"],["Leg","Calf"],["Foot","Foot"],["ToeBase","Toe0"],["Toe_End","Toe0"]])MAP[a+x]=`${b} ${y}`;
 FINGERS.forEach((f,i)=>[1,2,3,4].forEach(k=>MAP[`${a}Hand${f}${k}`]=`${b} Finger${i}${["","1","2","2"][k-1]}`))}
// Atlas cells in pixels, and the share of triangles kept near and far.
const PART={uniform:[0,0,1024,1,.4],helmet:[1024,0,1024,.45,.1],boots:[0,1024,512,.35,.07],gloves:[512,1024,512,1,.6],night_vis_goggles:[1024,1024,512,.4,.08],"pouch.002":[1536,1024,512,.22,.04],face:[0,1536,512,.4,.12],mask:[512,1536,512,1,.3],eyes:[1024,1536,256,.12,.03]};
const src=(await io.read(SRC)).getRoot(),doc=await io.read(MOTION),root=doc.getRoot(),buf=root.listBuffers()[0];

// --- Joints of the model at rest
const skin=src.listSkins()[0],names=skin.listJoints().map(j=>j.getName().replace(/^mixamorig:/,"").replace(/_\d+$/,"")),ibm=skin.getInverseBindMatrices();
const bind=names.map((_,i)=>M(ibm.getElement(i,[])).invert()),at=Object.fromEntries(names.map((n,i)=>[n,V().setFromMatrixPosition(bind[i]).multiplyScalar(SIZE)]));
const parent=Object.fromEntries(skin.listJoints().map((j,i)=>[names[i],names[skin.listJoints().indexOf(j.getParentNode())]]));
const centre=V([at.Hips.x,0,at.Hips.z]);
// --- Joints of the game's skeleton at rest
const node=Object.fromEntries(root.listNodes().filter(n=>/^Bip01/.test(n.getName())).map(n=>[n.getName().replace(/^Bip01 ?/,"")||"Root",n])),want={},turn={};
for(const [k,n] of Object.entries(node)){const m=M(n.getWorldMatrix());want[k]=V().setFromMatrixPosition(m);turn[k]=new T.Quaternion().setFromRotationMatrix(m)}
// --- How far each limb has to turn to stand as that skeleton stands
const swing=(a,b)=>new T.Quaternion().setFromUnitVectors(a.clone().normalize(),b.clone().normalize()),frame=(x,y)=>{const a=x.clone().normalize(),c=a.clone().cross(y).normalize();return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(a,c.clone().cross(a),c))};
const D={},dir=(o,a,b)=>o[b].clone().sub(o[a]);
for(const n of names)D[n]=new T.Quaternion();
for(const [s,b] of [["Left","L"],["Right","R"]]){
 for(const [j,c] of [["Shoulder","Arm"],["Arm","ForeArm"],["ForeArm","Hand"],["UpLeg","Leg"],["Leg","Foot"]])D[s+j]=swing(dir(at,s+j,s+c),dir(want,MAP[s+j],MAP[s+c]));
 const f=(o,h,m,i,p)=>frame(dir(o,h,m),dir(o,i,p));
 D[s+"Hand"]=f(want,`${b} Hand`,`${b} Finger2`,`${b} Finger1`,`${b} Finger4`).multiply(f(at,s+"Hand",s+"HandMiddle1",s+"HandIndex1",s+"HandPinky1").invert());
 // The wrist turns about the forearm; half of that belongs to the forearm, or the sleeve would wring.
 const axis=dir(want,MAP[s+"ForeArm"],MAP[s+"Hand"]).normalize(),rel=D[s+"Hand"].clone().multiply(D[s+"ForeArm"].clone().invert()),tw=2*Math.atan2(V([rel.x,rel.y,rel.z]).dot(axis),rel.w),t=Math.atan2(Math.sin(tw),Math.cos(tw));
 D[s+"ForeArm"].premultiply(new T.Quaternion().setFromAxisAngle(axis,t/2));console.log(s,"wrist twist",(t*57.3).toFixed(0));
 for(const g of FINGERS){let up=D[s+"Hand"];for(const k of [1,2,3]){const a=`${s}Hand${g}${k}`,e=`${s}Hand${g}${k+1}`,to=k<3?dir(want,MAP[a],MAP[e]):null,own=dir(at,a,e).applyQuaternion(up);D[a]=(to?swing(own,to):new T.Quaternion()).multiply(up);up=D[a]}D[`${s}Hand${g}4`]=up}
 const flat=v=>v.setY(0);D[s+"Foot"]=D[s+"ToeBase"]=D[s+"Toe_End"]=swing(flat(dir(at,s+"Foot",s+"ToeBase")),flat(dir(want,`${b} Foot`,`${b} Toe0`)));
}
const pos={};const place=n=>pos[n]??=!parent[n]||n==="Hips"?at[n].clone().sub(centre):place(parent[n]).clone().add(at[n].clone().sub(at[parent[n]]).applyQuaternion(D[parent[n]]));
names.forEach(place);
const move=names.map((n,i)=>new T.Matrix4().compose(pos[n],D[n],V([1,1,1])).multiply(new T.Matrix4().makeTranslation(at[n].clone().negate())).multiply(new T.Matrix4().makeScale(SIZE,SIZE,SIZE)));

// --- Geometry, already standing in the new rest pose
const joints=root.listSkins()[0].listJoints(),slot=names.map(n=>joints.indexOf(node[MAP[n]])),nodesOf=new Map(src.listNodes().map(n=>[n,n]));
const parts=[];let low=Infinity;
for(const n of nodesOf.keys()){const mesh=n.getMesh();if(!mesh)continue;for(const p of mesh.listPrimitives()){
 const kind=p.getMaterial().getName();if(!PART[kind])continue;
 // Rigid pouches hang from a bone of the posed figure.
 let holder=n,rigid=-1,fix;if(!n.getSkin()){while(holder&&!skin.listJoints().includes(holder))holder=holder.getParentNode();holder??=skin.listJoints()[names.indexOf("Spine1")];rigid=skin.listJoints().indexOf(holder);fix=bind[rigid].clone().multiply(M(holder.getWorldMatrix()).invert()).multiply(M(n.getWorldMatrix()))}
 weldPrimitive(p);const P=p.getAttribute("POSITION"),N=p.getAttribute("NORMAL"),U=p.getAttribute("TEXCOORD_0"),J=p.getAttribute("JOINTS_0"),W=p.getAttribute("WEIGHTS_0"),c=P.getCount(),o={kind,index:p.getIndices().getArray(),pos:new Float32Array(c*3),nor:new Float32Array(c*3),uv:new Float32Array(c*2),j:new Uint8Array(c*4),w:new Float32Array(c*4)};
 for(let i=0;i<c;i++){const v=V(P.getElement(i,[])),nn=V(N.getElement(i,[]));if(fix){v.applyMatrix4(fix);nn.transformDirection(fix)}
  const js=fix?[rigid,0,0,0]:J.getElement(i,[]),ws=fix?[1,0,0,0]:W.getElement(i,[]),sum=ws.reduce((a,b)=>a+b)||1,q=V(),r=V(),by=new Map;
  js.forEach((k,e)=>{const w=ws[e]/sum;if(!w)return;q.addScaledVector(v.clone().applyMatrix4(move[k]),w);r.addScaledVector(nn.clone().transformDirection(move[k]),w);const s=slot[k]<0?joints.indexOf(node.Pelvis):slot[k];by.set(s,(by.get(s)??0)+w)});
  r.normalize();low=Math.min(low,q.y);o.pos.set(q.toArray(),i*3);o.nor.set(r.toArray(),i*3);[...by].slice(0,4).forEach(([s,w],e)=>{o.j[i*4+e]=s;o.w[i*4+e]=w});
  const [x,y,s]=PART[kind],[u,t]=U.getElement(i,[]),in_=z=>Math.min(.998,Math.max(.002,z));o.uv.set([(x+in_(u)*s)/2048,(y+in_(t)*s)/2048],i*2)}
 parts.push(o)}}
// --- Bones: same directions as before, new lengths
const world={};for(const [m,b] of Object.entries(MAP))if(pos[m]&&!world[b]&&!/_End|4$/.test(m))world[b]=pos[m].clone().setY(pos[m].y-low);
world.Root=world.Pelvis.clone().add(want.Root).sub(want.Pelvis);
for(const [k,n] of Object.entries(node)){const up=Object.keys(node).find(q=>node[q]===n.getParentNode()),o=up?world[up]:V(),q=up?turn[up].clone().invert():new T.Quaternion();n.setTranslation(world[k].clone().sub(o).applyQuaternion(q).toArray())}
const inv=new Float32Array(joints.length*16);joints.forEach((j,i)=>{const k=j.getName().replace(/^Bip01 ?/,"")||"Root";inv.set(new T.Matrix4().compose(world[k],turn[k],V([1,1,1])).invert().elements,i*16)});

// --- Two levels of detail, one primitive each
const old=root.listMeshes(),oldNodes=root.listNodes().filter(n=>n.getMesh()),oldSkins=root.listSkins();
const body=doc.createSkin("soldier").setInverseBindMatrices(doc.createAccessor("ibm",buf).setType("MAT4").setArray(inv));joints.forEach(j=>body.addJoint(j));
const mat=doc.createMaterial("soldier_operator").setRoughnessFactor(1).setMetallicFactor(0);
[0,1].forEach(lod=>{const o=merge(parts.map(p=>({...p,index:thin(p.index,p.pos,p.uv,p.nor,PART[p.kind][3+lod],lod?.08:.012,!!lod)})));for(let i=1;i<o.pos.length;i+=3)o.pos[i]-=low;
 const name=`soldier_lod${lod}`,n=doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive(doc,buf,o,mat))).setSkin(body),up=oldNodes[0].getParentNode();up?up.addChild(n):root.listScenes()[0].addChild(n);
 console.log(name,"triangles",o.i.length/3,"height",o.pos.reduce((a,b,i)=>i%3===1?Math.max(a,b):a,0).toFixed(3))});
oldNodes.forEach(n=>n.dispose());old.forEach(m=>m.dispose());oldSkins.forEach(s=>s.dispose());

// --- Atlas
const mats=new Map(src.listMaterials().map(m=>[m.getName(),m])),cells=pick=>Object.entries(PART).map(([k,[x,y,s]])=>[pick(mats.get(k)),x,y,s]);
// The source is glossy studio kit. Cloth gets a floor under its roughness and everything a little dust.
const DULL={uniform:.86,helmet:.62,boots:.75,gloves:.7,"pouch.002":.85,face:.55,mask:.85,night_vis_goggles:.45,eyes:.2};
async function weathered(png,rough){const {data:d,info}=await sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true});
 for(const [k,[x,y,s]] of Object.entries(PART))for(let j=y;j<y+s;j++)for(let i=x;i<x+s;i++){const o=(j*info.width+i)*3;
  if(rough){d[o+1]=Math.max(d[o+1],DULL[k]*255);d[o+2]=0}
  else if(k!=="face"&&k!=="eyes"){const l=d[o]*.3+d[o+1]*.59+d[o+2]*.11,dust=[108,98,82];for(let c=0;c<3;c++)d[o+c]=((d[o+c]*.78+l*.22)*.8)*.9+dust[c]*.1}}
 return sharp(d,{raw:{width:info.width,height:info.height,channels:3}}).png().toBuffer()}
const tex=async(n,p)=>doc.createTexture(n).setImage(new Uint8Array(await p)).setMimeType("image/png");
mat.setBaseColorTexture(await tex("soldier_c",weathered(await sheet(cells(m=>m.getBaseColorTexture()),2048,2048,"#222"),false))).setNormalTexture(await tex("soldier_n",sheet(cells(m=>m.getNormalTexture()),2048,2048,"#8080ff")))
 .setMetallicRoughnessTexture(await tex("soldier_r",sharp(await weathered(await sheet(cells(m=>m.getMetallicRoughnessTexture()),2048,2048,"#ff9900"),true)).resize(1024,1024).png().toBuffer()));
await save(doc,OUT);
