const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+'\n globalThis.test={state,displayFolderOrder,folderOrderChanges,persistFolderOrder,pushPending,loadData,applyRemoteLibrary,folderRowHtml};\n})();';
const db={folders:new Map(),watches:new Map(),settings:new Map(),syncQueue:new Map()},patches=[],batches=[];
const WatchDB={
 getAll:async s=>[...db[s].values()],get:async(s,id)=>db[s].get(id),
 put:async(s,v)=>db[s].set(v.id,v),putMany:async(s,vs)=>{batches.push([s,vs]);vs.forEach(v=>db[s].set(v.id,v));},
 clear:async s=>db[s].clear()
};
const ctx={document:{getElementById:()=>({})},WatchDB,FolioCloud:{isSignedIn:()=>false,updateFolderOrder:async(id,order)=>{patches.push([id,order]);return true;}},console,Blob,Date,Map,Set,Math,URL,crypto,setTimeout,clearTimeout};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
const initial=[
 {id:'p',name:'Collection',order:0,includeInTotals:false,createdAt:1,updatedAt:101},
 {id:'s',name:'Vendus',order:1,includeInTotals:true,createdAt:2,updatedAt:102},
 {id:'r',name:'À réparer',order:5,includeInTotals:true,createdAt:6,updatedAt:106},
 {id:'v',name:'À vendre',order:3,includeInTotals:true,createdAt:7,updatedAt:107},
 {id:'e',name:'En vente',order:2,includeInTotals:true,createdAt:3,updatedAt:103},
 {id:'x',name:'Réparation',order:4,includeInTotals:true,createdAt:4,updatedAt:104}
];
const ids=folders=>Array.from(folders,f=>f.id).join(',');
const original='r,v,e,s,p,x',wanted=['s','r','v','e','p','x'];
assert.equal(ids(t.displayFolderOrder(initial)),original);
assert.equal(t.folderOrderChanges(initial,['r','r','e','s','p','x']),null);
assert.equal(t.folderOrderChanges(initial,['r','v']),null);
assert.equal(t.folderOrderChanges(initial,original.split(',')).length,0);
const w={id:'w',folderId:'r',buyPrice:45,photos:[new Blob(['original'])],createdAt:10,updatedAt:11};
initial.forEach(f=>db.folders.set(f.id,{...f}));db.watches.set('w',w);
(async()=>{
 await t.loadData();
 assert.equal(await t.persistFolderOrder(wanted),true);
 assert.equal(ids(t.state.folders),wanted.join(','));
 assert.equal(batches.length,1);assert.equal(batches[0][0],'folders');assert.equal(batches[0][1].length,6);
 assert.equal(db.watches.get('w'),w);
 for(const f of initial){const actual=db.folders.get(f.id);assert.equal(actual.name,f.name);assert.equal(actual.includeInTotals,f.includeInTotals);assert.equal(actual.updatedAt,f.updatedAt);assert(actual.folderOrderPending);assert(!actual.pendingSync);}
 assert.equal(await t.persistFolderOrder(wanted),false);assert.equal(batches.length,1);
 await t.loadData();assert.equal(ids(t.state.folders),wanted.join(','));
 await t.pushPending(new Set(initial.map(f=>f.id)));assert.equal(patches.length,6);
 assert([...db.folders.values()].every(f=>!f.folderOrderPending));
 // Reading back the cloud order on another device keeps the custom ranking.
 const remote={folders:[...db.folders.values()].map(f=>({id:f.id,name:f.name,sort_order:f.order,include_in_totals:f.includeInTotals,created_at:new Date(f.createdAt).toISOString(),updated_at:new Date(f.updatedAt).toISOString()})),items:[],photos:[]};
 await t.applyRemoteLibrary(remote);
 assert.equal(ids(t.state.folders),wanted.join(','));
 assert.equal(ids(t.displayFolderOrder([...t.state.folders,{id:'n',name:'Nouveau',order:6,createdAt:8}])),wanted.join(',')+',n');
 // Only positions that change get written on subsequent drags.
 const swapped=['r','s','v','e','p','x'];
 assert(await t.persistFolderOrder(swapped));assert.equal(batches[1][1].length,2);
 assert.equal(ids(t.state.folders),swapped.join(','));
 assert.equal(t.folderOrderChanges(t.state.folders,['r','s','v','e','p','bad']),null);
 assert.match(t.folderRowHtml(t.state.folders[0],[]),/data-folder-row="r"/);
 console.log('OK: ordre initial, déplacement, sauvegarde locale atomique, synchronisation limitée aux positions, nouvel appareil, nouveaux dossiers, montres intactes.');
})().catch(err=>{console.error(err);process.exit(1)});
