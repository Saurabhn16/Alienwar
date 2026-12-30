// Makes the big city files smaller without a visible change: they stored coordinates far more finely than a pixel.
// node tighten.mjs <in.glb> <out.glb>
import fs from "fs";import {weldPrimitive} from "@gltf-transform/functions";import {MeshoptEncoder} from "meshoptimizer";import {io} from "./lib.mjs";
const [,,from,to]=process.argv,doc=await io.read(from);let before=0,after=0;const seen=new Set();
for(const m of doc.getRoot().listMeshes())for(const p of m.listPrimitives()){
  for(const k of p.listSemantics()){
    const a=p.getAttribute(k);if(seen.has(a))continue;seen.add(a);const v=a.getArray();
    if(k==="NORMAL"&&v instanceof Int16Array)a.setArray(Int8Array.from(v,x=>Math.round(x/32767*127))).setNormalized(true);
    // An eighth of a pixel on a 1024 sheet
    else if(k==="TEXCOORD_0"&&v instanceof Float32Array)a.setArray(v.map(x=>Math.round(x*8192)/8192));
    else if(k==="TEXCOORD_1"&&v instanceof Uint16Array)a.setArray(v.map(x=>Math.min(65532,Math.round(x/4)*4)));
  }
  before+=p.getAttribute("POSITION").getCount();weldPrimitive(p,{});
  // Neighbouring corners next to each other in the file: quicker to draw, and packs tighter
  const idx=Uint32Array.from(p.getIndices().getArray()),[remap,n]=MeshoptEncoder.reorderMesh(idx,true,true);
  p.getIndices().setArray(n<65536?Uint16Array.from(idx):idx);
  for(const k of p.listSemantics()){const a=p.getAttribute(k),v=a.getArray(),s=a.getElementSize(),o=new v.constructor(n*s);for(let i=0;i<remap.length;i++)if(remap[i]!==0xffffffff)for(let j=0;j<s;j++)o[remap[i]*s+j]=v[i*s+j];p.setAttribute(k,a.clone().setArray(o))}
  after+=n;
}
for(const a of doc.getRoot().listAccessors())if(a.listParents().length<2)a.dispose();
await io.write(to,doc);console.log(to.split(/[\\/]/).pop(),"corners",before,"to",after,"bytes",fs.statSync(from).size,"to",fs.statSync(to).size);
