// street-pack.mjs <build folder> <client/public/assets>: thins, textures and compresses what street.py made.
import {NodeIO} from "@gltf-transform/core";import {ALL_EXTENSIONS} from "@gltf-transform/extensions";import {prune,dedup,weld,simplifyPrimitive,meshopt,textureCompress} from "@gltf-transform/functions";
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier} from "meshoptimizer";import {ktx2} from "ktx2-encoder/gltf-transform";import {encodeToKTX2} from "ktx2-encoder";import sharp from "sharp";import fs from "fs";
const [,,S,OUT]=process.argv;await MeshoptEncoder.ready;await MeshoptDecoder.ready;await MeshoptSimplifier.ready;
const imageDecoder=async b=>{const{data,info}=await sharp(b).ensureAlpha().raw().toBuffer({resolveWithObject:true});return{data:new Uint8Array(data),width:info.width,height:info.height}};
const enc={isUASTC:false,generateMipmap:true,qualityLevel:200,compressionLevel:2,imageDecoder};
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({"meshopt.encoder":MeshoptEncoder,"meshopt.decoder":MeshoptDecoder});
const d=await io.read(`${S}/street.glb`),root=d.getRoot();
// Share of triangles kept, by material; everything else is kept whole.
const keep=[[/plaster$/,.3],[/_brick$/,.33],[/objects/,.7],[/_windows$/,.75],[/trim_02/,.6]];
for(const m of root.listMaterials())if(/^surf:|^dark|^wood|^cloth|^rust|glass|bake/.test(m.getName()))for(const f of ["BaseColor","Normal","MetallicRoughness","Occlusion","Emissive"])m[`set${f}Texture`](null);
await d.transform(weld());let tris=0;
for(const mesh of root.listMeshes())for(const p of mesh.listPrimitives()){const n=p.getMaterial().getName(),k=keep.find(([r])=>r.test(n));if(k)simplifyPrimitive(p,{simplifier:MeshoptSimplifier,ratio:k[1],error:.004});const c=p.getIndices().getCount()/3;tris+=c;console.log(n,c)}
await d.transform(prune({keepAttributes:true}),dedup({propertyTypes:["Accessor","Texture"]}),textureCompress({encoder:sharp,resize:[1024,1024]}),ktx2(enc),meshopt({encoder:MeshoptEncoder,level:"medium"}));
await io.write(`${OUT}/street.glb`,d);
for(const n of ["walls","ground"])fs.writeFileSync(`${OUT}/street_ao_${n}.ktx2`,await encodeToKTX2(new Uint8Array(await sharp(`${S}/street_ao_${n}.png`).removeAlpha().png().toBuffer()),{...enc,qualityLevel:230,isPerceptual:false,isSetKTX2SRGBTransferFunc:false}));
console.log("triangles",tris,"files",["street.glb","street_ao_walls.ktx2","street_ao_ground.ktx2"].map(f=>f+" "+(fs.statSync(`${OUT}/${f}`).size/1024|0)+"KB").join(", "));
