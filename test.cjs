const assert=require('assert'),items={},elMock=key=>items[key]||(items[key]={hidden:key==='list',dataset:{},focus(){document.activeElement=this},appendChild(){},click(){this.onclick()},tagName:'BUTTON'});
global.document={getElementById:elMock,querySelector:elMock,createElement:()=>elMock(Math.random()),addEventListener(k,f){this[k]=f}}
global.window={webapis:{avplay:{open(u){this.url=u},setDisplayRect(){},setListener(l){this.l=l},prepareAsync(f){f()},play(){this.l.oncurrentplaytime()},stop(){},close(){}}}}
global.localStorage={getItem(){},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}}
global.XC=require('./NaderTV/account.js').XC
if(!global.navigator)global.navigator={userAgent:'test'}
const acc=(h,p)=>XC.account(h,p,'a+b','s&/')
assert.equal(acc('server.example:8000','8000').api,'https://server.example:8000/player_api.php?username=a%2Bb&password=s%26%2F')
assert.equal(acc('http://server.example','80').stream(7,'ts'),'http://server.example:80/live/a%2Bb/s%26%2F/7.ts')
for(const port of ['-2','65536','0','abc','90'])assert.throws(()=>acc('server.example:8080',port))
assert.throws(()=>acc('server.example?username=a',''))
assert.throws(()=>XC.formatFor({user_info:{auth:0}}))
assert.throws(()=>XC.formatFor({user_info:{auth:1,status:'Expired'}}))
assert.equal(XC.formatFor({user_info:{auth:1,allowed_output_formats:['ts']}}),'ts')
let auth=0
global.XMLHttpRequest=class{open(m,u){this.u=u}send(){this.status=200;this.responseText=this.u.includes('action=')?JSON.stringify(Array.from({length:15},(_,i)=>({name:'TV',stream_id:i+1}))):this.u.includes('player_api')?JSON.stringify({user_info:{auth}}):'#EXTINF:-1,قناة\nfeed.ts\n'.repeat(12);this.onload()}}
require('./NaderTV/app.js')
const press=keyCode=>document.keydown({keyCode,preventDefault(){}})
items.host.value='test.invalid';items.port.value='8080';items.user.value='user';items.pass.value='pass'
items.login.click();assert(items.status.textContent.includes('تسجيل الدخول'));auth=1
items.login.click();assert(!localStorage.xc)
press(37);press(13);assert.equal(window.webapis.avplay.url,'https://test.invalid:8080/live/user/pass/8.m3u8')
press(10009);press(10009);items.remember.click();items.login.click();assert(localStorage.xc)
press(10009);items.switch.click()
items.url.value='https://test.invalid/a.m3u';items.load.click()
press(37);assert(document.activeElement.dataset.index===7);press(13);assert.equal(window.webapis.avplay.url,'https://test.invalid/feed.ts');assert(items.main.hidden);press(10009);assert(!items.main.hidden);press(10009);assert(items.list.hidden);items.clear.click();assert(!localStorage.source&&!localStorage.xc);console.log('PASS')
