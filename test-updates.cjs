const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
test('Windows checks and downloads without a confirmation dialog',async()=>{
 const calls=[],listeners={},original=Module._load;
 const fake={on:(name,fn)=>listeners[name]=fn,checkForUpdates:async()=>{calls.push('check');return {updateInfo:{version:'0.2.9'}}},quitAndInstall:(...args)=>calls.push(args)};
 Module._load=function(name,...args){
  if(name==='electron')return {app:{isPackaged:true,getVersion:()=> '0.2.8'},powerMonitor:{getSystemIdleTime:()=>0},dialog:{showMessageBox:async()=>calls.push('dialog')}};
  if(name==='electron-updater')return {autoUpdater:fake};
  return original.call(this,name,...args);
 };
 try{delete require.cache[require.resolve('./updater')];const u=require('./updater');u.setup();await u.checkUpdates();assert.equal(fake.autoDownload,true);assert.equal(fake.autoInstallOnAppQuit,true);assert.equal(typeof listeners['update-downloaded'],'function');assert.deepEqual(calls,['check'])}
 finally{Module._load=original}
});
test('macOS uses Sparkle automatic checks and downloads',async()=>{
 const calls=[],listeners={},platform=Object.getOwnPropertyDescriptor(process,'platform'),original=Module._load;
 Object.defineProperty(process,'platform',{value:'darwin',configurable:true});
 Module._load=function(name,...args){
  if(name==='electron')return {app:{isPackaged:true},dialog:{}};
  if(name==='electron-updater')return {autoUpdater:{}};
  if(name==='electron-sparkle')return {updater:{on:(n,f)=>listeners[n]=f,start:async()=>{},setAutomaticallyChecksForUpdates:v=>calls.push(['checks',v]),setAutomaticallyDownloadsUpdates:v=>calls.push(['downloads',v]),checkForUpdatesInBackground:()=>calls.push('background')}};
  return original.call(this,name,...args);
 };
 try{delete require.cache[require.resolve('./updater')];let u=require('./updater');u.setup();await u.checkUpdates();assert.deepEqual(calls,[['checks',true],['downloads',true],'background']);assert.equal(typeof listeners['update-downloaded'],'function')}
 finally{Module._load=original;Object.defineProperty(process,'platform',platform)}
});
