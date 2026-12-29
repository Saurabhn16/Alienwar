// drone-pack.mjs <in.glb> <out.glb>: compresses Arcmantle's drone, which has no skeleton.
import {io,save} from "./lib.mjs";import {textureCompress} from "@gltf-transform/functions";import sharp from "sharp";
const [,,IN,OUT]=process.argv,d=await io.read(IN),r=d.getRoot();
await d.transform(textureCompress({encoder:sharp,targetFormat:"png",resize:[512,512]}));
console.log("materials",r.listMaterials().map(m=>m.getName()+" emissive "+m.getEmissiveFactor()+(m.getEmissiveTexture()?" textured":"")).join(", "),"| triangles",r.listMeshes().reduce((n,m)=>n+m.listPrimitives().reduce((k,p)=>k+p.getIndices().getCount()/3,0),0));await save(d,OUT);
