const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
test('Windows offers update and waits for explicit consent',async()=>{
 const states=[],listeners={};let downloads=0;const original=Module._load;
 const platform=Object.getOwnPropertyDescriptor(process,'platform');
 Object.defineProperty(process,'platform',{value:'win32'});
 const fake={on:(n,f)=>listeners[n]=f,checkForUpdates:async()=>({updateInfo:{version:'0.3.0'}}),downloadUpdate:async()=>downloads++};
 Module._load=function(name,...args){
  if(name==='electron')return {app:{isPackaged:true,getVersion:()=> '0.2.9',quit:()=>{}},BrowserWindow:{getAllWindows:()=>[{isDestroyed:()=>false,webContents:{send:(_,s)=>states.push(s)}}]}};
  if(name==='electron-updater')return {autoUpdater:fake};
  return original.call(this,name,...args);
 };
 try{delete require.cache[require.resolve('./updater')];let u=require('./updater');u.setup();await u.checkUpdates();assert.equal(downloads,0);assert.equal(states[0].stage,'available');await u.beginUpdate();assert.equal(downloads,1);listeners['download-progress']({percent:42});assert.equal(states.at(-1).percent,42)}
 finally{Module._load=original;Object.defineProperty(process,'platform',platform)}
});
test('macOS offers update and starts Sparkle only after consent',async()=>{
 const states=[],listeners={};let checks=0,started=false;
 const sparkle={on:(n,f)=>listeners[n]=f,start:async()=>{started=true},
  setAutomaticallyChecksForUpdates:()=>{},setAutomaticallyDownloadsUpdates:()=>{},
  checkForUpdatesInBackground:()=>checks++};
 const original=Module._load,platform=Object.getOwnPropertyDescriptor(process,'platform'),fetchOriginal=global.fetch;
 Object.defineProperty(process,'platform',{value:'darwin'});
 global.fetch=async url=>{
  assert.ok(url.endsWith('appcast-'+process.arch+'.xml'));
  return {ok:true,text:async()=>'<sparkle:version>0.3.0</sparkle:version><enclosure sparkle:edSignature="test" url="Framefold-0.3.0-mac-'+process.arch+'.zip"/>'};
 };
 Module._load=function(name,...args){
  if(name==='electron')return {app:{isPackaged:true,getVersion:()=> '0.2.9',quit:()=>{}},BrowserWindow:{getAllWindows:()=>[{isDestroyed:()=>false,webContents:{send:(_,s)=>states.push(s)}}]}};
  if(name==='electron-updater')return {autoUpdater:{}};
  if(name==='electron-sparkle')return {updater:sparkle};
  return original.call(this,name,...args);
 };
 try{
  delete require.cache[require.resolve('./updater')];const u=require('./updater');u.setup();await u.checkUpdates();
  assert.ok(started);assert.equal(checks,0);assert.equal(states[0].stage,'available');
  await u.beginUpdate();assert.equal(checks,1);listeners['update-downloaded']({});assert.equal(states.at(-1).stage,'installing');
 }finally{Module._load=original;global.fetch=fetchOriginal;Object.defineProperty(process,'platform',platform)}
});
