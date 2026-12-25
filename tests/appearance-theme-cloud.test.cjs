const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const code=fs.readFileSync(__dirname+'/../cloud.js','utf8')+'\nglobalThis.testCloud=FolioCloud;';
const calls=[]; let missing=false;
const ctx={Headers,FormData,Blob,Response,Date,JSON,Number,Math,URL,console,crypto,localStorage:{setItem(){},removeItem(){}},fetch:async(url,options)=>{
 calls.push({url,method:options.method,body:options.body&&JSON.parse(options.body),headers:options.headers});
 if(url.includes('/auth/v1/token'))return new Response(JSON.stringify({access_token:'test',refresh_token:'test',expires_in:3600,user:{id:'u1'}}));
 if(options.method==='PATCH'){if(url.includes('folio_settings')&&missing){missing=false;return new Response('[]')}return new Response('[{"user_id":"u1","id":"f"}]');}
 if(options.method==='POST')return new Response(null,{status:201});
 throw Error('Unexpected request');
}};
vm.createContext(ctx);vm.runInContext(code,ctx);
(async()=>{
 const c=ctx.testCloud;await c.signIn('test@example.invalid','not-a-real-password');
 const appearance={color:'#123456',image:null,updatedAt:10};await c.updateFolderAppearance('f',appearance);
 assert(calls[1].url.includes('id=eq.f&user_id=eq.u1'));assert.deepEqual(calls[1].body,{appearance});
 const theme={background:'#eeeeee',primary:'#123456',secondary:'#abcded',loss:'#993344',updatedAt:20};
 await c.updateTheme(theme);assert.deepEqual(calls[2].body,{theme});assert(calls[2].url.includes('user_id=eq.u1'));
 missing=true;await c.updateTheme(theme);
 assert.equal(calls[3].method,'PATCH');assert.equal(calls[4].method,'POST');assert.deepEqual(calls[4].body,[{user_id:'u1',theme}]);assert.equal(calls[5].method,'PATCH');
 assert(calls.slice(1).every(r=>!JSON.stringify(r.body).includes('misc_expenses')));
 await c.upsertSettings({miscExpenses:1217,updatedAt:1});assert(!('theme' in calls[6].body[0]));
 await c.upsertFolder({id:'f',name:'Test',order:2,appearance,includeInTotals:false,createdAt:1,updatedAt:2});assert(!('appearance' in calls[7].body[0]));
 console.log('OK: isolated authenticated appearance/theme updates, existing settings preserved, initial row safely inserted.');
})().catch(err=>{console.error(err);process.exit(1)});
