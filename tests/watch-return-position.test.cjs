const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const cut=code.indexOf("  els.backBtn.addEventListener('click'");
const testCode=code.slice(0,cut)+`\n render=()=>globalThis.renderFixture(state.view);closeSheet=()=>{};globalThis.test={state,setView,returnFromWatch,restoreWatchPosition};\n})();`;
let visibleCards=[],renderedView=null,scrollCalls=[];
const win={scrollY:0,innerHeight:800,scrollTo(opts){scrollCalls.push(opts);this.scrollY=opts.top;}};
const fixture={a:[{id:'one',y:450,h:240},{id:'watch',y:2300,h:240},{id:'last',y:4200,h:240}],b:[{id:'watch',y:1400,h:240}]};
const main={querySelectorAll:()=>visibleCards.map(c=>({dataset:{watchId:c.id},getBoundingClientRect:()=>({top:c.y-win.scrollY,height:c.h})}))};
const ctx={document:{getElementById:id=>id==='main'?main:{},querySelector:selector=>selector==='.topbar'?{getBoundingClientRect:()=>({height:80})}:null},window:win,console,Blob,Date,Map,Set,Math,URL,crypto,setTimeout,clearTimeout,renderFixture:view=>{renderedView={...view};visibleCards=view.type==='folder'?(fixture[view.id]||[]):[];}};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const {state,setView,returnFromWatch,restoreWatchPosition}=ctx.test;
state.watches=[{id:'watch',folderId:'a'}];
setView('folder','a');win.scrollY=2010; // the selected watch starts 290 px below viewport top
setView('watch','watch');assert.equal(win.scrollY,0);assert.equal(state.watchReturnAnchor.top,290);
setView('watch','watch'); // editing / reopening the same detail must not erase the anchor
assert.equal(state.watchReturnAnchor.top,290);
win.scrollY=100;const callCount=scrollCalls.length;returnFromWatch();
assert.equal(renderedView.type,'folder');assert.equal(renderedView.id,'a');assert.equal(win.scrollY,2010);assert.equal(scrollCalls.length,callCount+1); // no extra scroll to top
assert.equal(state.watchReturnAnchor,null);
// Reordered while detail is open: find the exact ID again, not a stale pixel offset.
win.scrollY=2010;setView('watch','watch');fixture.a[1].y=3000;returnFromWatch();
assert.equal(win.scrollY,2710);
// Workflow button moved this watch to a new folder. Go there and show the actual card.
setView('watch','watch');state.watches[0].folderId='b';returnFromWatch();
assert.equal(renderedView.id,'b');assert.equal(win.scrollY,1080); // card top 320 = centered below 80px header
// Small visible portion before opening: fully reveal the card below the sticky header.
setView('folder','b');win.scrollY=1390;setView('watch','watch');returnFromWatch();assert.equal(win.scrollY,1312);
// Card taller than the viewport: keep its header visible instead of centering offscreen.
fixture.b[0].h=1000;assert.equal(restoreWatchPosition('watch'),true);assert.equal(win.scrollY,1312);
// No matching card or deleted watch: normal fallback.
setView('watch','watch');fixture.b=[];returnFromWatch();assert.equal(win.scrollY,0);
setView('watch','watch');state.watches=[];returnFromWatch();assert.equal(renderedView.type,'home');assert.equal(win.scrollY,0);
assert(code.includes("if (state.view.type === 'watch') {\n      returnFromWatch();"));
console.log('OK : position exacte, tri modifié, déplacement de dossier, barre fixe, fiche modifiée et cas de repli.');
