const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+'\n globalThis.test={state,workshopStatus,watchFolderState,workshopEvents,workshopBadge,orderedWatchPhotos,workshopHtml,atelierMeasurementsHtml,moveDraftPhoto,watchProfit,totals,applyRemoteLibrary,pushPending,photoKind,hydrateImportedItem,applyWorkshopEvent,workshopMoveTarget,commercialActions,workflowTransition,workflowMoveRecord,moveWorkflowWatch,showCommercialMove,folderStage,workflowFolderRank,photoFocus,focusGeometry,pushPhotoFocusEdits,workflowTestUI:()=>{render=()=>{};toast=()=>{};closeSheet=()=>{};syncNow=()=>{globalThis.syncCount++;};}};\n})();';
const db={folders:new Map(),watches:new Map(),settings:new Map(),syncQueue:new Map()};
const WatchDB={
 getAll:async s=>[...db[s].values()], get:async(s,id)=>db[s].get(id),
 put:async(s,v)=>db[s].set(v.id,v),del:async(s,id)=>db[s].delete(id),clear:async s=>db[s].clear()
};
const uploaded=[],focusUpdates=[],alerts=[];
const ctx={document:{getElementById:()=>({})},WatchDB,FolioCloud:{isSignedIn:()=>true,appendWorkshopEvents:async(id,es)=>uploaded.push([id,es]),downloadPhoto:async p=>new Blob([p]),updatePhotoFocus:async(item,id,p)=>{focusUpdates.push({item,id,p});return true;}},console,Blob,Date,Map,Set,Math,URL,crypto, setTimeout,clearTimeout,alert:msg=>alerts.push(msg),syncCount:0};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
const rp={id:'a',name:'À réparer'},sv={id:'b',name:'En vente'},sold={id:'c',name:'Vendus'};
const ready={id:'r',name:'À vendre'}, collection={id:'x',name:'Collection',includeInTotals:false};
t.state.folders=[rp,sv,sold,ready,collection];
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
// Folder classification always wins for the current badge, with or without
// historical workshop events. Those events remain intact for technical review.
for(const f of [...t.state.folders,{id:'service',name:'Réparation'},{id:'custom',name:'À expertiser'}]){
  for(const events of [[],[e1],[e2,e3]]){
    const record={...w,folderId:f.id,workshopEvents:events};
    const before=JSON.stringify(record.workshopEvents);
    assert.equal(t.watchFolderState(record,f).label,f.name);
    assert(t.workshopBadge(record,f).includes(f.name));
    assert.equal(JSON.stringify(record.workshopEvents),before);
  }
}
assert.equal(t.watchFolderState(w).tone,'red');
assert.equal(t.watchFolderState({...w,folderId:'r'}).tone,'green');
assert.equal(t.watchFolderState({...w,folderId:'b'}).label,'En vente');
assert.equal(t.watchFolderState({...w,folderId:'c'}).label,'Vendus');
assert.equal(t.watchFolderState({...w,folderId:'x'}).label,'Collection');
assert.equal(t.watchFolderState({...w,folderId:'missing'}).label,'Sans dossier');
assert(t.commercialActions({...w,folderId:'r',workshopEvents:[e1]},ready).includes('Mise en vente'));
const toReady=t.applyWorkshopEvent({...w,workshopEvents:[e1,e2]},e3);
assert.equal(toReady.folderId,'r');
assert.equal(toReady.id,w.id);
assert.equal(toReady.buyPrice,w.buyPrice);
assert.equal(toReady.photos,w.photos);
assert.equal(t.orderedWatchPhotos(toReady)[0].kind,'sale');
assert.equal(t.orderedWatchPhotos({...toReady,photoKinds:['purchase','unknown']})[0].kind,'sale');
assert(t.commercialActions(toReady,ready).includes('Mise en vente'));
assert(!t.commercialActions(toReady,ready).includes('mark-sold'));
const reopened={...e2,id:'e4',occurredAt:'2026-12-04T10:00:00Z'};
assert.equal(t.applyWorkshopEvent(toReady,reopened).folderId,'a');
assert.equal(t.applyWorkshopEvent({...toReady,folderId:'b'},reopened).folderId,'b');
assert.equal(t.applyWorkshopEvent({...w,folderId:'x'},e3).folderId,'x');
assert.equal(t.applyWorkshopEvent({...w,sellPrice:99},e3).folderId,'a');
assert.equal(t.applyWorkshopEvent({...w,workshopEvents:[reopened]},e3).folderId,'a');
assert.equal(t.workshopStatus({...w,folderId:'r'}),'ready');
assert.equal(t.workshopStatus({...w,folderId:'b'}),'ready');
assert(t.commercialActions({...w,folderId:'a'},rp).includes('Réparer'));
assert(t.commercialActions({...toReady,folderId:'b'},sv).includes('Vendu'));
for(const f of [sold,collection,{id:'service',name:'Réparation'},{id:'other',name:'Pour pièces'}]) assert.equal(t.commercialActions(w,f),'');
assert(!t.commercialActions({...toReady,folderId:'b'},sv).includes('Mise en vente'));
ready.includeInTotals=false;
assert.equal(t.applyWorkshopEvent(w,e3).folderId,'a');
ready.includeInTotals=true;
assert.deepEqual([...t.state.folders].sort((a,b)=>t.workflowFolderRank(a)-t.workflowFolderRank(b)).map(f=>f.id),['a','r','b','c','x']);
assert.equal(t.orderedWatchPhotos(ww)[0].kind,'purchase');
const html=t.workshopHtml(ww);
['Quickset difficile','Nettoyage effectué','Contrôles terminés','245°','46 h','Prête à vendre','ChatGPT','À synchroniser'].forEach(x=>assert(html.includes(x),x));
assert(t.workshopHtml({...ww,workshopEvents:[{...e1,notes:'<script>unsafe</script>'}]}).includes('&lt;script&gt;'));
assert.equal(t.totals([{...ww,sellPrice:140}]).profit,92);
t.state.draftPhotos=[...w.photos];t.state.draftPhotoKinds=[...w.photoKinds];t.state.draftPhotoFocuses=[{x:.2,y:.3},{x:.8,y:.7}];t.state.draftPhotoIds=['p1','p2'];t.moveDraftPhoto(0,1);assert.equal(t.state.draftPhotoKinds[0],'sale');assert(t.state.draftPhotosDirty);assert.equal(t.state.draftPhotoFocuses[0].x,.8);assert.equal(t.state.draftPhotoIds[0],'p2');
assert.equal(t.photoFocus().x,.5);
assert.equal(t.photoFocus({x:-2,y:4}).x,0);
assert.equal(t.photoFocus({x:-2,y:4}).y,1);
let g=t.focusGeometry(1200,600,1,{x:.75,y:.5});
assert.equal(g.left,.5);assert.equal(g.width,.5);assert.equal(g.positionX,100);assert.equal(g.positionY,50);
g=t.focusGeometry(600,1200,1,{x:.5,y:.25});assert.equal(g.top,0);assert.equal(g.height,.5);assert.equal(g.positionY,0);
g=t.focusGeometry(1200,600,1,{x:.5,y:.5});assert.equal(g.left,.25);assert.equal(g.positionX,50);
g=t.focusGeometry(100,100,1,{x:0,y:1});assert.equal(g.width,1);assert.equal(g.height,1);assert.equal(g.positionX,50);
assert.equal(t.orderedWatchPhotos({...w,photoFocuses:[{x:.25,y:.75},{x:.8,y:.2}]},ready)[0].focus.x,.8);
(async()=>{
 await WatchDB.put('watches',ww);
 await t.pushPending();assert.equal(uploaded.length,1);assert.equal(uploaded[0][1].length,1);assert.equal(uploaded[0][1][0].id,'e3');
 const remote={folders:[{id:'a',name:'À réparer',created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z'}],items:[{id:'w',folder_id:'a',name:'Montre test',purchase_price:45,sale_price:null,fees:3,extra_costs:[{label:'Verre',amount:3}],study_json:{history:'Ancienne étude'},created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z'}],photos:[{item_id:'w',sort_order:0,id:'p1',storage_path:'A',photo_kind:'purchase',focus_x:.15,focus_y:.9},{item_id:'w',sort_order:1,id:'p2',storage_path:'V',photo_kind:'sale',focus_x:.8,focus_y:.3}],workshopEvents:[{id:'e1',item_id:'w',phase:'reception',status:'to_repair',notes:e1.notes,measurements:e1.measurements,occurred_at:e1.occurredAt,source:'manual'},{id:'e2',item_id:'w',phase:'intervention',status:'in_progress',notes:e2.notes,occurred_at:e2.occurredAt,source:'chatgpt'}]};
 await t.applyRemoteLibrary(remote);
 let local=await WatchDB.get('watches','w');
 assert.equal(local.workshopEvents.length,3); assert(local.workshopEvents.find(e=>e.id==='e3').pending); assert.equal(local.study.history,'Ancienne étude'); assert.equal(local.buyPrice,45);assert.equal(local.fees,3);assert.equal(local.extraCosts[0].label,'Verre');assert.equal(local.photoKinds[0],'purchase');assert.equal(local.photos.length,2);assert.equal(local.photoIds[0],'p1');assert.equal(local.photoFocuses[0].x,.15);assert.equal(local.photoFocuses[1].y,.3);
 remote.workshopEvents.push({id:'e3',item_id:'w',phase:'final',status:'ready',notes:e3.notes,measurements:e3.measurements,occurred_at:e3.occurredAt,source:'manual'});
 await t.applyRemoteLibrary(remote);local=await WatchDB.get('watches','w');
 assert.equal(local.workshopEvents.length,3);assert.equal(local.workshopEvents.find(e=>e.id==='e3').pending,false);
 assert.equal(t.workshopStatus(local),'ready');
 // A focus-only edit updates the specific photo id, not the item or its binary.
 await WatchDB.put('watches',{...local,photoFocusEdits:{p1:{x:.8,y:.2}},photoFocuses:[{x:.8,y:.2},local.photoFocuses[1]]});
 await t.pushPhotoFocusEdits(await WatchDB.get('watches','w'));
 assert.equal(focusUpdates.length,1);assert.equal(focusUpdates[0].id,'p1');assert.equal(focusUpdates[0].p.x,.8);
 assert.equal(Object.keys((await WatchDB.get('watches','w')).photoFocusEdits).length,0);
 remote.photos[0].focus_x=.8;remote.photos[0].focus_y=.2;
 await t.applyRemoteLibrary(remote);
 local=await WatchDB.get('watches','w');assert.equal(local.photoFocuses[0].x,.8);assert.equal(local.photoIds[1],'p2');
 const hydrated=await t.hydrateImportedItem({...w,photoFocuses:[{x:.1,y:.3},{x:.9,y:.8}],photoIds:['old1','old2']});
 assert.equal(hydrated.photoFocuses[1].x,.9);assert.equal(hydrated.photoIds.length,0);
 // The explicit workflow moves the same record even if À réparer is excluded
 // from the financial totals. It preserves photos, costs and previous journal data.
 t.workflowTestUI();
 rp.includeInTotals=false;ready.includeInTotals=true;
 for(const f of [rp,ready,sv,sold,collection])await WatchDB.put('folders',f);
 t.state.folders=[rp,ready,sv,sold,collection];
 const tracked={...w,folderId:'a',updatedAt:10,createdAt:1,photoIds:['p1','p2'],description:'Historique',extraCosts:[{label:'Verre',amount:3}],study:{history:'Étude'},workshopEvents:[e1],pendingSync:'full'};
 await WatchDB.put('watches',tracked);t.state.watches=[tracked];
 const step=t.workflowTransition(rp);
 const first=t.showCommercialMove(tracked.id,'mark-repaired');
 const repeated=t.showCommercialMove(tracked.id,'mark-repaired');
 assert.equal(await first,true);assert.equal(await repeated,false);
 let moved=await WatchDB.get('watches',tracked.id);
 assert.equal(moved.folderId,'r');assert.equal(moved.id,tracked.id);assert.equal(moved.pendingSync,'full');
 assert.equal(moved.workshopEvents.length,2);assert.equal(moved.workshopEvents[1].status,'ready');assert.equal(moved.workshopEvents[1].pending,true);
 assert.equal(Object.keys(moved.workshopEvents[1].measurements).length,0);
 for(const key of ['photos','photoIds','description','extraCosts','study','buyPrice','createdAt'])assert.strictEqual(moved[key],tracked[key]);
 assert.equal(await t.moveWorkflowWatch(tracked,step),false); // stale action cannot overwrite new stage
 assert.equal(await t.showCommercialMove(tracked.id,'mark-listed'),true);
 moved=await WatchDB.get('watches',tracked.id);assert.equal(moved.folderId,'b');assert.equal(moved.sellPrice,null);assert.equal(moved.workshopEvents.length,2);
 const saleStep=t.workflowTransition(sv);
 assert.equal(t.workflowMoveRecord(moved,saleStep,null),null);
 assert.equal(t.workflowMoveRecord(moved,saleStep,-1),null);
 assert.equal(t.workflowMoveRecord(moved,saleStep,NaN),null);
 assert.equal(await t.moveWorkflowWatch(moved,saleStep,120),true);
 moved=await WatchDB.get('watches',tracked.id);assert.equal(moved.folderId,'c');assert.equal(moved.sellPrice,120);assert.equal(t.watchProfit(moved),72);
 assert.equal(t.commercialActions(moved,sold),'');assert.equal(db.watches.size,1);assert.equal(ctx.syncCount,3);
 t.state.folders=[rp,sv,sold,collection];assert.equal(t.workflowTransition(rp),null); // target missing: no accidental creation
 t.state.folders=[rp,ready,{...ready,id:'duplicate'},sv,sold,collection];assert.equal(t.workflowTransition(rp),null);
 const source=code.slice(code.indexOf('  function renderWatch('),code.indexOf('  async function setFolderIncludedInTotals('));
 assert(source.indexOf('workshopHtml(w)')<source.indexOf('detail-actions'));
 assert(source.indexOf('detail-actions')<source.indexOf('commercialActions(w,folder)'));
 console.log('OK : atelier, photos, coûts, synchronisation, trois étapes successives, conservation des fiches, validation du prix et bouton en bas.');
})().catch(err=>{console.error(err);process.exit(1)});

