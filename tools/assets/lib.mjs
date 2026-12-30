// Shared by operator.mjs, weapon.mjs and props.mjs.
import {NodeIO} from "@gltf-transform/core";import {ALL_EXTENSIONS} from "@gltf-transform/extensions";import {prune,dedup,meshopt,weldPrimitive} from "@gltf-transform/functions";
import {MeshoptEncoder,MeshoptDecoder,MeshoptSimplifier} from "meshoptimizer";import {ktx2} from "ktx2-encoder/gltf-transform";import sharp from "sharp";import * as T from "three";import fs from "fs";
await MeshoptEncoder.ready;await MeshoptDecoder.ready;await MeshoptSimplifier.ready;
export const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({"meshopt.encoder":MeshoptEncoder,"meshopt.decoder":MeshoptDecoder});
export const V=(a=[0,0,0])=>new T.Vector3(...a),M=a=>new T.Matrix4().fromArray(a);
/** Keeps about `ratio` of the triangles. `loose` may cut across texture seams, which only suits things seen from afar. */
export function thin(index,pos,uv,nor,ratio,error,loose=false,prune=true){
 if(ratio>=1)return Uint32Array.from(index);const n=pos.length/3,a=new Float32Array(n*5);for(let i=0;i<n;i++){a.set(nor.subarray(i*3,i*3+3),i*5);a[i*5+3]=uv[i*2];a[i*5+4]=uv[i*2+1]}
 return MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(index),pos,3,a,5,[.3,.3,.3,loose?.4:1.5,loose?.4:1.5],null,Math.floor(index.length*ratio/3)*3,error,[...(loose?["Permissive"]:[]),...(prune?["Prune"]:[])])[0];
}
/** Joins pieces {index,pos,nor,uv,j?,w?} into one, dropping points nobody uses. */
export function merge(parts){const o={pos:[],nor:[],uv:[],j:[],w:[],i:[]};
 for(const p of parts){const at=new Map;for(const x of p.index){if(!at.has(x)){at.set(x,o.pos.length/3);for(const [k,s] of [["pos",3],["nor",3],["uv",2],["j",4],["w",4]])if(p[k])for(let e=0;e<s;e++)o[k].push(p[k][x*s+e])}o.i.push(at.get(x))}}
 return o}
export function primitive(doc,buf,o,mat){const acc=(t,a)=>doc.createAccessor("",buf).setType(t).setArray(a),p=doc.createPrimitive().setMaterial(mat).setIndices(acc("SCALAR",Uint32Array.from(o.i))).setAttribute("POSITION",acc("VEC3",Float32Array.from(o.pos))).setAttribute("NORMAL",acc("VEC3",Float32Array.from(o.nor))).setAttribute("TEXCOORD_0",acc("VEC2",Float32Array.from(o.uv)));
 if(o.j.length)p.setAttribute("JOINTS_0",acc("VEC4",Uint8Array.from(o.j))).setAttribute("WEIGHTS_0",acc("VEC4",Float32Array.from(o.w)));return p}
/** Materials without textures look alike to dedup, but the game tells them apart by name. */
export const KEEP_MATERIALS={propertyTypes:["Accessor","Texture"]};
/** Reads a primitive as plain arrays, moved by `m`. */
export function read(p,m){weldPrimitive(p);const P=p.getAttribute("POSITION"),N=p.getAttribute("NORMAL"),U=p.getAttribute("TEXCOORD_0"),c=P.getCount(),o={index:p.getIndices().getArray(),pos:new Float32Array(c*3),nor:new Float32Array(c*3),uv:new Float32Array(c*2)},nm=new T.Matrix3().getNormalMatrix(m);
 for(let i=0;i<c;i++){o.pos.set(V(P.getElement(i,[])).applyMatrix4(m).toArray(),i*3);o.nor.set(V(N.getElement(i,[])).applyMatrix3(nm).normalize().toArray(),i*3);if(U)o.uv.set(U.getElement(i,[]),i*2)}
 if(m.determinant()<0){o.index=Uint32Array.from(o.index);for(let i=0;i<o.index.length;i+=3)[o.index[i],o.index[i+1]]=[o.index[i+1],o.index[i]]}return o}
/** Lays several textures out on one sheet. cells: [[texture, x, y, size], ...] */
export async function sheet(cells,w,h,fill){const c=[];for(const [t,x,y,s] of cells)if(t)c.push({input:await sharp(t.getImage()).removeAlpha().resize(s,s,{fit:"fill"}).toBuffer(),left:x,top:y});return sharp({create:{width:w,height:h,channels:3,background:fill}}).composite(c).png().toBuffer()}
const imageDecoder=async b=>{const{data,info}=await sharp(b).ensureAlpha().raw().toBuffer({resolveWithObject:true});return{data:new Uint8Array(data),width:info.width,height:info.height}};
export async function save(doc,file){const log=console.log;console.log=()=>{};await doc.transform(prune({keepLeaves:true,keepAttributes:true}),dedup(KEEP_MATERIALS),ktx2({isUASTC:false,generateMipmap:true,qualityLevel:220,compressionLevel:1,imageDecoder}),meshopt({encoder:MeshoptEncoder,level:"medium"}));await io.write(file,doc);console.log=log;log("wrote",file.split("/").pop(),(fs.statSync(file).size/1024|0)+"KB")}
