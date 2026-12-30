'use strict';
function $(q){return document.querySelector(q)}
var area=$('article'),toast=$('#toast'),av=window.webapis&&window.webapis.avplay,video=$('video');
var state={},source,xc,format,info,cache={},buttons=[],back,pending,notice,playing,profile=0,groupKey,stats={requests:0,failures:0,retries:0,buffering:0,startMs:0};
try{state=JSON.parse(localStorage.getItem('v3')||'{}');if(!state.sources){
 var legacy=JSON.parse(localStorage.getItem('xc')||'null'),link=localStorage.getItem('source');
 state.sources=[];
 if(Array.isArray(legacy)&&legacy.length===4)state.sources.push({name:'Xtream V2',id:'legacyxc',fields:legacy});
 if(link&&/^https?:/.test(link))state.sources.push({name:'M3U V2',id:'legacyurl',url:link});
 if(state.sources.length){localStorage.setItem('v3',JSON.stringify(state));localStorage.removeItem('xc');localStorage.removeItem('source')}
}}catch(e){}
state.sources=state.sources||[];state.users=state.users||[{}, {}, {}];
function save(){try{localStorage.setItem('v3',JSON.stringify(state))}catch(e){say('Storage unavailable')}}
function t(ar,en){return state.en?en:ar}
function say(s){clearTimeout(notice);toast.textContent=s;toast.hidden=!s;notice=setTimeout(function(){toast.hidden=true},4200)}
function cancel(){if(pending){var r=pending;pending=null;r.abort()}}
function page(title,prev,detail){
 cancel();area.turn=null;say('');back=prev;buttons=[];area.textContent='';area.scrollTop=0;
 document.documentElement.dir=state.en?'ltr':'rtl';document.documentElement.lang=state.en?'en':'ar';
 $('main').className=state.light?'light':'';
 $('h1').textContent=title;$('#detail').textContent=detail||'';$('img').hidden=true;
 $('#device').textContent='3.0   /   '+((navigator.userAgent.match(/Tizen[ /][\d.]+/)||['Web'])[0])+'   /   '+['01','02','Kids'][profile];
 $('footer').textContent=t('↑ ↓  تنقّل     •     OK  اختيار     •     رجوع  للقائمة السابقة','↑ ↓ Navigate    •    OK Select    •    Return Back');
}
function control(tag){
 var b=document.createElement(tag);area.appendChild(b);buttons.push(b);if(buttons.length===1)b.focus();return b
}
function add(label,fn){var b=control('button');b.textContent=label;b.onclick=fn;return b}
function field(label,secret,val){var b=control('input');b.type=secret?'password':'text';b.placeholder=label;b.autocomplete='off';b.value=val||'';return b}
function get(url,done,plain,fail){
 cancel();var r=pending=new XMLHttpRequest();stats.requests++;say(t('جارٍ التحميل…','Loading…'));
 r.onerror=r.ontimeout=function(){
  if(pending!==r)return;pending=null;stats.failures++;
  if(fail)return fail();say(t('تعذّر التحميل. راجع الاتصال والسيرفر.','Request failed. Check connection and server.'))
 };
 r.onload=function(){
  if(pending!==r)return;if(r.status<200||r.status>=300)return r.onerror();
  var data=r.responseText;if(!plain)try{data=JSON.parse(data)}catch(e){return r.onerror()}
  pending=null;say('');done(data,r.responseURL||url)
 };
 try{r.open('GET',url);r.timeout=30000;r.send()}catch(e){r.onerror()}
}
function user(){var u=state.users[profile];return u[groupKey]||(u[groupKey]={fav:[],history:[],later:[],resume:{}})}
function key(x){return x.type+':'+x.id}
function toggle(a,k){var i=a.indexOf(k);if(i<0)a.push(k);else a.splice(i,1);save()}
function sources(){
 if(state.locked)return kids();
 source=null;previous=currentLive=null;cache={};xc=null;info=null;
 page(t('مصادر المشاهدة','Sources'),function(){if(window.tizen)tizen.application.getCurrentApplication().exit()},t('المصادر المحفوظة محليًا غير مشفّرة. استخدم HTTPS.','Saved sources are unencrypted. Prefer HTTPS.'));
 state.sources.forEach(function(s,i){add((i+1)+'   /   '+s.name,function(){connect(s,false)})});
 add('+   Xtream Codes',function(){form(false)});
 add('+   M3U  /  HLS  /  URL',function(){form(true)});
 add('English  /  العربية',function(){state.en=!state.en;save();sources()});
 add(t('الإعدادات والفحص','Settings & diagnostics'),settings);
 if(state.sources.length)add(t('حذف مصدر','Delete source'),function(){
  page(t('اختر المصدر لحذفه','Select to delete'),sources);
  state.sources.forEach(function(s,i){add(s.name,function(){page(s.name,sources);add(t('إلغاء','Cancel'),sources);add(t('تأكيد الحذف','Confirm deletion'),function(){state.sources.splice(i,1);state.users.forEach(function(u){delete u[s.id]});save();sources()})})})
 })
}
function form(link){
 page(link?'M3U / URL':'Xtream Codes',sources,t('اكتب البروتوكول كما أرسله المزوّد. بيانات HTTP تنتقل دون تشفير. الحفظ المحلي اختياري وغير مشفّر.','Use provider protocol. HTTP and local storage are unencrypted.'));
 var host=field(link?'https://…':'https://tv.example.com',link),port,userName,password;
 if(!link){port=field(t('البورت','Port'));userName=field(t('اسم المستخدم','Username'));password=field(t('كلمة المرور','Password'),true)}
 var name=field(t('اسم اختياري للحفظ','Optional display name')),keep=false;
 var button=add(t('الحفظ  ·  لا','Save  ·  Off'),function(){keep=!keep;button.textContent=keep?t('الحفظ  ·  نعم','Save  ·  On'):t('الحفظ  ·  لا','Save  ·  Off')});
 function submit(direct){
  var s={id:'s'+Date.now(),name:name.value.trim()||(link?'M3U':'Xtream')+' '+(state.sources.length+1)};
  if(link){s.url=host.value.trim();s.direct=direct;if(!/^https?:\/\/[^\s]+$/i.test(s.url))return say('HTTP / HTTPS only')}
  else s.fields=[host.value,port.value,userName.value,password.value];
  connect(s,keep)
 }
 add(link?t('تحميل القائمة','Load playlist'):t('تسجيل الدخول','Sign in'),function(){submit(false)});
 if(link)add(t('بث مباشر','Direct stream'),function(){submit(true)})
}
function connect(s,keep){
 cancel();cache={};info=null;xc=null;
 function ready(){
  source=s;groupKey=s.id;profile=0;
  if(keep){state.sources.push(s);save()}
  home()
 }
 if(s.fields){
  try{xc=XC.account.apply(null,s.fields)}catch(e){return say(e.message)}
  get(xc.api,function(data){try{format=XC.formatFor(data)}catch(e){return say(e.message)}info=data.user_info;ready()})
 }else if(s.direct){cache.live=[{id:'0',type:'live',url:s.url,title:s.name}];ready()}
 else get(s.url,function(data,url){cache.live=TV.parse(data,url);if(!cache.live.length)return say('M3U ?');ready()},true)
}
function home(){
 if(profile===2)return kids();
 var d=info&&Number(info.exp_date)*1000;
 page(source.name,sources,d?t('انتهاء الاشتراك','Expires')+'\n'+new Date(d).toLocaleDateString()+'\n'+(d-Date.now()<604800000?'⚠ ':'')+'\n'+t('الاتصالات','Connections')+'  '+(info.active_cons||0)+' / '+(info.max_connections||'—'):'');
 var types=xc?['live','movie','series']:['live'];
 types.forEach(function(type,i){add([t('القنوات المباشرة','Live TV'),t('الأفلام','Movies'),t('المسلسلات','Series')][i],function(){load(type,function(a){browse(a,home)})})});
 add(t('بحث في المصدر','Search source'),function(){all(function(a){search(a,home)})});
 ['fav','later','history'].forEach(function(k,i){add(['★  '+t('المفضلة','Favorites'),t('لاحقًا','Watch later'),t('آخر المشاهدات','Recent')][i],function(){all(function(a){browse(select(a,user()[k]),home)})})});
 add(t('الملفات والإعدادات','Profiles & settings'),settings);
 add(t('تحديث المصدر','Refresh'),function(){connect(source,false)});
 add(t('تغيير الاشتراك','Switch source'),sources)
}
function load(type,done,fail){
 if(cache[type])return done(cache[type]);
 var prefix=type==='movie'?'vod':type,base=xc.api+'&action=get_'+prefix;
 var groups=Object.create(null);
 function streams(){get(base+(type==='series'?'':'_streams'),function(data){cache[type]=TV.items(data,type,groups);done(cache[type])},false,fail)}
 get(base+'_categories',function(a){if(Array.isArray(a))a.forEach(function(g){if(g)groups[g.category_id]=g.category_name});streams()},false,streams)
}
function all(done){
 var types=xc?['live','movie','series']:['live'],a=[];
 function step(){if(!types.length)return done(a);load(types.shift(),function(list){a=a.concat(list);step()},step)}
 step()
}
function select(a,keys){
 var map=Object.create(null);a.forEach(function(x){map[key(x)]=x});
 return keys.map(function(k){return map[k]}).filter(Boolean)
}
function search(a,prev){
 page(t('بحث','Search'),prev);var q=field(t('اسم القناة أو العمل','Title'));
 add(t('عرض النتائج','Show results'),function(){browse(TV.filter(a,q.value),prev)})
}
function browse(a,prev,offset,focus){
 offset=offset||0;
 function again(){browse(a,prev,offset,focus)}
 page((a.length?offset+1:0)+' – '+Math.min(offset+6,a.length)+' / '+a.length,prev,t('← →  تغيير الصفحة','← →  Page'));
 $('footer').textContent=t('← →  الصفحات    •    OK  التفاصيل    •    رجوع','← → Pages   •   OK Details   •   Return');
 add(t('بحث / التصنيفات','Search / categories'),function(){
  page(t('تصفية','Filter'),again);
  add(t('بحث','Search'),function(){search(a,again)});
  var seen=Object.create(null);
  a.forEach(function(x){if(x.group&&!seen[x.group]){seen[x.group]=1;add(x.group,function(){browse(TV.filter(a,'',x.group),again)})}})
 });
 a.slice(offset,offset+6).forEach(function(x,i){
  var b=add((user().fav.indexOf(key(x))>=0?'★  ':'')+x.title,function(){focus=i;details(a,offset+i,again)});
  b.onfocus=function(){art(x)};
 });
 if(a.length)buttons[(focus||0)+1].focus();
 area.turn=function(n){var j=offset+6*n;if(j>=0&&j<a.length)browse(a,prev,j)}
}
function art(x){
 var img=$('img');img.hidden=true;
 if(/^https:\/\//i.test(x.art||'')){img.onerror=function(){img.hidden=true};img.src=x.art;img.hidden=false}
 $('#detail').textContent=(x.group||'')+'\n'+(x.rating?'★ '+x.rating:'')+'\n'+x.title.slice(0,65)
}
function details(a,i,prev){
 var x=a[i],k=key(x),u=user();
 function again(){details(a,i,prev)}
 page(x.title.slice(0,48),prev);art(x);
 if(x.type==='series')add(t('المواسم والحلقات','Seasons & episodes'),function(){
  get(xc.api+'&action=get_series_info&series_id='+x.id,function(data){
   u.history=TV.recent(u.history,k);save();browse(TV.episodes(data),again)
  })
 });
 else{
  add(u.resume[k]?t('استكمال','Resume')+'  '+Math.floor(u.resume[k]/60000)+' min':t('تشغيل','Play'),function(){start(a,i,again,u.resume[k]||0)});
  if(u.resume[k])add(t('من البداية','Restart'),function(){start(a,i,again,0)})
 }
 if(x.type!=='episode'){
  ['fav','later'].forEach(function(f,j){add((u[f].indexOf(k)>=0?'− ':'+ ')+(j?t('لاحقًا','Watch later'):t('المفضلة','Favorites')),function(){toggle(u[f],k);again()})});
  if(profile!==2&&xc)add(((state.allowed||[]).indexOf(groupKey+'/'+k)>=0?'− ':'+ ')+'Kids',function(){toggle(state.allowed||(state.allowed=[]),groupKey+'/'+k);again()})
 }
 if(x.type==='live'&&av&&a.length>1&&(!info||!Number(info.max_connections)||Number(info.max_connections)>1))add('PiP / 50:50  ·  Beta',function(){dual(a,i,again)});
 if(x.type==='live'&&previous&&a.indexOf(previous)>=0)add(t('القناة السابقة','Last channel'),function(){start(a,a.indexOf(previous),again,0)});
 if(x.type==='live'&&xc)add(t('دليل البرامج','Program guide'),function(){
  get(xc.api+'&action=get_short_epg&stream_id='+x.id+'&limit=8',function(data){
   page('EPG',again);add(t('رجوع','Back'),again);
   (data.epg_listings||[]).forEach(function(e){var title=e.title;try{title=decodeURIComponent(escape(atob(title)))}catch(err){}add(e.start+'   '+title,again)})
  })
 })
}
var sleep,deadline=0,subtitle,secondary=null,previous=null,currentLive=null;
function streamUrl(x){return x.url||xc.media(x.type==='live'?'live':x.type==='episode'?'series':'movie',x.id,x.type==='live'?format:x.ext)}
function dual(a,i,prev){
 page(t('اختر القناة الثانية','Choose second channel'),prev,t('تجريبي. يتطلب اتصالين ودعم تشغيل فيديوهين.','Experimental. Requires two connections and dual decoding.'));
 var q=field(t('ابحث عن القناة','Find channel'));
 add(t('عرض النتائج','Show'),function(){
  var matches=TV.filter(a,q.value).filter(function(x){return x!==a[i]&&x.type==='live'});
  page('PiP / 2',prev);
  add(t('رجوع','Back'),prev);
  matches.slice(0,40).forEach(function(x){add(x.title,function(){
   page(x.title,prev);
   [true,false].forEach(function(pip){add(pip?'PiP':'50 / 50',function(){
    secondary={item:x,pip:pip};start(a,i,prev,0)
   })})
  })})
 })
}
function clearSecond(){
 if(!secondary)return;
 secondary=null;video.onerror=null;video.pause();video.removeAttribute('src');video.load();video.hidden=true;
 safe(function(){av.setDisplayRect(0,0,1920,1080)})
}
function openSecond(){
 if(!secondary)return;
 var target=secondary;
 function failed(){if(target===secondary){clearSecond();say(t('القناة الثانية غير متاحة','Second stream unavailable'))}}
 video.hidden=false;video.muted=true;video.onerror=failed;
 video.style.cssText=target.pip?'left:65%;top:5%;width:32%;height:32%;z-index:1':'left:50%;top:25%;width:50%;height:50%;z-index:1';
 if(!target.pip)av.setDisplayRect(0,270,960,540);
 video.src=streamUrl(target.item);
 var result=video.play();if(result)result.catch(failed)
}
function safe(fn){try{return fn()}catch(e){}}
function releasePlayer(){
 clearSecond();clearInterval(playing.watch);clearTimeout(playing.retry);clearTimeout(subtitle);$('#sub').textContent='';
 if(av){safe(function(){av.stop()});safe(function(){av.close()})}
 else{video.ontimeupdate=video.onended=video.onerror=null;video.pause();video.removeAttribute('src');video.load();video.hidden=true}
}
function stop(err){
 if(!playing)return;
 var current=playing;current.serial++;releasePlayer();playing=null;save();
 $('main').hidden=false;current.prev();if(err)say(err)
}
function start(a,i,prev,ms){
 var x=a[i],u=user(),k=key(x),live=x.type==='live';
 if(!x)return;
 if(live&&currentLive!==x){previous=currentLive;currentLive=x}
 if(x.type!=='episode')u.history=TV.recent(u.history,k);
 var p=playing={a:a,i:i,prev:prev,ms:ms,serial:0,paused:false,tries:0};
 $('main').hidden=true;
 function attempt(){
  var token=++p.serial,opened=Date.now(),last=opened,ready=false;
  function active(){return playing===p&&p.serial===token}
  function error(){
   if(!active())return;
   p.serial++;stats.failures++;
   if(p.tries>=2)return stop(t('تعذّر تشغيل البث','Playback failed'));
   releasePlayer();p.tries++;stats.retries++;say(t('إعادة الاتصال','Reconnecting')+' '+p.tries+'/2');
   p.retry=setTimeout(attempt,1500*p.tries)
  }
  function tick(time){
   if(!active())return;
   if(!ready){ready=true;if(secondary)safe(openSecond);stats.startMs=Date.now()-opened;say(x.title)}
   if(time!==p.ms)last=Date.now();p.ms=time;
   if(!live&&time>5000){u.resume[k]=time;if(!p.saved||time-p.saved>15000){save();p.saved=time}}
  }
  function end(){
   if(!active())return;
   if(live)return error();
   delete u.resume[k];stop();
   if(x.type==='episode'&&a[i+1]&&state.next!==false)start(a,i+1,function(){details(a,i+1,function(){browse(a,home)})},0)
  }
  p.paused=false;say(t('جارٍ التشغيل…','Opening…'));
  p.watch=setInterval(function(){if(p.paused)last=Date.now();else if(Date.now()-last>25000)error()},2000);
  var url=streamUrl(x);
  try{
   if(av){
    av.open(url);av.setDisplayRect(0,0,1920,1080);
    av.setListener({onerror:error,onstreamcompleted:end,oncurrentplaytime:tick,onbufferingstart:function(){if(active())stats.buffering++},
     onsubtitlechange:function(duration,text){if(active()){clearTimeout(subtitle);$('#sub').textContent=text;subtitle=setTimeout(function(){$('#sub').textContent=''},duration)}}});
    av.prepareAsync(function(){if(active())try{var resumeAt=p.ms;av.play();if(!live&&resumeAt)safe(function(){av.seekTo(resumeAt)})}catch(e){error()}},error)
   }else{
    video.hidden=false;video.ontimeupdate=function(){tick(video.currentTime*1000)};video.onended=end;video.onerror=error;
    video.src=url;if(!live)video.currentTime=p.ms/1000;var promise=video.play();if(promise)promise.catch(error)
   }
  }catch(e){error()}
 }
 attempt()
}
function mediaKey(k){
 var p=playing,x=p.a[p.i],player=av||video;
 try{
  if(k===8&&previous&&x.type==='live'&&p.a.indexOf(previous)>=0){
   var old=p.a.indexOf(previous);stop();start(p.a,old,p.prev,0);return
  }
  if(k===13){if(p.paused)player.play();else player.pause();p.paused=!p.paused;say(p.paused?'Ⅱ':'▶')}
  if(k===37||k===39){
   if(x.type==='live'){
    var j=p.i;
    do{j=(j+(k===39?1:-1)+p.a.length)%p.a.length}while(p.a[j].type!=='live');
    stop();start(p.a,j,function(){details(p.a,j,function(){browse(p.a,home,6*Math.floor(j/6),j%6)})},0)
   }else{var ms=Math.max(1,p.ms+(k===39?30000:-30000));if(av)av.seekTo(ms);else video.currentTime=ms/1000}
  }
  if(av&&(k===38||k===40)){
   var type=k===38?'AUDIO':'TEXT',tracks=av.getTotalTrackInfo().filter(function(r){return r.type===type});
   if(!tracks.length)return say(type+' —');
   p[type]=((p[type]===undefined?-1:p[type])+1)%tracks.length;
   av.setSelectTrack(type,tracks[p[type]].index);say(type+' '+(p[type]+1))
  }
 }catch(e){say(t('غير مدعوم','Unavailable'))}
}
function pinPage(create,done,prev){
 page('PIN',prev);var f=field('PIN  ·  4–8',true);
 add('OK',function(){
  if(!/^\d{4,8}$/.test(f.value)||!window.crypto||!window.crypto.subtle)return say('PIN / Web Crypto unavailable');
  var salt=create?Array.from(crypto.getRandomValues(new Uint8Array(16))):state.pin.salt;
  if(f.disabled)return;f.disabled=true;var code=new Uint8Array(f.value.split('').map(Number));f.value='';
  var current=buttons;
  crypto.subtle.importKey('raw',code,'PBKDF2',false,['deriveBits']).then(function(key){
   return crypto.subtle.deriveBits({name:'PBKDF2',salt:new Uint8Array(salt),iterations:120000,hash:'SHA-256'},key,256)
  }).then(function(bits){
   if(current!==buttons)return;
   f.disabled=false;var digest=Array.from(new Uint8Array(bits)).join('.');
   if(create){state.pin={salt:salt,digest:digest};save()}
   if(digest===state.pin.digest)done();else say('PIN ?')
  }).catch(function(){f.disabled=false;say('PIN unavailable')})
 })
}
function kids(){
 function unlock(){pinPage(false,function(){profile=0;state.locked=false;save();if(source)home();else sources()},kids)}
 page('Kids',unlock);
 if(source)add(t('المحتوى المسموح','Allowed titles'),function(){all(function(a){browse(a.filter(function(x){return (state.allowed||[]).indexOf(groupKey+'/'+key(x))>=0}),kids)})});
 add('PIN',unlock)
}
function settings(){
 page(t('الإعدادات','Settings'),source?home:sources,JSON.stringify(stats,null,2)+'\n'+(av?'AVPlay':'HTML5')+' • '+(navigator.onLine?'Online':'Offline'));
 if(source){
  add(t('تبديل الملف','Switch profile')+'  01 / 02',function(){profile=profile?0:1;home()});
  if(xc)add('Kids  /  PIN',function(){
   function enter(){state.locked=true;profile=2;save();kids()}
   if(!state.pin)pinPage(true,enter,settings);else enter()
  })
 }
 add('English / العربية',function(){state.en=!state.en;save();settings()});
 add(t('فاتح / داكن','Light / dark'),function(){state.light=!state.light;save();settings()});
 add(t('الحلقة التالية','Autoplay')+'  '+(state.next===false?'OFF':'ON'),function(){state.next=state.next===false;save();settings()});
 add(t('مؤقت الإيقاف','Sleep')+'  '+(deadline?Math.ceil((deadline-Date.now())/60000):'OFF'),function(){
  page(t('الدقائق','Minutes'),settings);
  [0,15,30,60,90].forEach(function(n){add(n||'OFF',function(){clearTimeout(sleep);deadline=0;if(n){deadline=Date.now()+n*60000;sleep=setTimeout(function(){deadline=0;stop()},n*60000)}settings()})})
 });
 add(t('ريموت الهاتف','Phone remote'),pair);
 if(source&&state.sources.indexOf(source)>=0){
  add(t('نسخة محلية من تفضيلات الملف','Snapshot profile preferences'),function(){user().backup=JSON.stringify([user().fav,user().later,user().history,user().resume]);save();settings()});
  if(user().backup)add(t('استعادة التفضيلات','Restore preferences'),function(){var v=JSON.parse(user().backup);['fav','later','history','resume'].forEach(function(k,i){user()[k]=v[i]});save();settings()})
 }
 if(source)add(t('مسح سجل الملف الحالي','Clear profile history'),function(){user().history=[];user().resume={};save();settings()})
}
var remote;
function pair(){
 page('Remote',settings,t('شغّل خدمة الريموت على الكمبيوتر وأدخل عنوانه والرمز المؤقت على شبكة منزلية موثوقة.','Start remote on your PC. Enter its LAN IP and session code on a trusted LAN.'));
 if(remote)add(t('قطع الاتصال','Disconnect'),function(){clearInterval(remote);remote=null;settings()});
 var ip=field('192.168.1.10'),code=field('Code',true);
 add('OK',function(){
  if(!/^(192\.168|10\.\d{1,3}|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/.test(ip.value)||!/^\d{8}$/.test(code.value))return say('IP / Code ?');
  var url='http://'+ip.value+':8765/',token=code.value,waiting=false;
  clearInterval(remote);settings();
  var handle=remote=setInterval(function(){
   if(waiting||remote!==handle)return;
   var r=new XMLHttpRequest();waiting=true;r.open('POST',url+'poll');r.timeout=3500;
   r.onloadend=function(){waiting=false;if(remote!==handle)return;
    if(r.status!==200){clearInterval(handle);remote=null;return say('Remote offline')}
    if(r.responseText)keyPress(Number(r.responseText))
   };r.send(token)
  },450)
 })
}
function keyPress(k){
 if(k===10009||k===27){if(playing)stop();else if(pending){cancel();say('')}else back();return}
 if(playing)return mediaKey(k);
 var b=document.activeElement,i=buttons.indexOf(b);
 if(k===38||k===40)buttons[Math.min(buttons.length-1,Math.max(0,i+(k===40?1:-1)))].focus();
 else if((k===37||k===39)&&area.turn)area.turn(k===37?1:-1);
 else if(k===13&&i>=0)b.click()
}
document.addEventListener('keydown',function(e){
 var k=e.keyCode;if([8,27,10009,37,38,39,40,13].indexOf(k)<0)return;
 if(!playing&&k===8)return;
 if(!playing&&document.activeElement.tagName==='INPUT'&&[13,37,39].indexOf(k)>=0)return;
 e.preventDefault();keyPress(k)
});
document.addEventListener('visibilitychange',function(){if(document.hidden){cancel();stop();clearInterval(remote);remote=null}});
if(state.locked&&state.pin){profile=2;kids()}else sources();
