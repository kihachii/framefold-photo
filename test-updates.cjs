const test=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module');
async function scenario(version,response){
 const calls=[];const fake={checkForUpdates:async()=>({updateInfo:{version}}),on(){},downloadUpdate:async()=>calls.push('download'),quitAndInstall:()=>calls.push('install')};
 const original=Module._load;
 Module._load=function(name,...args){
  if(name==='electron')return {app:{isPackaged:true,getVersion:()=> '0.2.5'},dialog:{showMessageBox:async opts=>{calls.push(opts);return {response}}}};
  if(name==='electron-updater')return {autoUpdater:fake};
  return original.call(this,name,...args);
 };
 try{delete require.cache[require.resolve('./updater')];const updater=require('./updater');updater.setup();await updater.checkUpdates();return calls}
 finally{Module._load=original}
}
test('new version offers update and respects later',async()=>{let c=await scenario('0.2.6',1);assert.equal(c.length,1);assert.match(c[0].message,/0.2.6/);assert.deepEqual(c[0].buttons,['Оновити','Пізніше'])});
test('accept downloads and offers restart',async()=>{let c=await scenario('0.2.6',0);assert.equal(c[1],'download');assert.equal(c[2].message,'Оновлення завантажено');assert.equal(c[3],'install')});
test('current version stays silent in background',async()=>assert.deepEqual(await scenario('0.2.5',0),[]));
test('macOS starts Sparkle and supports background and manual checks',async()=>{
 const calls=[],platform=Object.getOwnPropertyDescriptor(process,'platform'),original=Module._load;
 Object.defineProperty(process,'platform',{value:'darwin',configurable:true});
 Module._load=function(name,...args){
  if(name==='electron')return {app:{isPackaged:true},dialog:{}};
  if(name==='electron-updater')return {autoUpdater:{}};
  if(name==='electron-sparkle')return {updater:{on(){},start:async()=>calls.push('start'),checkForUpdatesInBackground:()=>calls.push('background'),checkForUpdates:()=>calls.push('manual')}};
  return original.call(this,name,...args);
 };
 try{delete require.cache[require.resolve('./updater')];let u=require('./updater');u.setup();await u.checkUpdates();await u.checkUpdates(true);assert.deepEqual(calls,['start','background','manual'])}
 finally{Module._load=original;Object.defineProperty(process,'platform',platform)}
});
