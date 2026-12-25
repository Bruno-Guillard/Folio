const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+'\n globalThis.test={state,folderWatches,getFolderSort,setFolderSort,normalizeFolderSort,manualWatchOrder,folderSortHtml,persistWatchOrder,watchCardHtml,repairCardHtml};\n})();';
const storage=new Map(),writes=[];
const ctx={document:{getElementById:()=>({})},WatchDB:{put:async(...a)=>writes.push(a)},localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},FolioCloud:{isSignedIn:()=>false},console,Blob,Date,Map,Set,Math,URL,crypto,setTimeout,clearTimeout};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
t.state.folders=[{id:'a',name:'À réparer'},{id:'b',name:'En vente'},{id:'r',name:'Réparation'}];
t.state.watches=[
 {id:'w100',folderId:'a',name:'100 Seiko',buyPrice:30,askingPrice:120,sellPrice:null,createdAt:100,updatedAt:900,order:1},
 {id:'w2',folderId:'a',name:'2 Citizen',buyPrice:0,askingPrice:90,sellPrice:87,createdAt:300,updatedAt:330,order:2},
 {id:'w10',folderId:'a',name:'10 Tissot',buyPrice:9,askingPrice:null,sellPrice:110,createdAt:200,updatedAt:800,order:0},
 {id:'wx',folderId:'a',name:'Zodiac',buyPrice:null,askingPrice:110,sellPrice:null,createdAt:500,updatedAt:505,order:3},
 {id:'other',folderId:'b',name:'1 Seiko',buyPrice:1,createdAt:50,order:0},
];
const ids=(id,mode,direction)=>Array.from(t.folderWatches(id,mode?{mode,direction}:undefined),w=>w.id);
assert.deepEqual(ids('a','name','asc'),['w2','w10','w100','wx']);
assert.deepEqual(ids('a','name','desc'),['wx','w100','w10','w2']);
assert.deepEqual(ids('a','buyPrice','asc'),['w2','w10','w100','wx']);
assert.deepEqual(ids('a','buyPrice','desc'),['w100','w10','w2','wx']);
assert.deepEqual(ids('a','askingPrice','asc'),['w2','wx','w100','w10']);
assert.deepEqual(ids('a','sellPrice','desc'),['w10','w2','w100','wx']);
assert.deepEqual(ids('a','createdAt','desc'),['wx','w2','w10','w100']);
assert.deepEqual(ids('a','createdAt','asc'),['w100','w10','w2','wx']);
assert.deepEqual(ids('a','manual'),['w10','w100','w2','wx']);
t.setFolderSort('a',{mode:'name',direction:'desc'});
t.setFolderSort('b',{mode:'buyPrice',direction:'asc'});
assert.deepEqual(ids('a'),['wx','w100','w10','w2']);
assert.equal(t.getFolderSort('b').mode,'buyPrice');
t.state.folderSortPrefs.clear();
assert.equal(t.getFolderSort('a').direction,'desc');
assert.equal(t.getFolderSort('b').mode,'buyPrice');
assert.equal(t.getFolderSort('r').mode,'manual');
assert(t.folderSortHtml(t.state.folders[0]).includes('Nom / numéro'));
assert(t.folderSortHtml(t.state.folders[0]).includes('Date de création'));
assert(!t.folderSortHtml(t.state.folders[2]).includes('Prix demandé'));
assert(t.watchCardHtml(t.state.watches[0],false).includes('draggable="false"'));
assert(!t.watchCardHtml(t.state.watches[0],false).includes('watch-drag-handle'));
assert(t.repairCardHtml(t.state.watches[0],true).includes('watch-drag-handle'));
(async()=>{assert.equal(await t.persistWatchOrder('a',['w2','w10','w100','wx']),false);assert.equal(writes.length,0);assert.deepEqual(t.state.watches.map(w=>w.order).join(','),'1,2,0,3,0');t.setFolderSort('a',{mode:'manual'});assert.deepEqual(ids('a'),['w10','w100','w2','wx']);console.log('OK: tri numérique des noms, prix manquants en dernier, date de création, rétention par dossier, ordre manuel intact et aucun écrit serveur en tri automatique.');})().catch(err=>{console.error(err);process.exit(1)});
