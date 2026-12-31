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
 async function evalJS(expression){let r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
 for(let i=0;i<100;i++){if(await evalJS("typeof openFolder === 'function'"))break;await sleep(100)}
 for(const width of [850,1440]){
 await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});
 await evalJS(`openFolder(${JSON.stringify(photos)})`);
 for(const theme of ['dark','light']){
 let result=await evalJS(`(()=>{if(document.documentElement.dataset.theme!==${JSON.stringify(theme)})document.getElementById('themeToggle').click();let selectors=['header','.tabs','.tools','#workspace','.card','.cardtext','#themeToggle','footer'];return {theme:document.documentElement.dataset.theme,label:document.getElementById('themeToggle').getAttribute('aria-label'),panels:selectors.map(s=>{let e=document.querySelector(s),r=e.getBoundingClientRect(),c=getComputedStyle(e);return [s,Math.round(r.width),Math.round(r.height),c.color,c.backgroundColor,c.fontFamily,c.fontSize]}),overflow:document.documentElement.scrollWidth>innerWidth}})()`);
 if(result.theme!==theme||result.overflow||result.panels.some(p=>p[1]<=0||p[2]<=0))throw Error(JSON.stringify(result));
 console.log(width,theme,JSON.stringify(result.panels));
 if(false&&width===1440){let shot=await send('Page.captureScreenshot',{format:'png'});await fs.writeFile('theme-'+theme+'.png',Buffer.from(shot.data,'base64'))}
 }
 }
 const preview=await evalJS(`(async()=>{
  await showView(visible[0]);
  const info=getComputedStyle(document.getElementById('previewInfo'));
  const histogram=getComputedStyle(document.getElementById('histogram'));
  const rgb=s=>Number(s.match(/\\d+/)?.[0]||0);
  return {theme:document.documentElement.dataset.theme,buttonBackground:rgb(info.backgroundColor),
   buttonText:rgb(info.color),histogramBackground:rgb(histogram.backgroundColor)};
 })()`);
 if(preview.theme!=='light'||preview.buttonBackground<150||preview.buttonText>100||preview.histogramBackground<150)throw Error('Light preview contrast: '+JSON.stringify(preview));
 await evalJS("closeView();modal('Перевірка')");
 let dialog=await evalJS("(()=>{let e=document.getElementById('dialog'),c=getComputedStyle(e);return {open:e.open,color:c.color,bg:c.backgroundColor}})()");
 if(!dialog.open)throw Error('Dialog failed');console.log('dialog',dialog);
 }finally{ws?.close();if(child){child.kill();await sleep(1000)}await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:300})}})().catch(e=>{console.error(e);process.exitCode=1});
