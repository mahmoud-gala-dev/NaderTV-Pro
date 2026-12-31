// Package the widget: validate config.xml + index.html references, copy a clean
// tree to dist/widget, then sign with the Tizen CLI when it is available.
// Usage: node build.cjs [--studio C:\tizen-studio] [--profile NAME] [--zip]
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib')
const root=__dirname,src=path.join(root,'NaderTV'),dist=path.join(root,'dist')
const args=process.argv.slice(2)
const opt=name=>{const i=args.indexOf('--'+name);return i<0?null:(args[i+1]||true)}
function fail(message){console.error('✖ '+message);process.exit(1)}
function readXml(file){
 const text=fs.readFileSync(file,'utf8')
 const version=(/<widget[^>]*version="([^"]+)"/.exec(text)||[])[1]
 const id=(/<tizen:application[^>]*id="([^"]+)"/.exec(text)||[])[1]
 return {version,id,text}
}
function collect(dir,base=dir,out=[]){
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  if(entry.name==='.project'||entry.name.startsWith('.'))continue
  const full=path.join(dir,entry.name)
  if(entry.isDirectory())collect(full,base,out)
  else out.push(path.relative(base,full))
 }
 return out
}
const widget=readXml(path.join(src,'config.xml'))
if(!widget.version||!widget.id)fail('config.xml is missing version or application id')
const html=fs.readFileSync(path.join(src,'index.html'),'utf8')
for(const [,ref] of html.matchAll(/(?:src|href)="([^"$]+)"/g)){
 if(!fs.existsSync(path.join(src,ref)))fail('index.html references a missing file: '+ref)
}
for(const required of ['app.js','core.js','account.js','tv.css','icon.png','config.xml'])if(!fs.existsSync(path.join(src,required)))fail('missing '+required)
fs.rmSync(dist,{recursive:true,force:true})
const out=path.join(dist,'widget')
fs.mkdirSync(out,{recursive:true})
for(const file of collect(src)){
 fs.mkdirSync(path.dirname(path.join(out,file)),{recursive:true})
 fs.copyFileSync(path.join(src,file),path.join(out,file))
}
console.log('✔ widget ready at '+out+' (version '+widget.version+')')

// Minimal store-only zip so the package can be inspected without extra tools.
function crc32(buf){
 let c=~0
 for(const byte of buf){c^=byte;for(let k=0;k<8;k++)c=(c>>>1)^(0xEDB88320&-(c&1))}
 return ~c>>>0
}
function zip(folder,file){
 const files=collect(folder),chunks=[],central=[]
 const now=new Date(),time=((now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()/2))&0xffff
 const date=(((now.getFullYear()-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate())&0xffff
 let offset=0
 for(const name of files){
  const data=fs.readFileSync(path.join(folder,name)),nameBuf=Buffer.from(name,'utf8')
  const crc=crc32(data)
  const local=Buffer.alloc(30)
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0x0800,6);local.writeUInt16LE(0,8)
  local.writeUInt16LE(time,10);local.writeUInt16LE(date,12);local.writeUInt32LE(crc,14)
  local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(nameBuf.length,26);local.writeUInt16LE(0,28)
  chunks.push(local,nameBuf,data)
  const entry=Buffer.alloc(46)
  entry.writeUInt32LE(0x02014b50,0);entry.writeUInt16LE(20,4);entry.writeUInt16LE(20,6);entry.writeUInt16LE(0x0800,8);entry.writeUInt16LE(0,10)
  entry.writeUInt16LE(time,12);entry.writeUInt16LE(date,14);entry.writeUInt32LE(crc,16)
  entry.writeUInt32LE(data.length,20);entry.writeUInt32LE(data.length,24);entry.writeUInt16LE(nameBuf.length,28)
  entry.writeUInt32LE(offset,42)
  central.push(entry,nameBuf)
  offset+=local.length+nameBuf.length+data.length
 }
 const centralBuf=Buffer.concat(central)
 const end=Buffer.alloc(22)
 end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(files.length,8);end.writeUInt16LE(files.length,10)
 end.writeUInt32LE(centralBuf.length,12);end.writeUInt32LE(offset,16)
 fs.writeFileSync(file,Buffer.concat([Buffer.concat(chunks),centralBuf,end]))
 console.log('✔ '+file+' (unsigned zip, install needs a Samsung signature)')
}

const studio=opt('studio')||process.env.TIZEN_STUDIO||''
const profile=opt('profile')
if(studio&&profile){
 const cli=path.join(studio,'tools','ide','bin',process.platform==='win32'?'tizen.bat':'tizen')
 if(!fs.existsSync(cli))fail('Tizen CLI not found at '+cli)
 const {spawnSync}=require('node:child_process')
 for(const [cmd,extra] of [['build-web',[]],['package',['-t','wgt','-s',profile,'--',out]]]){
  const run=spawnSync(cli,[cmd,...extra],{cwd:out,stdio:'inherit',shell:process.platform==='win32'})
  if(run.status)fail('tizen '+cmd+' failed')
 }
 const built=fs.readdirSync(path.join(out,'.buildResult')).filter(f=>f.endsWith('.wgt'))
 for(const file of built)fs.copyFileSync(path.join(out,'.buildResult',file),path.join(dist,file))
 console.log('✔ signed widget: '+built.join(', '))
}else if(opt('zip')||true){
 zip(out,path.join(dist,'NaderTV-'+widget.version+'.wgt.zip'))
 if(!studio)console.log('ℹ Signing needs Tizen Studio + a Samsung certificate: node build.cjs --studio <dir> --profile <name>')
}
