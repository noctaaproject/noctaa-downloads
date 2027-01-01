const {app,BrowserWindow,WebContentsView,shell,dialog,ipcMain,Notification}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {createDesktopNotices}=require('./desktop-notifications.cjs');
const {DiscordPresence,validMode}=require('./discord-presence.cjs');
const HOME='https://noctaa.onrender.com';
let win,appContents,busy=false;
function same(u){try{return new URL(u).origin===HOME}catch{return false}}
const http=require('node:http'),crypto=require('node:crypto');
async function login(){if(busy)return;busy=true;let listener,timer;try{
 const verifier=crypto.randomBytes(32).toString('hex'),state=crypto.randomBytes(32).toString('hex'),challenge=crypto.createHash('sha256').update(verifier).digest('hex');
 let resolveGrant,rejectGrant;const received=new Promise((resolve,reject)=>{resolveGrant=resolve;rejectGrant=reject});received.catch(()=>{});
 listener=http.createServer((req,res)=>{const port=listener.address().port;let u;try{u=new URL(req.url,'http://127.0.0.1:'+port)}catch{res.writeHead(400);return res.end()}
 if(req.method!=='GET'||req.headers.host!=='127.0.0.1:'+port||u.pathname!=='/callback'||u.searchParams.get('state')!==state||!/^[a-f0-9]{64}$/.test(u.searchParams.get('grant')||'')){res.writeHead(404);return res.end('No encontrado')}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'"});res.end('<!doctype html><meta charset="utf-8"><title>[noctaa]</title><body style="background:#191919;color:#eee;font:16px system-ui;text-align:center;padding:15vh 24px"><h1>[noctaa]</h1><p>Cuenta autorizada. Volvé a la aplicación.</p></body>');resolveGrant(u.searchParams.get('grant'));});
 await new Promise((resolve,reject)=>{listener.once('error',reject);listener.listen(0,'127.0.0.1',resolve)});
 timer=setTimeout(()=>rejectGrant(Error('Inicio de sesion vencido. Intenta nuevamente.')),600000);
 const url=HOME+'/auth/google?'+new URLSearchParams({desktop_port:String(listener.address().port),desktop_challenge:challenge,desktop_state:state});await shell.openExternal(url);
 const grant=await received;listener.close();const r=await fetch(HOME+'/desktop/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant,verifier}),signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('No se pudo completar el inicio de sesion');const {token}=await r.json();if(!/^[a-f0-9]{64}$/.test(token))throw Error('Sesion incorrecta');await appContents.session.cookies.set({url:HOME,name:'noctaa_session',value:token,path:'/',secure:true,httpOnly:true,sameSite:'lax',expirationDate:Date.now()/1000+2592000});await appContents.loadURL(HOME);win.show();win.focus();appContents.focus();
 }catch(e){dialog.showErrorBox('noctaa',String(e.message||e))}finally{clearTimeout(timer);if(listener?.listening)listener.close();busy=false}}
// F11 belongs to the native window, independently of the web app or its menus.
function bindFullscreenShortcut(window,contents=window.webContents){
 contents.on('before-input-event',(event,input)=>{
  if(input.key!=='F11'||input.control||input.alt||input.meta||input.shift||input.isComposing)return;
  event.preventDefault();
  if(input.type!=='keyDown'||input.isAutoRepeat||window.isDestroyed())return;
  window.setFullScreen(!window.isFullScreen());
 });
}
// Keep the webpage's viewport independent of the title bar. The local shell
// owns only the draggable strip; the native overlay owns the window buttons.
const TITLE_HEIGHT=30;
const DEFAULT_COLOR='#191919';
function titleSymbols(color){
 const [r,g,b]=color.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 return .2126*r+.7152*g+.0722*b>.179?'#191919':'#f5f5f5';
}
function create(){
 const window=win=new BrowserWindow({
  width:1280,height:850,minWidth:380,minHeight:500,fullscreenable:true,
  backgroundColor:DEFAULT_COLOR,autoHideMenuBar:true,
  titleBarStyle:'hidden',titleBarOverlay:{color:DEFAULT_COLOR,symbolColor:titleSymbols(DEFAULT_COLOR),height:TITLE_HEIGHT},
  icon:path.join(__dirname,'build','icon.ico'),
  webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true}
 });
 window.setMenu(null);
 const chrome=window.webContents;
 const view=new WebContentsView({webPreferences:{
  nodeIntegration:false,contextIsolation:true,sandbox:true,partition:'persist:noctaa',
  preload:path.join(__dirname,'theme-preload.cjs')
 }});
 const wc=appContents=view.webContents;
 view.setBackgroundColor(DEFAULT_COLOR);
 window.contentView.addChildView(view);
 let color=DEFAULT_COLOR,title='[noctaa]',chromeReady=false;
 function layout(){
  if(window.isDestroyed())return;
  const {width,height}=window.getContentBounds();
  const top=window.isFullScreen()?0:TITLE_HEIGHT;
  view.setBounds({x:0,y:top,width:Math.max(0,width),height:Math.max(0,height-top)});
 }
 function paintChrome(){
  if(window.isDestroyed())return;
  const ink=titleSymbols(color);
  window.setBackgroundColor(color);
  window.setTitleBarOverlay({color,symbolColor:ink,height:TITLE_HEIGHT});
  view.setBackgroundColor(color);
  if(chromeReady&&!chrome.isDestroyed()){
   // Values are serialized, and only the trusted local shell receives them.
   chrome.executeJavaScript(`document.documentElement.style.backgroundColor=${JSON.stringify(color)};document.documentElement.style.color=${JSON.stringify(ink)};document.getElementById('window-title').textContent=${JSON.stringify(title)};`).catch(()=>{});
  }
 }
 function receiveTheme(event,value){
  if(window.isDestroyed()||event.sender!==wc||!event.senderFrame||event.senderFrame.parent!==null||!same(event.senderFrame.url))return;
  if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))return;
  const next=value.toLowerCase();if(next===color)return;
  color=next;paintChrome();
 }
 ipcMain.on('noctaa:title-theme',receiveTheme);
 // Presence preference stays on this PC. Song names are never sent by default.
 const modeFile=path.join(app.getPath('userData'),'discord-presence.json');
 let mode='general';try{const saved=JSON.parse(fs.readFileSync(modeFile,'utf8'));if(validMode(saved))mode=saved}catch{}
 const presence=new DiscordPresence({mode});presence.start();
 function trustedPresence(e){return !window.isDestroyed()&&e.sender===wc&&e.senderFrame&&e.senderFrame.parent===null&&same(e.senderFrame.url)}
 ipcMain.handle('noctaa:discord-mode',e=>trustedPresence(e)?presence.mode:'off');
 ipcMain.handle('noctaa:discord-set-mode',(e,next)=>{
  if(!trustedPresence(e)||!validMode(next))return 'off';
  // Persist before changing a privacy preference.
  try{fs.writeFileSync(modeFile,JSON.stringify(next),{mode:0o600})}catch{throw Error('No se pudo guardar la preferencia de Discord')}
  presence.setMode(next);return presence.mode;
 });
 function receivePresence(e,track){if(trustedPresence(e))presence.update(track)}
 ipcMain.on('noctaa:discord-track',receivePresence);
 const desktopNotices=createDesktopNotices({Notification,file:path.join(app.getPath('userData'),'desktop-notifications.json'),icon:path.join(__dirname,'build','icon.ico'),focus:()=>{if(window.isDestroyed())return;if(window.isMinimized())window.restore();window.show();window.focus();wc.focus()}});
 ipcMain.handle('noctaa:desktop-notices-set',(e,enabled)=>trustedPresence(e)?desktopNotices.setEnabled(enabled):{enabled:false,supported:false});
 function receiveDesktopNotice(e,id,body){if(trustedPresence(e))desktopNotices.send(id,body)}
 ipcMain.on('noctaa:desktop-notice',receiveDesktopNotice);
 // Poll only for notifications while the enabled app is minimized.
 const noticePoll=setInterval(()=>{if(desktopNotices.isEnabled()&&!wc.isDestroyed()&&!window.isDestroyed()&&(window.isMinimized()||!window.isVisible())&&same(wc.getURL()))wc.send('noctaa:desktop-notice-poll')},15000);noticePoll.unref?.();

 wc.on('did-start-navigation',(_e,_url,isInPlace,isMainFrame)=>{if(isMainFrame&&!isInPlace)presence.update(null)});
 wc.on('render-process-gone',()=>presence.update(null));

 wc.on('page-title-updated',(_event,next)=>{
  title=String(next||'[noctaa]').slice(0,120);if(!window.isDestroyed()){window.setTitle(title);paintChrome()}
 });
 chrome.on('will-navigate',e=>e.preventDefault());
 chrome.setWindowOpenHandler(()=>({action:'deny'}));
 chrome.session.setPermissionRequestHandler((_,p,cb)=>cb(false));
 chrome.on('did-finish-load',()=>{chromeReady=true;paintChrome()});
 window.on('resize',layout);
 window.on('maximize',layout);
 window.on('unmaximize',layout);
 window.on('enter-full-screen',layout);
 window.on('leave-full-screen',()=>{layout();paintChrome()});
 window.on('closed',()=>{
  ipcMain.removeListener('noctaa:title-theme',receiveTheme);
  ipcMain.removeListener('noctaa:discord-track',receivePresence);
  clearInterval(noticePoll);desktopNotices.dispose();ipcMain.removeListener('noctaa:desktop-notice',receiveDesktopNotice);ipcMain.removeHandler('noctaa:desktop-notices-set');
  ipcMain.removeHandler('noctaa:discord-mode');ipcMain.removeHandler('noctaa:discord-set-mode');presence.stop();
  if(!wc.isDestroyed())wc.close({waitForBeforeUnload:false});
  if(appContents===wc)appContents=null;
 });
 layout();
 bindFullscreenShortcut(window,chrome);bindFullscreenShortcut(window,wc);
 wc.session.setPermissionRequestHandler((_,p,cb)=>cb(false));
 wc.on('will-navigate',(e,u)=>{if(same(u)&&new URL(u).pathname==='/auth/google'){e.preventDefault();login()}else if(!same(u)){e.preventDefault();if(/^https:\/\//i.test(u))shell.openExternal(u)}});
 wc.on('will-redirect',(e,u)=>{if(!same(u)){e.preventDefault()}});
 wc.setWindowOpenHandler(({url})=>{if(same(url)&&new URL(url).pathname==='/auth/google')login();else if(/^https:\/\//i.test(url))shell.openExternal(url);return {action:'deny'}});
 window.loadFile(path.join(__dirname,'titlebar.html')).catch(()=>dialog.showErrorBox('noctaa','No se pudo cargar la barra de la aplicación.'));
 wc.loadURL(HOME).then(()=>{if(!wc.isDestroyed()&&!window.isDestroyed())wc.focus()}).catch(()=>{if(!window.isDestroyed())dialog.showErrorBox('noctaa','No se pudo conectar. Revisa tu conexion y vuelve a abrir la app.')});
}
// Native updater: detect the latest official Windows release, offer the installer.
const UPDATE_API='https://api.github.com/repos/noctaaproject/noctaa-downloads/releases/latest';
let updateBusy=false,offeredVersion='',pendingUpdate=null;
function newerVersion(candidate,current){const parse=v=>/^\d+\.\d+\.\d+$/.test(v)?v.split('.').map(Number):null;const a=parse(candidate),b=parse(current);if(!a||!b)return false;for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}return false}
async function offerUpdate(){if(!pendingUpdate||!win||win.isDestroyed()||!win.isFocused()||busy||offeredVersion===pendingUpdate.version)return;const update=pendingUpdate;offeredVersion=update.version;try{const answer=await dialog.showMessageBox(win,{type:'info',title:'noctaa',message:'Hay una actualización de noctaa disponible.',detail:'Versión '+update.version+'. Podés descargar el instalador y actualizar cuando quieras. La música y tus datos locales no se modifican.',buttons:['Descargar actualización','Más tarde'],defaultId:1,cancelId:1,noLink:true});if(answer.response===0)await shell.openExternal(update.url)}catch{}}
async function checkWindowsUpdate(){if(process.platform!=='win32'||!app.isPackaged||updateBusy)return;updateBusy=true;try{let r=await fetch(UPDATE_API,{headers:{Accept:'application/vnd.github+json','User-Agent':'noctaa-desktop'},signal:AbortSignal.timeout(10000)});if(!r.ok)return;let release=await r.json(),version=String(release.tag_name||'').replace(/^windows-v/,'');if(release.draft||release.prerelease||!newerVersion(version,app.getVersion()))return;let asset=release.assets?.find(x=>x.name==='noctaa-Setup.exe'&&x.state==='uploaded'&&x.size>1024*1024);if(!asset)return;let url=new URL(asset.browser_download_url);if(url.origin!=='https://github.com'||url.pathname!=='/noctaaproject/noctaa-downloads/releases/download/windows-v'+version+'/noctaa-Setup.exe'||url.search||url.hash||url.username||url.password)return;pendingUpdate={version,url:url.href};await offerUpdate()}catch{}finally{updateBusy=false}}
app.setAppUserModelId('com.noctaa.desktop');app.whenReady().then(()=>{create();win.on('focus',()=>{offerUpdate()});setTimeout(checkWindowsUpdate,15000);const timer=setInterval(checkWindowsUpdate,6*60*60*1000);timer.unref?.()});app.on('window-all-closed',()=>app.quit());
