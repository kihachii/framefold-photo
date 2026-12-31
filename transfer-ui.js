function openTransferDialog(paths){
 if(!paths.length)return;
 const dialog=el('dialog','transferDialog'),title=el('h2','','Копіювання фотографій');
 const form=el('div','transferForm'),destination=el('fieldset'),settings=el('fieldset');
 destination.append(el('legend','','Папка призначення'));settings.append(el('legend','','Параметри копіювання'));
 const label=(parent,text,control)=>{
  const row=el('label','transferRow');row.append(el('span','',text),control);parent.append(row);return control;
 };
 const input=(value='')=>{const i=el('input');i.value=value;return i};
 const check=(parent,text,value=false)=>{
  const l=el('label','transferCheck'),i=el('input');i.type='checkbox';i.checked=value;l.append(i,el('span','',text));parent.append(l);return i;
 };
 const select=(parent,text,values,initial)=>{
  const s=el('select');for(const [value,name] of values){const o=el('option','',name);o.value=value;s.append(o)}
  s.value=initial;return label(parent,text,s);
 };
 const mode=select(destination,'Призначення',[
  ['subfolder','Нова підпапка біля оригіналів'],['existing','Існуюча папка'],['original','Дублікат у поточній папці']
 ],'subfolder');
 const subfolder=label(destination,'Назва підпапки',input('Відібрані'));
 const folderRow=el('div','transferRow'),folder=input();folder.readOnly=true;folder.placeholder='Виберіть папку';
 const browse=el('button','','Огляд…');browse.type='button';folderRow.append(el('span','','Папка'),folder,browse);destination.append(folderRow);
 browse.onclick=async()=>{const r=await api.choose('folder',folder.value||tab?.root);if(r.length)folder.value=r[0]};
 const rawJpeg=select(settings,'RAW + JPEG',[['both','Обидва файли'],['selected','Лише вибрані файли']],'both');
 const audio=check(settings,'Копіювати супровідні WAV',true);
 check(settings,'Копіювати XMP і файли редакторів, перевіряти SHA-256',true).disabled=true;
 const collision=select(settings,'Якщо назва зайнята',[['rename','Створити унікальну назву'],['skip','Пропустити групу']],'rename');
 let saved={};try{saved=JSON.parse(localStorage.getItem('framefold-transfer-settings')||'{}')}catch{}
 const affix=label(settings,'Приставка для дубліката',input(saved.affix||'-копія'));
 const position=select(settings,'Розташування приставки',[['suffix','Після назви'],['prefix','Перед назвою']],saved.position||'suffix');
 const rename=check(settings,'Змінити назви копій');
 const pattern=label(settings,'Шаблон ({name}, {n})',input('{name}_{n}'));
 const metadata=check(settings,'Змінити XMP копій за шаблоном (необов’язково)');
 const templateButton=el('button','','Налаштувати шаблон…');templateButton.type='button';settings.append(templateButton);
 const templateBox=el('div','transferTemplate');templateBox.hidden=true;
 const fields={};let template={};
 try{template=JSON.parse(localStorage.getItem('framefold-metadata-template')||'{}')}catch{}
 for(const [key,name] of Object.entries({Title:'Назва',Description:'Опис',Creator:'Автор',Copyright:'Авторське право',City:'Місто',Country:'Країна'})){
  fields[key]=label(templateBox,name,input(typeof template[key]==='string'?template[key]:''));
 }
 const saveTemplate=el('button','','Зберегти шаблон');saveTemplate.type='button';templateBox.append(saveTemplate);
 templateButton.onclick=()=>templateBox.hidden=!templateBox.hidden;
 saveTemplate.onclick=()=>{
  template=Object.fromEntries(Object.entries(fields).filter(([,v])=>v.value.trim()).map(([k,v])=>[k,v.value.trim()]));
  localStorage.setItem('framefold-metadata-template',JSON.stringify(template));templateBox.hidden=true;
 };
 settings.append(templateBox);
 const openDest=check(destination,'Відкрити папку призначення після копіювання');
 const progress=el('progress');progress.max=1;progress.value=0;
 const message=el('div','transferMessage','Оригінали залишаться без змін. Наявні файли не перезаписуються.');
 const buttons=el('div','transferButtons'),close=el('button','','Закрити'),start=el('button','','Копіювати');
 close.type=start.type='button';buttons.append(close,start);form.append(destination,settings);
 dialog.append(title,el('p','transferSummary','Вибрано фото · '+paths.length),form,progress,message,buttons);
 document.body.append(dialog);
 let running=false,destinationPath='';
 const update=()=>{
  subfolder.parentElement.hidden=mode.value!=='subfolder';folderRow.hidden=mode.value!=='existing';
  pattern.parentElement.hidden=!rename.checked;affix.disabled=mode.value!=='original'&&collision.value==='skip';
  position.disabled=affix.disabled;
 };
 mode.onchange=collision.onchange=rename.onchange=update;update();
 close.onclick=()=>{if(!running)dialog.close()};
 dialog.addEventListener('cancel',e=>{if(running)e.preventDefault()});
 const unsubscribe=api.onTransferProgress(s=>{
  progress.max=Math.max(1,s.total||1);progress.value=s.index||0;
  if(s.stage==='copy')message.textContent='Копіювання · '+s.name;
  if(s.stage==='verify')message.textContent='Перевірка SHA-256 · '+s.name;
  if(s.stage==='done')progress.value=progress.max;
 });
 dialog.addEventListener('close',()=>{unsubscribe();dialog.remove()},{once:true});
 start.onclick=async()=>{
  if(running)return;
  if(mode.value==='existing'&&!folder.value){message.textContent='Виберіть папку призначення.';return}
  if(mode.value==='subfolder'&&!subfolder.value.trim()){message.textContent='Введіть назву підпапки.';return}
  const options={destinationMode:mode.value,destination:folder.value,subfolder:subfolder.value,
   rawJpeg:rawJpeg.value,includeAudio:audio.checked,collision:collision.value,
   duplicateAffix:affix.value,affixPosition:position.value,renamePattern:rename.checked?pattern.value:'',
   template:metadata.checked?template:null};
  if(metadata.checked&&!Object.keys(template).length){message.textContent='Спочатку збережіть шаблон метаданих.';return}
  running=true;start.disabled=close.disabled=true;form.inert=true;
  try{
   localStorage.setItem('framefold-transfer-settings',JSON.stringify({affix:affix.value,position:position.value}));
   const result=await api.transferPhotos(paths,options);
   const problems=[...result.errors.map(e=>e.path+' · '+e.error),...result.skipped.map(s=>s+' · пропущено')];
   message.textContent='Перевірено файлів · '+result.completed.length+(problems.length?'\n'+problems.join('\n'):'');
   if(openDest.checked)for(const p of result.destinations)await openFolder(p,false,true);
   start.hidden=true;
  }catch(e){message.textContent='Помилка: '+e.message}
  finally{running=false;close.disabled=false;start.disabled=false;form.inert=false}
 };
 dialog.showModal();
}
