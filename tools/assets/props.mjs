// props.mjs <objaverse folder> <out folder> [name...]: cuts, scales, thins and compresses street props.
// Every prop ends up in metres, standing on y = 0, centred, with its length along z.
import {io,V,M,read,thin,merge,primitive,save} from "./lib.mjs";import {Document} from "@gltf-transform/core";import {textureCompress} from "@gltf-transform/functions";import sharp from "sharp";import * as T from "three";import fs from "fs";
const [,,SRC,OUT,...only]=process.argv;
/** size: metres along `axis`; tris: limit; keep/drop: node names; crop: box to keep, before scaling; square: turn it straight; yaw: extra turn. */
const PROPS={
 burnt_car:{id:"302b06d2",size:4.5,axis:2,tris:16000,tex:1024,drop:/Material/,crop:[[-3.35,.62,-6.95],[3.2,9,6.15]]},
 vaz_2104:{id:"ba563a31",size:4.3,axis:2,tris:11000,tex:1024,dull:.6},
 necro_car:{id:"ca52dbab",size:4.6,axis:2,tris:13000,tex:512,drop:/Chain/,square:true,dull:.6},
 ural_4320:{id:"f953c51a",size:7.4,axis:2,tris:9000,tex:1024},
 dumpster:{id:"15e01b41",size:2,axis:0,tris:2500,tex:1024},
 utility_pole:{id:"a76b68b8",size:8.6,axis:1,tris:2600,tex:512,keepX:[2,15],drop:/Wire/},
 stop_sign:{id:"2225bb40",size:2.6,axis:1,tris:1600,tex:512},
 road_closed:{id:"0b8e907e",size:1.7,axis:0,tris:2400,tex:512},
 traffic_cone:{id:"23c4dfca",size:.62,axis:1,tris:400,tex:256,keep:/^Object_10$/},
 painted_barrier:{id:"23c4dfca",size:1.9,axis:0,tris:700,tex:512,keep:/^Object_7$/},
 blast_wall:{id:"23c4dfca",size:3.1,axis:1,tris:260,tex:512,keep:/^Object_11$/},
 blast_wall_painted:{id:"23c4dfca",size:3.1,axis:1,tris:260,tex:512,keep:/^Object_12$/},
 // From Poly Haven, in the folder beside
 manhole:{file:"../polyhaven/water_manhole_cover/water_manhole_cover.gltf",size:.8,axis:0,tris:900,tex:512},
 grass_a:{file:"../polyhaven2/grass_medium_02/m.gltf",size:.34,axis:1,tris:250,tex:512,keep:/_c$/,cut:.35},
 grass_b:{file:"../polyhaven2/grass_medium_02/m.gltf",size:.22,axis:1,tris:200,tex:512,keep:/_a$/,cut:.35},
 grass_c:{file:"../polyhaven2/grass_medium_02/m.gltf",size:.3,axis:1,tris:280,tex:512,keep:/_e$/,cut:.35},
 shrub:{file:"../polyhaven2/shrub_02/m.gltf",size:.75,axis:1,tris:1500,tex:512,keep:/_d$/,cut:.4},
 branch:{file:"../polyhaven2/dry_branches_medium_01/m.gltf",size:1.3,axis:2,tris:500,tex:256,keep:/_b$/},
 cardboard:{file:"../polyhaven2/cardboard_box_01/m.gltf",size:.42,axis:0,tris:500,tex:512},
 wheel_rim:{file:"../polyhaven2/rusted_wheel_rim_01/m.gltf",size:.46,axis:0,tris:900,tex:256},
};
for(const [name,s] of Object.entries(PROPS)){if(only.length&&!only.includes(name))continue;
 const src=await io.read(`${SRC}/${s.file??fs.readdirSync(SRC).find(d=>d.startsWith(s.id))+"/m.glb"}`),groups=new Map;
 for(const n of src.getRoot().listNodes()){if(!n.getMesh()||(s.keep&&!s.keep.test(n.getName()))||s.drop?.test(n.getName()))continue;
  for(const p of n.getMesh().listPrimitives()){if(p.getMode()!==4)continue;const o=read(p,M(n.getWorldMatrix()));
   if(s.keepX){const x=o.pos[0];if(x<s.keepX[0]||x>s.keepX[1])continue}
   if(s.crop){const inside=i=>[0,1,2].every(a=>o.pos[i*3+a]>=s.crop[0][a]&&o.pos[i*3+a]<=s.crop[1][a]),k=[];for(let i=0;i<o.index.length;i+=3)if(inside(o.index[i])&&inside(o.index[i+1])&&inside(o.index[i+2]))k.push(o.index[i],o.index[i+1],o.index[i+2]);o.index=k}
   const m=p.getMaterial();(groups.get(m)??groups.set(m,[]).get(m)).push(o)}}
 let turn=0;const each=f=>{for(const g of groups.values())for(const o of g)for(const i of new Set(o.index))f(o,i)};
 if(s.square){// the turn that makes the footprint smallest
  let best=Infinity;const pts=[];each((o,i)=>{if(i%7===0)pts.push([o.pos[i*3],o.pos[i*3+2]])});for(let a=-90;a<90;a+=.5){const c=Math.cos(a/57.2958),z=Math.sin(a/57.2958);let x0=9e9,x1=-9e9,z0=9e9,z1=-9e9;for(const [x,y] of pts){const u=x*c+y*z,v=-x*z+y*c;x0=Math.min(x0,u);x1=Math.max(x1,u);z0=Math.min(z0,v);z1=Math.max(z1,v)}const area=(x1-x0)*(z1-z0)+(x1-x0>z1-z0?1e9:0);if(area<best){best=area;turn=a/57.2958}}}
 const lo=V([9e9,9e9,9e9]),hi=V([-9e9,-9e9,-9e9]),R=new T.Matrix4().makeRotationY(turn);each((o,i)=>{const v=V(o.pos.subarray(i*3,i*3+3)).applyMatrix4(R);lo.min(v);hi.max(v)});
 const k=s.size/hi.clone().sub(lo).getComponent(s.axis),m=new T.Matrix4().makeScale(k,k,k).multiply(new T.Matrix4().makeTranslation(-(lo.x+hi.x)/2,-lo.y,-(lo.z+hi.z)/2)).multiply(R);
 let total=0;for(const g of groups.values())for(const o of g){total+=o.index.length/3;const nor=new T.Matrix3().getNormalMatrix(R);for(let i=0;i<o.pos.length;i+=3){o.pos.set(V(o.pos.subarray(i,i+3)).applyMatrix4(m).toArray(),i);o.nor.set(V(o.nor.subarray(i,i+3)).applyMatrix3(nor).toArray(),i)}}
 const scene=src.getRoot().listScenes()[0],buf=src.getRoot().listBuffers()[0];let tris=0;for(const n of src.getRoot().listNodes())n.dispose();for(const x of src.getRoot().listMeshes())x.dispose();
 const mesh=src.createMesh(name);for(const [mt,g] of groups){const all=merge(g),o={index:all.i,pos:Float32Array.from(all.pos),nor:Float32Array.from(all.nor),uv:Float32Array.from(all.uv)},out=merge([{...o,index:thin(o.index,o.pos,o.uv,o.nor,Math.min(1,s.tris/total),.03,total/s.tris>8,!!s.crop)}]);if(!out.i.length)continue;tris+=out.i.length/3;mesh.addPrimitive(primitive(src,buf,out,mt))}
 scene.addChild(src.createNode(name).setMesh(mesh));const d=hi.sub(lo).multiplyScalar(k);
 // Showroom paint would mirror the sky: give it a floor of roughness and hardly any metal.
 if(s.dull)for(const mt of groups.keys()){if(/glass/i.test(mt.getName()))continue;mt.setMetallicFactor(.25);const t=mt.getMetallicRoughnessTexture();if(!t){mt.setRoughnessFactor(.9);continue}
  const {data,info}=await sharp(t.getImage()).removeAlpha().raw().toBuffer({resolveWithObject:true});for(let i=1;i<data.length;i+=3)data[i]=Math.max(data[i],s.dull*255);t.setImage(new Uint8Array(await sharp(data,{raw:{width:info.width,height:info.height,channels:3}}).png().toBuffer())).setMimeType("image/png")}
 // Leaves are cut out rather than blended, which needs no sorting. They are lit from both sides.
 // Poly Haven keeps the outline of a leaf in a picture of its own, alpha.png beside the model. The colour is spread outwards under it, or black would creep in at the rim.
 if(s.cut)for(const mt of groups.keys()){const t=mt.getBaseColorTexture(),size=s.tex,rgb=await sharp(t.getImage()).removeAlpha().resize(size,size).raw().toBuffer(),a=await sharp(`${SRC}/${s.file.replace(/[^/]*$/,"alpha.png")}`).resize(size,size).toColourspace("b-w").extractChannel(0).raw().toBuffer(),out=Buffer.alloc(size*size*4);
  let mean=[0,0,0],n=0;for(let i=0;i<a.length;i++)if(a[i]>200){n++;for(let c=0;c<3;c++)mean[c]+=rgb[i*3+c]}mean=mean.map(x=>x/n);for(let i=0;i<a.length;i++){const k=a[i]>200?1:0;for(let c=0;c<3;c++)out[i*4+c]=k?rgb[i*3+c]:mean[c];out[i*4+3]=a[i]}
  t.setImage(new Uint8Array(await sharp(out,{raw:{width:size,height:size,channels:4}}).png().toBuffer())).setMimeType("image/png");console.log(name,"leaf colour",mean.map(Math.round).join())}
 if(s.cut)for(const mt of groups.keys())mt.setAlphaMode("MASK").setAlphaCutoff(s.cut).setDoubleSided(true);
 await src.transform(textureCompress({encoder:sharp,targetFormat:"png",resize:[s.tex,s.tex]}));
 console.log(name,"triangles",total,"->",tris,"size",d.toArray().map(x=>x.toFixed(2)).join(" x "),"materials",groups.size);await save(src,`${OUT}/${name}.glb`)}
