const {app,BrowserWindow,shell,dialog,session}=require('electron');
const path=require('node:path');
const HOME='https://noctaa.onrender.com';
let win,busy=false;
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
 const grant=await received;listener.close();const r=await fetch(HOME+'/desktop/exchange',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({grant,verifier}),signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('No se pudo completar el inicio de sesion');const {token}=await r.json();if(!/^[a-f0-9]{64}$/.test(token))throw Error('Sesion incorrecta');await win.webContents.session.cookies.set({url:HOME,name:'noctaa_session',value:token,path:'/',secure:true,httpOnly:true,sameSite:'lax',expirationDate:Date.now()/1000+2592000});await win.loadURL(HOME);win.show();win.focus();
 }catch(e){dialog.showErrorBox('noctaa',String(e.message||e))}finally{clearTimeout(timer);if(listener?.listening)listener.close();busy=false}}
function create(){win=new BrowserWindow({width:1280,height:850,minWidth:380,minHeight:500,backgroundColor:'#191919',autoHideMenuBar:true,icon:path.join(__dirname,'build','icon.ico'),webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,partition:'persist:noctaa'}});win.setMenu(null);const wc=win.webContents;wc.session.setPermissionRequestHandler((_,p,cb)=>cb(false));wc.on('will-navigate',(e,u)=>{if(same(u)&&new URL(u).pathname==='/auth/google'){e.preventDefault();login()}else if(!same(u)){e.preventDefault();if(/^https:\/\//i.test(u))shell.openExternal(u)}});wc.on('will-redirect',(e,u)=>{if(!same(u)){e.preventDefault()}});wc.setWindowOpenHandler(({url})=>{if(same(url)&&new URL(url).pathname==='/auth/google')login();else if(/^https:\/\//i.test(url))shell.openExternal(url);return {action:'deny'}});win.loadURL(HOME).catch(()=>dialog.showErrorBox('noctaa','No se pudo conectar. Revisa tu conexion y vuelve a abrir la app.'));}
app.setAppUserModelId('com.noctaa.desktop');app.whenReady().then(create);app.on('window-all-closed',()=>app.quit());
