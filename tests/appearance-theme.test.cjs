const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+'\n globalThis.test={state,normalizeFolderAppearance,folderAccent,folderAvatarHtml,folderRowHtml,persistFolderAppearance,normalizeTheme,themeTokens,contrast,saveThemeLocal,pushThemePending,pushPending,loadData,applyRemoteLibrary,buildBackupPayload,normalizeImportedBackup};\n})();';
const db={folders:new Map(),watches:new Map(),settings:new Map(),syncQueue:new Map()},patches=[],tokens={};
const WatchDB={
 getAll:async s=>[...db[s].values()],get:async(s,id)=>db[s].get(id),
 put:async(s,v)=>db[s].set(v.id,v),putMany:async(s,vs)=>vs.forEach(v=>db[s].set(v.id,v)),
 clear:async s=>db[s].clear()
};
const ctx={document:{getElementById:()=>({}),documentElement:{style:{setProperty:(k,v)=>tokens[k]=v}}},WatchDB,FolioCloud:{isSignedIn:()=>false,updateFolderAppearance:async(id,a)=>{patches.push(['folder',id,a]);return true;},updateTheme:async(a)=>{patches.push(['theme',a]);return true;}},console,Blob,Date,Map,Set,Math,URL,crypto,setTimeout,clearTimeout};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
const image='data:image/jpeg;base64,/9j/2Q==';
const folder={id:'f',name:'À réparer',order:12,includeInTotals:false,createdAt:1,updatedAt:2};
const other={id:'g',name:'Collection',order:13,includeInTotals:true,createdAt:1,updatedAt:2};
const watch={id:'w',folderId:'f',buyPrice:45,fees:7,sellPrice:105};
db.folders.set(folder.id,folder); db.folders.set(other.id,other);db.watches.set('w',watch);
db.settings.set('main',{id:'main',miscExpenses:1217,updatedAt:5,pendingSync:false});
(async()=>{
 await t.loadData();
 assert.equal(t.normalizeFolderAppearance({color:'red" onmouseover="evil',image:'javascript:alert(1)'}).color,null);
 assert.equal(t.normalizeFolderAppearance({image:'data:image/svg+xml;base64,AAAA'}).image,null);
 assert.match(t.folderAvatarHtml(folder),/<svg /);
 const draft={color:'#AaBbCc',image};
 assert(await t.persistFolderAppearance('f',draft,0));
 const saved=db.folders.get('f');
 assert.equal(saved.appearance.color,'#aabbcc');assert.equal(saved.appearance.image,image);assert(saved.folderAppearancePending);
 assert.equal(saved.order,12);assert.equal(saved.includeInTotals,false);assert.equal(saved.updatedAt,2);assert.equal(db.watches.get('w'),watch);
 assert.match(t.folderRowHtml(saved,[watch]),/--folder-custom-color:#aabbcc/);
 assert.match(t.folderAvatarHtml(saved),/data:image\/jpeg;base64,/);
 await t.pushPending(new Set(['f','g']));assert.equal(patches.length,1);assert.equal(patches[0][0],'folder');assert(!db.folders.get('f').folderAppearancePending);
 const palette={background:'#ececec',primary:'#ffff00',secondary:'#864bab',loss:'#ffdddd',updatedAt:10};
 await t.saveThemeLocal(palette);assert.equal(db.settings.get('main').miscExpenses,1217);
 assert.equal(tokens['--folio-bg'],palette.background);assert.equal(tokens['--folio-primary'],palette.primary);assert.equal(tokens['--folio-secondary'],palette.secondary);assert.equal(tokens['--folio-loss'],palette.loss);
 assert(t.contrast(tokens['--folio-primary'],tokens['--folio-on-primary'])>=4.5);
 assert(t.contrast(tokens['--folio-loss-ink'],tokens['--folio-surface'])>=4.5);
 assert(t.contrast(tokens['--folio-loss-on-primary'],tokens['--folio-primary'])>=4.5);
 assert.equal(t.folderAccent(saved),'#aabbcc');assert.equal(t.folderAccent(other),palette.secondary);
 await t.pushThemePending();assert.equal(patches.length,2);assert.equal(patches[1][0],'theme');assert(!db.settings.get('theme').pendingSync);
 assert.equal(db.settings.get('main').miscExpenses,1217);
 const backup=await t.buildBackupPayload();const restored=t.normalizeImportedBackup(JSON.parse(JSON.stringify(backup)));
 assert.equal(restored.settings.theme.secondary,palette.secondary);assert.equal(restored.folders.find(f=>f.id==='f').appearance.image,image);
 assert(restored.folders.find(f=>f.id==='f').folderAppearancePending);
 const remote={folders:[{id:'f',name:folder.name,sort_order:12,include_in_totals:false,appearance:saved.appearance}],items:[],photos:[],settings:{misc_expenses:1217,theme:palette}};
 await t.applyRemoteLibrary(remote);
 assert.equal(db.settings.get('theme').palette.primary,palette.primary);assert.equal(db.folders.get('f').appearance.image,image);
 assert.equal(t.themeTokens({background:'#121212',primary:'#aabbcc',secondary:'#ccddff',loss:'#aa0000'})['--folio-bg'],'#121212');
 const previous=db.folders.get('f');assert(await t.persistFolderAppearance('f',{color:null,image:null},previous.appearance.updatedAt));
 assert.equal(db.folders.get('f').appearance.image,null);assert.equal(db.folders.get('f').appearance.color,null);
 console.log('OK: icônes, images, couleur individuelle, PATCH isolé, palette 4 couleurs, contraste, sauvegarde et synchronisation sans modifier les frais.');
})().catch(err=>{console.error(err);process.exit(1)});
