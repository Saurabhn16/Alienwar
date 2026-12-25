// pack.mjs <root> <outdir> <kind:name[:tris[:texsize]]>...
import {NodeIO} from "@gltf-transform/core";import {ALL_EXTENSIONS} from "@gltf-transform/extensions";import {prune,dedup,weld,simplify,flatten,join,meshopt,getBounds,textureCompress} from "@gltf-transform/functions";
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier} from "meshoptimizer";import {ktx2} from "ktx2-encoder/gltf-transform";import {encodeToKTX2} from "ktx2-encoder";import sharp from "sharp";import fs from "fs";
const [,,S,OUT,...jobs]=process.argv;fs.mkdirSync(OUT,{recursive:true});await MeshoptEncoder.ready;await MeshoptDecoder.ready;await MeshoptSimplifier.ready;
const imageDecoder=async b=>{const{data,info}=await sharp(b).ensureAlpha().raw().toBuffer({resolveWithObject:true});return{data:new Uint8Array(data),width:info.width,height:info.height}};
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({"meshopt.encoder":MeshoptEncoder,"meshopt.decoder":MeshoptDecoder});
const enc={isUASTC:false,generateMipmap:true,qualityLevel:210,compressionLevel:2,imageDecoder};
for(const j of jobs){const[k,n,t,sz]=j.split(":");
 if(k==="surf"){for(const[m,f]of[["Diffuse","c"],["nor_gl","n"],["arm","r"]]){const b=await sharp(`${S}/ph/${n}/${m}.jpg`).resize(+sz||1024).png().toBuffer();fs.writeFileSync(`${OUT}/${n}_${f}.ktx2`,await encodeToKTX2(new Uint8Array(b),{...enc,isPerceptual:f==="c",isSetKTX2SRGBTransferFunc:f==="c",isNormalMap:f==="n"}))}console.log("surface",n);continue}
 const src=k==="char"?`${S}/out/${n}.glb`:`${S}/ph/${n}/${n}.gltf`,d=await io.read(src);
 if(k==="prop"){await d.transform(weld(),flatten(),dedup(),join());let c=0;for(const m of d.getRoot().listMeshes())for(const p of m.listPrimitives())c+=p.getIndices().getCount()/3;const r=Math.min(1,+t/c);if(r<1)await d.transform(simplify({simplifier:MeshoptSimplifier,ratio:r,error:.02}));
  await d.transform(textureCompress({encoder:sharp,resize:[+sz||512,+sz||512]}))}
 if(d.getRoot().listTextures().length)await d.transform(ktx2(enc));
 await d.transform(prune({keepLeaves:true,keepAttributes:k==="char"}),meshopt({encoder:MeshoptEncoder,level:k==="char"?"medium":"high"}));
 await io.write(`${OUT}/${n}.glb`,d);const b=getBounds(d.getRoot().listScenes()[0]);
 console.log(k,n,"tris",d.getRoot().listMeshes().flatMap(m=>m.listPrimitives()).reduce((a,p)=>a+p.getIndices().getCount()/3,0),"min",b.min.map(v=>v.toFixed(2)).join(),"max",b.max.map(v=>v.toFixed(2)).join(),(fs.statSync(`${OUT}/${n}.glb`).size/1024|0)+"KB")}
