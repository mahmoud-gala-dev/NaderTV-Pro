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
     if(/^https?:$/.test(u.protocol)&&(name||/^https?:/i.test(line))&&!seen[u.href]){
      seen[u.href]=true;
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
 function filter(list,q,group){
  q=q.trim().toLowerCase();
  return list.filter(function(x){return (!group||x.group===group)&&x.title.toLowerCase().indexOf(q)>=0});
 }
 function recent(arr,key){return [key].concat(arr.filter(function(k){return k!==key})).slice(0,60)}
 root.TV={parse:parse,items:items,episodes:episodes,filter:filter,recent:recent};
})(typeof module==='object'?module.exports:window);
