// Gallery actions operate on the selection captured when the menu opens.
let galleryMenu=null,galleryFlyout=null,menuTimer=null;
const contextFields=['Title','Description','Subject','Creator','Copyright','City','Country'];
function closeGalleryMenu(){
 clearTimeout(menuTimer);galleryMenu?.remove();galleryFlyout?.remove();
 galleryMenu=null;galleryFlyout=null;
}
function placeMenu(menu,x,y){
 document.body.append(menu);
 const r=menu.getBoundingClientRect();
 menu.style.left=Math.max(4,Math.min(x,innerWidth-r.width-4))+'px';
 menu.style.top=Math.max(4,Math.min(y,innerHeight-r.height-4))+'px';
}
function menuButton(menu,label,fn,options={}){
 const b=el('button','contextItem');b.type='button';b.setAttribute('role','menuitem');
 b.append(el('span','contextLabel',label));
 if(options.shortcut)b.append(el('span','contextShortcut',options.shortcut));
 if(options.sub){
  b.append(el('span','contextArrow','›'));b.setAttribute('aria-haspopup','menu');
  const open=()=>openFlyout(b,options.sub);
  b.onmouseenter=()=>{clearTimeout(menuTimer);menuTimer=setTimeout(open,120)};
  b.onclick=open;
  b.onkeydown=e=>{if(e.key==='ArrowRight'){e.preventDefault();open();galleryFlyout?.querySelector('button')?.focus()}};
 }else{
  b.onmouseenter=()=>{clearTimeout(menuTimer);if(menu===galleryMenu){galleryFlyout?.remove();galleryFlyout=null}};
  b.onclick=()=>{closeGalleryMenu();Promise.resolve().then(fn).catch(e=>status('Помилка: '+e.message))};
 }
 menu.append(b);return b;
}
function menuSeparator(menu){menu.append(el('div','contextSeparator'))}
function openFlyout(button,build){
 clearTimeout(menuTimer);galleryFlyout?.remove();
 const menu=el('div','galleryContext contextFlyout');menu.setAttribute('role','menu');
 galleryFlyout=menu;build(menu);
 const r=button.getBoundingClientRect();placeMenu(menu,r.right-2,r.top);
 if(menu.getBoundingClientRect().left<r.right-2)menu.style.left=Math.max(4,r.left-menu.offsetWidth+2)+'px';
}
function contextMetadata(m){
 return Object.fromEntries(contextFields.filter(k=>m[k]!==undefined&&m[k]!=='').map(k=>[k,m[k]]));
}
async function saveContextTemplate(paths,key){
 const m=contextMetadata(await api.meta(paths[0]));
 if(!Object.keys(m).length){status('Немає метаданих для шаблону');return}
 localStorage.setItem(key,JSON.stringify(m));status('Шаблон метаданих збережено');
}
async function applyContextTemplate(paths,key){
 const raw=localStorage.getItem(key);if(!raw){status('Спочатку збережіть шаблон');return}
 const errors=await api.xmp(paths,JSON.parse(raw));status(errors.length?errors.join(' | '):'Метадані збережено');
}
function contextRename(files){
 const b=modal(files.length===1?'Перейменувати фото':'Перейменувати вибрані фото');
 const input=field(b,files.length===1?'Нова назва':'Шаблон назви',files.length===1?files[0].name:'Photo_{n}');
 if(files.length>1)b.append(el('p','','{n} — номер, {name} — назва без розширення'));
 action(b,'Перейменувати',async()=>{
  const map={};let i=0;
  for(const f of files){
   const name=input.value.trim();if(!name||/[\\/]/.test(name))throw Error('Некоректна назва');
   map[f.name]=files.length===1?name:name.replaceAll('{n}',String(++i).padStart(4,'0')).replaceAll('{name}',f.name.slice(0,-f.ext.length-1))+'.'+f.ext;
  }
  const r=await api.files('rename',files.map(f=>f.path),map);$('dialog').close();
  if(tab)await openFolder(tab.root,tab.recursive,false);
  status(r.some(x=>x.error||x.warning)?JSON.stringify(r.filter(x=>x.error||x.warning)):'Перейменовано');
 });
}
function contextCopyMove(paths){
 openTransferDialog(paths);
}
function contextDelete(paths){
 const b=modal('Перемістити вибрані фото до кошика?');b.append(el('p','',String(paths.length)));
 action(b,'До кошика',async()=>{
  const r=await api.trash(paths);$('dialog').close();
  if(tab)await openFolder(tab.root,tab.recursive,false);
  status(r.some(x=>x.error)?JSON.stringify(r.filter(x=>x.error)):'Переміщено до кошика');
 });
}
function contextGPS(paths){
 const b=modal('Координати GPS'),lat=field(b,'Широта (−90…90)'),lon=field(b,'Довгота (−180…180)');
 action(b,'Зберегти в XMP',async()=>{
  const a=Number(lat.value),o=Number(lon.value);
  if(!lat.value.trim()||!lon.value.trim()||!Number.isFinite(a)||!Number.isFinite(o)||Math.abs(a)>90||Math.abs(o)>180)throw Error('Перевірте координати');
  const errors=await api.xmp(paths,{'XMP-exif:GPSLatitude':a,'XMP-exif:GPSLongitude':o});
  $('dialog').close();status(errors.length?errors.join(' | '):'GPS збережено');
 });
}
function contextUpload(paths,ftp){
 const b=modal(ftp?'FTP':'Завантаження фото');
 const url=field(b,ftp?'Адреса папки FTP / FTPS':'Адреса HTTPS для PUT',ftp?'ftps://':'https://');
 const user=field(b,'Користувач (необов’язково)'),pass=field(b,'Пароль');pass.type='password';
 action(b,'Завантажити '+paths.length+' фото',async()=>{
  const u=new URL(url.value);
  if(ftp?!['ftp:','ftps:'].includes(u.protocol):u.protocol!=='https:')throw Error('Некоректна адреса');
  const r=await api.uploadPhotos(paths,u.toString(),{user:user.value,password:pass.value});
  $('dialog').close();const errors=r.filter(x=>x.error);status(errors.length?JSON.stringify(errors):'Завантажено');
 });
}
async function contextSave(paths){
 if(paths.length===1){const r=await api.saveAs(paths[0]);if(r.warning)status(r.warning);return}
 openTransferDialog(paths);
}
async function contextEmail(paths){
 const r=await api.emailDraft(paths);if(r.error)status('Чернетка: '+r.file+' · '+r.error);
}
async function contextEdit(paths){
 const errors=await api.openPhotos(paths);if(errors.length)status(errors.join(' | '));
}
function openGalleryMenu(e,f){
 e.preventDefault();closeGalleryMenu();
 if(!selected.has(f.path))select(f);
 const files=(tab?.files||[]).filter(x=>selected.has(x.path)),paths=files.map(x=>x.path),multi=files.length>1;
 const menu=el('div','galleryContext');menu.setAttribute('role','menu');galleryMenu=menu;
 menuButton(menu,'Інформація про фото',()=>openMetadata(),{sub:m=>{
  menuButton(m,'Метадані…',()=>openMetadata());
  if(multi)menuButton(m,'Список вибраних фото',()=>{const b=modal('Вибрані фото');for(const f of files)b.append(el('p','',f.name))});
  else menuButton(m,'Переглянути фото',()=>showView(f));
 }});
 menuButton(menu,'Колір',null,{sub:m=>{
  for(let i=0;i<palette.length;i++){
   const b=menuButton(m,names[i],()=>mark({color:i},paths));
   const dot=el('i','dot');dot.style.background=palette[i];b.prepend(dot);
  }
 }});
 menuButton(menu,'Рейтинг',null,{sub:m=>{
  for(let i=0;i<=5;i++)menuButton(m,i?'★'.repeat(i):'Без рейтингу',()=>mark({rating:i},paths));
 }});
 menuSeparator(menu);
 menuButton(menu,'Застосувати шаблон метаданих',()=>applyContextTemplate(paths,'framefold-metadata-template'));
 menuButton(menu,'Знімок метаданих',null,{sub:m=>{
  menuButton(m,'Зберегти з першого фото',()=>saveContextTemplate(paths,'framefold-metadata-snapshot'));
  menuButton(m,'Застосувати знімок',()=>applyContextTemplate(paths,'framefold-metadata-snapshot'));
  menuButton(m,'Зберегти як шаблон',()=>saveContextTemplate(paths,'framefold-metadata-template'));
 }});
 menuSeparator(menu);
 menuButton(menu,multi?'Редагувати вибрані фото':'Редагувати фото',()=>contextEdit(paths),{shortcut:multi?'Ctrl+E':'E'});
 menuSeparator(menu);
 menuButton(menu,multi?'Перейменувати вибрані фото…':'Перейменувати фото…',()=>contextRename(files),{shortcut:multi?'Ctrl+M':'M'});
 menuButton(menu,multi?'Копіювати вибрані фото…':'Копіювати фото…',()=>contextCopyMove(paths),{shortcut:multi?'Ctrl+Y':'Y'});
 menuButton(menu,multi?'Видалити вибрані фото':'Видалити фото',()=>contextDelete(paths),{shortcut:'Del'});
 menuSeparator(menu);
 menuButton(menu,multi?'Зберегти вибрані фото як…':'Зберегти фото як…',()=>contextSave(paths),{shortcut:multi?'Ctrl+S':'S'});
 menuButton(menu,'Надіслати через email…',()=>contextEmail(paths),{shortcut:'Ctrl+Alt+E'});
 menuButton(menu,'FTP…',()=>contextUpload(paths,true),{shortcut:'Ctrl+U'});
 menuButton(menu,'Завантажити на сервер…',()=>contextUpload(paths,false),{shortcut:'Ctrl+Alt+U'});
 menuSeparator(menu);
 menuButton(menu,'Показати у файловому менеджері',()=>api.reveal(paths[0]));
 menuButton(menu,'Задати координати GPS…',()=>contextGPS(paths));
 menuButton(menu,'Перемкнути повноекранний режим',()=>api.windowControl('fullscreen'));
 placeMenu(menu,e.clientX,e.clientY);menu.querySelector('button')?.focus({preventScroll:true});
}
document.getElementById('grid').addEventListener('contextmenu',e=>{
 const card=e.target.closest('.card');if(!card)return;
 const f=tab?.files.find(x=>x.path===card.dataset.path);if(f)openGalleryMenu(e,f);
});
document.addEventListener('pointerdown',e=>{
 if(galleryMenu&&!galleryMenu.contains(e.target)&&!galleryFlyout?.contains(e.target))closeGalleryMenu();
},true);
window.addEventListener('blur',closeGalleryMenu);
window.addEventListener('resize',closeGalleryMenu);
window.addEventListener('keydown',e=>{
 if(!galleryMenu)return;
 if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();closeGalleryMenu();return}
 if(e.key==='ArrowLeft'&&galleryFlyout){e.preventDefault();e.stopImmediatePropagation();galleryFlyout.remove();galleryFlyout=null;galleryMenu.querySelector('button')?.focus();return}
 if(e.key==='ArrowUp'||e.key==='ArrowDown'){
  e.preventDefault();e.stopImmediatePropagation();
  const menu=galleryFlyout?.contains(document.activeElement)?galleryFlyout:galleryMenu;
  const buttons=[...menu.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
  buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus();
 }
},true);
window.addEventListener('keydown',e=>{
 if(galleryMenu||view||document.querySelector('dialog[open]')||e.target.closest?.('input,textarea,select,[contenteditable="true"]'))return;
 const files=(tab?.files||[]).filter(f=>selected.has(f.path));if(!files.length)return;
 const paths=files.map(f=>f.path),multi=paths.length>1,ctrl=e.ctrlKey||e.metaKey;
 let run=null;
 if(ctrl&&e.altKey&&e.code==='KeyE')run=()=>contextEmail(paths);
 else if(ctrl&&e.altKey&&e.code==='KeyU')run=()=>contextUpload(paths,false);
 else if(ctrl&&!e.altKey&&e.code==='KeyU')run=()=>contextUpload(paths,true);
 else if(e.key==='Delete'&&!ctrl)run=()=>contextDelete(paths);
 else if(!e.altKey&&!e.shiftKey&&(multi?ctrl:!ctrl)){
  if(e.code==='KeyE')run=()=>contextEdit(paths);
  if(e.code==='KeyM')run=()=>contextRename(files);
  if(e.code==='KeyY')run=()=>contextCopyMove(paths);
  if(e.code==='KeyS')run=()=>contextSave(paths);
 }
 if(run){e.preventDefault();e.stopImmediatePropagation();Promise.resolve().then(run).catch(err=>status('Помилка: '+err.message))}
},true);
