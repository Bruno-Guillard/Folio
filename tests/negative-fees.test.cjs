const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+`
globalThis.test={state,extraCostRowHtml,extraCostsFields,toggleExtraCostSign,readExtraCosts,bindExtraCostEditor,updateExtraCostTotals,extraCostLines,feeTotal,totalCost,watchProfit,totals,homeSummaryHtml,archiveRows,archiveSummary,buildBackupPayload,normalizeImportedBackup,hydrateImportedItem};
})();`;
const ctx={document:{getElementById:()=>({})},console,Blob,Date,Map,Set,Math,URL,crypto,setTimeout,clearTimeout,alert:x=>{throw Error(x)}};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
const euro=v=>String(v.toLocaleString('fr-FR'))+' €';
function row(label,value){
  let amount={value:String(value),focus(){}};
  return {amount,querySelector:s=>s.includes('label')?{value:label,focus(){}}:amount};
}
assert.doesNotMatch(t.extraCostRowHtml(),/min="0"/);
assert.match(t.extraCostRowHtml(),/data-toggle-cost-sign/);
assert.match(t.extraCostRowHtml({label:'Pièce',amount:-15}),/value="-15"/);
const rows=[row('Bracelet',5),row('Pièce récupérée',15)];
const out={total:{},full:{}};
const list={events:{},addEventListener(e,fn){this.events[e]=fn;}};
const root={
  querySelectorAll:()=>rows,
  querySelector(s){
    if(s==='[data-extra-cost-list]')return list;
    if(s==='[data-add-cost]')return {addEventListener(){}};
    return s==='[data-extra-cost-total]'?out.total:out.full;
  }
};
let updates=0;
t.bindExtraCostEditor(root,()=>{updates++;t.updateExtraCostTotals(root,60);});
const signBtn={closest:()=>rows[1]};
list.events.click({target:{closest:s=>s==='[data-toggle-cost-sign]'?signBtn:null}});
assert.equal(rows[1].amount.value,'-15');
assert.equal(updates,1);
assert.equal(out.total.textContent,'-10 €');
assert.equal(out.full.textContent,'50 €');
const lines=t.readExtraCosts(root,{validate:true});
assert.equal(lines[1].amount,-15);
const folder={id:'sold',name:'Vendus',includeInTotals:true};t.state.folders=[folder];
const watch={id:'item',name:'Test',folderId:'sold',buyPrice:60,sellPrice:90,fees:-10,extraCosts:lines,photos:[]};
t.state.watches=[watch];t.state.miscExpenses=3;
assert.equal(t.feeTotal(watch),-10);assert.equal(t.totalCost(watch),50);assert.equal(t.watchProfit(watch),40);
assert.equal(t.totals([watch]).profit,40);
assert.equal(t.archiveSummary(t.archiveRows([watch],[folder]),3).treasury,37);
assert.match(t.homeSummaryHtml(t.totals([watch])),/37 €/);
t.toggleExtraCostSign(rows[1].amount);assert.equal(rows[1].amount.value,'15');
t.toggleExtraCostSign({value:'',focus(){}});
assert.equal(t.totalCost({...watch,fees:-70,extraCosts:[{label:'Remboursement',amount:-70}]}),-10);
(async()=>{
 const backup=await t.buildBackupPayload();
 assert.equal(backup.items[0].fees,-10);
 assert.equal(backup.items[0].extraCosts[1].amount,-15);
 const parsed=t.normalizeImportedBackup(JSON.parse(JSON.stringify(backup)));
 const restored=await t.hydrateImportedItem(parsed.items[0]);
 assert.equal(restored.fees,-10);assert.equal(restored.extraCosts[1].amount,-15);
 console.log('OK : frais négatifs à la saisie et au bouton ±, coûts, bénéfice, trésorerie et sauvegarde.');
})().catch(err=>{console.error(err);process.exitCode=1;});
