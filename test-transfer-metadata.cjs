const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const sharp=require('sharp'),{exiftool}=require('exiftool-vendored');
const {transferPhotos,sha256}=require('./transfer.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'framefold-metadata-'));
 try{
  const src=path.join(dir,'src'),dst=path.join(dir,'dst');await fs.mkdir(src);await fs.mkdir(dst);
  const jpg=path.join(src,'IMG.jpg'),raw=path.join(src,'IMG.CR3');
  await sharp({create:{width:640,height:480,channels:3,background:'#56789a'}}).jpeg({quality:91}).toFile(jpg);
  await exiftool.write(jpg,{Make:'Test Camera',Model:'Test Model',ISO:640,FNumber:2.8,Artist:'Photographer',Copyright:'Test copyright'},{writeArgs:['-overwrite_original']});
  // A binary RAW-sized fixture exercises byte copying. It is not a camera RAW.
  await fs.writeFile(raw,crypto.randomBytes(8*1024*1024));
  const xmp='<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="4" xmp:Label="Red"/></rdf:RDF></x:xmpmeta>';
  await fs.writeFile(path.join(src,'IMG.xmp'),xmp);
  await fs.writeFile(path.join(src,'IMG.CR3.xmp'),xmp);
  await fs.writeFile(path.join(src,'IMG.CR3.dop'),'editor sidecar');
  const names=['IMG.jpg','IMG.CR3','IMG.xmp','IMG.CR3.xmp','IMG.CR3.dop'];
  const hashes=new Map();for(const n of names)hashes.set(n,await sha256(path.join(src,n)));
  const before=await exiftool.read(jpg);
  const result=await transferPhotos([raw],{destinationMode:'existing',destination:dst});
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.skipped,[]);assert.equal(result.completed.length,names.length);
  for(const n of names){
   assert.equal(await sha256(path.join(src,n)),hashes.get(n));
   assert.equal(await sha256(path.join(dst,n)),hashes.get(n));
  }
  const after=await exiftool.read(path.join(dst,'IMG.jpg'));
  for(const k of ['ImageWidth','ImageHeight','Make','Model','ISO','FNumber','Artist','Copyright'])assert.deepEqual(after[k],before[k],k);
  const side=await exiftool.read(path.join(dst,'IMG.CR3.xmp'));assert.equal(side.Rating,4);assert.equal(side.Label,'Red');
  console.log('Byte identity, JPEG EXIF, XMP and qualified sidecars verified');
 }finally{await exiftool.end();await fs.rm(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
