const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
test('Windows offers update and waits for explicit consent',async()=>{
 const states=[],listeners={};let downloads=0;const original=Module._load;
 const fake={on:(n,f)=>listeners[n]=f,checkForUpdates:async()=>({updateInfo:{version:'0.3.0'}}),downloadUpdate:async()=>downloads++};
 Module._load=function(name,...args){
  if(name==='electron')return {app:{isPackaged:true,getVersion:()=> '0.2.9'},BrowserWindow:{getAllWindows:()=>[{isDestroyed:()=>false,webContents:{send:(_,s)=>states.push(s)}}]}};
  if(name==='electron-updater')return {autoUpdater:fake};
  return original.call(this,name,...args);
 };
 try{delete require.cache[require.resolve('./updater')];let u=require('./updater');u.setup();await u.checkUpdates();assert.equal(downloads,0);assert.equal(states[0].stage,'available');await u.beginUpdate();assert.equal(downloads,1);listeners['download-progress']({percent:42});assert.equal(states.at(-1).percent,42)}
 finally{Module._load=original}
});
