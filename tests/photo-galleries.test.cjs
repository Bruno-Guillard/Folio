const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+'\n globalThis.test={state,photoKind,orderedWatchPhotos,photoGalleryGroups,detailPhotoGalleries,draftPhotoGalleryFields,photoIndexAfterMove,moveDraftPhoto,renderPhotoPreview};\n})();';
const sections=['purchase','sale'].map(kind=>{
  const nodes=Object.fromEntries(['[data-photo-count]','[data-photo-empty]','[data-photo-grid]'].map(x=>[x,{}]));
  return {dataset:{photoGallery:kind},nodes,querySelector:s=>nodes[s]};
});
const root={querySelectorAll:s=>s==='[data-photo-gallery]'?sections:[]};
const sheetContent={querySelector:s=>s==='#photoPreview'?root:s==='#watchFolder'?{value:'repair'}:null};
const ctx={document:{getElementById:id=>id==='sheetContent'?sheetContent:{}},console,Blob,Date,Map,Set,Math,URL,crypto,setTimeout,clearTimeout};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
const repair={id:'repair',name:'À réparer'},ready={id:'ready',name:'À vendre'};
t.state.folders=[repair,ready];
const photos=['legacy','purchase','sale','missing','purchase2'].map(v=>new Blob([v]));
const w={folderId:'repair',photos,photoKinds:['unknown','purchase','sale',undefined,'purchase'],photoIds:['p0','p1','p2','p3','p4'],photoFocuses:[{x:.1,y:.2},{x:.3,y:.4},{x:.5,y:.6},{x:.7,y:.8},{x:.9,y:.1}]};
for(const kind of [undefined,null,'unknown','', 'sale'])assert.equal(t.photoKind(kind),'sale');
assert.equal(t.photoKind('purchase'),'purchase');
const repairPhotos=t.orderedWatchPhotos(w,repair);
const readyPhotos=t.orderedWatchPhotos(w,ready);
assert.equal(repairPhotos[0].index,1);
assert.equal(readyPhotos[0].index,0); // Formerly unclassified is a sale photo.
const groups=t.photoGalleryGroups(readyPhotos);
assert.equal(groups.length,2);
assert.equal(groups[0].photos.map(p=>p.index).join(','),'1,4');
assert.equal(groups[1].photos.map(p=>p.index).join(','),'0,2,3');
assert.equal(groups[0].photos[0].photoId,'p1');
assert.equal(groups[1].photos[0].focus.x,.1);
const html=t.detailPhotoGalleries(readyPhotos,readyPhotos.map(p=>'blob:test'+p.index),0);
assert.match(html,/Photos d’achat/);assert.match(html,/Photos de vente/);
assert.match(html,/data-photo-index="0" aria-label="Photo 1 · Vente" aria-pressed="true"/);
assert.equal((html.match(/data-photo-index=/g)||[]).length,5);
const empty=t.detailPhotoGalleries([],[],0);
assert.match(empty,/Aucune photo d’achat/);assert.match(empty,/Aucune photo de vente/);
const fields=t.draftPhotoGalleryFields();
assert.match(fields,/data-photo-gallery="purchase"/);assert.match(fields,/data-photo-gallery="sale"/);
assert.match(fields,/id="purchasePhotos"/);assert.match(fields,/id="salePhotos"/);
assert.doesNotMatch(fields,/unknown|non classées/);
// The preview must group imported and preexisting photos and retain their actual array indexes.
t.state.draftPhotos=[...photos];t.state.draftPhotoKinds=w.photoKinds.map(t.photoKind);
t.state.draftPhotoFocuses=[...w.photoFocuses];t.state.draftPhotoIds=[...w.photoIds];
t.renderPhotoPreview();
assert.equal(sections[0].nodes['[data-photo-count]'].textContent,'2');
assert.equal(sections[1].nodes['[data-photo-count]'].textContent,'3');
assert.match(sections[0].nodes['[data-photo-grid]'].innerHTML,/data-photo-item="1"/);
assert.doesNotMatch(sections[0].nodes['[data-photo-grid]'].innerHTML,/data-photo-item="0"/);
assert.match(sections[1].nodes['[data-photo-grid]'].innerHTML,/data-photo-item="0"/);
assert.doesNotMatch(sections[1].nodes['[data-photo-grid]'].innerHTML,/data-photo-item="1"/);
t.state.draftPhotoKinds[0]='purchase';t.renderPhotoPreview();
assert.equal(sections[0].nodes['[data-photo-count]'].textContent,'3');
assert.equal(sections[1].nodes['[data-photo-count]'].textContent,'2');
// Reordering interleaved categories must preserve photo, ID, category and focal point together.
const previousIds=t.state.draftPhotoIds.slice();
const previousFocus=t.state.draftPhotoFocuses.slice();
t.moveDraftPhoto(1,4);
for(let i=0;i<previousIds.length;i++){
  const j=t.photoIndexAfterMove(i,1,4);
  assert.equal(t.state.draftPhotoIds[j],previousIds[i]);
  assert.equal(t.state.draftPhotoFocuses[j].x,previousFocus[i].x);
  assert.equal(t.state.draftPhotos[j],photos[i]);
}
assert.equal(t.photoIndexAfterMove(4,4,0),0);
assert.equal(t.photoIndexAfterMove(2,4,0),3);
console.log('OK: deux galeries distinctes, anciennes photos vers vente, couverture selon le dossier, catégories, index et points de centrage conservés.');
