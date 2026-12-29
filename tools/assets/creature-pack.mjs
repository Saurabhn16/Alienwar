// creature-pack.mjs <in.glb> <out.glb> [texture size]: compresses a finished creature, keeping its skeleton and clips.
import {io,save} from "./lib.mjs";import {textureCompress,resample} from "@gltf-transform/functions";import sharp from "sharp";
const [,,IN,OUT,size=1024]=process.argv,d=await io.read(IN),r=d.getRoot();
await d.transform(resample(),textureCompress({encoder:sharp,targetFormat:"png",resize:[+size,+size]}));
// Low sun turns any gloss on dark skin into white patches, so hide stays dull.
for(const m of r.listMaterials()){const t=m.getMetallicRoughnessTexture();if(!t)continue;const {data,info}=await sharp(t.getImage()).removeAlpha().raw().toBuffer({resolveWithObject:true});for(let i=1;i<data.length;i+=3)data[i]=Math.min(255,150+data[i]*.4);t.setImage(new Uint8Array(await sharp(data,{raw:{width:info.width,height:info.height,channels:3}}).png().toBuffer())).setMimeType("image/png")}
console.log("clips",r.listAnimations().map(a=>a.getName()).join(" "),"| bones",r.listSkins()[0].listJoints().length,"| triangles",r.listMeshes().map(m=>m.getName()+" "+m.listPrimitives().reduce((n,p)=>n+p.getIndices().getCount()/3,0)).join(", "));await save(d,OUT);
