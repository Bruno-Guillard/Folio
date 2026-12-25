const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync(__dirname+'/../cloud.js','utf8')+'\nglobalThis.testCloud=FolioCloud;';
const requests=[];
const ctx={Headers,FormData,Blob,Response,Date,JSON,Number,Math,URL,console,crypto,localStorage:{setItem(){},removeItem(){}},fetch:async(url,options)=>{
 requests.push({url,method:options.method,body:options.body});
 if(url.includes('/auth/v1/token'))return new Response(JSON.stringify({access_token:'test',refresh_token:'test',expires_in:3600,user:{id:'u1'}}));
 if(options.method==='PATCH')return new Response(JSON.stringify([{id:'p1'}]));
 throw new Error('Unexpected non-metadata call: '+url);
}};
vm.createContext(ctx);vm.runInContext(code,ctx);
(async()=>{await ctx.testCloud.signIn('test@example.invalid','not-a-real-password');const ok=await ctx.testCloud.updatePhotoFocus('w1','p1',{x:.85,y:.15});assert(ok);assert.equal(requests.length,2);assert.equal(requests[1].method,'PATCH');assert(requests[1].url.includes('/rest/v1/folio_photos?'));assert(requests[1].url.includes('id=eq.p1&item_id=eq.w1&user_id=eq.u1'));assert.deepEqual(JSON.parse(requests[1].body),{focus_x:.85,focus_y:.15});console.log('OK: centrage seul = PATCH des coordonnées, aucun appel stockage, aucune écriture de prix.');})().catch(err=>{console.error(err);process.exit(1)});
