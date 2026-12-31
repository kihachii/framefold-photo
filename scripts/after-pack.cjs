const path=require('node:path');
const {execFileSync}=require('node:child_process');
module.exports=async context=>{
 if(context.electronPlatformName!=='darwin')return;
 const arch=({1:'x64',3:'arm64'})[context.arch];
 if(!arch)throw Error('Unsupported macOS architecture: '+context.arch);
 await require('electron-sparkle/electron-builder').electronSparkle(context);
 const app=path.join(context.appOutDir,context.packager.appInfo.productFilename+'.app');
 const plist=path.join(app,'Contents','Info.plist');
 const feed='https://github.com/kihachii/framefold-photo/releases/latest/download/appcast-'+arch+'.xml';
 execFileSync('/usr/libexec/PlistBuddy',['-c','Set :SUFeedURL '+feed,plist]);
};
