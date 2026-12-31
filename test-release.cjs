const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
test('macOS feeds contain only their own signed archive',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'framefold-feed-'));
 try{
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(path.join(dir,'sparkle-public-key.txt'),publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64'));
  const version='0.3.0';
  for(const arch of ['arm64','x64'])fs.writeFileSync(path.join(dir,'Framefold-'+version+'-mac-'+arch+'.zip'),'archive '+arch);
  execFileSync(process.execPath,[path.join(__dirname,'scripts/make-appcast.cjs'),dir,version],{
   cwd:dir,env:{...process.env,SPARKLE_ED25519_KEY:privateKey.export({format:'der',type:'pkcs8'}).toString('base64')}
  });
  for(const arch of ['arm64','x64']){
   const xml=fs.readFileSync(path.join(dir,'appcast-'+arch+'.xml'),'utf8');
   const name='Framefold-'+version+'-mac-'+arch+'.zip';
   assert.ok(xml.includes(name));assert.equal((xml.match(/<item>/g)||[]).length,1);
   const sig=Buffer.from(xml.match(/sparkle:edSignature="([^"]+)"/)[1],'base64');
   assert.ok(crypto.verify(null,fs.readFileSync(path.join(dir,name)),publicKey,sig));
  }
  assert.ok(fs.existsSync(path.join(dir,'appcast.xml')));
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
});
