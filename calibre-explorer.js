(()=>{
"use strict";
const rows=window.FOLIO_SEIKO_CALIBRES||[];
const general="https://www.watch-wiki.net/doku.php?id=seiko_calibres";
const index="https://www.theseikoguy.com/watch-movements/";
const style=document.createElement("style");
style.textContent=".calibre-explorer{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:18px;margin:16px 0;color:var(--text)}.calibre-explorer h2{font-size:17px;margin:0 0 6px}.calibre-explorer p{font-size:13px;line-height:1.5;margin:8px 0}.calibre-explorer .ce-muted{color:var(--muted);font-size:12px}.calibre-explorer input{width:100%;padding:12px;border:1px solid var(--line);border-radius:12px;background:var(--bg);color:var(--text);margin:12px 0}.ce-results{display:flex;flex-wrap:wrap;gap:6px;max-height:160px;overflow:auto}.calibre-explorer button{border:1px solid var(--line);background:var(--surface-2);color:var(--text);border-radius:10px;padding:8px 10px;cursor:pointer;font-size:12px}.ce-detail{border-top:1px solid var(--line);margin-top:12px;padding-top:12px}.ce-detail h3{margin:0;font-size:24px}.ce-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:12px 0}.ce-grid div{background:var(--bg);border-radius:12px;padding:10px;font-size:13px;overflow-wrap:anywhere}.ce-grid small{display:block;color:var(--muted);margin-bottom:4px}.ce-detail a{color:var(--text);text-decoration:underline}.ce-detail h4{margin:14px 0 5px;font-size:13px}.ce-links{display:flex;flex-wrap:wrap;gap:6px;align-items:center}";
document.head.append(style);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const norm=s=>String(s).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
function mount(){
const anchor=document.querySelector("#main .brands-entry-wrap");
if(!anchor||anchor.parentNode.querySelector(".calibre-explorer"))return;
const el=document.createElement("section");el.className="calibre-explorer";
el.innerHTML='<h2>Explorateur de calibres</h2><div class="ce-muted">Seiko · '+rows.length+' calibres · base évolutive</div><input type="search" aria-label="Rechercher un calibre Seiko" placeholder="5139, 5606, Lord Matic…"><div class="ce-results"></div><div class="ce-detail" hidden></div>';
anchor.before(el);
const input=el.querySelector("input"),results=el.querySelector(".ce-results"),detail=el.querySelector(".ce-detail");
const link=(id,label)=>id&&rows.some(r=>r[0]===id)?'<button type="button" data-calibre="'+esc(id)+'">'+esc(label?label+" · "+id:id)+'</button>':'<span class="ce-muted">'+esc(label||"")+' : non documenté</span>';
const cell=(k,v)=>'<div><small>'+esc(k)+'</small>'+esc(v||"À documenter")+'</div>';
function show(id){const r=rows.find(x=>x[0]===id);if(!r)return;
const [code,models,period,jewels,bph,tier,interest,lower,upper,prev,next,price,source]=r;
detail.hidden=false;
detail.innerHTML='<h3>'+esc(code+(source==="51"?"A":""))+'</h3><p>'+esc(models)+'</p><div class="ce-grid">'+cell("Période indicative",period)+cell("Gamme historique · estimation",tier)+cell("Intérêt collectionneur · appréciation",interest)+cell("Rubis",jewels)+cell("Alternances / heure",bph)+cell("Type",code.match(/^(7A|48|58|99)/)?"Quartz":code.match(/^(44|45|57)/)?"Manuel":"Automatique")+'</div><h4>Cote des montres complètes</h4><p>'+esc(price||"Non documentée : dépend du boîtier, de l’état et de la référence. Aucun prix d’achat conseillé sans comparables.")+'</p><h4>Comparaison de gamme (indicative, pas une filiation)</h4><div class="ce-links">'+link(lower,"Inférieure")+link(upper,"Supérieure")+'</div><h4>Succession commerciale (pas nécessairement technique)</h4><div class="ce-links">'+link(prev,"Précédent")+link(next,"Suivant")+'</div><h4>Documentation</h4><p><a target="_blank" rel="noopener" href="'+(source==="51"?"https://www.watch-wiki.net/doku.php?id=seiko_5100":general)+'">Historique des familles</a> · <a target="_blank" rel="noopener" href="'+index+'">Index technique</a>'+(code==="5139"?' · <a target="_blank" rel="noopener" href="https://tempuseuropa.com/en/price/seiko/5139-7000">Ventes 5139-7000</a> · <a target="_blank" rel="noopener" href="https://tempuseuropa.com/en/price/seiko/5139-7020">5139-7020</a> · <a target="_blank" rel="noopener" href="https://tempuseuropa.com/en/price/seiko/5139-6000">5139-6000</a>':"")+'</p><p class="ce-muted">Fiche de travail : données et classements à affiner par référence. '+(code==="5139"?"Période retenue selon Watch Wiki ; d’autres bases donnent une fenêtre plus large. Le 5146 apparaît en 1969 dans la même famille, sans succession directe démontrée.":"")+'</p>';
}
function search(){const q=norm(input.value);detail.hidden=true;if(!q){results.innerHTML='<span class="ce-muted">Saisissez un calibre ou une collection.</span>';return;}
const basic=q.replace(/([0-9])([abc])$/,"$1").split("-")[0];const matches=rows.filter(r=>norm(r[0]).includes(basic)||norm(r[1]).includes(q));results.innerHTML=matches.length?matches.map(r=>link(r[0],r[1])).join(""):'<span class="ce-muted">Aucun calibre trouvé dans la base actuelle.</span>';const exact=matches.find(r=>norm(r[0])===basic);if(exact)show(exact[0]);else if(matches.length===1)show(matches[0][0]);}
input.addEventListener("input",search);el.addEventListener("click",e=>{const b=e.target.closest("[data-calibre]");if(!b)return;input.value=b.dataset.calibre;search();});search();
}
new MutationObserver(mount).observe(document.getElementById("main"),{childList:true});mount();
})();