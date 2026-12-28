const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+`\n render=()=>globalThis.renderFixture(state.view);closeSheet=()=>{};globalThis.test={state,setView,navigateBack,initBrowserNavigation};\n})();`;
let visibleCards=[],renderedView=null,scrollCalls=[],listener=null,entries=[null],index=0,queued=[],externalBack=0;
const h={get state(){return entries[index];},scrollRestoration:'auto',replaceState(entry){entries[index]=entry;},pushState(entry){entries=entries.slice(0,index+1);entries.push(entry);index++;},go(delta){queued.push(delta);},back(){this.go(-1);},forward(){this.go(1);}};
function flush(){while(queued.length){const target=index+queued.shift();if(target<0){externalBack++;continue;}if(target>=entries.length)continue;index=target;listener({state:h.state});}}
const win={history:h,scrollY:0,innerHeight:800,scrollTo(opts){scrollCalls.push(opts);this.scrollY=opts.top;},addEventListener(type,fn){assert.equal(type,'popstate');listener=fn;}};
const fixture={a:[{id:'one',y:450,h:240},{id:'watch',y:2300,h:240}],b:[{id:'watch',y:1400,h:240}]};
const main={querySelectorAll:()=>visibleCards.map(c=>({dataset:{watchId:c.id},getBoundingClientRect:()=>({top:c.y-win.scrollY,height:c.h})}))};
const ctx={document:{getElementById:id=>id==='main'?main:{},querySelector:selector=>selector==='.topbar'?{getBoundingClientRect:()=>({height:80})}:null},window:win,console,Blob,Date,Map,Set,Math,URL,crypto,setTimeout,clearTimeout,renderFixture:view=>{renderedView={...view};visibleCards=view.type==='folder'?(fixture[view.id]||[]):[];}};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const {state,setView,navigateBack,initBrowserNavigation}=ctx.test;
state.watches=[{id:'watch',folderId:'a'}];initBrowserNavigation();assert.equal(h.state.depth,0);assert.equal(h.scrollRestoration,'manual');
setView('folder','a');assert.equal(h.state.depth,1);win.scrollY=2010;
setView('watch','watch');assert.equal(h.state.depth,2);assert.equal(entries.length,3);assert.equal(win.scrollY,0);
setView('watch','watch');assert.equal(entries.length,3); // editing does not add history
h.back();flush();assert.equal(renderedView.type,'folder');assert.equal(renderedView.id,'a');assert.equal(win.scrollY,2010);assert.equal(h.state.depth,1);
h.back();flush();assert.equal(renderedView.type,'home');assert.equal(h.state.depth,0);
h.back();flush();assert.equal(externalBack,1); // real Android Back may leave at home
// Forward still follows the saved route, and app arrow consumes the same stack.
h.forward();flush();assert.equal(renderedView.id,'a');h.forward();flush();assert.equal(renderedView.type,'watch');
navigateBack();assert.equal(renderedView.type,'folder');const oldScrollCount=scrollCalls.length;flush();assert.equal(scrollCalls.length,oldScrollCount);assert.equal(h.state.depth,1);
navigateBack();flush();assert.equal(h.state.depth,0);assert.equal(renderedView.type,'home');
// A newly created watch opened directly from home adds a parent folder entry.
setView('watch','watch');assert.equal(h.state.depth,2);assert.equal(entries.length,3);
state.watches[0].folderId='b';h.back();flush();assert.equal(renderedView.id,'b');assert.equal(h.state.view.id,'b');assert.equal(win.scrollY,1080);
// A moved watch, programmatic navigation lower in the hierarchy, or an import.
setView('watch','watch');setView('folder','b');flush();assert.equal(h.state.depth,1);
setView('watch','watch');setView('home');flush();assert.equal(h.state.depth,0);
// Repeated open/back cycles do not add duplicate entries.
for(let i=0;i<5;i++){setView('folder','b');setView('watch','watch');h.back();flush();navigateBack();flush();assert.equal(index,0);assert.equal(entries.length,3);}
// Documentation hierarchy is handled too.
setView('brands');setView('brand','seiko');h.back();flush();assert.equal(renderedView.type,'brands');h.back();flush();assert.equal(renderedView.type,'home');
// App arrow then immediate forward navigation before its async popstate.
setView('folder','b');setView('watch','watch');navigateBack();setView('watch','watch');flush();assert.equal(h.state.depth,2);assert.equal(renderedView.type,'watch');assert.equal(entries.length,3);
// Simulate reload: existing valid stack returns to root, as before.
state.view={type:'home',id:null};initBrowserNavigation();flush();assert.equal(index,0);assert.equal(h.state.depth,0);
console.log('OK : Retour système, flèche Folio, position, nouveau dossier, retour depuis accueil, historique sans doublons, rechargement.');
