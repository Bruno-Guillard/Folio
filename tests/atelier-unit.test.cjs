const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+'\n globalThis.test={state,workshopStatus,workshopEvents,workshopBadge,orderedWatchPhotos,workshopHtml,atelierMeasurementsHtml,moveDraftPhoto,watchProfit,totals,applyRemoteLibrary,pushPending,photoKind,hydrateImportedItem};\n})();';
const db={folders:new Map(),watches:new Map(),settings:new Map(),syncQueue:new Map()};
const WatchDB={
 getAll:async s=>[...db[s].values()], get:async(s,id)=>db[s].get(id),
 put:async(s,v)=>db[s].set(v.id,v),del:async(s,id)=>db[s].delete(id),clear:async s=>db[s].clear()
};
const uploaded=[];
const ctx={document:{getElementById:()=>({})},WatchDB,FolioCloud:{appendWorkshopEvents:async(id,es)=>uploaded.push([id,es]),downloadPhoto:async p=>new Blob([p])},console,Blob,Date,Map,Set,Math,URL,crypto, setTimeout,clearTimeout};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
const rp={id:'a',name:'À réparer'},sv={id:'b',name:'En vente'},sold={id:'c',name:'Vendus'};
t.state.folders=[rp,sv,sold];
const w={id:'w',folderId:'a',photos:[new Blob(['A']),new Blob(['V'])],photoKinds:['purchase','sale'],buyPrice:45,fees:3,sellPrice:null};
assert.equal(t.workshopStatus(w),'to_repair');
assert.equal(t.orderedWatchPhotos(w)[0].kind,'purchase');
assert.equal(t.orderedWatchPhotos({...w,folderId:'b'})[0].kind,'sale');
assert.equal(t.orderedWatchPhotos({...w,photoKinds:['unknown','purchase']})[0].kind,'purchase');
assert.equal(t.orderedWatchPhotos({...w,photoKinds:['unknown','unknown']})[0].index,0);
const e1={id:'e1',phase:'reception',status:'to_repair',notes:'Quickset difficile',measurements:{positions:{CH:{rate:-10,amplitude:185,beat_error:.7}}},occurredAt:'2026-12-01T10:00:00Z',source:'manual',pending:false};
const e2={id:'e2',phase:'intervention',status:'in_progress',notes:'Nettoyage effectué',measurements:{},occurredAt:'2026-12-02T10:00:00Z',source:'chatgpt',pending:false};
const e3={id:'e3',phase:'final',status:'ready',notes:'Contrôles terminés',measurements:{positions:{CH:{rate:3,amplitude:245,beat_error:.2}},rdm_hours:46},occurredAt:'2026-12-03T10:00:00Z',source:'manual',pending:true};
const ww={...w,workshopEvents:[e3,e1,e2]};
assert.equal(t.workshopStatus(ww),'ready');
assert.equal(t.orderedWatchPhotos(ww)[0].kind,'purchase');
const html=t.workshopHtml(ww);
['Quickset difficile','Nettoyage effectué','Contrôles terminés','245°','46 h','Prête à vendre','ChatGPT','À synchroniser'].forEach(x=>assert(html.includes(x),x));
assert(t.workshopHtml({...ww,workshopEvents:[{...e1,notes:'<script>unsafe</script>'}]}).includes('&lt;script&gt;'));
assert.equal(t.totals([{...ww,sellPrice:140}]).profit,92);
t.state.draftPhotos=[...w.photos];t.state.draftPhotoKinds=[...w.photoKinds];t.moveDraftPhoto(0,1);assert.equal(t.state.draftPhotoKinds[0],'sale');assert(t.state.draftPhotosDirty);
(async()=>{
 await WatchDB.put('watches',ww);
 await t.pushPending();assert.equal(uploaded.length,1);assert.equal(uploaded[0][1].length,1);assert.equal(uploaded[0][1][0].id,'e3');
 const remote={folders:[{id:'a',name:'À réparer',created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z'}],items:[{id:'w',folder_id:'a',name:'Montre test',purchase_price:45,sale_price:null,fees:3,study_json:{history:'Ancienne étude'},created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z'}],photos:[{item_id:'w',sort_order:0,storage_path:'A',photo_kind:'purchase'},{item_id:'w',sort_order:1,storage_path:'V',photo_kind:'sale'}],workshopEvents:[{id:'e1',item_id:'w',phase:'reception',status:'to_repair',notes:e1.notes,measurements:e1.measurements,occurred_at:e1.occurredAt,source:'manual'},{id:'e2',item_id:'w',phase:'intervention',status:'in_progress',notes:e2.notes,occurred_at:e2.occurredAt,source:'chatgpt'}]};
 await t.applyRemoteLibrary(remote);
 let local=await WatchDB.get('watches','w');
 assert.equal(local.workshopEvents.length,3); assert(local.workshopEvents.find(e=>e.id==='e3').pending); assert.equal(local.study.history,'Ancienne étude'); assert.equal(local.buyPrice,45);assert.equal(local.photoKinds[0],'purchase');assert.equal(local.photos.length,2);
 remote.workshopEvents.push({id:'e3',item_id:'w',phase:'final',status:'ready',notes:e3.notes,measurements:e3.measurements,occurred_at:e3.occurredAt,source:'manual'});
 await t.applyRemoteLibrary(remote);local=await WatchDB.get('watches','w');
 assert.equal(local.workshopEvents.length,3);assert.equal(local.workshopEvents.find(e=>e.id==='e3').pending,false);
 assert.equal(t.workshopStatus(local),'ready');
 console.log('OK : priorité des photos, état, journal daté, mesures, échappement HTML, maintien des bénéfices, file hors ligne, fusion cloud sans doublons, conservation des études.');
})().catch(err=>{console.error(err);process.exit(1)});
