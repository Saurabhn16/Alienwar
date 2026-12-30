// kit-pack.mjs <kit build folder> <out folder>: makes a near and a far version of every kit piece, and compresses the skyline pictures.
import {io,M,read,thin,merge,primitive,save} from "./lib.mjs";import {Document} from "@gltf-transform/core";import {encodeToKTX2} from "ktx2-encoder";import sharp from "sharp";import fs from "fs";
const [,,SRC,OUT]=process.argv,src=(await io.read(`${SRC}/kit.glb`)).getRoot(),doc=new Document(),buf=doc.createBuffer(),scene=doc.createScene(),mats=new Map;let near=0,far=0;
for(const n of src.listNodes()){if(!n.getMesh())continue;const name=n.getName(),bay=/^[AF]_/.test(name);
 for(const lod of ["near","far"]){if(lod==="far"&&!bay&&!/^(ruin|water|rubble)/.test(name))continue;const mesh=doc.createMesh(`${name}_${lod}`);let tris=0;
  for(const p of n.getMesh().listPrimitives()){const k=p.getMaterial().getName(),o=read(p,M(n.getWorldMatrix()));if(!mats.has(k))mats.set(k,doc.createMaterial(k));
   const wall=/plaster$|_brick$/.test(k),frame=/objects|windows$|trim_02/.test(k),ratio=lod==="near"?(wall?.45:frame?.7:1):(wall?.12:/windows$/.test(k)?.3:frame?.12:/surf|rust|wood/.test(k)?.35:1);
   const out=merge([{...o,index:thin(o.index,o.pos,o.uv,o.nor,ratio,lod==="near"?.004:/windows$/.test(k)?.02:.06,lod==="far",false)}]);if(!out.i.length)continue;tris+=out.i.length/3;mesh.addPrimitive(primitive(doc,buf,out,mats.get(k)))}
  scene.addChild(doc.createNode(`${name}_${lod}`).setMesh(mesh));lod==="near"?near+=tris:far+=tris;if(/large_0[12]|wall|crown|ruin|spire|blast_0|tank|rubble_0/.test(name))console.log(name,lod,tris)}}
await save(doc,`${OUT}/kit.glb`);console.log("near",near,"far",far);
const imageDecoder=async b=>{const{data,info}=await sharp(b).ensureAlpha().raw().toBuffer({resolveWithObject:true});return{data:new Uint8Array(data),width:info.width,height:info.height}},log=console.log;console.log=()=>{};
for(const k of ["a","f"])fs.writeFileSync(`${OUT}/sky_${k}.ktx2`,await encodeToKTX2(new Uint8Array(await sharp(`${SRC}/sky_${k}.png`).removeAlpha().modulate({saturation:k==="a"?.3:.65}).resize(1024,1024,{fit:"fill"}).png().toBuffer()),{isUASTC:false,generateMipmap:true,qualityLevel:200,compressionLevel:1,imageDecoder,isPerceptual:true,isSetKTX2SRGBTransferFunc:true}));
