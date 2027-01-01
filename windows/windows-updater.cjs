'use strict';
const fs=require('node:fs');
const fsp=fs.promises;
const path=require('node:path');
const crypto=require('node:crypto');
const {Readable,Transform}=require('node:stream');
const {pipeline}=require('node:stream/promises');
const {spawn}=require('node:child_process');
const REPO='noctaaproject/noctaa-downloads';
const UPDATE_API='https://api.github.com/repos/'+REPO+'/releases/latest';
const MAX_SIZE=512*1024*1024;
const parseVersion=v=>typeof v==='string'&&/^\d{1,8}\.\d{1,8}\.\d{1,8}$/.test(v)?v.split('.').map(Number):null;
function newerVersion(candidate,current){const a=parseVersion(candidate),b=parseVersion(current);if(!a||!b)return false;for(let i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i];return false}
function parseRelease(release,current){
 if(!release||release.draft||release.prerelease)return null;
 const tag=String(release.tag_name||''),version=tag.replace(/^windows-v/,'');if(tag!=='windows-v'+version||!newerVersion(version,current))return null;
 const a=Array.isArray(release.assets)&&release.assets.find(x=>x?.name==='noctaa-Setup.exe'&&x.state==='uploaded');
 if(!a||!Number.isSafeInteger(a.size)||a.size<1024*1024||a.size>MAX_SIZE)throw Error('El instalador oficial no está disponible.');
 const digest=String(a.digest||'');if(!/^sha256:[a-f0-9]{64}$/i.test(digest))throw Error('El instalador todavía no tiene una verificación SHA-256 publicada.');
 const url='https://github.com/'+REPO+'/releases/download/'+tag+'/noctaa-Setup.exe';
 if(a.browser_download_url!==url)throw Error('El enlace del instalador no es el oficial.');
 return {version,url,size:a.size,digest:digest.slice(7).toLowerCase()};
}
function allowedRedirect(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&!u.hash&&['release-assets.githubusercontent.com','objects.githubusercontent.com','github-releases.githubusercontent.com'].includes(u.hostname)}catch{return false}}
async function fetchInstaller(fetcher,update,signal){
 let url=update.url;for(let i=0;i<5;i++){
  const r=await fetcher(url,{redirect:'manual',headers:{'User-Agent':'noctaa-desktop','Accept-Encoding':'identity'},signal});
  if([301,302,303,307,308].includes(r.status)){const next=r.headers.get('location');await r.body?.cancel().catch(()=>{});if(!allowedRedirect(next))throw Error('Redirección del instalador no autorizada.');url=next;continue}
  if(!r.ok||!r.body)throw Error('No se pudo descargar el instalador.');
  return r;
 }throw Error('Demasiadas redirecciones al descargar.');
}
async function downloadInstaller(update,root,onProgress=()=>{},fetcher=fetch){
 await fsp.mkdir(root,{recursive:true});
 const dir=await fsp.mkdtemp(path.join(root,'update-'));const file=path.join(dir,'noctaa-Setup.exe');
 try{
  const r=await fetchInstaller(fetcher,update,AbortSignal.timeout(20*60*1000));
  const sha=crypto.createHash('sha256');let received=0,last=-1;
  await pipeline(Readable.fromWeb(r.body),new Transform({transform(chunk,_enc,cb){
   received+=chunk.length;if(received>update.size)return cb(Error('El tamaño del instalador no coincide.'));
   sha.update(chunk);let percent=Math.floor(received/update.size*100);if(percent!==last){last=percent;onProgress(percent)}cb(null,chunk);
  }}),fs.createWriteStream(file,{flags:'wx',mode:0o600}));
  if(received!==update.size||sha.digest('hex')!==update.digest)throw Error('La verificación del instalador falló. No se instalará.');
  return {file,dir};
 }catch(e){await fsp.rm(dir,{recursive:true,force:true}).catch(()=>{});throw e}
}
function launchInstaller(file){return new Promise((resolve,reject)=>{const child=spawn(file,['--updated','/S'],{detached:true,stdio:'ignore',windowsHide:true,shell:false});child.once('error',reject);child.once('spawn',()=>{child.unref();resolve()})})}
function createWindowsUpdater({app,dialog,getWindow,canOffer=()=>true,fetcher=fetch,platform=process.platform,launch=launchInstaller}){
 let status={phase:'idle',current:app.getVersion(),available:null,percent:0,message:'',automatic:true},pending=null,downloaded=null,task=null,installTask=null,confirming=false,lastCheck=0;
 const root=path.join(app.getPath('userData'),'updates');
 const supported=()=>platform==='win32'&&app.isPackaged;
 const set=(phase,patch={})=>{status={...status,phase,...patch};const w=getWindow();if(w&&!w.isDestroyed()){try{w.setProgressBar(phase==='downloading'?status.percent/100:-1)}catch{}}return snapshot()};
 const snapshot=()=>({...status,supported:supported()});
 async function run(){
  if(!supported())return set('error',{message:'Las actualizaciones están disponibles en la app instalada de Windows.'});
  if(downloaded||installTask)return snapshot();
  lastCheck=Date.now();pending=null;set('checking',{message:'',percent:0,available:null});
  try{
   const r=await fetcher(UPDATE_API,{headers:{Accept:'application/vnd.github+json','User-Agent':'noctaa-desktop'},redirect:'error',signal:AbortSignal.timeout(12000)});
   if(!r.ok)throw Error('No se pudo consultar GitHub.');
   pending=parseRelease(await r.json(),app.getVersion());
   if(!pending)return set('current',{available:null});
   set('downloading',{available:pending.version,percent:0,message:''});
   downloaded=await downloadInstaller(pending,root,p=>set('downloading',{percent:p}),fetcher);
   return set('ready',{percent:100});
  }catch(e){pending=null;return set('error',{message:String(e.message||'No se pudo actualizar.'),percent:0})}
 }
 function automatic(force=false){
  if(task)return task;
  if(!force&&Date.now()-lastCheck<60*60*1000)return Promise.resolve(snapshot());
  task=run().finally(()=>{task=null});return task;
 }
 function shouldInstallOnQuit(){return supported()&&!!downloaded&&!!pending&&status.phase==='ready'}
 function installOnQuit(){
  if(installTask)return installTask;
  if(!shouldInstallOnQuit())return Promise.resolve(false);
  set('installing');
  installTask=(async()=>{
   try{
    const stat=await fsp.stat(downloaded.file);const hash=crypto.createHash('sha256');
    for await(const buf of fs.createReadStream(downloaded.file))hash.update(buf);
    if(stat.size!==pending.size||hash.digest('hex')!==pending.digest)throw Error('La verificación del instalador falló. No se instalará.');
    await launch(downloaded.file);return true;
   }catch(e){
    console.warn('[noctaa] Windows update:',String(e.message||e));
    await fsp.rm(downloaded.dir,{recursive:true,force:true}).catch(()=>{});downloaded=null;
    set('error',{message:String(e.message||'No se pudo iniciar el instalador.'),percent:0});return false;
   }
  })();return installTask;
 }
 async function manual(){
  if(!shouldInstallOnQuit())return automatic(true);
  const w=getWindow();
  if(confirming||!w||w.isDestroyed()||!canOffer())return snapshot();
  confirming=true;
  try{
   const a=await dialog.showMessageBox(w,{type:'info',title:'[noctaa]',message:'Instalar actualización',detail:'Se cerrará noctaa para actualizar. También podés esperar y se instalará automáticamente cuando salgas de la app.',buttons:['Instalar y cerrar','Más tarde'],defaultId:1,cancelId:1,noLink:true});
   if(a.response===0)app.quit();
  }finally{confirming=false}return snapshot();
 }
 async function cleanup(){try{for(const entry of await fsp.readdir(root,{withFileTypes:true})){if(!entry.isDirectory()||!/^update-[a-zA-Z0-9]+$/.test(entry.name))continue;const dir=path.join(root,entry.name),st=await fsp.stat(dir);if(Date.now()-st.mtimeMs>86400000)await fsp.rm(dir,{recursive:true,force:true}).catch(()=>{})}}catch{}}
 return {snapshot,manual,automatic,shouldInstallOnQuit,installOnQuit,cleanup};
}
module.exports={newerVersion,parseRelease,allowedRedirect,downloadInstaller,createWindowsUpdater};
