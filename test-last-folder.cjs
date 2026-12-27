const {spawn}=require('child_process'),fs=require('fs/promises'),os=require('os'),path=require('path'),sharp=require('sharp');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{let dir=await fs.mkdtemp(path.join(os.tmpdir(),'framefold-nav-')),child,ws;try{
 let photos=path.join(dir,'photos');await fs.mkdir(photos);
 for(let i=0;i<5;i++)await sharp({create:{width:2200,height:1500,channels:3,background:{r:i*45,g:90,b:120}}}).jpeg().toFile(path.join(photos,'0'+i+'.jpg'));
 child=spawn(require('electron'),['.','--remote-debugging-port=19355','--user-data-dir='+path.join(dir,'profile')],{windowsHide:true,stdio:'ignore'});
 let pages;for(let i=0;i<100;i++){try{pages=await (await fetch('http://127.0.0.1:19355/json')).json();if(pages.find(p=>p.type==='page'))break}catch{}await sleep(200)}
 let page=pages?.find(p=>p.type==='page');if(!page)throw Error('No Electron page');
 ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
 let n=0,wait=new Map();ws.onmessage=e=>{let m=JSON.parse(e.data);if(wait.has(m.id)){let [r,j]=wait.get(m.id);wait.delete(m.id);m.error?j(Error(m.error.message)):r(m.result)}};
 function send(method,params){return new Promise((r,j)=>{let id=++n;wait.set(id,[r,j]);ws.send(JSON.stringify({id,method,params}))})}
 async function evalJS(expression){let r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value}
 for(let i=0;i<100;i++){if(await evalJS("typeof openFolder === 'function'"))break;await sleep(100)}
 await evalJS(`openFolder(${JSON.stringify(photos)},true)`);
 await send('Page.reload',{});
 let restored=false;for(let i=0;i<100;i++){await sleep(100);try{restored=await evalJS(`typeof tab!=='undefined'&&tab?.root===${JSON.stringify(photos)}&&tab.recursive===true`);if(restored)break}catch{}}
 if(!restored)throw Error('Folder was not restored');
 await fs.rename(photos,photos+'-offline');
 await send('Page.reload',{});
 let missing=false;for(let i=0;i<100;i++){await sleep(100);try{missing=await evalJS("document.getElementById('status')?.textContent.includes('Остання папка недоступна')");if(missing)break}catch{}}
 if(!missing)throw Error('Missing folder was not handled');
 console.log('Folder restoration and unavailable-folder handling OK');
 }finally{ws?.close();if(child){child.kill();await sleep(1000)}await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:300})}})().catch(e=>{console.error(e);process.exitCode=1});
