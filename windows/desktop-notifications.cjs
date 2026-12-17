// Native notifications are opt-in on each installed desktop client.
const fs=require('node:fs');
function createDesktopNotices({Notification,file,focus,icon}){
 let enabled=false,lastAt=0;
 try{enabled=JSON.parse(fs.readFileSync(file,'utf8'))===true}catch{}
 const shown=new Set(),active=new Set();
 function supported(){try{return Notification.isSupported()}catch{return false}}
 function show(body){
  if(!supported())return false;
  try{
   const n=new Notification({title:'[noctaa]',body,icon,silent:false});
   active.add(n);
   const release=()=>{active.delete(n);clearTimeout(timer)};
   const timer=setTimeout(release,300000);timer.unref?.();
   n.once('close',release);n.once('failed',release);
   n.on('click',()=>{try{focus()}catch{}release()});n.show();return true;
  }catch{return false}
 }
 return {
  isEnabled:()=>enabled,
  setEnabled(next){
   if(typeof next!=='boolean')return {enabled,supported:supported()};
   if(next&&!supported())return {enabled,supported:false};
   fs.writeFileSync(file,JSON.stringify(next),{mode:0o600});enabled=next;
   if(!next){for(const n of [...active])try{n.close()}catch{}active.clear();shown.clear()}
   return {enabled,supported:supported(),testShown:next?show('Notificaciones de noctaa activadas.'):false};
  },
  send(id,body){
   if(!enabled||typeof id!=='string'||!id||id.length>200||typeof body!=='string'||shown.has(id))return false;
   const message=Array.from(body.replace(/[\u0000-\u001f\u007f]/g,' ').trim()).slice(0,240).join('');
   if(!message||Date.now()-lastAt<1200)return false;
   if(!show(message))return false;
   lastAt=Date.now();shown.add(id);if(shown.size>1000)shown.delete(shown.values().next().value);return true;
  },
  dispose(){for(const n of [...active])try{n.close()}catch{}active.clear()}
 };
}
module.exports={createDesktopNotices};
