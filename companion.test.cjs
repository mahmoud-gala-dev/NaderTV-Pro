const {test}=require('node:test'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {service,snapshot}=require('./companion.cjs')
const https=require('node:https'),http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
test('rewind clips exactly the available tail segments',()=>{
 const text=Array.from({length:30},(_,i)=>'#EXTINF:4.000,\n'+i+'.ts\n').join('')
 const clip=snapshot(text,60)
 assert.equal((clip.match(/EXTINF/g)||[]).length,15);assert.match(clip,/\n15.ts/);assert(!clip.includes('\n14.ts'));assert.match(clip,/ENDLIST/)
})
test('HTTPS phone handoff and FFmpeg recording, replay and decoding',{timeout:30000},async()=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'nadertv-'))
 let server,feed
 try{
 const run=(file,args)=>execFileSync(file,args,{cwd:work,stdio:['ignore','pipe','pipe']})
 run('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout','key.pem','-out','cert.pem','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'])
 run('ffmpeg',['-loglevel','error','-f','lavfi','-i','testsrc2=size=160x90:rate=10','-t','14','-c:v','libx264','-g','20','-f','mpegts','feed.ts'])
 const ca=fs.readFileSync(path.join(work,'cert.pem')),key=fs.readFileSync(path.join(work,'key.pem'))
 feed=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'video/mp2t'});fs.createReadStream(path.join(work,'feed.ts')).pipe(res)})
 const listen=s=>new Promise(r=>s.listen(0,'127.0.0.1',r))
 await listen(feed)
 const origin='http://127.0.0.1:'+feed.address().port
 const opts={root:work,origins:[origin],code:'1234567890',base:''}
 server=https.createServer({key,cert:ca});await listen(server)
 opts.base='https://127.0.0.1:'+server.address().port
 server.on('request',service(opts))
 function call(route,body){
  return new Promise((resolve,reject)=>{
   const r=https.request(opts.base+route,{ca,method:body?'POST':'GET'},res=>{
    const chunks=[];res.on('data',v=>chunks.push(v));res.on('end',()=>resolve({status:res.statusCode,bytes:Buffer.concat(chunks)}))
   });r.on('error',reject);r.end(body?JSON.stringify({code:opts.code,...body}):undefined)
  })
 }
 assert.equal((await call('/receive',{code:'wrong'})).status,403)
 assert.equal((await call('/send',{name:'Test',host:origin,port:'',user:'tester',pass:'dummy'})).status,200)
 assert.equal(JSON.parse((await call('/receive',{})).bytes).source.fields[2],'tester')
 assert.equal(JSON.parse((await call('/receive',{})).bytes).source,null)
 assert.equal((await call('/record',{minutes:5,url:'http://untrusted.invalid'})).status,403)
 assert.equal((await call('/record',{minutes:5,url:origin+'/feed.ts',title:'Test'})).status,200)
 let job
 for(let i=0;i<100;i++){
  await new Promise(r=>setTimeout(r,100))
  job=JSON.parse((await call('/list',{})).bytes).jobs[0]
  if(job.status!=='recording')break
 }
 assert.equal(job.status,'saved')
 const prefix='/play/'+job.id+'/'
 const playlist=(await call(prefix+'last60.m3u8')).bytes.toString()
 assert.match(playlist,/ENDLIST/)
 fs.writeFileSync(path.join(work,'clip.m3u8'),playlist)
 for(const segment of playlist.match(/^\d+\.ts$/gm)){
  const part=await call(prefix+segment);assert.equal(part.status,200)
  fs.writeFileSync(path.join(work,segment),part.bytes)
 }
 const seconds=Number(run('ffprobe',['-v','error','-show_entries','format=duration','-of','csv=p=0','clip.m3u8']))
 assert(seconds>=13&&seconds<=15)
 run('ffmpeg',['-v','error','-xerror','-i','clip.m3u8','-f','null','-'])
 }finally{if(feed)feed.close();if(server)server.close();fs.rmSync(work,{recursive:true,force:true})}
})
