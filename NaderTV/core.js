(function(root){
 function parse(data,base){
  if(/^#EXT-X-/m.test(data))return [{title:'HLS',url:base,id:'0',type:'live'}];
  var list=[],name='',group='',logo='',seen=Object.create(null);
  data.split(/\r?\n/).forEach(function(line){
   line=line.trim();
   if(/^#EXTINF:/i.test(line)){
    name=line.slice(line.indexOf(',')+1);
    group=(line.match(/group-title="([^"]+)"/i)||[])[1]||'';
    logo=(line.match(/tvg-logo="([^"]+)"/i)||[])[1]||'';
   }else if(line&&line[0]!=='#'){
    try{
     var u=new URL(line,base);
     if(/^https?:$/.test(u.protocol)&&(name||/^https?:/i.test(line))){
      // One URL may carry several channels under different names; only a bare
      // repeat of a known URL (no name) or the same name twice is a duplicate.
      var known=seen[u.href];
      if(known&&(!name||known[name])){name=group=logo='';return}
      seen[u.href]=known||Object.create(null);
      if(name)seen[u.href][name]=true;
      list.push({title:name||'TV '+(list.length+1),url:u.href,id:String(list.length),type:'live',group:group,art:logo});
     }
    }catch(e){}
    name=group=logo='';
   }
  });return list;
 }
 function items(data,type,groups){
  var seen=Object.create(null),out=[];
  if(!Array.isArray(data))return out;
  data.forEach(function(x){
   if(!x)return;
   var id=String(type==='series'?x.series_id:type==='episode'?x.id:x.stream_id);
   if(!/^\d+$/.test(id)||seen[id])return;
   seen[id]=1;
   out.push({id:id,title:String(x.title||x.name||id),type:type,art:x.cover||x.stream_icon||'',
    group:groups&&groups[x.category_id]||'',rating:x.rating||'',ext:/^[a-z0-9]{1,8}$/i.test(x.container_extension)?x.container_extension:'mp4'});
  });return out;
 }
 function episodes(obj){
  var a=[],e=obj&&obj.episodes||{};
  Object.keys(e).sort(function(i,j){return i-j}).forEach(function(k){
   items(e[k],'episode').forEach(function(x,i){x.title='S'+k+' · E'+(i+1)+'   '+x.title;a.push(x)});
  });return a;
 }
 function normalize(s){
  s=s.trim().toLowerCase();
  if(/[\u0640\u064b-\u065f\u0670]/.test(s))s=s.replace(/[\u0640\u064b-\u065f\u0670]/g,'');
  if(/[أإآٱ]/.test(s))s=s.replace(/[أإآٱ]/g,'ا');
  if(s.indexOf('ى')!==-1)s=s.replace(/ى/g,'ي');
  if(/[٠-٩]/.test(s))s=s.replace(/[٠-٩]/g,function(c){return c.charCodeAt(0)-1632});
  return /\s\s/.test(s)?s.replace(/\s+/g,' '):s
 }
 function match(x,q){
  if(!q)return true;
  if(x.searchTitle===undefined)x.searchTitle=normalize(x.title);
  return x.searchTitle.indexOf(q)>=0
 }
 function filter(list,q,group){
  q=normalize(q);
  return list.filter(function(x){return (!group||x.group===group)&&match(x,q)});
 }
 function recent(arr,key){return [key].concat(arr.filter(function(k){return k!==key})).slice(0,60)}
 root.TV={normalize:normalize,match:match,parse:parse,items:items,episodes:episodes,filter:filter,recent:recent};
})(typeof module==='object'?module.exports:window);
