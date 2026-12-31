const test=require('node:test'),assert=require('node:assert/strict'),vm=require('vm'),fs=require('fs')
const {XC}=require('./NaderTV/account.js'),{TV}=require('./NaderTV/core.js')
test('V2 account regression',()=>{
const acc=(h,p)=>XC.account(h,p,'a+b','s&/')
assert.equal(acc('server.example:8000','8000').api,'https://server.example:8000/player_api.php?username=a%2Bb&password=s%26%2F')
assert.equal(acc('http://server.example','80').stream(7,'ts'),'http://server.example:80/live/a%2Bb/s%26%2F/7.ts')
for(const port of ['-2','65536','0','abc','90'])assert.throws(()=>acc('server.example:8080',port))
assert.throws(()=>acc('server.example?username=a',''))
assert.throws(()=>XC.formatFor({user_info:{auth:0}}))
assert.throws(()=>XC.formatFor({user_info:{auth:1,status:'Expired'}}))
assert.equal(XC.formatFor({user_info:{auth:1,allowed_output_formats:['ts']}}),'ts')
})
test('M3U metadata, relative paths and duplicate removal',()=>{
 const a=TV.parse('#EXTM3U\n#EXTINF:-1 group-title="News",BBC\na.ts\nhttps://a.invalid/a.ts\n#EXTINF:-1,Bad\njavascript:bad','https://a.invalid/index')
 assert.equal(a.length,1);assert.equal(a[0].group,'News');assert.equal(a[0].title,'BBC')
})
test('HLS manifest treated as one channel',()=>assert.equal(TV.parse('#EXT-X-TARGETDURATION:5\n1.ts','https://x.invalid')[0].title,'HLS'))
test('season sorting',()=>assert.deepEqual(TV.episodes({episodes:{10:[{id:1}],2:[{id:4}]}}).map(x=>x.id),['4','1']))
test('large lists and filtering',()=>{let a=TV.items(Array.from({length:50000},(_,i)=>({stream_id:i,name:'TV'+i})),'live');assert.equal(TV.filter(a,'tv49999').length,1)})
test('invalid identifiers discarded',()=>assert.equal(TV.items([{stream_id:'../1'},null,{stream_id:1},{stream_id:1}],'movie').length,1))
test('recent capped',()=>assert.equal(TV.recent(Array(70).fill('x'),'y').length,60))
function setup(){
 const nodes={},store={},el=tag=>({tagName:tag.toUpperCase(),appendChild(){},focus(){doc.activeElement=this;this.onfocus?.()},click(){this.onclick()}})
 const doc={documentElement:{},querySelector(q){return nodes[q]??=el(q)},createElement:el,addEventListener(k,f){this[k]=f}}
 const av={open(url){this.url=url},setDisplayRect(){},setListener(l){this.l=l},prepareAsync(f){f()},play(){this.l.oncurrentplaytime(1000)},stop(){},close(){},seekTo(ms){this.seek=ms}}
 class XHR{open(m,url){this.url=url}send(){
  const action=new URL(this.url).searchParams.get('action')
  const data={null:{user_info:{auth:1}},get_live_categories:[{category_id:1,category_name:'News'}],get_live_streams:Array.from({length:12},(_,i)=>({stream_id:i+1,name:'TV'+i,category_id:1})),get_vod_streams:[{stream_id:8,container_extension:'mkv'}],get_series:[{series_id:9}],get_series_info:{episodes:{1:[{id:6},{id:7}]}},get_short_epg:{epg_listings:[]}}
  this.status=200;this.responseText=JSON.stringify(data[action]||[]);this.onload()
 }}
 const ctx={XC,TV,document:doc,window:{webapis:{avplay:av},crypto},crypto,navigator:{userAgent:'Tizen 5.0'},localStorage:{getItem:k=>store[k],removeItem:k=>delete store[k],setItem:(k,v)=>store[k]=v},XMLHttpRequest:XHR,setTimeout(fn,t){if(t===1500||t===3000)ctx.retry=fn},clearTimeout(){ctx.retry=null},setInterval(){},clearInterval(){},URL,store,av,nodes}
 vm.runInNewContext(fs.readFileSync('NaderTV/app.js','utf8'),ctx)
 ctx.buttons[0].click();['tv.invalid','8080','user','fake'].forEach((v,i)=>ctx.buttons[i].value=v);ctx.buttons[6].click()
 return ctx
}
test('login no credentials persisted',()=>{let c=setup();assert(c.source);assert(!JSON.stringify(c.store).includes('fake'))})
test('paging and remote',()=>{let c=setup();c.buttons[0].click();c.keyPress(37);c.keyPress(13);c.keyPress(13);assert.match(c.av.url,/7.m3u8$/);c.keyPress(39);assert.match(c.av.url,/8.m3u8$/);c.keyPress(10009);assert(!c.playing)})
test('VOD resume after back',()=>{let c=setup();c.buttons[1].click();c.keyPress(13);c.keyPress(13);assert.match(c.av.url,/movie.*8.mkv$/);c.av.l.oncurrentplaytime(34000);c.stop();c.keyPress(13);assert.equal(c.av.seek,34000)})
test('series episode autoplay',()=>{let c=setup();c.buttons[2].click();for(let i=0;i<4;i++)c.keyPress(13);assert.match(c.av.url,/series.*6.mp4$/);c.av.l.onstreamcompleted();assert.match(c.av.url,/7.mp4$/)})
test('favorite and profile isolation',()=>{let c=setup();c.buttons[0].click();c.keyPress(13);c.buttons[1].click();assert.equal(c.user().fav.length,1);c.profile=1;assert.equal(c.user().fav.length,0)})
test('kids allowlist',()=>{let c=setup();c.state.allowed=[c.groupKey+'/live:1'];c.profile=2;c.kids();c.buttons[0].click();assert.equal(c.buttons.length,2);assert.equal(c.buttons[1].textContent,'TV0')})
test('bounded retry',()=>{let c=setup();c.buttons[0].click();c.keyPress(13);c.keyPress(13);for(let i=0;i<2;i++){c.av.l.onerror();c.retry()}c.av.l.onerror();assert(!c.playing);assert.equal(c.stats.retries,2)})
test('back during reconnect',()=>{let c=setup();c.buttons[0].click();c.keyPress(13);c.keyPress(13);c.av.l.onerror();c.keyPress(27);assert(!c.retry);assert(!c.playing)})
test('remote real HTTP pairing, validation, one-use command',async()=>{
 const server=require('./remote.cjs')('127.0.0.1','12345678')
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 try{
  const post=(path,body)=>fetch('http://127.0.0.1:'+server.address().port+'/'+path,{method:'POST',body})
  assert.equal((await post('key','99999999:13')).status,403)
  assert.equal((await post('key','12345678:900')).status,400)
  assert.equal((await post('key','12345678:13')).status,200)
  assert.equal(await (await post('poll','12345678')).text(),'13')
  assert.equal(await (await post('poll','12345678')).text(),'')
 }finally{server.close()}
})
test('secondary video failure leaves first stream active',()=>{
 const c=setup();Object.assign(c.video,{style:{},pause(){},load(){},removeAttribute(){},play(){this.onerror()}})
 c.buttons[0].click();c.secondary={item:c.cache.live[1],pip:true};c.start(c.cache.live,0,c.home,0)
 assert(!c.secondary);assert(c.playing);c.stop()
})
test('mixed favorites channel navigation never opens a series',()=>{
 const c=setup(),a=[{type:'live',id:'1'},{type:'series',id:'2'},{type:'live',id:'3'}]
 c.start(a,0,c.home,0);c.mediaKey(39);assert.match(c.av.url,/3.m3u8$/)
})
test('settings language and theme',()=>{let c=setup();c.settings();c.buttons[2].click();assert(c.state.en);c.buttons[3].click();assert(c.state.light)})
test('old AVPlay callbacks ignored after exit',()=>{let c=setup();c.buttons[0].click();c.keyPress(13);c.keyPress(13);let old=c.av.l;c.stop();old.onerror();assert.equal(c.stats.retries,0)})
test('EPG action',()=>{let c=setup();c.buttons[0].click();c.keyPress(13);c.buttons.at(-1).click();assert.equal(c.nodes.h1.textContent,'EPG')})
test('empty playlist does not become playable',()=>assert.equal(TV.parse('<html>error</html>','https://tv.invalid').length,0))
test('PIN verification and rejection',async()=>{
 const c=setup();let ok=0;
 async function enter(create,pin){
  c.pinPage(create,()=>ok++,c.home);c.buttons[0].value=pin;c.buttons[1].click()
  for(let i=0;i<100;i++){await new Promise(r=>setTimeout(r,10));if(c.nodes['#toast'].textContent||ok>(create?0:1)||create&&c.state.pin)break}
 }
 await enter(true,'3456');assert.equal(ok,1);await enter(false,'9999');assert.equal(ok,1);await enter(false,'3456');assert.equal(ok,2)
})
test('adaptive start and buffer grow on retries',()=>{
 const c=setup(),calls=[]
 const av={setStreamingProperty(...p){calls.push(p)},setBufferingParam(...p){calls.push(p)}}
 c.tune(av,'https://test.invalid/a.m3u8',0);c.tune(av,'https://test.invalid/a.m3u8',1)
 assert.equal(calls[0][1],'STARTBITRATE=AVERAGE');assert.equal(calls[3][1],'STARTBITRATE=LOWEST');assert(calls[4][2]>calls[1][2])
})
test('group visibility and priority including duplicate groups',()=>{
 const c=setup(),u=c.user();u.order=['b','a'];u.hidden=['x']
 assert.deepEqual(Array.from(c.visible([{group:'a'},{group:'x'},{group:'b'},{group:'b'}]),x=>x.group),['b','b','a'])
})
test('merged sources load real menu flow with isolated movie IDs',()=>{
 const c=setup();c.state.sources=[c.source,{id:'s2',name:'second',fields:['server.invalid','','u','p']}];c.mergeSources()
 assert.equal(c.cache.live.length,12);assert.equal(c.cache.movie.length,2)
 assert.notEqual(c.key(c.cache.movie[0]),c.key(c.cache.movie[1]))
 assert.equal(c.cache.live[0].backups.length,1)
 c.buttons[0].click();c.keyPress(13);c.keyPress(13);c.av.l.onerror();c.retry();assert.match(c.av.url,/^https:\/\/server.invalid\//)
})
test('overnight viewing hours and end boundary',()=>{
 const c=setup();c.state.hours=[1320,120]
 assert(c.permitted(new Date(2026,0,1,23)));assert(c.permitted(new Date(2026,0,1,1)))
 assert(!c.permitted(new Date(2026,0,1,2)));assert(!c.permitted(new Date(2026,0,1,12)))
})
test('kids playback stops when window ends',()=>{
 const c=setup();c.buttons[0].click();c.keyPress(13);c.keyPress(13);c.profile=2;c.permitted=()=>false
 c.checkHours();assert(!c.playing);assert.equal(c.nodes.h1.textContent,'Kids');assert.equal(c.buttons.length,1)
})
test('archive filters unavailable items and plays provider URL',()=>{
 const c=setup();c.get=(url,done)=>done({epg_listings:[{has_archive:1,start:'2025-01-02 04:05:00',start_timestamp:10,stop_timestamp:1810},{has_archive:0}]})
 c.archivePage({id:4},c.home);assert.equal(c.buttons.length,2);c.buttons[1].click();assert.match(c.av.url,/timeshift\/user\/fake\/30\/2025-01-02:04-05\/4.ts$/)
})
test('probe sequential failures and success',()=>{
 const c=setup();c.scan={rows:[{url:'https://a.invalid'},{url:'https://b.invalid'}],bad:[],n:0,scope:c.groupKey}
 c.probe();c.av.prepareAsync=(f,err)=>err();c.probe();c.probe()
 assert.equal(c.report.n,2);assert.equal(c.report.bad.length,1)
})
test('back stops scan and discards stale callbacks',()=>{
 const c=setup();c.av.prepareAsync=()=>{};c.scanPage();c.buttons[0].click();assert(c.scan);c.keyPress(10009);c.av.l.onerror();assert(!c.scan);assert.equal(c.report.n,0)
})
test('USB stages files without overwriting and rejects WGT',()=>{
 const root=fs.mkdtempSync(require('os').tmpdir()+'/tv-usb-'),usb=require('./usb.cjs')
 try{
  let a=root+'/app.tmg',b=root+'/widget.license';fs.writeFileSync(a,'fixture');fs.writeFileSync(b,'fixture')
  assert.throws(()=>usb('a.wgt',b,root));usb(a,b,root);assert.equal(fs.readFileSync(root+'/userwidget/app.tmg','utf8'),'fixture');assert.throws(()=>usb(a,b,root))
 }finally{fs.rmSync(root,{recursive:true})}
})
test('categories remain separate across identically named stations',()=>{
 const c=setup(),station=(origin,group)=>({type:'live',origin,group,title:'TV',url:'https://'+origin+'.invalid'})
 const merged=c.combine([[station('one','news'),station('one','sport')],[station('two','news')]])
 assert.equal(merged.length,2);assert.equal(merged[0].backups.length,1);assert(!merged[1].backups.length)
})
test('scan includes alternative feeds and cancels cleanly',()=>{
 const c=setup();c.cache.live=[{type:'live',id:1,title:'Test',url:'https://main.invalid',backups:['https://other.invalid']}]
 c.scanPage();c.buttons[0].click();assert.equal(c.scan.rows.length,2);c.keyPress(27);assert(!c.scan)
})
test('phone imports require review before saving',()=>{
 const c=setup();c.sources()
 c.rpc=(action,body,fn)=>fn({source:{name:'phone',fields:['https://tv.invalid','','test','fake']}})
 c.bridgeForm(c.sources,true);c.buttons[0].value='tv.home';c.buttons[1].value='1234567890';c.buttons[2].click()
 assert.equal(c.state.sources.length,0);c.buttons[2].click();assert.equal(c.state.sources[0].name,'phone')
})
test('paused live seeks inside provider window without changing channel',()=>{
 const c=setup();c.av.pause=()=>{};c.av.getStreamingProperty=()=> '40000|180000'
 c.buttons[0].click();c.keyPress(13);c.keyPress(13);c.av.l.oncurrentplaytime(100000)
 c.keyPress(13);c.keyPress(37);assert.equal(c.av.seek,70000);c.keyPress(37);assert.equal(c.av.seek,41000)
 assert.equal(c.playing.i,0)
})
test('Arabic search ignores diacritics, tatweel and numeral variants',()=>{
 const list=[{title:'أَخْبـار ٢٤'}, {title:'موسيقى'}]
 assert.equal(TV.filter(list,'اخبار 24')[0],list[0]);assert.equal(TV.filter(list,'موسيقي')[0],list[1])
})
test('Arabic and English tile navigation keeps to current row',()=>{
 const c=setup(),focus=()=>c.buttons.indexOf(c.document.activeElement)
 c.keyPress(37);assert.equal(focus(),1);c.keyPress(37);assert.equal(focus(),1)
 c.keyPress(40);assert.equal(focus(),3);c.keyPress(38);assert.equal(focus(),1)
 c.state.en=true;c.homeFocus=0;c.home();c.keyPress(39);assert.equal(focus(),1)
})
test('down moves across page boundary and empty list can exit',()=>{
 const c=setup();c.buttons[0].click();c.buttons[6].focus();c.keyPress(40);assert.equal(c.document.activeElement.textContent,'TV6')
 c.browse([],c.home);assert.equal(c.buttons.length,1);c.keyPress(13);assert.equal(c.zone,'tiles')
})
test('last channel shortcut only after playback and survives return',()=>{
 const c=setup();c.buttons[0].click();c.keyPress(13);assert(!c.user().last);c.keyPress(13);c.stop();c.home()
 assert.match(c.buttons[0].textContent,/TV0/);c.buttons[0].click();assert.match(c.av.url,/1.m3u8$/)
 c.stop();c.cache.live[0].title='Renamed';c.buttons[0].click();assert(!c.playing);assert(!c.user().last)
})
test('cold start, stall and pause have different thresholds',()=>{
 const c=setup()
 assert(!c.shouldRestart(15000,0,0,false,false));assert(c.shouldRestart(22000,0,0,false,false))
 assert(!c.shouldRestart(30000,0,0,true,true));assert(c.shouldRestart(9000,0,0,true,false))
 c.state.mode='stable';assert(!c.shouldRestart(9000,0,0,true,false))
 c.state.mode='sports';assert(c.shouldRestart(6000,0,0,true,false))
})
test('offline waiting does not spend retries, online restores once',()=>{
 const c=setup();c.navigator.onLine=false;c.buttons[0].click();c.keyPress(13);c.keyPress(13)
 const p=c.playing;assert(p.waiting);assert(!c.av.url);c.navigator.onLine=true;c.resumeOnline(p);let serial=p.serial
 c.resumeOnline(p);assert.equal(serial,p.serial);assert.equal(c.stats.retries,0);assert(c.av.url)
 c.offlineWait(p);c.keyPress(27);c.resumeOnline(p);assert(!c.playing)
})
test('stable minute renews recovery budget',()=>{
 const c=setup();let now=100;c.Date={now:()=>now}
 c.buttons[0].click();c.keyPress(13);c.keyPress(13);c.av.l.onerror();c.retry();assert.equal(c.playing.tries,1)
 now+=61000;c.av.l.oncurrentplaytime(62000);assert.equal(c.playing.tries,0)
})
test('backup chosen first on revisit after primary failure',()=>{
 const c=setup(),x={id:1,type:'live',title:'A',url:'https://one.invalid',backups:['https://two.invalid']}
 c.start([x],0,c.home,0);c.av.l.onerror();c.retry();c.stop();c.start([x],0,c.home,0)
 assert.equal(c.av.url,x.backups[0]);assert.equal(c.stats.switches,1);assert(!c.store.v3.includes('invalid'))
})
test('sports and stability buffers differ, quality respects network pressure',()=>{
 const c=setup();c.state.mode='sports';c.tune(c.av,'a.m3u8',0);let b=c.stats.targetBuffer
 c.state.mode='stable';c.tune(c.av,'a.m3u8',0);assert(c.stats.targetBuffer>b)
 c.state.mode='high';c.tune(c.av,'a.m3u8',0);assert.equal(c.stats.startRate,'HIGHEST')
 c.tune(c.av,'a.m3u8',1);assert.equal(c.stats.startRate,'LOWEST')
 c.state.mode='economy';c.tune(c.av,'a.m3u8',0);assert.equal(c.stats.startRate,'LOWEST')
})
test('1000 channel switches avoid rebuilding menus and retain bounded history',()=>{
 const c=setup();let menus=0
 c.buttons[0].click();c.start(c.cache.live,0,()=>menus++,0)
 for(let i=0;i<1000;i++)c.keyPress(39)
 assert.equal(c.playing.i,1000%12);assert.equal(menus,0);assert.equal(c.user().history.length,12);c.stop();assert(!c.playing)
})
test('CSS and scripts referenced by widget are packaged',()=>{
 const html=fs.readFileSync('NaderTV/index.html','utf8')
 for(const [,file] of html.matchAll(/(?:src|href)="([^"$]+)"/g))assert(fs.existsSync('NaderTV/'+file))
 assert(html.includes('tv.css'))
})
test('100k-title Arabic search returns exact rows on cold and warm passes',()=>{
 const rows=Array.from({length:100000},(_,i)=>({title:'أخبار اليوم '+i}))
 for(const pass of ['cold','warm']){
  const before=performance.now()
  const matches=TV.filter(rows,'اخبار اليوم ٩٩٩٩٩')
  console.log('100k filter '+pass+': '+(performance.now()-before).toFixed(1)+' ms')
  assert.equal(matches.length,1);assert.equal(matches[0],rows[99999])
 }
})
test('100 offline cycles reject obsolete callbacks without exhausting retries',()=>{
 const c=setup();c.buttons[0].click();c.keyPress(13);c.keyPress(13)
 const p=c.playing
 for(let i=0;i<100;i++){
  const previous=c.av.l;c.navigator.onLine=false;c.offlineWait(p)
  c.navigator.onLine=true;c.resumeOnline(p);previous.onerror();previous.onstreamcompleted()
  assert.equal(c.playing,p);assert.equal(p.waiting,false)
 }
 assert.equal(c.stats.retries,0);assert.equal(c.stats.failures,0);c.stop()
})
test('quality overlay reports supported video fields without including URL',()=>{
 const c=setup();c.av.getCurrentStreamInfo=()=>[{type:'VIDEO',extra_info:'{"Width":1920,"Height":1080}'}]
 c.av.getStreamingProperty=()=>6000000;c.state.overlay=true
 c.buttons[0].click();c.keyPress(13);c.keyPress(13)
 assert.match(c.nodes['#toast'].textContent,/1920×1080/);assert(!c.nodes['#toast'].textContent.includes('fake'));c.stop()
})
