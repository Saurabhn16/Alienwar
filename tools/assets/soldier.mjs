import {NodeIO} from "@gltf-transform/core";
import {EXTTextureWebP,ALL_EXTENSIONS} from "@gltf-transform/extensions";
import {prune,resample,dedup,simplifyPrimitive,weldPrimitive} from "@gltf-transform/functions";
import {MeshoptSimplifier} from "meshoptimizer";import sharp from "sharp";
const S=process.argv[2],T=S+"/tga/sm002_",SIZE=1024;
await MeshoptSimplifier.ready;
// [x,y,w,h,dx,dy] in 2048 space: cover the rect with cloth copied from (x+dx,y+dy)
const PATCH={body:[[262,1070,170,235,0,250],[1628,1070,150,240,0,250],[1105,1870,130,110,-190,0],[945,715,160,65,0,75]],helmet:[[1215,1100,180,130,-230,20]],equipment:[]};
async function cloth(name,w,h){
  const src=await sharp(T+name+"_color_acu.png").removeAlpha().raw().toBuffer({resolveWithObject:true});
  const {width:W,height:H}=src.info,d=src.data,o=Buffer.from(d);
  for(const [x,y,rw,rh,dx,dy] of PATCH[name])for(let j=0;j<rh;j++)for(let i=0;i<rw;i++){
    const f=Math.min(1,Math.min(i,j,rw-1-i,rh-1-j)/14),a=((y+j)*W+x+i)*3,b=((y+j+dy)*W+x+i+dx)*3;
    for(let c=0;c<3;c++)o[a+c]=d[a+c]*(1-f)+d[b+c]*f;}
  const blur=await sharp(o,{raw:{width:W,height:H,channels:3}}).blur(9).raw().toBuffer();
  for(let i=0;i<o.length;i+=3){
    const lum=(p)=>(p[i]*.3+p[i+1]*.59+p[i+2]*.11)/255,l=lum(o),b=lum(blur);
    const warm=(o[i]-o[i+2])/255; // boots and straps are warmer than the cloth
    let v=(b*.55+l*.45); v=Math.pow(v,1.25)*.78; // keeps folds, softens the printed pattern
    const t=warm>.12?[1.02,.80,.60]:warm>.045?[.86,.80,.64]:[.74,.80,.76];
    for(let c=0;c<3;c++)o[i+c]=Math.min(255,v*t[c]*255);}
  return sharp(o,{raw:{width:W,height:H,channels:3}}).resize(w,h).webp({quality:86}).toBuffer();
}
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),doc=await io.read(S+"/conv/Military_Male_01.glb"),root=doc.getRoot(),buf=root.listBuffers()[0];
doc.createExtension(EXTTextureWebP).setRequired(true);
const tex=(n,b)=>doc.createTexture(n).setImage(b).setMimeType("image/webp");
const mesh=root.listMeshes()[0],node=root.listNodes().find(n=>n.getMesh()===mesh),skin=node.getSkin();
for(const p of mesh.listPrimitives()){
  const part=p.getMaterial().getName().replace("sm002_","");
  if(part==="combat_knife"){p.dispose();continue}
  const eq=part==="equipment",w=SIZE,h=eq?SIZE/2:SIZE,W=part==="equipment"||part==="helmet"?512:w,HH=part==="equipment"?256:part==="helmet"?512:h;
  const col=part==="head"?await sharp(T+"head_color.png").removeAlpha().resize(W,HH).webp({quality:88}).toBuffer():await cloth(part,W,HH);
  const nor=await sharp(T+part+"_normal.png").removeAlpha().resize(W,HH).webp({quality:90}).toBuffer();
  const spec=await sharp(T+part+"_specular.png").greyscale().resize(W>>1,HH>>1).raw().toBuffer(),mr=Buffer.alloc(spec.length*3);
  spec.forEach((s,i)=>{mr[i*3]=255;mr[i*3+1]=Math.max(95,(part==="head"?200:238)-s*.75);mr[i*3+2]=0});
  p.setMaterial(doc.createMaterial("soldier_"+part).setRoughnessFactor(1).setMetallicFactor(0).setBaseColorTexture(tex(part+"_c",col)).setNormalTexture(tex(part+"_n",nor))
   .setMetallicRoughnessTexture(tex(part+"_r",await sharp(mr,{raw:{width:W>>1,height:HH>>1,channels:3}}).webp({quality:80}).toBuffer())));
}
// Face and helper bones never animate here: fold their weights into the nearest kept ancestor.
const keep=/^Bip01( (Pelvis|Spine\d?|Neck|Head|[LR] .*))?$/,joints=skin.listJoints(),target=joints.map(j=>{let n=j;while(!keep.test(n.getName()))n=n.getParentNode();return n});
const kept=[...new Set(target)],map=target.map(t=>kept.indexOf(t)),ibmA=skin.getInverseBindMatrices(),ibm=new Float32Array(kept.length*16);
kept.forEach((k,i)=>{const j=joints.indexOf(k);ibm.set(ibmA.getElement(j,[]),i*16)});
for(const a of new Set(mesh.listPrimitives().map(p=>p.getAttribute("JOINTS_0"))))for(let i=0;i<a.getCount();i++)a.setElement(i,a.getElement(i,[]).map(v=>map[v]));
joints.forEach(j=>skin.removeJoint(j));kept.forEach(j=>skin.addJoint(j));
skin.setInverseBindMatrices(doc.createAccessor("ibm",buf).setType("MAT4").setArray(ibm));
root.listNodes().filter(n=>/^Bip01/.test(n.getName())&&!keep.test(n.getName())).forEach(n=>n.dispose());
node.setName("soldier_lod0");mesh.setName("soldier_lod0");
for(const p of mesh.listPrimitives())weldPrimitive(p);
const low=doc.createMesh("soldier_lod1");
for(const p of mesh.listPrimitives()){const q=p.clone();for(const s of p.listSemantics())q.setAttribute(s,p.getAttribute(s).clone());q.setIndices(p.getIndices().clone());simplifyPrimitive(q,{simplifier:MeshoptSimplifier,ratio:.22,error:.03});low.addPrimitive(q)}
const ln=doc.createNode("soldier_lod1").setMesh(low).setSkin(skin).setRotation(node.getRotation());(node.getParentNode()??root.listScenes()[0]).addChild(ln);
// Clips: rotations everywhere, plus hip bob with the forward travel removed.
for(const [file,name] of [["m_idle_breathe_01","idle"],["m_walk_neutral","walk"],["m_run_neutral","run"],["m_run_fast_01","sprint"]]){
  const src=(await io.read(`${S}/conv/${file}.max.glb`)).getRoot(),anim=doc.createAnimation(name);
  for(const c of src.listAnimations()[0].listChannels()){
    const n=c.getTargetNode().getName(),path=c.getTargetPath(),to=n==="Bip01"?root.listNodes().find(k=>k.getName()==="Bip01"):kept.find(k=>k.getName()===n);
    if(!to||path==="scale"||(path==="translation"&&n!=="Bip01"))continue;
    const s=c.getSampler(),t=s.getInput().getArray().slice(),v=s.getOutput().getArray().slice();
    if(path==="translation"){const e=v.length-3,trav=v[e+2]-v[2],x=v[e]-v[0],T1=t.at(-1);for(let i=0;i<t.length;i++){v[i*3+2]-=trav*t[i]/T1+v[2]*0;v[i*3]-=x*t[i]/T1}}
    const inp=doc.createAccessor("",buf).setType("SCALAR").setArray(new Float32Array(t)),out=doc.createAccessor("",buf).setType(path==="rotation"?"VEC4":"VEC3").setArray(new Float32Array(v));
    const sm=doc.createAnimationSampler().setInput(inp).setOutput(out).setInterpolation(s.getInterpolation());anim.addSampler(sm).addChannel(doc.createAnimationChannel().setTargetNode(to).setTargetPath(path).setSampler(sm));
  }
}
await doc.transform(resample(),dedup(),prune({keepLeaves:true}));
await io.write(S+"/out/soldier.glb",doc);
console.log("joints",kept.length,root.listMeshes().map(m=>m.getName()+" "+m.listPrimitives().reduce((a,p)=>a+p.getIndices().getCount()/3,0)),root.listAnimations().map(a=>a.getName()+a.listChannels().length));
for(const t of root.listTextures())if(/_c/.test(t.getName()))await sharp(t.getImage()).png().toFile(`${S}/shots/tex_${t.getName()}.png`);
