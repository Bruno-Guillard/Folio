const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const code=fs.readFileSync(__dirname+'/../app.js','utf8');
const testCode=code.slice(0,code.indexOf("  els.backBtn.addEventListener('click'"))+'\n globalThis.test={state,bindFolderSorting};\n})();';
const timers=new Map();let seq=0;
const callbacks=new Map();let rows=[];
const css=()=>({add(){},remove(){}});
const root={
 isConnected:true,classList:css(),querySelectorAll:()=>rows.slice(),
 addEventListener:(kind,cb)=>callbacks.set(kind,cb),
 appendChild(card){this.insertBefore(card,null);},
 insertBefore(card,target){rows=rows.filter(c=>c!==card);rows.splice(target?rows.indexOf(target):rows.length,0,card);},
 setPointerCapture(){},releasePointerCapture(){},
};
for(let i=0;i<4;i++){const card={dataset:{folderRow:String(i)},classList:css(),getBoundingClientRect(){return {top:100+rows.indexOf(this)*60,height:55}},get nextElementSibling(){return rows[rows.indexOf(this)+1]||null}};const button={closest:s=>s==='.folder-card-open'?button:card};card.querySelector=()=>button;card.button=button;rows.push(card);}
const elements={main:{innerHTML:'',querySelectorAll:()=>[]},backBtn:{classList:{toggle(){}}},fab:{classList:{add(){},remove(){}},setAttribute(){}},subtitle:{}};
const ctx={document:{getElementById:id=>elements[id]||null,querySelector:s=>s==='[data-folder-grid]'?root:null,querySelectorAll:()=>[],createElement:()=>({remove(){}}),body:{appendChild(){}}},window:{innerHeight:800,scrollY:0,scrollBy(){}},navigator:{vibrate(){}},setTimeout:f=>{timers.set(++seq,f);return seq},clearTimeout:i=>timers.delete(i),requestAnimationFrame:()=>++seq,cancelAnimationFrame(){},console,Blob,Date,Map,Set,Math,URL,crypto};
vm.createContext(ctx);vm.runInContext(testCode,ctx);const t=ctx.test;
t.bindFolderSorting();
const dispatch=(kind,data={})=>callbacks.get(kind)?.({cancelable:true,preventDefault(){this.prevented=true;},...data});
const fireTimers=()=>{for(const [id,cb]of [...timers]){timers.delete(id);cb();}};
const ids=()=>rows.map(r=>r.dataset.folderRow).join(',');
const touch=(id,y)=>({identifier:id,clientX:25,clientY:y});
// Tap opens normally, no timer-triggered drag.
dispatch('touchstart',{target:rows[0].button,touches:[touch(1,125)],changedTouches:[touch(1,125)]});
dispatch('touchend',{changedTouches:[touch(1,125)]});fireTimers();
assert.equal(ids(),'0,1,2,3');assert(!t.state.folderDragActive);assert.equal(t.state.suppressFolderClickUntil,0);
// Scroll before the delay: cancels the long press without reordering.
dispatch('touchstart',{target:rows[0].button,touches:[touch(2,125)],changedTouches:[touch(2,125)]});
dispatch('touchmove',{touches:[touch(2,150)]});fireTimers();
assert.equal(ids(),'0,1,2,3');assert(!t.state.folderDragActive);
// After a held press, the row can travel past neighbours.
dispatch('touchstart',{target:rows[0].button,touches:[touch(3,125)],changedTouches:[touch(3,125)]});fireTimers();
assert(t.state.folderDragActive);
let prevented=false;
dispatch('touchmove',{touches:[touch(3,335)],preventDefault(){prevented=true;}});
assert(prevented);assert.equal(ids(),'1,2,3,0');
// OS interruption must restore original order and suppress the accidental click.
dispatch('touchcancel');assert.equal(ids(),'0,1,2,3');assert(!t.state.folderDragActive);assert(t.state.suppressFolderClickUntil>Date.now());
// Mouse dragging works without waiting for the touch long-press delay.
dispatch('pointerdown',{target:rows[2].button,pointerType:'mouse',button:0,pointerId:10,clientX:25,clientY:245});
dispatch('pointermove',{pointerType:'mouse',pointerId:10,clientX:25,clientY:110});
assert(t.state.folderDragActive);assert.equal(ids(),'2,0,1,3');
dispatch('pointercancel',{pointerId:10});assert.equal(ids(),'0,1,2,3');assert(!t.state.folderDragActive);
console.log('OK: appui court, défilement, appui prolongé tactile, glissement souris, annulation et suppression du clic parasite.');
