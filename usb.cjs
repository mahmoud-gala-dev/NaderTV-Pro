const fs=require('node:fs'),path=require('node:path')
function prepare(tmg,license,drive){
 if(!/\.tmg$/i.test(tmg)||!/(^|[\\/.])license$/i.test(license))throw Error('Supply the original Samsung .tmg and .license files')
 for(const name of [tmg,license]){
  const stat=fs.lstatSync(name)
  if(!stat.isFile()||stat.size===0)throw Error('Expected non-empty regular files')
 }
 if(!fs.statSync(drive).isDirectory())throw Error('Select an existing drive root')
 const target=path.join(drive,'userwidget')
 fs.mkdirSync(target)
 for(const name of [tmg,license]){
  const file=path.join(target,path.basename(name))
  fs.copyFileSync(name,file,fs.constants.COPYFILE_EXCL)
  if(!fs.readFileSync(name).equals(fs.readFileSync(file)))throw Error('Copy verification failed')
 }
 return target
}
module.exports=prepare
if(require.main===module)console.log('Copied. TV verifies licensing:',prepare(...process.argv.slice(2)))
