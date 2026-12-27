const fs=require('node:fs/promises'),sharp=require('sharp');
(async()=>{
 const png=await sharp('assets/icon.svg').resize(256,256).png().toBuffer();
 await fs.writeFile('assets/icon.png',await sharp('assets/icon.svg').resize(1024,1024).png().toBuffer());
 const header=Buffer.alloc(22);header.writeUInt16LE(1,2);header.writeUInt16LE(1,4);header.writeUInt16LE(1,10);header.writeUInt16LE(32,12);header.writeUInt32LE(png.length,14);header.writeUInt32LE(22,18);
 await fs.writeFile('assets/icon.ico',Buffer.concat([header,png]));
 const parts=[];for(const [type,size] of [['ic07',128],['ic08',256],['ic09',512],['ic10',1024]]){
 const data=await sharp('assets/icon.svg').resize(size,size).png().toBuffer(),h=Buffer.alloc(8);h.write(type);h.writeUInt32BE(data.length+8,4);parts.push(h,data)}
 const body=Buffer.concat(parts),h=Buffer.alloc(8);h.write('icns');h.writeUInt32BE(body.length+8,4);await fs.writeFile('assets/icon.icns',Buffer.concat([h,body]));
})().catch(e=>{console.error(e);process.exitCode=1});
