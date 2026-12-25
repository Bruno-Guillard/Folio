const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const FolioExport=require('../folio-export.js');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+'\n globalThis.test={state,feeTotal,totalCost,sumExtraCosts,extraCostLines,extraCostRowHtml,readExtraCosts,extraCostsFields,costBreakdownHtml,watchProfit,totals,folderRowHtml,homeSummaryHtml,folderWatches,archiveRows,archiveSummary,buildBackupPayload,normalizeImportedBackup,hydrateImportedItem,commercialActions,exportWarnings};\n})();';
class FileReader{
 readAsDataURL(blob){blob.arrayBuffer().then(a=>{this.result='data:'+blob.type+';base64,'+Buffer.from(a).toString('base64');this.onload()}).catch(e=>{this.error=e;this.onerror()})}
}
const ctx={document:{getElementById:()=>({})},console,Blob,FileReader,Date,Map,Set,Math,URL,crypto,atob,setTimeout,clearTimeout,alert(){throw Error('invalid')}};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
const folder={id:'a',name:'À vendre'}, listed={id:'l',name:'En vente'}, sold={id:'s',name:'Vendus'}, excluded={id:'c',name:'Collection',includeInTotals:false},repair={id:'r',name:'Réparation'};
t.state.folders=[folder,listed,sold,excluded,repair];
const legacy={id:'old',folderId:'s',name:'Ancienne montre',buyPrice:45,fees:18,sellPrice:105};
const detailed={id:'new',folderId:'l',name:'10 Seiko </script><script>window.bad=1</script>',buyPrice:45,fees:18,extraCosts:[{label:'Bracelet',amount:3},{label:'Nouvelle masse',amount:15}],sellPrice:null,askingPrice:95,description:'=1+1',createdAt:1700000000000,photos:[new Blob(['original'],{type:'image/png'})],photoKinds:['purchase'],photoFocuses:[{x:.2,y:.6}],photoIds:['p1'],workshopEvents:[{id:'e1',phase:'reception',notes:'Spiral collé',measurements:{positions:{CH:{amplitude:170}}}}],study:{history:'Ancien modèle'}};
assert.equal(t.totalCost(legacy),63);assert.equal(t.watchProfit(legacy),42);
assert.equal(t.totalCost(detailed),63);assert.equal(t.watchProfit(detailed),null);
assert.equal(t.watchProfit({...detailed,sellPrice:105}),42);
assert.equal(t.extraCostLines(legacy)[0].label,'Frais non détaillés');
assert.equal(t.extraCostLines(legacy)[0].amount,18);
assert.equal(t.sumExtraCosts(t.extraCostLines({...detailed,fees:12})),12); // older client changed aggregate
assert.equal(t.extraCostLines({...detailed,fees:12})[2].amount,-6);
assert.equal(t.sumExtraCosts(t.extraCostLines({...detailed,fees:20})),20);
assert.equal(t.sumExtraCosts([{amount:.1},{amount:.2}]),.3);
assert.equal(t.totalCost({buyPrice:2.99,extraCosts:[{label:'Joint',amount:1.04}]}),4.03);
assert.match(t.extraCostRowHtml({label:'<b>test</b>',amount:3}),/&lt;b&gt;test&lt;\/b&gt;/);
assert.match(t.costBreakdownHtml(detailed),/Nouvelle masse/);
assert.match(t.costBreakdownHtml(detailed),/63 €/);
assert.match(t.extraCostsFields(legacy),/Frais non détaillés/);
assert.match(t.commercialActions(detailed,listed),/Vendu/);
assert.match(t.commercialActions({...detailed,folderId:'a'},folder),/Annonce publiée/);
const root={querySelectorAll:()=>detailed.extraCosts.map(l=>({querySelector:s=>s.includes('label')?{value:l.label}:{value:String(l.amount),min:'0'}}))};
assert.equal(t.sumExtraCosts(t.readExtraCosts(root,{validate:true})),18);
const collection={id:'excluded',folderId:'c',buyPrice:100,fees:50,sellPrice:200},service={id:'service',folderId:'r',buyPrice:20,fees:5,sellPrice:null};
assert.equal(t.watchProfit(service),-25);
t.state.watches=[legacy,detailed,collection,service];t.state.miscExpenses=10;
const totals=t.totals(t.state.watches.slice().filter(w=>w.id!=='excluded'));
assert.equal(totals.cost,151);assert.equal(totals.buy,110);assert.equal(totals.fees,41);assert.equal(totals.profit,17);
const rows=t.archiveRows(t.state.watches,t.state.folders);
const summary=t.archiveSummary(rows,10);
assert.equal(summary.cost,151);assert.equal(summary.treasury,-56);assert.equal(summary.profit,17);
assert.equal(rows.find(r=>r.id==='new').profit,null);assert.equal(rows.find(r=>r.id==='excluded').included,false);
assert.equal(rows.find(r=>r.id==='old').status,'Vendus');
assert.equal(rows.find(r=>r.id==='new').status,'En vente');
assert.equal(rows.find(r=>r.id==='excluded').status,'Collection');
assert.equal(rows.find(r=>r.id==='service').status,'Réparation');
assert.match(t.folderRowHtml(sold,[legacy]),/63 €/);
assert.match(t.homeSummaryHtml(totals),/-56 €/);
assert.equal(t.folderWatches('l',{mode:'costTotal',direction:'asc'})[0].id,'new');
(async()=>{
 const backup=await t.buildBackupPayload();
 assert.equal(backup.version,7);assert.equal(backup.items.length,4);assert.equal(backup.settings.miscExpenses,10);
 const saved=backup.items.find(w=>w.id==='new');assert.equal(saved.photos[0],'data:image/png;base64,b3JpZ2luYWw=');
 assert.equal(saved.extraCosts.length,2);assert.equal(saved.workshopEvents[0].notes,'Spiral collé');
 assert.equal(saved.study.history,'Ancien modèle');assert.equal(saved.photoFocuses[0].x,.2);
 const parsed=t.normalizeImportedBackup(JSON.parse(JSON.stringify(backup)));
 const restored=await t.hydrateImportedItem(parsed.items.find(w=>w.id==='new'));
 assert.equal(restored.photos.length,1);assert.equal(await restored.photos[0].text(),'original');
 assert.equal(restored.photoKinds[0],'purchase');assert.equal(restored.photoFocuses[0].x,.2);
 assert.equal(t.totalCost(restored),63);assert.equal(restored.extraCosts[1].label,'Nouvelle masse');
 const csv=FolioExport.csv(rows,{summary});assert.match(csv,/Coût total/);assert.doesNotMatch(csv,/Description|Titre annonce|Nouvelle masse|=1\+1|État non renseigné/);
 const csvDetailed=FolioExport.csv(rows,{detailed:true,summary});assert.match(csvDetailed,/Bracelet : 3 €/);assert.match(csvDetailed,/Nouvelle masse : 15 €/);assert.match(csvDetailed,/"'=1\+1"/);
 for(const [text,width] of [[csv,11],[csvDetailed,14]]){
  const [title,labels,values,spacer,header,...data]=text.trimEnd().split('\r\n');
  assert.match(title,/Total général.*Dossiers inclus/);
  assert.match(labels,/"Bénéfice réalisé \(€\)";"Trésorerie \(€\)";"Coût total \(€\)";"Recette \(€\)";"Frais divers \(€\)"/);
  assert.match(values,/^"17";"-56";"151";"105";"10";/);
  assert.equal(title.split(';').length,width);assert.equal(labels.split(';').length,width);assert.equal(values.split(';').length,width);assert.equal(spacer.split(';').length,width);
  assert.match(header,/Dossier.*État/);assert.equal(data.length,rows.length);
 }
 const empty=FolioExport.csv([],{summary:t.archiveSummary([],0)});assert.match(empty,/"0";"0";"0";"0";"0";/);
 const long='Texte de description\n'.repeat(1000),multilineName='10 Seiko\r\n Cadran bleu';
 const longRow={...rows.find(r=>r.id==='new'),name:multilineName,description:long,listingTitle:long,lines:[{label:long,amount:18}]};
 const compactLong=FolioExport.csv([longRow]);
 assert.equal(compactLong.split(/\r?\n/).length,3);assert.ok(compactLong.length<350);assert.match(compactLong,/10 Seiko Cadran bleu/);
 assert.match(compactLong,/"45";"18";"63";"";"";"95"/);assert.ok(FolioExport.csv([longRow],{detailed:true}).includes(long));
 assert.match(FolioExport.csv([{...longRow,name:'  =1+1',fees:0,buy:12.5,cost:12.5}]),/"'=1\+1";"12,5";"0";"12,5"/);
 const report={filename:'Folio-test',payload:backup,rows,summary,photoCount:1,csv,csvDetailed};
 const html=FolioExport.offlineHtml(report);
 assert.ok(!html.includes('</script><script>window.bad'));
 assert.ok(html.includes('connect-src \'none\''));
 const embedded=JSON.parse(html.match(/<script type="application\/json" id="folio-report">([\s\S]*?)<\/script>/)[1]);
 assert.equal(embedded.payload.items.find(w=>w.id==='new').name,detailed.name);
 assert.equal(embedded.payload.items.find(w=>w.id==='new').photos[0],saved.photos[0]);
 assert.equal(embedded.summary.treasury,-56);
 assert.equal(embedded.csv,csv);assert.equal(embedded.csvDetailed,csvDetailed);
 const viewer=html.match(/<script>\(([\s\S]*?)\)\(\);<\/script>/)[1];
 new Function('return ('+viewer+')');
 // Exercise offline viewer DOM and actions without a network, using a lightweight in-memory DOM.
 class Node{
  constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.events={};this.value='';this.textContent='';this.parentElement=null;this.className='';}
  append(...children){for(const c of children){c.parentElement=this;this.children.push(c);}}
  replaceChildren(...c){this.children=[];this.append(...c)}
  setAttribute(k,v){this[k]=v}
  addEventListener(event,fn){this.events[event]=fn}
  querySelectorAll(tag){return this.children.flatMap(n=>[...(n.tag===tag?[n]:[]),...n.querySelectorAll(tag)])}
  showModal(){this.open=true}close(){this.open=false}
  click(){this.events.click?.()}
  remove(){}
 }
 const nodes=new Map();
 const doc={getElementById(id){if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id)},createElement(tag){return new Node(tag)},body:new Node('body')};
 doc.getElementById('folio-report').textContent=JSON.stringify(report);
 const offline={document:doc,console,Intl,Date,Map,Blob,URL,setTimeout,clearTimeout};
 vm.createContext(offline);vm.runInContext('('+viewer+')()',offline);
 assert.equal(doc.getElementById('rows').children.length,4);
 doc.getElementById('search').value='nouvelle masse';doc.getElementById('search').events.input();
 assert.equal(doc.getElementById('rows').children.length,1);
 doc.getElementById('rows').children[0].children[0].children[0].click();
 assert.equal(doc.getElementById('detail').open,true);
 assert.equal(doc.getElementById('detail-content').querySelectorAll('img').length,1);
 console.log('OK: legacy and itemized costs, cents, totals/exclusions, status actions, full backup round-trip, image metadata, HTML viewer/search, CSV escaping.');
})().catch(err=>{console.error(err);process.exit(1)});
