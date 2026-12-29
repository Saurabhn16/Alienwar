// weapon.mjs <swat.glb> <out.glb>: takes bobeer's M4A1 out of the "S.W.A.T. Operator" and turns it to the game's weapon space
// (origin at the pistol grip, +z towards the muzzle, +y up, metres). The magazine stays a separate mesh for reloading.
import {io,M,read,thin,merge,primitive,sheet,save} from "./lib.mjs";import {Document} from "@gltf-transform/core";
const [,,SRC,OUT]=process.argv,SCALE=1.05,src=(await io.read(SRC)).getRoot();
/** Where the magazine hangs; must match MAGAZINE in client/src/character/weapon.ts. */
const MAG=[0,-.02,.1365];
const toWeapon=M([SCALE,0,0,0, 0,0,SCALE,0, 0,-SCALE,0,0, 0,.03,.147,1]);
const CELL={"lambert1.003":[0,0,1024],material:[1024,0,512],material_11:[1536,0,512],material_12:[1024,512,512],material_13:[1536,512,512]},SHARE={material_12:.14,"lambert1.003":.3,material:.4,material_11:.5,material_13:.35};
const doc=new Document(),buf=doc.createBuffer(),scene=doc.createScene(),mat=doc.createMaterial("weapon").setRoughnessFactor(1).setMetallicFactor(1),mats={},body=[],mag=[];
for(const n of src.listNodes()){const p=n.getMesh()?.listPrimitives()[0];if(!p||n.getSkin())continue;const k=p.getMaterial().getName();if(!CELL[k]||n.getParentNode().getName()!=="part_2_low_101")continue;mats[k]=p.getMaterial();
 const o=read(p,toWeapon),[x,y,s]=CELL[k];for(let i=0;i<o.uv.length;i+=2){o.uv[i]=(x+Math.min(.998,Math.max(.002,o.uv[i]))*s)/2048;o.uv[i+1]=(y+Math.min(.998,Math.max(.002,o.uv[i+1]))*s)/1024}
 // Separate the magazine: the pieces between grip and handguard that hang below the receiver.
 const root=[...Array(o.pos.length/3).keys()],find=a=>{while(root[a]!==a)a=root[a]=root[root[a]];return a},same=new Map;
 root.forEach((_,i)=>{const q=[0,1,2].map(e=>o.pos[i*3+e].toFixed(4))+"";same.has(q)?root[find(i)]=find(same.get(q)):same.set(q,i)});
 for(let i=0;i<o.index.length;i+=3){root[find(o.index[i])]=find(o.index[i+1]);root[find(o.index[i+1])]=find(o.index[i+2])}
 const lo={};for(let i=0;i<root.length;i++){const f=find(i);lo[f]??=[9,-9];lo[f][0]=Math.min(lo[f][0],o.pos[i*3+2]);lo[f][1]=Math.max(lo[f][1],o.pos[i*3+2])}
 const isMag=f=>k==="lambert1.003"&&lo[f][0]>.08&&lo[f][1]<.19,A=[],B=[];for(let i=0;i<o.index.length;i+=3)(isMag(find(o.index[i]))?B:A).push(o.index[i],o.index[i+1],o.index[i+2]);
 body.push({...o,index:A,k});if(B.length){const pos=o.pos.slice();for(let i=0;i<pos.length;i++)pos[i]-=MAG[i%3];mag.push({...o,pos,index:B,k})}}
const add=(name,parts,r,e,loose)=>{const o=merge(parts.map(p=>({...p,index:thin(p.index,p.pos,p.uv,p.nor,Math.min(1,r*SHARE[p.k]),e,loose)})));scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive(doc,buf,o,mat))));
 const b=[0,1,2].map(a=>{const v=o.pos.filter((_,i)=>i%3===a);return Math.min(...v).toFixed(3)+".."+Math.max(...v).toFixed(3)});console.log(name,"triangles",o.i.length/3,b.join(" "))};
add("weapon_lod0",body,1,.02,false);add("weapon_lod1",body,.14,.2,true);add("magazine",mag,1,.02,false);
const tex=async(n,f,fill)=>doc.createTexture(n).setImage(new Uint8Array(await sheet(Object.entries(CELL).map(([k,c])=>[f(mats[k]),...c]),2048,1024,fill))).setMimeType("image/png");
mat.setBaseColorTexture(await tex("weapon_c",m=>m.getBaseColorTexture(),"#222")).setNormalTexture(await tex("weapon_n",m=>m.getNormalTexture(),"#8080ff")).setMetallicRoughnessTexture(await tex("weapon_r",m=>m.getMetallicRoughnessTexture(),"#ff9900"));
await save(doc,OUT);
