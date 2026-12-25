const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+'\n globalThis.test={state,folderRowHtml,homeSummaryHtml,totals,watchesIncludedInGeneralTotals,renderHome};\n})();';
const elements=new Map(),eventBindings=[];
const fakeNode=()=>({classList:{add(){},remove(){}},setAttribute(){},querySelectorAll:()=>[],addEventListener(){}});
const ctx={document:{getElementById:id=>{if(!elements.has(id))elements.set(id,fakeNode());return elements.get(id)},querySelectorAll:()=>[]},console,Blob,Date,Map,Set,Math,URL,crypto,setTimeout,clearTimeout};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
const f=[{id:'a',name:'À réparer'},{id:'r',name:'À vendre'},{id:'l',name:'En vente'},{id:'s',name:'Vendus'},{id:'c',name:'Collection',includeInTotals:false},{id:'x',name:'Réparation'}];
t.state.folders=f;
t.state.watches=[
  {id:'w1',folderId:'s',buyPrice:3663,sellPrice:7104,fees:321.5},
  {id:'w2',folderId:'c',buyPrice:100,sellPrice:null},
  {id:'w3',folderId:'x',buyPrice:25,sellPrice:135},
  {id:'w4',folderId:'r',buyPrice:190,fees:19,sellPrice:null},
  {id:'w5',folderId:'l',buyPrice:356,sellPrice:null}
];
t.state.miscExpenses=1217;
const row=t.folderRowHtml(f[3],[t.state.watches[0]]);
assert.match(row,/data-folder-id="s"/);
assert.match(row,/class="folder-name">Vendus/);
assert.match(row,/class="folder-count">1/);
assert.match(row,/3[\s\u202f]984,5 €/);assert.match(row,/7[\s\u202f]104 €/);
assert.match(row,/positive">3[\s\u202f]119,5 €/);
assert.match(row,/data-folder-total-toggle="s" aria-label="Inclure dans les totaux : Vendus" checked/);
const excluded=t.folderRowHtml(f[4],[t.state.watches[1]]);
assert.match(excluded,/excluded-from-totals/);
assert.doesNotMatch(excluded,/ checked/);
const repair=t.folderRowHtml(f[5],[t.state.watches[2]]);
assert.match(repair,/Coût/);assert.match(repair,/Recette/);assert.match(repair,/positive">110 €/);
const empty=t.folderRowHtml(f[0],[]);
assert.match(empty,/folder-count">0/);
const totals=t.totals(t.watchesIncludedInGeneralTotals());
assert.equal(totals.buy,4234);assert.equal(totals.fees,340.5);assert.equal(totals.cost,4574.5);assert.equal(totals.sell,7239);assert.equal(totals.profit,3229.5);
const summary=t.homeSummaryHtml(totals);assert.match(summary,/1[\s\u202f]447,5 €/);
assert.match(t.folderRowHtml({id:'<id>',name:'A & B'},[]),/data-folder-id="&lt;id&gt;"/);
assert.match(t.folderRowHtml({id:'special',name:'<test>'},[]),/&lt;test&gt;/);
t.renderHome();
const home=elements.get('main').innerHTML;
assert.equal((home.match(/data-folder-id=/g)||[]).length,6);
assert.equal((home.match(/data-folder-total-toggle=/g)||[]).length,6);
assert.match(home,/data-action="new-watch"/);
assert.match(home,/data-action="new-folder"/);
console.log('OK: lignes compactes, nombres, totaux inchangés, bénéfices, exclusions et dossier Réparation.');
