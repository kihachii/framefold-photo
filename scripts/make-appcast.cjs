const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const [dir,version]=process.argv.slice(2),secret=process.env.SPARKLE_ED25519_KEY;
if(!secret)throw Error('SPARKLE_ED25519_KEY is required');
const key=crypto.createPrivateKey({key:Buffer.from(secret,'base64'),format:'der',type:'pkcs8'});
const publicKey=crypto.createPublicKey(key).export({format:'der',type:'spki'}).subarray(-32).toString('base64');
if(publicKey!==fs.readFileSync('sparkle-public-key.txt','utf8').trim())throw Error('Sparkle key mismatch');
const base='https://github.com/kihachii/framefold-photo/releases/download/v'+version+'/';
const items=['arm64','x64'].map(arch=>{
 const name='Framefold-'+version+'-mac-'+arch+'.zip',data=fs.readFileSync(path.join(dir,name));
 const sig=crypto.sign(null,data,key).toString('base64');
 const hardware=arch==='arm64'?'<sparkle:hardwareRequirements>arm64</sparkle:hardwareRequirements>':'';
 return `<item><title>Framefold ${version} (${arch})</title><sparkle:version>${version}</sparkle:version><sparkle:shortVersionString>${version}</sparkle:shortVersionString>${hardware}<enclosure url="${base+name}" sparkle:edSignature="${sig}" length="${data.length}" type="application/octet-stream" /></item>`;
});
const feed=entries=>`<?xml version="1.0" encoding="utf-8"?><rss version="2.0" xmlns:sparkle="http://www.andymatuschak.org/xml-namespaces/sparkle"><channel><title>Framefold</title>${entries.join('')}</channel></rss>`;
for(const [i,arch] of ['arm64','x64'].entries())fs.writeFileSync(path.join(dir,'appcast-'+arch+'.xml'),feed([items[i]]));
// Existing installations may still use the original shared feed.
fs.writeFileSync(path.join(dir,'appcast.xml'),feed(items));
