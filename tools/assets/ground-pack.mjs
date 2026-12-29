// ground-pack.mjs <sky folder with tone.jpg and 1k.hdr> <road damage folder> <out folder>: the sky picture and the marks on the road.
import sharp from "sharp";import fs from "fs";import {encodeToKTX2} from "ktx2-encoder";
const [,,SKY,DAMAGE,OUT]=process.argv,imageDecoder=async b=>{const{data,info}=await sharp(b).ensureAlpha().raw().toBuffer({resolveWithObject:true});return{data:new Uint8Array(data),width:info.width,height:info.height}};
const pack=async(png,file,o={})=>{fs.writeFileSync(`${OUT}/${file}.ktx2`,await encodeToKTX2(new Uint8Array(png),{isUASTC:false,generateMipmap:true,qualityLevel:200,compressionLevel:1,imageDecoder,...o}));console.log(file,(fs.statSync(`${OUT}/${file}.ktx2`).size/1024|0)+"KB")};
fs.copyFileSync(`${SKY}/1k.hdr`,`${OUT}/sky.hdr`);
await pack(await sharp(`${SKY}/tone.jpg`,{limitInputPixels:false}).resize(4096,2048).png().toBuffer(),"clouds",{isPerceptual:true,isSetKTX2SRGBTransferFunc:true});
for(const [dir,name,size] of [[DAMAGE,"road_damage",1024]]){const f=k=>`${dir}/${fs.readdirSync(dir).find(x=>k.test(x))}`,alpha=await sharp(f(/Opacity/)).resize(size,size,{fit:"fill"}).toColourspace("b-w").raw().toBuffer();
 await pack(await sharp(await sharp(f(/Color/)).resize(size,size,{fit:"fill"}).removeAlpha().raw().toBuffer(),{raw:{width:size,height:size,channels:3}}).joinChannel(alpha,{raw:{width:size,height:size,channels:1}}).png().toBuffer(),name,{isPerceptual:true,isSetKTX2SRGBTransferFunc:true})}
