const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const code=fs.readFileSync(__dirname+'/../cloud.js','utf8')+'\nglobalThis.testCloud=FolioCloud;';
const requests=[];
const ctx={Headers,FormData,Blob,Response,Date,JSON,Number,Math,URL,console,crypto,localStorage:{setItem(){},removeItem(){}},fetch:async(url,options)=>{
 requests.push({url,method:options.method,body:options.body});
 if(url.includes('/auth/v1/token'))return new Response(JSON.stringify({access_token:'test',refresh_token:'test',expires_in:3600,user:{id:'u1'}}));
 if(options.method==='PATCH')return new Response(JSON.stringify([{id:'folder-1'}]));
 throw new Error('Unexpected non-metadata call: '+url);
}};
vm.createContext(ctx);vm.runInContext(code,ctx);
(async()=>{await ctx.testCloud.signIn('test@example.invalid','not-a-real-password');const ok=await ctx.testCloud.updateFolderOrder('folder-1',1000001);assert(ok);assert.equal(requests.length,2);assert.equal(requests[1].method,'PATCH');assert(requests[1].url.includes('/rest/v1/folio_folders?'));assert(requests[1].url.includes('id=eq.folder-1&user_id=eq.u1'));assert.deepEqual(JSON.parse(requests[1].body),{sort_order:1000001});console.log('OK: PATCH authentifié et limité à sort_order, aucun changement des prix ou exclusions.');})().catch(err=>{console.error(err);process.exit(1)});
