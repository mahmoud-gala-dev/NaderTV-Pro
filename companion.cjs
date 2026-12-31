// Optional private LAN service. Credentials stay in memory; never log stream URLs.
const https=require('node:https'),fs=require('node:fs'),path=require('node:path')
const {spawn}=require('node:child_process'),{randomBytes}=require('node:crypto')
const phone=`<!doctype html><html dir="rtl" lang="ar"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:6vh auto;background:#091826;color:white;font:20px Arial;max-width:420px;padding:18px}input,button{display:block;box-sizing:border-box;width:100%;padding:14px;margin:12px 0;background:#153549;color:white;border:1px solid #57959d;border-radius:10px;font-size:18px}button{background:#63e6be;color:#082534}</style>
<h1>NADER / TV</h1><p>إرسال اشتراك للشاشة. افتح الاستيراد من التطبيق خلال دقيقتين.</p>
<form autocomplete="off"><input placeholder="رمز الكمبيوتر" type="password" required><input placeholder="اسم الاشتراك" required>
<input dir="ltr" placeholder="HTTPS / HTTP Server or M3U URL" required><input placeholder="البورت"><input placeholder="المستخدم (اتركه فارغًا لقائمة M3U)"><input type="password" placeholder="كلمة مرور الاشتراك">
<button>إرسال للشاشة</button></form><output></output><script>
document.forms[0].onsubmit=async function(e){
 e.preventDefault();var [code,name,host,port,user,pass]=Array.from(document.querySelectorAll('input'),i=>i.value);
 var r=await fetch('/send',{method:'POST',body:JSON.stringify({code,name,host,port,user,pass})});
 document.querySelector('output').textContent=r.ok?'استلم الاشتراك الآن من الشاشة':'راجع الرمز والبيانات';
 if(r.ok)this.reset()
}</script></html>`
function snapshot(text,seconds){
 const parts=[...text.matchAll(/#EXTINF:([\d.]+),[^\n]*\r?\n(\d+\.ts)/g)]
 if(!parts.length)return null
 let total=0,selected=[]
 for(let i=parts.length-1;i>=0&&total<seconds;i--){total+=+parts[i][1];selected.unshift(parts[i][0])}
 return '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:'+Math.ceil(Math.max(...parts.map(p=>+p[1])))+'\n#EXT-X-PLAYLIST-TYPE:VOD\n'+selected.join('\n')+'\n#EXT-X-ENDLIST\n'
}
function record(url,folder,seconds){
 fs.mkdirSync(folder,{recursive:true,mode:0o700})
 return spawn('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-protocol_whitelist','http,https,tcp,tls','-rw_timeout','15000000',...(url.startsWith('https:')?['-tls_verify','1']:[]),'-i',url,'-t',String(seconds),'-map','0:v:0','-map','0:a:0?','-c','copy','-f','hls','-hls_time','4','-hls_list_size','0','-hls_flags','temp_file','-hls_playlist_type','event','-hls_segment_filename','%06d.ts','index.m3u8'],{cwd:folder,stdio:['ignore','ignore','ignore'],windowsHide:true})
}
function localOrigin(origin){
 if(!origin||origin==='null')return true
 try{
  const host=new URL(origin).hostname
  return host==='localhost'||host==='::1'||host==='127.0.0.1'||/^10\./.test(host)||/^192\.168\./.test(host)||/^172\.(1[6-9]|2\d|3[01])\./.test(host)
 }catch{return false}
}
function folderBytes(folder){
 let total=0
 try{for(const name of fs.readdirSync(folder)){try{total+=fs.statSync(path.join(folder,name)).size}catch{}}}catch{}
 return total
}
function cleanup(root,maxBytes){
 if(!(maxBytes>0)||!fs.existsSync(root))return 0
 let dirs=[]
 for(const dir of fs.readdirSync(root,{withFileTypes:true})){
  if(!dir.isDirectory())continue
  const folder=path.join(root,dir.name)
  try{dirs.push({folder,at:fs.statSync(folder).mtimeMs,bytes:folderBytes(folder)})}catch{}
 }
 dirs.sort((a,b)=>b.at-a.at)
 let total=dirs.reduce((n,d)=>n+d.bytes,0),removed=0
 for(let i=dirs.length-1;i>=0&&total>maxBytes;i--){
  try{fs.rmSync(dirs[i].folder,{recursive:true,force:true});total-=dirs[i].bytes;removed++}catch{}
 }
 return removed
}
function advertise(host,port){
 const dgram=require('node:dgram'),socket=dgram.createSocket({type:'udp4',reuseAddr:true})
 const payload=JSON.stringify({app:'nadertv-companion',host,port,https:'https://'+host+':'+port})
 socket.on('error',()=>{})
 try{
  socket.bind(()=>{try{socket.setBroadcast(true)}catch{}
   const beat=setInterval(()=>{try{socket.send(payload,8767,'255.255.255.255')}catch{}},2000)
   beat.unref()
  })
 }catch{}
 socket.on('message',(msg,info)=>{try{if(String(msg).trim()==='NADERTV?')socket.send(payload,info.port,info.address)}catch{}})
 return socket
}
function service({code,origins,root,base,maxBytes=20*1024*1024*1024}){
 let pending=null,expiry=null,active=null,failures=0,until=0
 const sessions=new Map()
 // Restore only regular session directories, issue new playback URLs at startup.
 if(fs.existsSync(root))for(const dir of fs.readdirSync(root,{withFileTypes:true})){
  if(!dir.isDirectory()||!/^[a-f0-9]{32}$/.test(dir.name))continue
  const folder=path.join(root,dir.name),file=path.join(folder,'index.m3u8')
  if(!fs.existsSync(file)||!fs.lstatSync(file).isFile())continue
  const stat=fs.statSync(file)
  const pad=n=>String(n).padStart(2,'0')
  const title='DVR '+stat.mtime.getFullYear()+'-'+pad(stat.mtime.getMonth()+1)+'-'+pad(stat.mtime.getDate())+' '+pad(stat.mtime.getHours())+':'+pad(stat.mtime.getMinutes())
  sessions.set(randomBytes(16).toString('hex'),{folder,title,status:'saved'})
 }
 return function(req,res){
  const origin=req.headers.origin
  function send(n,data={},type='application/json'){
   const head={'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
   if(origin&&origin!=='null')head['Access-Control-Allow-Origin']=origin
   res.writeHead(n,head)
   res.end(typeof data==='string'?data:JSON.stringify(data))
  }
  // Only this machine's own pages and the TV widget may read the service.
  if(!localOrigin(origin))return send(403)
  const route=req.url
  if(req.method==='GET'&&route==='/')return send(200,phone,'text/html; charset=UTF-8')
  const match=/^\/play\/([a-f0-9]{32})\/(index\.m3u8|last(60|300|600)\.m3u8|\d+\.ts)$/.exec(route)
  if(match&&req.method==='GET'){
   const job=sessions.get(match[1]);if(!job)return send(404)
   if(match[2].endsWith('.ts')){
    const p=path.join(job.folder,match[2]);if(!fs.existsSync(p)||!fs.lstatSync(p).isFile())return send(404)
    const head={'Content-Type':'video/mp2t'}
    if(origin&&origin!=='null')head['Access-Control-Allow-Origin']=origin
    res.writeHead(200,head)
    return fs.createReadStream(p).on('error',()=>res.destroy()).pipe(res)
   }
   try{
    const text=fs.readFileSync(path.join(job.folder,'index.m3u8'),'utf8')
    const body=match[3]?snapshot(text,+match[3]):text
    return body?send(200,body,'application/vnd.apple.mpegurl'):send(404)
   }catch{return send(404)}
  }
  if(req.method!=='POST')return send(404)
  let body='';req.setEncoding('utf8')
  req.on('data',s=>{if(body.length<=8192)body+=s})
  req.on('end',()=>{
   if(body.length>8192)return send(413)
   let d;try{d=JSON.parse(body)}catch{return send(400)}
   if(Date.now()>until){until=Date.now()+60000;failures=0}
   if(failures>=20)return send(429)
   if(!d||d.code!==code){failures++;return send(403)}
   if(route==='/send'){
    if(![d.name,d.host,d.user,d.pass,d.port].every(s=>typeof s==='string')||!d.name||!/^https?:\/\/[^\s]+$/i.test(d.host)||!!d.user!==!!d.pass)return send(400)
    pending=d.user?{name:d.name,fields:[d.host,d.port,d.user,d.pass]}:{name:d.name,url:d.host}
    clearTimeout(expiry);expiry=setTimeout(()=>{pending=null},120000);expiry.unref();return send(200)
   }
   if(route==='/receive'){const value=pending;pending=null;clearTimeout(expiry);return send(200,{source:value})}
   if(route==='/record'){
    if(active)return send(409)
    let u;try{u=new URL(d.url)}catch{return send(400)}
    if(!['http:','https:'].includes(u.protocol)||!origins.includes(u.origin)||u.username||u.password||![5,15,30,60,120].includes(d.minutes))return send(403)
    const id=randomBytes(16).toString('hex'),folder=path.join(root,randomBytes(16).toString('hex'))
    let child;try{child=record(u.href,folder,d.minutes*60)}catch{return send(500)}
    let job={folder,status:'recording',title:String(d.title||'TV').slice(0,90)}
    sessions.set(id,job);active=child
    const limit=setTimeout(()=>child.kill(),(d.minutes*60+90)*1000)
    function finish(ok){clearTimeout(limit);job.status=ok&&fs.existsSync(path.join(folder,'index.m3u8'))?'saved':'failed';if(active===child)active=null;cleanup(root,maxBytes)}
    child.on('error',()=>finish(false));child.on('close',n=>finish(n===0||job.stopped))
    job.stop=()=>{job.stopped=true;child.kill('SIGINT')}
    return send(200,{id})
   }
   if(route==='/stop'){const j=sessions.get(d.id);if(!j||j.status!=='recording')return send(404);j.stop();return send(200)}
   if(route==='/delete'){
    const j=sessions.get(d.id)
    if(!j||!d.id)return send(404)
    if(j.status==='recording')return send(409)
    const folder=path.resolve(j.folder)
    if(!folder.startsWith(path.resolve(root)+path.sep))return send(403)
    sessions.delete(d.id)
    try{fs.rmSync(folder,{recursive:true,force:true})}catch{return send(500)}
    return send(200,{deleted:true})
   }
   if(route==='/list'){
    let total=0
    const jobs=Array.from(sessions,([id,j])=>{
     const bytes=folderBytes(j.folder);total+=bytes
     return {id,status:j.status,title:j.title,url:base+'/play/'+id+'/',bytes,ready:fs.existsSync(path.join(j.folder,'index.m3u8'))}
    }).reverse()
    return send(200,{jobs,total,maxBytes})
   }
   send(404)
  })
 }
}
module.exports={service,record,snapshot,cleanup,advertise,localOrigin}
if(require.main===module){
 const [host,cert,key,...origins]=process.argv.slice(2)
 if(!host||!cert||!key||!/^[A-Za-z0-9.-]+$/.test(host))throw Error('node companion.cjs LAN_HOST CERT_FILE KEY_FILE [TRUSTED_ORIGIN ...]')
 const code=String(require('node:crypto').randomInt(1000000000,10000000000)),base='https://'+host+':8766'
 const root=path.join(require('node:os').homedir(),'NaderTV-Recordings')
 const maxBytes=(Number(process.env.NADERTV_MAX_GB)||20)*1024*1024*1024
 cleanup(root,maxBytes)
 https.createServer({cert:fs.readFileSync(cert),key:fs.readFileSync(key)},service({code,origins:origins.map(s=>new URL(s).origin),root,base,maxBytes})).listen(8766,host,()=>{
  advertise(host,8766)
  console.log(base,'Pairing code:',code,'Recordings:',root)
  try{require('qrcode-terminal').generate(base,{small:true})}catch{}
 })
}
