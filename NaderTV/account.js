(function(root){
 function account(host,port,user,pass){
   host=host.trim();port=port.trim();user=user.trim();
   if(!host||!user||!pass) throw Error('أدخل عنوان السيرفر واسم المستخدم وكلمة المرور.');
   if(host.indexOf('://')<0)host='https://'+host;
   var match=/^(https?:\/\/)([a-z0-9_.-]+|\[[a-f0-9:]+\])(?::(\d+))?(\/[^?#\s\\]*)?$/i.exec(host);
   if(!match)throw Error('اكتب عنوان السيرفر فقط دون بيانات الدخول أو رابط القائمة.');
   if(port&&match[3]&&Number(port)!==Number(match[3]))throw Error('البورت مختلف عن الموجود في الرابط. راجع الرقم.');
   port=port||match[3]||'';
   if(port&&(!/^\d{1,5}$/.test(port)||+port<1||+port>65535))throw Error('البورت يجب أن يكون بين 1 و65535.');
   var base=match[1]+match[2]+(port?':'+Number(port):'')+(match[4]||'').replace(/\/+$/,'').replace(/\/(player_api|get)\.php$/i,'');
   var u=encodeURIComponent(user),p=encodeURIComponent(pass);
   if([u,p].some(function(x){return x==='.'||x==='..'}))throw Error('بيانات غير صالحة.');
   return {archive:function(id,start,minutes){return base+'/timeshift/'+u+'/'+p+'/'+minutes+'/'+start+'/'+id+'.ts'},media:function(type,id,ext){return base+'/'+type+'/'+u+'/'+p+'/'+id+'.'+ext},api:base+'/player_api.php?username='+u+'&password='+p,
     stream:function(id,format){return base+'/live/'+u+'/'+p+'/'+id+'.'+format}};
 }
 function formatFor(info){
   var a=info&&info.user_info;
   if(!a||String(a.auth)!=='1')throw Error('تعذّر تسجيل الدخول. راجع البيانات ودعم Xtream.');
   if(a.status&&!/^active$/i.test(a.status))throw Error('الاشتراك غير نشط. راجع مزوّد الخدمة.');
   var f=a.allowed_output_formats||[];
   if(!Array.isArray(f)||!f.length||f.indexOf('m3u8')>=0)return 'm3u8';
   if(f.indexOf('ts')>=0)return 'ts';
   throw Error('الحساب لا يتيح HLS أو TS.');
 }
 root.XC={account:account,formatFor:formatFor};
})(typeof module==='object'?module.exports:window);
