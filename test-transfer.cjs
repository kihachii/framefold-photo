const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {transferPhotos,sha256}=require('./transfer.cjs');
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'framefold-transfer-'));
 try{
  const src=path.join(dir,'source'),dest=path.join(dir,'dest');await fs.mkdir(src);await fs.mkdir(dest);
  const data={'.CR3':Buffer.from([0,255,23,7,0,128]),'.jpg':Buffer.from('jpeg bytes'),'.xmp':Buffer.from('<xmp>metadata</xmp>'),'.wav':Buffer.from('audio bytes')};
  for(const [ext,bytes] of Object.entries(data))await fs.writeFile(path.join(src,'IMG_001'+ext),bytes);
  const original=path.join(src,'IMG_001.CR3'),hash=await sha256(original);
  let r=await transferPhotos([original],{destinationMode:'original',duplicateAffix:'-копія'});
  assert.equal(r.errors.length,0);assert.equal(r.completed.length,4);
  for(const [ext,bytes] of Object.entries(data)){
   assert.deepEqual(await fs.readFile(path.join(src,'IMG_001'+ext)),bytes);
   assert.deepEqual(await fs.readFile(path.join(src,'IMG_001-копія'+ext)),bytes);
  }
  assert.equal(await sha256(original),hash);
  r=await transferPhotos([original],{destinationMode:'original',duplicateAffix:'-копія'});
  assert.equal(r.errors.length,0);assert.ok(await fs.stat(path.join(src,'IMG_001-копія 2.CR3')));
  r=await transferPhotos([original],{destinationMode:'original',duplicateAffix:'Copy ',affixPosition:'prefix'});
  assert.equal(r.errors.length,0);assert.ok(await fs.stat(path.join(src,'Copy IMG_001.CR3')));
  r=await transferPhotos([original],{destinationMode:'existing',destination:dest,duplicateAffix:'Copy ',affixPosition:'prefix'});
  assert.equal(r.errors.length,0);assert.equal(r.completed.length,4);
  const before=await fs.readFile(path.join(dest,'IMG_001.CR3'));
  r=await transferPhotos([original],{destinationMode:'existing',destination:dest,collision:'skip'});
  assert.equal(r.completed.length,0);assert.equal(r.skipped.length,1);
  assert.deepEqual(await fs.readFile(path.join(dest,'IMG_001.CR3')),before);
  r=await transferPhotos([original],{destinationMode:'subfolder',subfolder:'Selected',rawJpeg:'selected',includeAudio:false,renamePattern:'{n}_{name}'});
  assert.equal(r.errors.length,0);assert.equal(r.completed.length,2);
  assert.ok(await fs.stat(path.join(src,'Selected','0001_IMG_001.CR3')));
  for(const ext of Object.keys(data))assert.deepEqual(await fs.readFile(path.join(src,'IMG_001'+ext)),data[ext]);
  await assert.rejects(()=>transferPhotos([original],{destinationMode:'subfolder',subfolder:'../bad'}));
  console.log('Verified copy, duplicates, sidecars, collisions and originals OK');
 }finally{await fs.rm(dir,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1});
