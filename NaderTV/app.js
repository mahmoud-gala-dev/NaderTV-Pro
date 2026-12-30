'use strict';
function el(id){return document.getElementById(id)}
var input=el('url'),main=document.querySelector('main'),v=document.querySelector('video'),
av=window.webapis && window.webapis.avplay,channels=[],pos=0,mode='setup',request=null,serial=0,timer;
var links=[input,el('load'),el('live'),el('back'),el('clear')];
var fields=['host','port','user','pass'].map(el);
var xt=fields.concat([el('login'),el('remember'),el('switch'),el('clear')]);
var controls=xt, remember=false, account=null, streamFormat='', originButton=el('login');
var platform=(navigator.userAgent||'').match(/Tizen[ /]([0-9.]+)/i);
el('version').textContent='v2.0  •  '+(platform?'Tizen '+platform[1]:'Web');
function changePanel(isLinks){
 cancel();message('');controls=isLinks?links:xt;
 el('xt').hidden=isLinks;el('links').hidden=!isLinks;controls[0].focus()
}
el('switch').onclick=function(){changePanel(true)};
el('back').onclick=function(){changePanel(false)};
function rememberLabel(){el('remember').textContent='حفظ البيانات على الجهاز  ·  '+(remember?'نعم، دون تشفير':'لا')}
el('remember').onclick=function(){
 remember=!remember;rememberLabel();
 if(!remember)try{localStorage.removeItem('xc')}catch(e){message('تعذّر مسح البيانات المحفوظة')}
};
try{
 input.value=localStorage.getItem('source')||'';
 var saved=JSON.parse(localStorage.getItem('xc')||'null');
 if(Array.isArray(saved)&&saved.length===4){fields.forEach(function(f,i){f.value=saved[i]});remember=true;rememberLabel()}
}catch(e){}
function save(){if(controls===links)try{localStorage.setItem('source',input.value.trim())}catch(e){}}
function fetchJSON(url,done){
 var r=request=new XMLHttpRequest();
 r.onerror=r.ontimeout=function(){if(request===r){request=null;message('تعذّر الاتصال. راجع البروتوكول والبورت وإتاحة خدمة Xtream.')}};
 r.onload=function(){
  if(request!==r)return;
  if(r.status<200||r.status>=300)return r.onerror();
  request=null;
  var obj;try{obj=JSON.parse(r.responseText)}catch(e){return message('استجابة غير صالحة من السيرفر. تأكد من عنوان Xtream.')}
  done(obj)
 };
 try{r.open('GET',url);r.timeout=30000;r.send()}catch(e){r.onerror()}
}
el('login').onclick=function(){
 cancel();var values=fields.map(function(f){return f.value||''});
 try{account=XC.account.apply(null,values)}catch(e){return message(e.message)}
 message('جارٍ التحقق من الاشتراك…');
 fetchJSON(account.api,function(info){
  try{streamFormat=XC.formatFor(info)}catch(e){return message(e.message)}
  message('جارٍ تحميل القنوات…');
  fetchJSON(account.api+'&action=get_live_streams',function(data){
   channels=Array.isArray(data)?data.filter(function(c){return c&&/^\d+$/.test(String(c.stream_id))}).map(function(c){return {name:c.name||'قناة '+c.stream_id,id:c.stream_id}}):[];
   if(!channels.length)return message('لا توجد قنوات مباشرة متاحة لهذا الحساب.');
   message('');
   if(remember)try{localStorage.setItem('xc',JSON.stringify(values))}catch(e){message('تعذّر حفظ بيانات الدخول')}
   originButton=el('login');pos=0;draw()
  })
 })
};
fields.forEach(function(f){f.oninput=function(){cancel();message('')}});
function message(s){el('status').textContent=s}
function valid(s){return /^https?:\/\/[^\s/]+/i.test(s)}
function parse(data,base){
 var a=[],name='';
 if(/^#EXT-X-/m.test(data))return [{name:'بث مباشر',url:base}];
 data.split(/\r?\n/).forEach(function(line){
 line=line.trim();
 if(line.indexOf('#EXTINF:')===0){name=line.slice(line.indexOf(',')+1);return}
 if(!line||line[0]==='#')return;
 try{var u=new URL(line,base);if(valid(u.href)&&(/^[a-z]+:\/\//i.test(line)||name))a.push({name:name||'قناة '+(a.length+1),url:u.href})}catch(e){}
 name='';
 });return a
}
function draw(){
 mode='list';el('setup').hidden=true;el('list').hidden=false;
 el('heading').textContent='القنوات  ·  '+(pos+1)+' / '+channels.length;
 var rows=el('rows');rows.textContent='';
 for(var i=pos-pos%7;i<Math.min(channels.length,pos-pos%7+7);i++){
 var b=document.createElement('button');b.textContent=(i+1)+'   '+channels[i].name;b.dataset.index=i;
 b.onclick=function(){pos=Number(this.dataset.index);play(channels[pos].url||account.stream(channels[pos].id,streamFormat))};
 rows.appendChild(b);if(i===pos)b.focus()
 }}
function cancel(){if(request){request.abort();request=null}}
function load(){
 cancel();var url=input.value.trim();if(!valid(url))return message('راجع الرابط. يجب أن يبدأ بـ http أو https');
 var r=request=new XMLHttpRequest();message('جارٍ تحميل القائمة…');
 r.onerror=r.ontimeout=function(){request=null;message('تعذّر تحميل القائمة. راجع الاتصال وصلاحية الرابط وسماح الخادم بالوصول.')};
 r.onload=function(){if(r.status<200||r.status>=300)return r.onerror();
 request=null;channels=parse(r.responseText,r.responseURL||url);
 if(!channels.length)return message('لم أجد قنوات صالحة. جرّب خيار البث المباشر أو راجع صيغة القائمة.');
 originButton=el("load");save();message('');pos=0;draw()};
 try{r.open('GET',url);r.timeout=20000;r.send()}catch(e){r.onerror()}
}
function stop(error){
 if(mode!=='play')return;
 serial++;clearTimeout(timer);
 if(av){try{av.stop()}catch(e){}try{av.close()}catch(e){}}
 else{v.onerror=v.onended=v.onplaying=null;v.pause();v.removeAttribute('src');v.load();v.hidden=true}
 main.hidden=false;el('notice').hidden=true;message(error||'');
 if(!el('list').hidden)draw();else{mode='setup';el('live').focus()}
}
function play(url){
 cancel();if(!valid(url))return message('راجع رابط البث');
 mode='play';main.hidden=true;el('notice').hidden=false;var id=++serial;
 function fail(){if(serial===id)stop('تعذّر التشغيل. راجع الرابط وتوافق صيغة البث مع الشاشة.')}
 function ready(){if(id!==serial||el('notice').hidden)return;clearTimeout(timer);el('notice').hidden=true;save()}
 function end(){if(serial===id)stop()}
 timer=setTimeout(fail,30000);
 try{if(av){
 av.open(url);av.setDisplayRect(0,0,1920,1080);
 av.setListener({onerror:fail,onstreamcompleted:end,oncurrentplaytime:ready});
 av.prepareAsync(function(){if(id===serial)try{av.play()}catch(e){fail()}},fail)
 }else{v.hidden=false;v.onerror=fail;v.onended=end;v.onplaying=ready;v.src=url;var p=v.play();if(p)p.catch(fail)}
 }catch(e){fail()}
}
el('load').onclick=load;el('live').onclick=function(){play(input.value.trim())};
el('clear').onclick=function(){cancel();input.value='';channels=[];account=null;fields.forEach(function(f){f.value=''});remember=false;rememberLabel();try{localStorage.removeItem('source');localStorage.removeItem('xc');message('تم مسح البيانات')}catch(e){message('تعذّر مسح التخزين')}controls[0].focus()};
input.oninput=function(){cancel();message('')};
document.addEventListener('keydown',function(e){
 var k=e.keyCode;
 if(k===10009||k===27){e.preventDefault();
 if(mode==='play')stop();
 else if(mode==='list'){mode='setup';el('list').hidden=true;el('setup').hidden=false;message('');channels=[];account=null;originButton.focus()}
 else if(request){cancel();message('تم إلغاء التحميل')}
 else if(controls===links)changePanel(false);
 else if(fields.indexOf(document.activeElement)>=0)el('login').focus();
 else if(window.tizen)tizen.application.getCurrentApplication().exit();return}
 if(mode==='list'&&k>=37&&k<=40){e.preventDefault();pos=Math.max(0,Math.min(channels.length-1,pos+({37:7,38:-1,39:-7,40:1})[k]));draw()}
 else if(mode==='setup'&&(k===38||k===40)){e.preventDefault();controls[Math.max(0,Math.min(3,controls.indexOf(document.activeElement)+(k===40?1:-1)))].focus()}
 else if(mode!=='play'&&k===13&&document.activeElement.tagName==='BUTTON'){e.preventDefault();document.activeElement.click()}
});
document.addEventListener('visibilitychange',function(){if(document.hidden)stop()});
(remember?el('login'):fields[0]).focus();
