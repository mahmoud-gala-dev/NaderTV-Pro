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
// Passwords stay in memory only. Storage keeps host/user (or the M3U link) plus,
// when the user asks for it, a password encrypted with a PIN-derived AES-GCM key.
var passwords={},dataKey=null,epgCache={},rowToken=0;
function b64(buf){var a=new Uint8Array(buf),s='';for(var i=0;i<a.length;i++)s+=String.fromCharCode(a[i]);return btoa(s)}
function unb64(str){var s=atob(str),a=new Uint8Array(s.length);for(var i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a}
function derive(pin,salt){
 return crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveKey','deriveBits']).then(function(k){
  return Promise.all([
   crypto.subtle.deriveBits({name:'PBKDF2',salt:salt,iterations:120000,hash:'SHA-256'},k,256),
   crypto.subtle.deriveKey({name:'PBKDF2',salt:salt,iterations:120000,hash:'SHA-256'},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  ]).then(function(r){return {digest:Array.from(new Uint8Array(r[0])).join('.'),key:r[1]}})
 })
}
(function(){var changed=false;
 state.sources.forEach(function(s){if(s.fields&&s.fields[3]){passwords[s.id]=s.fields[3];s.fields[3]='';changed=true}});
 if(changed)save()
})();
function save(){try{localStorage.setItem('v3',JSON.stringify(state))}catch(e){say(t('التخزين غير متاح','Storage unavailable'))}}
function t(ar,en){return state.en?en:ar}
function rangeText(from,to,total){return '\u2066'+from+' – '+to+' / '+total+'\u2069'}
function say(s){clearTimeout(notice);toast.textContent=s;toast.hidden=!s;notice=setTimeout(function(){toast.hidden=true},4200)}
function cancel(){if(pending){var r=pending;pending=null;r.abort()}}
function clock(){
 var d=new Date();$('#clock').textContent=('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2)
}
clock();setInterval(clock,30000);
var artTimer,zone='',homeFocus=0;
function hint(tag,detail){$('#badge').textContent=tag;$('#detail').textContent=detail||''}
function tileHome(){
 area.className='tiles';zone='tiles';
 var saved=$('#detail').textContent;
 var desc=[t('تصفّح القنوات حسب التصنيف أو الاسم','Browse channels by category or name')];
 if(xc||groupKey==='merged')desc.push(t('اختر فيلمًا واستكمل من حيث توقفت','Find a movie or resume playback'),t('تصفّح المواسم والحلقات','Browse seasons and episodes'));
 desc.push(t('ابحث باسم عربي أو إنجليزي','Find Arabic or English titles'),t('اختياراتك في هذا الملف','Your starred titles'),t('عناوين احتفظت بها للمشاهدة لاحقًا','Your watchlist'),t('ارجع إلى آخر ما شاهدته','Recently watched'),t('الجودة واللغة والملفات الشخصية','Quality, language and profiles'),t('أعد تحميل بيانات المزوّد','Reload provider data'),t('غيّر الترتيب أو أخفِ تصنيفًا','Reorder or hide categories'),t('اختبر تشغيل القنوات بالتتابع','Check channels one at a time'),t('شاهد تسجيلات الكمبيوتر المقترن','Watch recordings from your PC'),t('افتح قائمة المصادر المحفوظة','Choose another source'));
 if(user().last)desc.unshift(t('تشغيل آخر قناة','Play last channel'));
 buttons.forEach(function(b,i){
  if(!b.dataset)b.dataset={};
  b.dataset.num=('0'+(i+1)).slice(-2);
  b.onfocus=function(){homeFocus=i;hint(b.textContent,(desc[i]||'')+(saved?'\n\n'+saved:''))}
 });
 $('footer').textContent=t('الأسهم للتنقل    •    OK للاختيار    •    رجوع للمصادر','Arrows to move    •    OK to select    •    Back to sources');
 var chosen=buttons[Math.min(homeFocus,buttons.length-1)];chosen.focus();chosen.onfocus()
}
function displayStats(){
 function row(label,value){return label+'   \u2066'+value+'\u2069'}
 return [av?'Samsung AVPlay':'HTML5',row(t('بدء التشغيل','Start'),stats.startMs? (stats.startMs/1000).toFixed(1)+' s':'—'),
 row(t('التخزين المطلوب','Requested buffer'),(stats.targetBuffer||'—')+' s'),
 row(t('مرات إعادة التخزين','Rebuffers'),stats.buffering),
 row(t('محاولات الاستعادة','Retries'),stats.retries),
 row(t('التحويل للاحتياطي','Failovers'),stats.switches||0),
 row(t('أخطاء الجلسة','Session errors'),stats.failures)].join('\n')
}
function modeName(){
 return ({auto:t('تلقائي','Automatic'),sports:t('رياضة','Sports'),stable:t('ثبات','Stable'),economy:t('توفير','Economy'),high:t('جودة عالية','High quality')})[state.mode]||t('تلقائي','Automatic')
}
function playbackOptions(prev,index){
 page(t('تفضيلات التشغيل','Playback'),prev,t('تُطبّق عند فتح البث التالي. تختلف الجودة المتاحة حسب المصدر.','Applies to the next stream. Quality depends on the source.'));
 // "Economy" is gone: AVPlay cannot cap the data a stream uses, so the mode
 // promised something the player cannot enforce.
 var names=['auto','sports','stable','high'];
 var labels=state.en?['Automatic • adapt to conditions','Sports • shorter starting buffer','Stable • more buffer for weak networks','High quality • prefer high starting quality']:['تلقائي  ·  حسب الاتصال','رياضة  ·  انتظار أقصر عند البداية','ثبات  ·  تخزين أطول للشبكات الضعيفة','جودة عالية  ·  تفضيل أعلى جودة عند البدء'];
 names.forEach(function(name,i){add(((state.mode||'auto')===name?'✓   ':'')+labels[i],function(){state.mode=name;save();playbackOptions(prev)})});
 add(t('وضع خفيف دون صور','Lightweight • no images')+(state.simple?' ✓':''),function(){state.simple=!state.simple;save();playbackOptions(prev,5)});
 add(t('معلومات عند بدء المشاهدة','Show playback details')+(state.overlay?' ✓':''),function(){state.overlay=!state.overlay;save();playbackOptions(prev,6)});
 buttons[index===undefined?Math.max(0,names.indexOf(state.mode)):index].focus()
}
function playbackLabel(p){
 var x=p.a[p.i],meta=[modeName()];
 if(p.route)meta.push(t('احتياطي','Backup')+' '+p.route);
 if(state.overlay){
  var track=safe(function(){return av.getCurrentStreamInfo().filter(function(v){return v.type==='VIDEO'})[0]});
  var extra=safe(function(){return JSON.parse(track.extra_info)})||{};
  var width=extra.Width||extra.width||video.videoWidth,height=extra.Height||extra.height||video.videoHeight;
  if(width&&height)meta.push(width+'×'+height);
  var bandwidth=Number(safe(function(){return av.getStreamingProperty('CURRENT_BANDWIDTH')}));
  if(bandwidth>0&&isFinite(bandwidth))meta.push((bandwidth/1000000).toFixed(1)+' Mbps');
  meta.push((stats.startMs/1000).toFixed(1)+' s')
 }
 return x.title+'\n'+meta.join('   •   ')
}

function page(title,prev,detail){
 rowToken++;clearTimeout(artTimer);zone='';area.className='';$('#badge').textContent=t('نادر تي في','NADER TV');
 cancel();area.turn=null;say('');back=prev;buttons=[];area.textContent='';area.scrollTop=0;
 document.documentElement.dir=state.en?'ltr':'rtl';document.documentElement.lang=state.en?'en':'ar';
 $('main').className=(state.light?'light':'')+(state.simple?' simple':'');
 $('h1').textContent=title;$('#detail').textContent=detail||'';$('img').hidden=true;
 $('#device').textContent='5.0   /   '+((navigator.userAgent.match(/Tizen[ /][\d.]+/)||['Web'])[0])+'   /   '+['01','02','Kids'][profile];
 $('footer').textContent=t('↑ ↓  تنقّل     •     OK  اختيار     •     رجوع  للقائمة السابقة','↑ ↓ Navigate    •    OK Select    •    Return Back');
}
function control(tag){
 var b=document.createElement(tag);area.appendChild(b);buttons.push(b);if(buttons.length===1)b.focus();return b
}
function add(label,fn){var b=control('button');b.textContent=label;b.onclick=fn;return b}
function addPrimary(label,fn){var b=add(label,fn);if(!b.dataset)b.dataset={};b.dataset.primary='1';return b}
function field(label,secret,val){var b=control('input');b.title=label;b.type=secret?'password':'text';b.placeholder=label;b.autocomplete='off';b.value=val||'';return b}
function get(url,done,plain,fail){
 cancel();var r=pending=new XMLHttpRequest();stats.requests++;say(t('جارٍ التحميل…','Loading…'));
 r.onerror=r.ontimeout=function(){
  if(pending!==r)return;pending=null;stats.failures++;
  if(fail)return fail();
  if(r.status===401||r.status===403)return say(t('رفض المزوّد الطلب. راجع حالة الاشتراك وبيانات الدخول.','Access denied. Check account and subscription.'));
  if(r.status===429)return say(t('طلبات كثيرة. انتظر قبل إعادة المحاولة.','Too many requests. Please wait.'));
  if(offlineNow())return say(t('لا يوجد اتصال بالشبكة','You are offline'));
  say(t('تعذّر التحميل. راجع الاتصال والسيرفر.','Request failed. Check connection and server.'))
 };
 r.onload=function(){
  if(pending!==r)return;if(r.status<200||r.status>=300)return r.onerror();
  var data=r.responseText;if(!plain)try{data=JSON.parse(data)}catch(e){return r.onerror()}
  pending=null;say('');done(data,r.responseURL||url)
 };
 try{r.open('GET',url);r.timeout=30000;r.send()}catch(e){r.onerror()}
}
function user(){var u=state.users[profile];return u[groupKey]||(u[groupKey]={fav:[],history:[],later:[],resume:{}})}
function key(x){return (x.origin?x.origin+'/':'')+x.type+':'+x.id}
function toggle(a,k){var i=a.indexOf(k);if(i<0)a.push(k);else a.splice(i,1);save()}
function sources(){
 if(state.locked)return kids();
 homeFocus=0;source=null;report=null;previous=currentLive=null;cache={};xc=null;info=null;
 page(t('مصادر المشاهدة','Sources'),function(){if(window.tizen)tizen.application.getCurrentApplication().exit()},t('المصادر المحفوظة محليًا غير مشفّرة. استخدم HTTPS.','Saved sources are unencrypted. Prefer HTTPS.'));
 state.sources.forEach(function(s,i){add((i+1)+'   /   '+s.name,function(){connect(s,false)})});
 add('+   Xtream Codes',function(){form(false)});
 add('+   M3U  /  HLS  /  URL',function(){form(true)});
 if(state.sources.length>1)add(t('كل الاشتراكات','All subscriptions'),mergeSources);
 add(t('إضافة من الهاتف','Import from phone'),function(){bridgeForm(sources,true)});
 add('English  /  العربية',function(){state.en=!state.en;save();sources()});
 add(t('الإعدادات والفحص','Settings & diagnostics'),settings);
 if(state.sources.length)add(t('حذف مصدر','Delete source'),function(){
  page(t('اختر المصدر لحذفه','Select to delete'),sources);
  state.sources.forEach(function(s,i){add(s.name,function(){page(s.name,sources);add(t('إلغاء','Cancel'),sources);add(t('تأكيد الحذف','Confirm deletion'),function(){state.sources.splice(i,1);state.users.forEach(function(u){delete u[s.id]});save();sources()})})})
 })
}
function form(link){
 page(link?'M3U / URL':'Xtream Codes',sources,link?t('اكتب البروتوكول كما أرسله المزوّد. الحفظ يخزّن الرابط فقط.','Use the provider protocol. Saving keeps the link only.')
  :t('اكتب البروتوكول كما أرسله المزوّد. الحفظ يخزّن العنوان والمستخدم، وكلمة المرور مشفّرة برمز تختاره.','Use the provider protocol. Saving keeps the address and user; the password is encrypted with a PIN you choose.'));
 var host=field(link?'https://…':'https://tv.example.com',link),port,userName,password;
 if(!link){port=field(t('البورت','Port'));userName=field(t('اسم المستخدم','Username'));password=field(t('كلمة المرور','Password'),true)}
 var name=field(t('اسم اختياري للحفظ','Optional display name')),keep=false;
 var button=add(t('الحفظ  ·  لا','Save  ·  Off'),function(){keep=!keep;button.textContent=keep?t('الحفظ  ·  نعم','Save  ·  On'):t('الحفظ  ·  لا','Save  ·  Off')});
 function submit(direct){
  var s={id:'s'+Date.now(),name:name.value.trim()||(link?'M3U':'Xtream')+' '+(state.sources.length+1)};
  if(link){s.url=host.value.trim();s.direct=direct;if(!/^https?:\/\/[^\s]+$/i.test(s.url))return say(t('روابط HTTP أو HTTPS فقط','HTTP or HTTPS only'))}
  else s.fields=[host.value,port.value,userName.value,password.value];
  connect(s,keep)
 }
 addPrimary(link?t('تحميل القائمة','Load playlist'):t('تسجيل الدخول','Sign in'),function(){submit(false)});
 if(link)add(t('بث مباشر','Direct stream'),function(){submit(true)})
}
function askPin(next){
 var create=!state.lock;
 page(create?t('رمز حفظ كلمات المرور','Password vault PIN'):t('رمز حفظ كلمات المرور','Password vault PIN'),source?home:sources,
  create?t('4 إلى 8 أرقام لحفظ كلمة المرور مشفّرة. لو نسيته أعد إدخال كلمة المرور من المزوّد.','4 to 8 digits to keep the password encrypted. If you forget it, re-enter the password from the provider.')
        :t('أدخل رمز الحفظ لفتح كلمة المرور.','Enter the vault PIN to open the password.'));
 var f=field('PIN  ·  4–8',true);
 addPrimary('OK',function(){
  if(!/^\d{4,8}$/.test(f.value)||!window.crypto||!crypto.subtle)return say(t('الرمز من 4 إلى 8 أرقام ويحتاج Web Crypto','PIN must be 4 to 8 digits and needs Web Crypto'));
  var pin=f.value,salt=create?crypto.getRandomValues(new Uint8Array(16)):new Uint8Array(state.lock.salt);
  f.value='';f.disabled=true;
  derive(pin,salt).then(function(r){
   if(create){state.lock={salt:Array.from(salt),digest:r.digest};save();dataKey=r.key;return next(r.key)}
   if(r.digest!==state.lock.digest){f.disabled=false;return say(t('رمز غير صحيح','Wrong PIN'))}
   dataKey=r.key;next(r.key)
  }).catch(function(){f.disabled=false;say(t('تعذّر استخدام التشفير','Encryption unavailable'))})
 });
 add(t('رجوع','Back'),function(){if(source)home();else sources()})
}
function encryptFor(entry,pass,done){
 function go(key){
  var iv=crypto.getRandomValues(new Uint8Array(12));
  crypto.subtle.encrypt({name:'AES-GCM',iv:iv},key,new TextEncoder().encode(pass)).then(function(ct){
   entry.secret={iv:b64(iv),data:b64(ct)};save();say(t('حُفظت كلمة المرور مشفّرة','Password saved encrypted'));done()
  }).catch(function(){say(t('تعذّر تشفير كلمة المرور','Could not encrypt the password'));done()})
 }
 if(dataKey)go(dataKey);else askPin(go)
}
function unlockSource(s){
 askPin(function(key){
  crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(s.secret.iv)},key,unb64(s.secret.data)).then(function(buf){
   passwords[s.id]=new TextDecoder().decode(buf);s.fields[3]=passwords[s.id];connect(s,false)
  }).catch(function(){say(t('تعذّر فتح كلمة المرور','Could not decrypt the password'))})
 })
}
function askPass(s){
 page(s.name,sources,t('هذا المصدر محفوظ بدون كلمة المرور. أدخلها للمتابعة.','This source is saved without its password. Enter it to continue.'));
 var f=field(t('كلمة المرور','Password'),true);
 addPrimary('OK',function(){
  if(!f.value)return say(t('اكتب كلمة المرور','Enter the password'));
  passwords[s.id]=f.value;s.fields[3]=f.value;connect(s,false)
 });
 add(t('رجوع','Back'),sources)
}
function sameSource(a,b){
 if(b.fields&&a.fields)return a.fields[0]===b.fields[0]&&String(a.fields[1]||'')===String(b.fields[1]||'')&&a.fields[2]===b.fields[2];
 if(!b.fields&&!a.fields)return (a.url||'')===(b.url||'');
 return false
}
function saveSource(s,done){
 var entry=null;
 state.sources.forEach(function(x){if(!entry&&sameSource(x,s))entry=x});
 if(!entry){entry={id:'s'+Date.now(),name:s.name};state.sources.push(entry)}
 entry.name=s.name||entry.name;
 if(s.fields){entry.fields=[s.fields[0],s.fields[1],s.fields[2],''];passwords[entry.id]=s.fields[3];delete entry.url;delete entry.direct}
 else{entry.url=s.url;entry.direct=s.direct;delete entry.fields;delete entry.secret}
 if(s.fields&&s.fields[3])return encryptFor(entry,s.fields[3],function(){save();done()});
 delete entry.secret;save();done()
}
function connect(s,keep){
 cancel();report=null;cache={};info=null;xc=null;
 function ready(){
  if(!source||groupKey!==s.id)profile=0;source=s;groupKey=s.id;
  if(keep)return saveSource(s,home);
  home()
 }
 if(s.fields){
  if(!s.fields[3]&&passwords[s.id])s.fields[3]=passwords[s.id];
  if(!s.fields[3])return s.secret?unlockSource(s):askPass(s);
  try{xc=XC.account.apply(null,s.fields)}catch(e){return say(e.message)}
  get(xc.api,function(data){try{format=XC.formatFor(data)}catch(e){return say(e.message)}info=data.user_info;ready()})
 }else if(s.direct){cache.live=[{id:'0',type:'live',url:s.url,title:s.name}];ready()}
 else get(s.url,function(data,url){cache.live=TV.parse(data,url);if(!cache.live.length)return say(t('تعذّر قراءة القائمة. راجع الرابط أو صيغة M3U','Could not read the playlist. Check the link or the M3U format'));ready()},true)
}
function home(){
 if(profile===2)return kids();
 var d=info&&Number(info.exp_date)*1000;
 page(source.name,sources,d?t('انتهاء الاشتراك','Expires')+'\n'+new Date(d).toLocaleDateString()+'\n'+(d-Date.now()<604800000?'⚠ ':'')+'\n'+t('الاتصالات','Connections')+'  '+(info.active_cons||0)+' / '+(info.max_connections||'—'):'');
 var types=xc||groupKey==='merged'?['live','movie','series']:['live'];
 types.forEach(function(type,i){add([t('القنوات المباشرة','Live TV'),t('الأفلام','Movies'),t('المسلسلات','Series')][i],function(){load(type,function(a){browse(a,home)})})});
 add(t('بحث في المصدر','Search source'),function(){all(function(a){search(a,home)})});
 ['fav','later','history'].forEach(function(k,i){add(['★  '+t('المفضلة','Favorites'),t('لاحقًا','Watch later'),t('آخر المشاهدات','Recent')][i],function(){all(function(a){browse(select(a,user()[k]),home)})})});
 add(t('الملفات والإعدادات','Profiles & settings'),settings);
 add(t('تحديث المصدر','Refresh'),function(){if(groupKey==='merged')mergeSources();else connect(source,false)});
 add(t('ترتيب وإخفاء التصنيفات','Manage categories'),categories);
 add(t('فحص القنوات','Check channels'),scanPage);
 add(t('التسجيلات والإرجاع','Recordings & rewind'),recordings);
 add(t('تغيير الاشتراك','Switch source'),sources);
 var last=user().last;
 if(last){
  var quick=add('▶  '+last.title,function(){
   load('live',function(a){
    var i=a.findIndex(function(x){return key(x)===last.key&&x.title===last.title});
    if(i<0){delete user().last;save();home();say(t('لم تعد القناة متاحة','Channel unavailable'));return}
    start(a,i,home,0)
   })
  });
  quick.title=last.title;
  buttons.unshift(buttons.pop());if(area.insertBefore)area.insertBefore(quick,area.firstChild)
 }
 tileHome()
}
function load(type,done,fail){
 function deliver(list){done(visible(list))}
 if(cache[type])return deliver(cache[type]);
 var prefix=type==='movie'?'vod':type,base=xc.api+'&action=get_'+prefix;
 var groups=Object.create(null);
 function streams(){get(base+(type==='series'?'':'_streams'),function(data){cache[type]=TV.items(data,type,groups);deliver(cache[type])},false,fail)}
 get(base+'_categories',function(a){if(Array.isArray(a))a.forEach(function(g){if(g)groups[g.category_id]=g.category_name});streams()},false,streams)
}
function all(done){
 var types=xc||groupKey==='merged'?['live','movie','series']:['live'],a=[];
 function step(){if(!types.length)return done(a);load(types.shift(),function(list){a=a.concat(list);step()},step)}
 step()
}
function select(a,keys){
 var map=Object.create(null);a.forEach(function(x){map[key(x)]=x});
 return keys.map(function(k){return map[k]}).filter(Boolean)
}
function search(a,prev){
 var timer;
 page(t('بحث','Search'),prev);var q=field(t('اسم القناة أو العمل','Title'));
 var go=addPrimary(t('عرض النتائج','Show results'),function(){
  clearTimeout(timer);var result=TV.filter(a,q.value);
  if(!result.length)return say(t('لا توجد نتائج. جرّب كتابة جزء من الاسم.','No results. Try a shorter query.'));
  browse(result,prev)
 });
 var owner=buttons;
 q.oninput=function(){
  clearTimeout(timer);
  timer=setTimeout(function(){
   if(owner!==buttons)return;
   var term=TV.normalize(q.value),preview=[];
   for(var i=0;i<a.length&&preview.length<6;i++)if(TV.match(a[i],term))preview.push(a[i].title.slice(0,32));
   hint(t('مطابقات سريعة','Preview'),preview.join('\n')||t('لا توجد نتائج','No results'));
   go.textContent=t('عرض النتائج','Show results')
  },160)
 }
}
function browse(a,prev,offset,focus){
 offset=offset||0;
 function again(){browse(a,prev,offset,focus)}
 if(!a.length){
  page(t('القائمة فارغة','Nothing here yet'),prev,t('ارجع للقائمة السابقة لاختيار محتوى آخر.','Go back to choose another list.'));
  add(t('رجوع','Back'),prev);return
 }
 var range=rangeText(a.length?offset+1:0,Math.min(offset+6,a.length),a.length);
 page(range,prev,t('← →  تغيير الصفحة','← →  Page'));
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
  if(x.type==='live'&&(x.provider||xc)&&!state.simple)nowNext(b,x);
 });
 zone='browse';
 buttons[(focus||0)+1].focus();
 $('h1').textContent=t('تصفّح','Browse')+'    '+range;
 area.turn=function(n){var j=offset+6*n;if(j>=0&&j<a.length)browse(a,prev,j)}
}
function bg(url,done){
 var r=new XMLHttpRequest();r.open('GET',url);r.timeout=8000;
 r.onload=function(){if(r.status>=200&&r.status<300){try{done(JSON.parse(r.responseText))}catch(e){}}};
 r.onerror=r.ontimeout=function(){};try{r.send()}catch(e){}
}
function nowNext(b,x){
 var account=x.provider||xc;if(!account||!account.api)return;
 var token=rowToken;
 function paint(list){
  if(token!==rowToken||!list||!list.length)return;
  var title=list[0].title;try{title=decodeURIComponent(escape(atob(title)))}catch(e){}
  var small=document.createElement('small');small.textContent='▶ '+title;
  b.appendChild(small);b.className='row2'
 }
 if(epgCache[x.id])return paint(epgCache[x.id]);
 bg(account.api+'&action=get_short_epg&stream_id='+x.id+'&limit=2',function(d){
  epgCache[x.id]=(d.epg_listings||[]).slice(0,2);paint(epgCache[x.id])
 })
}
function art(x){
 clearTimeout(artTimer);var img=$('img');img.hidden=true;
 $('#badge').textContent=({live:t('بث مباشر','Live TV'),movie:t('فيلم','Movie'),series:t('مسلسل','Series'),episode:t('حلقة','Episode')})[x.type]||'';
 if(!state.simple&&/^https:\/\//i.test(x.art||'')){
  artTimer=setTimeout(function(){
   img.onerror=function(){img.hidden=true};img.onload=function(){if(!state.simple&&img.getAttribute('src')===x.art)img.hidden=false};
   img.src=x.art;if(img.complete&&img.naturalWidth)img.hidden=false
  },180)
 }
 $('#detail').textContent=(x.group||'')+'\n'+(x.rating?'★ '+x.rating:'')+'\n'+x.title.slice(0,65)
}
function epgTime(e){
 var ts=Number(e.start_timestamp||0);
 if(ts>0){var d=new Date(ts*1000),p=function(n){return ('0'+n).slice(-2)};
  return p(d.getDate())+'/'+p(d.getMonth()+1)+' '+p(d.getHours())+':'+p(d.getMinutes())}
 return String(e.start).slice(0,16)
}
function details(a,i,prev){
 var x=a[i],k=key(x),u=user();
 function again(){details(a,i,prev)}
 page(x.title.slice(0,48),prev);art(x);
 if(x.type==='series')add(t('المواسم والحلقات','Seasons & episodes'),function(){
  get((x.provider||xc).api+'&action=get_series_info&series_id='+x.id,function(data){
   u.history=TV.recent(u.history,k);save();browse(TV.episodes(data).map(function(e){e.provider=x.provider;e.origin=x.origin;return e}),again)
  })
 });
 else{
  add(u.resume[k]?t('استكمال','Resume')+'  '+Math.floor(u.resume[k]/60000)+' min':t('تشغيل','Play'),function(){start(a,i,again,u.resume[k]||0)});
  if(u.resume[k])add(t('من البداية','Restart'),function(){start(a,i,again,0)})
 }
 if(x.type!=='episode'&&!x.probeOnly){
  ['fav','later'].forEach(function(f,j){add((u[f].indexOf(k)>=0?'− ':'+ ')+(j?t('لاحقًا','Watch later'):t('المفضلة','Favorites')),function(){toggle(u[f],k);again()})});
  if(profile!==2&&(xc||x.provider)&&!x.origin)add(((state.allowed||[]).indexOf(groupKey+'/'+k)>=0?'− ':'+ ')+'Kids',function(){toggle(state.allowed||(state.allowed=[]),groupKey+'/'+k);again()})
 }
 if(x.type==='live'&&av&&a.length>1&&(!info||!Number(info.max_connections)||Number(info.max_connections)>1))add('PiP / 50:50  ·  Beta',function(){dual(a,i,again)});
 if(x.type==='live'&&previous&&a.indexOf(previous)>=0)add(t('القناة السابقة','Last channel'),function(){start(a,a.indexOf(previous),again,0)});
 if(x.type==='live'&&profile!==2){
  add(t('تسجيل أو إرجاع','Record or rewind'),function(){capture(x,again)});
  if(x.provider||xc)add('Catch-up',function(){archivePage(x,again)})
 }
 if(x.type==='live'&&(x.provider||xc))add(t('دليل البرامج','Program guide'),function(){
  get((x.provider||xc).api+'&action=get_short_epg&stream_id='+x.id+'&limit=8',function(data){
   page('EPG',again);add(t('رجوع','Back'),again);
   (data.epg_listings||[]).forEach(function(e){var title=e.title;try{title=decodeURIComponent(escape(atob(title)))}catch(err){}add(epgTime(e)+'   '+title,again)})
  })
 })
}
var sleep,deadline=0,subtitle,secondary=null,previous=null,currentLive=null;
function streamUrl(x){return x.url||(x.provider||xc).media(x.type==='live'?'live':x.type==='episode'?'series':'movie',x.id,x.type==='live'?(x.format||format):x.ext)}
function dual(a,i,prev){
 page(t('اختر القناة الثانية','Choose second channel'),prev,t('تجريبي. يتطلب اتصالين ودعم تشغيل فيديوهين.','Experimental. Requires two connections and dual decoding.'));
 var q=field(t('ابحث عن القناة','Find channel'));
 addPrimary(t('عرض النتائج','Show'),function(){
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
function stop(err,switching){
 if(!playing)return;
 var current=playing;current.serial++;releasePlayer();playing=null;if(switching)return;save();
 $('main').hidden=false;current.prev();if(err)say(err)
}
// Keep health measurements in memory. No provider addresses go to storage or diagnostics.
var qualityLog=new WeakMap();
function routesFor(x){
 var routes=[streamUrl(x)].concat(x.backups||[]),history=qualityLog.get(x)||{};
 return routes.map(function(url,i){
  var h=history[i]||{};
  return {url:url,id:i,score:(h.until>Date.now()?50000:0)+(h.delay||2000)+i*50-(h.stable?900:0)}
 }).sort(function(a,b){return a.score-b.score})
}
function noteRoute(x,id,event,elapsed){
 var log=qualityLog.get(x)||{},h=log[id]||{};
 if(event==='fail'){h.until=Date.now()+120000;h.stable=false}
 else if(event==='open'){h.delay=h.delay?Math.round(.7*h.delay+.3*elapsed):elapsed;h.until=0}
 else if(event==='stable'){h.stable=true;h.until=0}
 log[id]=h;qualityLog.set(x,log)
}
function offlineNow(){return navigator.onLine===false}
function offlineWait(p){
 if(playing!==p||p.waiting)return;
 p.serial++;p.waiting=true;p.paused=false;releasePlayer();
 clearTimeout(notice);toast.textContent=t('انقطع الاتصال. سنستأنف عند عودة الشبكة. اضغط رجوع للإلغاء.','Offline. Playback will resume when connected. Back cancels.');toast.hidden=false;
 p.watch=setInterval(function(){if(!offlineNow())resumeOnline(p)},2000)
}
function resumeOnline(p){
 if(p!==playing||!p.waiting||offlineNow())return;
 clearInterval(p.watch);p.waiting=false;p.attempt()
}
if(window.addEventListener){
 window.addEventListener('offline',function(){if(playing&&!playing.paused)offlineWait(playing)});
 window.addEventListener('online',function(){if(playing)resumeOnline(playing)})
}
function shouldRestart(now,opened,last,ready,paused){
 if(paused)return false;
 var threshold=!ready?22000:state.mode==='stable'?16000:state.mode==='sports'?6000:9000;
 return now-(ready?last:opened)>=threshold
}
function start(a,i,prev,ms){
 var x=a[i];if(!x)return;
 var u=user(),k=key(x),live=x.type==='live';
 if(profile===2&&!permitted()){$('main').hidden=false;return kids()}
 if(live&&currentLive!==x){previous=currentLive;currentLive=x}
 if(x.type!=='episode')u.history=TV.recent(u.history,k);
 var p=playing={a:a,i:i,prev:prev,ms:ms,serial:0,paused:false,tries:0,attempt:attempt,waiting:false};
 var routes=routesFor(x),routeIndex=0;
 clearTimeout(artTimer);
 $('main').hidden=true;
 function attempt(){
  if(playing!==p)return;
  if(offlineNow())return offlineWait(p);
  var token=++p.serial,opened=Date.now(),last=opened,ready=false,stableSince=opened,healthy=false;
  var route=routes[routeIndex];p.route=route.id;p.relaxed=false;p.retry=null;
  function active(){return playing===p&&p.serial===token}
  function error(){
   if(!active())return;
   if(offlineNow())return offlineWait(p);
   p.serial++;stats.failures++;noteRoute(x,route.id,'fail');
   if(p.tries>=2)return stop(t('لم يستجب البث بعد محاولتين. جرّب قناة أخرى أو افحص الاتصال.','No response after two retries. Check the connection or try another channel.'));
   if(routes.length>1){routeIndex=(routeIndex+1)%routes.length;stats.switches=(stats.switches||0)+1}
   releasePlayer();p.tries++;stats.retries++;say((routes.length>1?t('تبديل المصدر','Switching source'):t('إعادة الاتصال','Reconnecting'))+' '+p.tries+'/2');
   p.retry=setTimeout(attempt,1500*p.tries)
  }
  function tick(time){
   if(!active())return;
   if(!ready){
    ready=true;last=stableSince=Date.now();if(secondary)safe(openSecond);
    stats.startMs=last-opened;noteRoute(x,route.id,'open',stats.startMs);
    if(live&&!x.probeOnly&&profile!==2){u.last={key:k,title:x.title};save()}
    say(playbackLabel(p))
   }
   if(!healthy&&time!==p.ms&&Date.now()-stableSince>=60000){
    healthy=true;p.tries=0;noteRoute(x,route.id,'stable')
   }
   if(time!==p.ms)last=Date.now();if(last-opened>60000&&!p.relaxed){pressure=Math.max(0,pressure-1);p.relaxed=true}p.ms=time;
   if(!live&&time>5000){u.resume[k]=time;if(!p.saved||time-p.saved>15000){save();p.saved=time}}
  }
  function end(){
   if(!active())return;
   if(live)return error();
   delete u.resume[k];stop();
   if(x.type==='episode'&&a[i+1]&&state.next!==false)start(a,i+1,function(){details(a,i+1,function(){browse(a,home)})},0)
  }
  p.paused=false;say(t('جارٍ التشغيل…','Opening…'));
  p.watch=setInterval(function(){
   if(!active())return;
   var now=Date.now();
   if(p.paused){last=stableSince=now;return}
   if(offlineNow())return offlineWait(p);
   if(shouldRestart(now,opened,last,ready,false))error()
  },1000);
  var url=route.url;
  try{
   if(av){
    av.open(url);tune(av,url,p.tries);av.setDisplayRect(0,0,1920,1080);
    av.setListener({onerror:error,onstreamcompleted:end,oncurrentplaytime:tick,onbufferingstart:function(){if(active()&&ready){stats.buffering++;stableSince=Date.now();pressure=Math.min(4,pressure+1)}},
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
   var old=p.a.indexOf(previous);stop(null,true);start(p.a,old,p.prev,0);return
  }
  if(k===13&&(p.waiting||p.retry))return;
  if(k===13){if(p.paused)player.play();else player.pause();p.paused=!p.paused;p.shiftAt=undefined;say(p.paused&&x.type==='live'?'Ⅱ   ← 30s →':p.paused?'Ⅱ':'▶')}
  if(k===37||k===39){
   if(x.type==='live'){
    if(p.paused){
     var range=av?av.getStreamingProperty('GET_LIVE_DURATION').split('|').map(Number):
      [video.seekable.start(0)*1000,video.seekable.end(video.seekable.length-1)*1000];
     if(!(range[1]-range[0]>2000))return say(t('لا توجد نافذة إرجاع','No rewind window'));
     var position=p.shiftAt===undefined?p.ms:p.shiftAt;
     if(!(position>=range[0]&&position<=range[1]))position=range[1]-1000;
     var target=Math.max(range[0]+1000,Math.min(range[1]-1000,position+(k===39?30000:-30000)));
     if(av)av.seekTo(target,function(){},function(){p.shiftAt=undefined;say(t('الإرجاع غير متاح','Rewind unavailable'))});
     else video.currentTime=target/1000;
     p.shiftAt=target;say('Ⅱ   −'+Math.round((range[1]-target)/1000)+' s');return
    }
    var j=p.i;
    do{j=(j+(k===39?1:-1)+p.a.length)%p.a.length}while(p.a[j].type!=='live');
    stop(null,true);start(p.a,j,function(){details(p.a,j,function(){browse(p.a,home,6*Math.floor(j/6),j%6)})},0)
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
 addPrimary('OK',function(){
  if(!/^\d{4,8}$/.test(f.value)||!window.crypto||!window.crypto.subtle)return say(t('الرمز يحتاج دعم Web Crypto','PIN needs Web Crypto support'));
  var salt=create?Array.from(crypto.getRandomValues(new Uint8Array(16))):state.pin.salt;
  if(f.disabled)return;f.disabled=true;var code=new Uint8Array(f.value.split('').map(Number));f.value='';
  var current=buttons;
  crypto.subtle.importKey('raw',code,'PBKDF2',false,['deriveBits']).then(function(key){
   return crypto.subtle.deriveBits({name:'PBKDF2',salt:new Uint8Array(salt),iterations:120000,hash:'SHA-256'},key,256)
  }).then(function(bits){
   if(current!==buttons)return;
   f.disabled=false;var digest=Array.from(new Uint8Array(bits)).join('.');
   if(create){state.pin={salt:salt,digest:digest};save()}
   if(digest===state.pin.digest)done();else say(t('رمز غير صحيح','Wrong PIN'))
  }).catch(function(){f.disabled=false;say(t('تعذّر التحقق من الرمز','Could not verify the PIN'))})
 })
}
function kids(){
 function unlock(){pinPage(false,function(){profile=0;state.locked=false;save();if(source)home();else sources()},kids)}
 page('Kids',unlock,permitted()?'':t('انتهى وقت المشاهدة','Outside viewing hours'));
 if(source&&permitted())add(t('المحتوى المسموح','Allowed titles'),function(){all(function(a){browse(a.filter(function(x){return (state.allowed||[]).indexOf(groupKey+'/'+key(x))>=0}),kids)})});
 add('PIN',unlock)
}
function settings(){
 page(t('الإعدادات','Settings'),source?home:sources,displayStats());
 if(source){
  add(t('تبديل الملف','Switch profile')+'   \u206601 / 02\u2069',function(){profile=profile?0:1;home()});
  if(xc)add('Kids  /  PIN',function(){
   function enter(){state.locked=true;profile=2;save();kids()}
   if(!state.pin)pinPage(true,enter,settings);else enter()
  })
 }
 add('English / العربية',function(){state.en=!state.en;save();settings()});
 add(t('فاتح / داكن','Light / dark'),function(){state.light=!state.light;save();settings()});
 add(t('تفضيلات التشغيل','Playback')+'  ·  '+modeName(),function(){playbackOptions(settings)});
 add(t('الحلقة التالية','Autoplay')+'  '+(state.next===false?'OFF':'ON'),function(){state.next=state.next===false;save();settings()});
 add(t('مؤقت الإيقاف','Sleep')+'  '+(deadline?Math.ceil((deadline-Date.now())/60000):'OFF'),function(){
  page(t('الدقائق','Minutes'),settings);
  [0,15,30,60,90].forEach(function(n){add(n||'OFF',function(){clearTimeout(sleep);deadline=0;if(n){deadline=Date.now()+n*60000;sleep=setTimeout(function(){deadline=0;stop()},n*60000)}settings()})})
 });
 add(t('ساعات الأطفال','Kids hours'),hours);
 add(t('ربط الكمبيوتر للتسجيل','Pair DVR'),function(){bridgeForm(settings,false)});
 add(t('ريموت الهاتف','Phone remote'),pair);
 if(source&&state.sources.indexOf(source)>=0){
  add(t('نسخة محلية من تفضيلات الملف','Snapshot profile preferences'),function(){user().backup=JSON.stringify([user().fav,user().later,user().history,user().resume]);save();settings()});
  if(user().backup)add(t('استعادة التفضيلات','Restore preferences'),function(){var v=JSON.parse(user().backup);['fav','later','history','resume'].forEach(function(k,i){user()[k]=v[i]});save();settings()})
 }
 if(source)add(t('مسح سجل الملف الحالي','Clear profile history'),function(){user().history=[];user().resume={};delete user().last;save();settings()})
}
var remote;
function pair(){
 page('Remote',settings,t('شغّل خدمة الريموت على الكمبيوتر وأدخل عنوانه والرمز المؤقت على شبكة منزلية موثوقة.','Start remote on your PC. Enter its LAN IP and session code on a trusted LAN.'));
 if(remote)add(t('قطع الاتصال','Disconnect'),function(){clearInterval(remote);remote=null;settings()});
 var ip=field('192.168.1.10'),code=field('Code',true);
 addPrimary('OK',function(){
  if(!/^(192\.168|10\.\d{1,3}|172\.(1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}$/.test(ip.value)||!/^\d{8}$/.test(code.value))return say(t('عنوان الكمبيوتر أو الرمز غير صالح','Invalid address or code'));
  var url='http://'+ip.value+':8765/',token=code.value,waiting=false;
  clearInterval(remote);settings();
  var handle=remote=setInterval(function(){
   if(waiting||remote!==handle)return;
   var r=new XMLHttpRequest();waiting=true;r.open('POST',url+'poll');r.timeout=3500;
   r.onloadend=function(){waiting=false;if(remote!==handle)return;
    if(r.status!==200){clearInterval(handle);remote=null;return say(t('انقطع اتصال الريموت','Phone remote disconnected'))}
    if(r.responseText)keyPress(Number(r.responseText))
   };r.send(token)
  },450)
 })
}
function keyPress(k){
 if(k===10009||k===27){if(scan){finishScan();return}if(playing)stop();else if(pending){cancel();say('')}else back();return}
 if(scan)return;
 if(playing)return mediaKey(k);
 var b=document.activeElement,i=buttons.indexOf(b);
 if(b.tagName==='INPUT'&&k===13){var primary=buttons.filter(function(x){return x.dataset.primary})[0];(primary||buttons[i+1]||b).focus();return}
 if(zone==='tiles'&&k>=37&&k<=40){
  var delta=k===38?-2:k===40?2:((k===39)===!!state.en?1:-1);
  if(Math.abs(delta)===1&&Math.floor((i+delta)/2)!==Math.floor(i/2))return;
  buttons[Math.min(buttons.length-1,Math.max(0,i+delta))].focus();return
 }
 if(zone==='browse'&&k===40&&i===buttons.length-1&&area.turn){area.turn(1);return}
 if(k===38||k===40)buttons[Math.min(buttons.length-1,Math.max(0,i+(k===40?1:-1)))].focus();
 else if((k===37||k===39)&&area.turn)area.turn(k===37?1:-1);
 else if(k===13&&i>=0)b.click()
}
document.addEventListener('keydown',function(e){
 var k=e.keyCode;if([8,27,10009,37,38,39,40,13].indexOf(k)<0)return;
 if(!playing&&k===8)return;
 if(playing&&e.repeat&&(k===37||k===39)&&playing.a[playing.i].type==='live'&&!playing.paused){e.preventDefault();return}
 if(!playing&&document.activeElement.tagName==='INPUT'&&[37,39].indexOf(k)>=0)return;
 e.preventDefault();keyPress(k)
});
document.addEventListener('visibilitychange',function(){if(document.hidden){if(scan)finishScan();cancel();stop();clearInterval(remote);remote=null}});

// AVPlay handles ongoing adaptive bitrate selection on multi-variant HLS.
var pressure=0,scan=null,report=null,bridge=null;
function tune(player,url,retries){
 var link=navigator.connection||{},slow=link.downlink&&link.downlink<3||/2g/.test(link.effectiveType||'');
 var level=Math.min(4,pressure+retries+(slow?2:0)),seconds=4+level*2;
 if(state.mode==='sports')seconds=Math.min(8,3+level);
 if(state.mode==='stable')seconds=Math.min(14,8+level*2);
 var rate=level||state.mode==='economy'?'LOWEST':state.mode==='high'?'HIGHEST':'AVERAGE';
 stats.startRate=rate;
 if(/\.m3u8(?:[?#]|$)/i.test(url))safe(function(){
  player.setStreamingProperty('ADAPTIVE_INFO','STARTBITRATE='+rate)
 });
 ['PLAY','RESUME'].forEach(function(kind){
  safe(function(){player.setBufferingParam('PLAYER_BUFFER_FOR_'+kind,'PLAYER_BUFFER_SIZE_IN_SECOND',seconds+(kind==='RESUME'?2:0))})
 });
 stats.targetBuffer=seconds
}
function permitted(now){
 var h=state.hours;
 if(!h)return true;
 now=now||new Date();var n=now.getHours()*60+now.getMinutes();
 return h[0]<h[1]?n>=h[0]&&n<h[1]:n>=h[0]||n<h[1]
}
function checkHours(){
 if(profile===2&&!permitted()&&(playing||$('h1').textContent!=='Kids'&&$('h1').textContent!=='PIN')){
  cancel();if(playing)stop();kids()
 }
}
setInterval(checkHours,5000);
function hours(){
 page(t('ساعات الأطفال','Kids hours'),settings,t('من ثم إلى بتوقيت الشاشة. مثال 08:00 إلى 20:30','From / until in TV time. Example 08:00 to 20:30'));
 function clock(n){return ('0'+Math.floor(n/60)).slice(-2)+':'+('0'+n%60).slice(-2)}
 var a=field('08:00',false,state.hours&&clock(state.hours[0])),b=field('20:30',false,state.hours&&clock(state.hours[1]));
 addPrimary('OK',function(){
  var times=[a.value,b.value];
  if(times[0]===times[1]||!times.every(function(s){return /^([01]\d|2[0-3]):[0-5]\d$/.test(s)}))return say(t('اكتب الوقت بنظام 24 ساعة مثل 08:00','Use 24-hour time such as 08:00'));
  state.hours=times.map(function(s){return +s.slice(0,2)*60+Number(s.slice(3))});save();settings()
 });
 add('OFF',function(){delete state.hours;save();settings()})
}
function visible(list){
 var u=user(),hidden=u.hidden||[],order=u.order||[];
 if(!hidden.length&&!order.length)return list;
 var exclude=Object.create(null);hidden.forEach(function(name){exclude[name]=1});
 var buckets=Object.create(null),names=[];
 list.forEach(function(x){
  var g=x.group||'—';if(exclude[g])return;
  if(!buckets[g]){buckets[g]=[];names.push(g)}buckets[g].push(x)
 });
 var out=[];order.concat(names).forEach(function(g){if(buckets[g]){buckets[g].forEach(function(x){out.push(x)});delete buckets[g]}});
 return out
}
function categories(){
 all(function(){
  var u=user(),order=u.order||(u.order=[]),hidden=u.hidden||(u.hidden=[]),seen=Object.create(null);
  order.forEach(function(g){seen[g]=1});
  Object.keys(cache).forEach(function(type){cache[type].forEach(function(x){
   var g=x.group||'—';if(!seen[g]){order.push(g);seen[g]=1}
  })});
  function draw(n){
   page(t('التصنيفات','Categories'),home);
   add(t('استعادة الافتراضي','Reset'),function(){u.order=[];u.hidden=[];save();home()});
   order.forEach(function(g,i){add((hidden.indexOf(g)>=0?'× ':'✓ ')+g,function(){
    page(g,function(){draw(i)});
    add(hidden.indexOf(g)>=0?t('إظهار','Show'):t('إخفاء','Hide'),function(){toggle(hidden,g);draw(i)});
    function move(j){order.splice(i,1);order.splice(j,0,g);save();draw(j)}
    if(i)add('↑',function(){move(i-1)});
    if(i<order.length-1)add('↓',function(){move(i+1)})
   })});if(buttons[n+1])buttons[n+1].focus()
  }draw(0)
 })
}
function combine(lists){
 var results=[],matches=Object.create(null);
 lists.forEach(function(list){list.forEach(function(x){
  if(x.type==='live'){
   var name=JSON.stringify([x.title.trim().toLowerCase().replace(/\s+/g,' '),x.group||'']),first=matches[name];
   if(first&&first.origin!==x.origin){
    var url=streamUrl(x);
    if(streamUrl(first)!==url&&first.backups.indexOf(url)<0)first.backups.push(url);
    return
   }
   x.backups=[];matches[name]=x
  }
  results.push(x)
 })});return results
}
function mergeSources(){
 report=null;var idx=0,lists=[],missed=0;
 function next(){
  if(idx===state.sources.length){
   if(!lists.length)return say(t('لا توجد مصادر متاحة','No sources available'));
   cache={live:[],movie:[],series:[]};combine(lists).forEach(function(x){cache[x.type].push(x)});
   source={id:'merged',name:t('كل الاشتراكات','All sources')};groupKey='merged';profile=0;info=null;xc=null;home();
   if(missed)say(t('تعذر تحميل بعض القوائم','Some lists unavailable')+' '+missed);return
  }
  var s=state.sources[idx++],a,f,rows=[];
  function failed(){missed++;next()}
  function push(list){list.forEach(function(x){x.origin=s.id;x.provider=a;x.format=f;rows.push(x)})}
  function finish(){if(rows.length)lists.push(rows);next()}
  if(!s.fields){
   if(s.direct){push([{id:'0',type:'live',title:s.name,url:s.url}]);return finish()}
   return get(s.url,function(data,url){push(TV.parse(data,url));finish()},true,failed)
  }
  try{a=XC.account.apply(null,s.fields)}catch(e){return failed()}
  get(a.api,function(auth){
   try{f=XC.formatFor(auth)}catch(e){return failed()}
   var kinds=['live','movie','series'];
   function section(){
    if(!kinds.length)return finish();
    var type=kinds.shift(),prefix=type==='movie'?'vod':type,base=a.api+'&action=get_'+prefix,groups=Object.create(null);
    function streams(){get(base+(type==='series'?'':'_streams'),function(data){push(TV.items(data,type,groups));section()},false,function(){missed++;section()})}
    get(base+'_categories',function(data){if(Array.isArray(data))data.forEach(function(g){if(g)groups[g.category_id]=g.category_name});streams()},false,streams)
   }section()
  },false,failed)
 }next()
}
function archivePage(x,prev){
 var account=x.provider||xc;
 get(account.api+'&action=get_simple_data_table&stream_id='+x.id,function(data){
  page('Catch-up',prev);add(t('رجوع','Back'),prev);
  (data.epg_listings||[]).forEach(function(e){
   var start=Number(e.start_timestamp),end=Number(e.stop_timestamp||e.end_timestamp),m=/^(\d{4}-\d\d-\d\d) (\d\d):(\d\d)/.exec(e.start);
   if(!m||Number(e.has_archive)!==1||!(end>start&&end<=Date.now()/1000))return;
   var title=e.title;try{title=decodeURIComponent(escape(atob(title)))}catch(err){}
   add(epgTime(e)+'  '+title,function(){
    var item={type:'archive',id:key(x)+'-'+start,title:title,url:account.archive(x.id,m[1]+':'+m[2]+'-'+m[3],Math.ceil((end-start)/60))};
    startArchive(item,prev)
   })
  });
  if(buttons.length===1)say(t('لا توجد برامج مؤرشفة','No archive available'))
 })
}
function startArchive(item,prev){start([item],0,prev,user().resume[key(item)]||0)}
function scanPage(){
 page(t('فحص القنوات','Channel check'),home,t('قناة واحدة في كل مرة. رجوع لإيقاف الفحص. الفشل قد يكون مؤقتًا.','One at a time. Back stops the scan. Failures may be temporary.'));
 add(t('بدء الفحص','Start check'),function(){
  if(!av)return say(t('فحص القنوات يعمل على شاشة Tizen فقط','Channel check runs on the Tizen screen only'));
  load('live',function(){
   var rows=[];
   cache.live.forEach(function(x){
    rows.push(x);
    (x.backups||[]).forEach(function(url,i){rows.push({type:'live',id:key(x)+'-alt'+i,title:x.title+' • Backup '+(i+1),url:url,probeOnly:true})})
   });
   page(t('جارٍ الفحص','Checking'),home);
   scan={rows:rows,n:0,bad:[],scope:groupKey};add(t('إيقاف','Stop'),finishScan);probe()
  })
 });
 if(report&&report.scope===groupKey)scanResults()
}
function scanResults(){
 var r=report;
 $('#detail').textContent=t('تم الفحص ','Checked ')+r.n+' / '+r.rows.length+'\n'+t('تعذّر التشغيل ','Failed ')+r.bad.length;
 if(r.bad.length)add(t('عرض القنوات المتعثرة','Failed channels'),function(){browse(r.bad,scanPage)})
}
function closeProbe(){safe(function(){av.stop()});safe(function(){av.close()})}
function finishScan(){
 if(!scan)return;
 var s=scan;scan=null;clearTimeout(s.timer);closeProbe();report=s;scanPage()
}
function probe(){
 var s=scan;if(!s)return;
 if(s.n>=s.rows.length)return finishScan();
 var x=s.rows[s.n],closed=false;
 $('#detail').textContent=(s.n+1)+' / '+s.rows.length+'\n'+x.title;
 function settled(ok){
  if(scan!==s||closed)return;
  closed=true;clearTimeout(s.timer);closeProbe();if(!ok)s.bad.push(x);s.n++;
  s.timer=setTimeout(probe,1000)
 }
 function failed(){settled(false)}
 s.timer=setTimeout(failed,12000);
 try{
  av.open(streamUrl(x));av.setDisplayRect(0,0,320,180);av.setListener({onerror:failed,onstreamcompleted:failed,oncurrentplaytime:function(ms){if(ms>0)settled(true)}});
  av.prepareAsync(function(){if(scan===s&&!closed)try{av.play()}catch(e){failed()}},failed)
 }catch(e){failed()}
}
function bridgeForm(prev,receive,cancelPage){
 page('Nader TV • HTTPS',cancelPage||prev,t('عنوان الكمبيوتر الموثوق ورمز خدمة التسجيل. لا تستخدم خدمة الريموت العادية.','Trusted computer host and companion code, not the remote PIN.'));
 var host=field('tv.home',false,(bridge&&bridge.host)||state.dvrHost||''),code=field('10 digits',true);
 addPrimary('OK',function(){
  if(!/^[a-zA-Z0-9.-]+$/.test(host.value)||!/^\d{10}$/.test(code.value))return say(t('اسم الكمبيوتر أو الرمز غير صالح','Invalid host or code'));
  bridge={host:host.value,code:code.value};
  if(state.dvrHost!==bridge.host){state.dvrHost=bridge.host;save()}
  if(!receive)return rpc('list',{},function(){prev()});
  rpc('receive',{},function(data){
   var s=data.source;
   if(!s)return say(t('لا يوجد اشتراك جديد','Nothing pending'));
   s.id='s'+Date.now();var address=s.fields?s.fields[0]:s.url;
   if(!/^https?:\/\//i.test(address))return say('Invalid URL');
   var origin=safe(function(){return new URL(address).origin});if(!origin)return say('Invalid URL');
   page(s.name,prev,origin+'\n'+t('الحفظ على الشاشة غير مشفّر','Unencrypted TV storage'));
   add(t('إلغاء','Cancel'),prev);add(t('دخول مرة واحدة','Use once'),function(){connect(s,false)});
   add(t('دخول وحفظ','Use and save'),function(){connect(s,true)})
  })
 });
 if(bridge)add(t('فصل','Disconnect'),function(){bridge=null;(cancelPage||prev)()})
}
function rpc(action,body,done){
 cancel();var req=pending=new XMLHttpRequest();
 body.code=bridge.code;
 req.onerror=req.ontimeout=function(){if(pending===req){pending=null;say(t('راجع شهادة الكمبيوتر والاتصال','Check TLS and PC connection'))}};
 req.onload=function(){
  if(pending!==req)return;pending=null;
  if(req.status!==200)return say(t('الكمبيوتر رد بخطأ','The PC returned an error')+' '+req.status+' • '+t('راجع الرمز أو المصدر أو التسجيل الجاري','Check code, source or running job'));
  var value;try{value=JSON.parse(req.responseText)}catch(e){return say(t('رد غير مفهوم من الكمبيوتر','Unexpected reply from the PC'))}
  done(value)
 };
 try{req.open('POST','https://'+bridge.host+':8766/'+action);req.timeout=12000;req.send(JSON.stringify(body))}catch(e){req.onerror()}
}
function capture(x,prev){
 if(!bridge)return bridgeForm(function(){capture(x,prev)},false,prev);
 page('DVR • '+x.title.slice(0,35),prev,t('سيُنقل رابط البث ببياناته إلى الكمبيوتر المقترن. سجّل المحتوى المسموح فقط.','Stream credentials go to your paired PC. Record only authorized content.')+'\n'+bridge.host);
 add(t('إلغاء','Cancel'),prev);
 [5,15,30,60,120].forEach(function(n){add('●  '+n+' min',function(){
  rpc('record',{title:x.title,url:streamUrl(x),minutes:n},recordings)
 })})
}
function recordings(){
 if(!bridge)return bridgeForm(recordings,false,home);
 rpc('list',{},function(data){
  page('DVR',home,(t('التشغيل من البداية أو آخر دقائق مسجّلة. حدّث القائمة بعد تكوين أول مقطع.','Start from beginning or replay captured minutes. Refresh after first segment.'))+(data.total?'\n'+Math.round(data.total/1048576)+' MB / '+Math.round((data.maxBytes||0)/1048576)+' MB':''));
  add(t('تحديث','Refresh'),recordings);
  data.jobs.forEach(function(job){add(job.title+' • '+job.status,function(){
   page(job.title,recordings,job.bytes?Math.round(job.bytes/1048576)+' MB':'');
   add(t('تحديث','Refresh'),recordings);
   if(job.status==='recording')add(t('إيقاف التسجيل','Stop recording'),function(){rpc('stop',{id:job.id},recordings)});
   if(job.status!=='recording')add(t('حذف التسجيل','Delete recording'),function(){
    page(job.title,recordings,t('سيُحذف من الكمبيوتر نهائيًا.','Removed from the PC permanently.'));
    add(t('إلغاء','Cancel'),recordings);
    add(t('تأكيد الحذف','Confirm deletion'),function(){rpc('delete',{id:job.id},recordings)})
   });
   if(job.ready)[0,60,300,600].forEach(function(n){
    add(n?'↶ '+n/60+' min':t('من البداية','From start'),function(){
     start([{type:'recording',title:job.title,id:job.id+'-'+n,url:job.url+(n?'last'+n:'index')+'.m3u8'}],0,recordings,0)
    })
   })
  })})
 })
}
if(state.locked&&state.pin){profile=2;kids()}else sources();
