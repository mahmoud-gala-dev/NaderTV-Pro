const http=require('node:http'),os=require('node:os'),crypto=require('node:crypto')
const page=`<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{background:#091826;color:white;font:24px Arial;text-align:center}button,input{border:0;padding:20px;background:#21465e;color:white;border-radius:12px;font-size:24px;margin:5px;width:26%}input{width:80%}button:active{background:#57ddb2}</style>
<h2>NADER / TV</h2><input id="token" type="password" placeholder="رمز الاقتران" inputmode="numeric"><p></p>
<button onclick="send(38)">↑</button><br><button onclick="send(39)">→</button><button onclick="send(13)">OK</button><button onclick="send(37)">←</button><br><button onclick="send(40)">↓</button><br><button onclick="send(27)">رجوع</button>
<script>async function send(k){let r=await fetch('/key',{method:'POST',body:document.querySelector('input').value+':'+k});document.querySelector('p').textContent=r.ok?'✓':'راجع الرمز والاتصال'}</script></html>`
function server(ip,code){
 const queue=[];let count=0,reset=Date.now()
 return http.createServer((req,res)=>{
  const send=(s,v='')=>{res.statusCode=s;res.end(v)}
  res.setHeader('Cache-Control','no-store')
  if(req.headers.host!==ip+':8765'&&ip!=='127.0.0.1')return send(403)
  if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html;charset=utf-8');return send(200,page)}
  if(req.method!=='POST'||!['/poll','/key'].includes(req.url))return send(404)
  if(req.url==='/poll')res.setHeader('Access-Control-Allow-Origin','*')
  if(Date.now()-reset>60000){count=0;reset=Date.now()}
  if(count>=20)return send(429)
  let text=''
  req.on('data',buf=>{if(text.length<64)text+=buf.toString()})
  req.on('end',()=>{
   if(text.split(':')[0]!==code){count++;return send(403)}
   if(req.url==='/poll'){
    while(queue.length&&Date.now()-queue[0].at>3000)queue.shift()
    return send(200,queue.length?queue.shift().key:'')
   }
   if(!/^\d{8}:(13|27|37|38|39|40)$/.test(text)||queue.length>=8)return send(400)
   queue.push({key:text.split(':')[1],at:Date.now()});send(200)
  })
 })
}
module.exports=server
if(require.main===module){
 const ips=Object.values(os.networkInterfaces()).flat().filter(a=>a.family==='IPv4'&&/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a=>a.address)
 const ip=process.argv[2]||ips[0]
 if(!ips.includes(ip))throw Error('Select a private LAN IPv4 address')
 const code=String(crypto.randomInt(10000000,100000000))
 server(ip,code).listen(8765,ip,()=>{
  let url='http://'+ip+':8765/'
  console.log(url,' Code:',code,' Ctrl+C to stop')
  try{require('qrcode-terminal').generate(url,{small:true})}catch(e){console.log('Optional QR unavailable. Enter the URL manually.')}
 })
}
