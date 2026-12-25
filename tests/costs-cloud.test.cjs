const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const code=fs.readFileSync(__dirname+'/../cloud.js','utf8')+'\nglobalThis.testCloud=FolioCloud;';
const requests=[];
const ctx={Headers,FormData,Blob,Response,Date,JSON,Number,Math,URL,console,crypto,localStorage:{setItem(){},removeItem(){}},fetch:async(url,options)=>{
 requests.push({url,method:options.method,body:options.body});
 if(url.includes('/auth/v1/token'))return new Response(JSON.stringify({access_token:'test',refresh_token:'test',expires_in:3600,user:{id:'u1'}}));
 if(url.includes('/rest/v1/folio_items?')&&options.method==='POST')return new Response('[]');
 throw new Error('Unexpected non-metadata call: '+url);
}};
vm.createContext(ctx);vm.runInContext(code,ctx);
(async()=>{
 await ctx.testCloud.signIn('test@example.invalid','not-a-real-password');
 const item={id:'w1',folderId:'f1',name:'Montre',buyPrice:45,fees:18,extraCosts:[{label:'Bracelet',amount:3},{label:'Masse',amount:15}],sellPrice:null,createdAt:1700000000000,updatedAt:1700000000100,study:{history:'Ancien modèle'}};
 await ctx.testCloud.upsertItem(item);
 const payload=JSON.parse(requests[1].body)[0];
 assert.equal(payload.fees,18);assert.equal(payload.purchase_price,45);assert.deepEqual(payload.extra_costs,item.extraCosts);assert.deepEqual(payload.study_json,item.study);assert.equal(payload.user_id,'u1');
 await ctx.testCloud.upsertItem({...item,extraCosts:null});
 const legacy=JSON.parse(requests[2].body)[0];assert.equal(legacy.fees,18);assert.equal('extra_costs' in legacy,false);
 assert.equal(requests.length,3);
 console.log('OK: cloud aggregate and breakdown synchronized, older records compatible, no photo or study loss.');
})().catch(err=>{console.error(err);process.exit(1)});
