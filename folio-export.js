/* Local-only, self-contained archive and spreadsheet exports. No external dependencies. */
const FolioExport = (() => {
  'use strict';
  function csv(rows,{detailed=false,summary=null}={}) {
    const quote = value => '"' + String(value ?? '').replace(/"/g,'""') + '"';
    // Escape spreadsheet formulas only in string columns. Monetary columns are numbers.
    const safeText = value => /^[\s]*[=+\-@\t\r]/.test(String(value??'')) ? "'" + String(value??'') : String(value??'');
    const number = value => value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? '' : String(Number(value)).replace('.',',');
    // CSV cannot control cell sizes. Keep the accounting export to one short,
    // single-line record per watch. All long text remains in the detailed export.
    const singleLine=value=>safeText(String(value??'').replace(/\s+/gu,' ').trim());
    const compactHeaders=['Dossier','Montre','Achat (€)','Frais (€)','Coût total (€)','Vente (€)','Bénéfice (€)','Demandé (€)','Création','Totaux','État'];
    const detailedHeaders=['Dossier','Nom / modèle','Date de création','Inclus dans les totaux','Prix achat / coût de base (€)','Frais supplémentaires (€)','Détail des frais','Coût total (€)','Prix demandé (€)','Recette réelle (€)','Bénéfice (€)','État','Description','Titre annonce'];
    const headers=detailed?detailedHeaders:compactHeaders;
    const lines=rows.map(r=>detailed?[
      safeText(r.folder),safeText(r.name),safeText(r.date),r.included?'Oui':'Non',
      number(r.buy),number(r.fees),safeText(r.lines.map(l=>l.label+' : '+number(l.amount)+' €').join(' | ')),
      number(r.cost),number(r.asking),number(r.sell),number(r.profit),safeText(r.status),safeText(r.description),safeText(r.listingTitle)
    ]:[
      singleLine(r.folder),singleLine(r.name),number(r.buy),number(r.fees),number(r.cost),number(r.sell),number(r.profit),number(r.asking),singleLine(r.date),r.included?'Oui':'Non',singleLine(r.status)
    ]);
    // Same five financial figures as Folio's home screen. A short preamble
    // stays separate from the item rows and uses the same rectangular CSV width.
    const preamble=summary?[
      ['Total général','Dossiers inclus'],
      ['Bénéfice réalisé (€)','Trésorerie (€)','Coût total (€)','Recette (€)','Frais divers (€)'],
      [number(summary.profit),number(summary.treasury),number(summary.cost),number(summary.sell),number(summary.misc)],
      []
    ]:[];
    const padded=row=>Array.from({length:headers.length},(_,i)=>row[i]??'');
    return '\uFEFF'+[...preamble,headers,...lines].map(row=>padded(row).map(quote).join(';')).join('\r\n')+'\r\n';
  }
  function offlineViewer() {
    'use strict';
    const report=JSON.parse(document.getElementById('folio-report').textContent);
    const rows=report.rows, payload=report.payload;
    const element=(tag,text,className)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=String(text);if(className)n.className=className;return n};
    const byId=id=>document.getElementById(id);
    const money=n=>n===null||n===undefined||!Number.isFinite(Number(n))?'—':new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR'}).format(Number(n));
    const formatDate=n=>{try{return new Date(n).toLocaleString('fr-FR')}catch(_){return ''}};
    const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    const collator=new Intl.Collator('fr',{numeric:true,sensitivity:'base'});
    function download(content,mime,name) {
      const url=URL.createObjectURL(new Blob([content],{type:mime}));const a=element('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
    }
    byId('archive-date').textContent=formatDate(payload.exportedAt);
    byId('archive-info').textContent=rows.length+' fiches · '+payload.folders.length+' dossiers · '+report.photoCount+' photos';
    if(payload.warnings?.length)byId('warning').textContent=payload.warnings.join(' ');
    const metrics=[['Bénéfice',report.summary.profit],['Trésorerie',report.summary.treasury],['Coût total',report.summary.cost],['Recettes',report.summary.sell],['Frais divers',report.summary.misc]];
    for(const [label,value] of metrics){const m=element('div',null,'metric');m.append(element('span',label),element('strong',money(value)));byId('metrics').append(m);}
    const folderSelect=byId('folder');
    for(const f of payload.folders){const o=element('option',f.name);o.value=f.id;folderSelect.append(o);}
    if(rows.some(r=>!payload.folders.some(f=>f.id===r.folderId))){const o=element('option','Sans dossier');o.value='__none__';folderSelect.append(o)}
    const cols=[['name','Montre / objet'],['folder','Dossier'],['date','Création'],['buy','Achat / base'],['fees','Frais'],['cost','Coût total'],['asking','Demandé'],['sell','Recette'],['profit','Bénéfice'],['included','Totaux']];
    let sort='name',direction=1;
    const head=byId('head');
    for(const [key,label] of cols){
      const th=element('th'), b=element('button',label);b.type='button';b.dataset.sort=key;th.append(b);head.append(th);
      b.addEventListener('click',()=>{direction=sort===key?-direction:1;sort=key;render()});
    }
    const items=new Map(payload.items.map(w=>[w.id,w]));
    function visibleRows() {
      const q=normalize(byId('search').value), folder=folderSelect.value;
      return rows.filter(r=>(!folder||r.folderId===folder||(folder==='__none__'&&!payload.folders.some(f=>f.id===r.folderId))) && (!q||normalize([r.name,r.folder,r.description,r.status,r.listingTitle,...r.lines.map(l=>l.label)].join(' ')).includes(q))).sort((a,b)=>{
        const x=sort==='date'?a.createdAt:a[sort],y=sort==='date'?b.createdAt:b[sort];
        if(x==null||y==null)return x==null?(y==null?0:1):-1;
        return direction*(typeof x==='number'&&typeof y==='number'?x-y:collator.compare(String(x),String(y)));
      });
    }
    function render() {
      for(const b of head.querySelectorAll('button')){const label=cols.find(c=>c[0]===b.dataset.sort)[1];b.textContent=label+(b.dataset.sort===sort?(direction===1?' ↑':' ↓'):'');b.parentElement.setAttribute('aria-sort',b.dataset.sort===sort?(direction===1?'ascending':'descending'):'none');}
      const selected=visibleRows(), body=byId('rows');body.replaceChildren();
      for(const r of selected){
        const tr=element('tr');if(!r.included)tr.className='excluded';
        for(const [key] of cols){
          const td=element('td');
          if(key==='name'){const b=element('button',r.name||'Sans nom','item-link');b.type='button';b.addEventListener('click',()=>showItem(r));td.append(b);}
          else if(['buy','fees','cost','asking','sell','profit'].includes(key)){td.textContent=money(r[key]);td.className='money'+(key==='cost'?' cost':key==='profit'&&r.profit>0?' positive':key==='profit'&&r.profit<0?' negative':'');}
          else if(key==='included'){td.textContent=r.included?'Oui':'Non';}
          else td.textContent=r[key]||'—';
          tr.append(td);
        }
        body.append(tr);
      }
      byId('result-count').textContent=selected.length+' fiche'+(selected.length>1?'s':'')+' affichée'+(selected.length>1?'s':'');
      const included=selected.filter(r=>r.included);
      const sum=key=>included.reduce((a,r)=>a+Math.round((Number(r[key])||0)*100),0)/100;
      byId('filtered-total').textContent='Sélection, dossiers inclus : coût '+money(sum('cost'))+' · recettes '+money(sum('sell'))+' · bénéfice '+money(sum('profit'));
    }
    function addText(parent,title,value) {
      if(value===undefined||value===null||value==='')return;
      parent.append(element('h3',title),element('p',typeof value==='object'?JSON.stringify(value,null,2):value,'preserve'));
    }
    function showItem(r) {
      const w=items.get(r.id);if(!w)return;
      const panel=byId('detail-content');panel.replaceChildren();
      panel.append(element('h2',r.name||'Sans nom'),element('p',r.folder+' · '+(r.included?'Inclus dans les totaux':'Hors totaux')+' · '+r.date,'muted'));
      const prices=element('dl',null,'price-list');
      for(const [label,value] of [['Prix d’achat / base',r.buy],...r.lines.map(l=>[l.label,l.amount]),['Total frais',r.fees],['Coût total',r.cost],['Prix demandé',r.asking],['Recette',r.sell],['Bénéfice',r.profit]]){prices.append(element('dt',label),element('dd',money(value)));}
      panel.append(prices);
      addText(panel,'Titre de l’annonce',r.listingTitle);addText(panel,'Description',r.description);addText(panel,'État',r.status);
      const photoGroups=[['purchase','Photos d’achat'],['sale','Photos de vente'],['unknown','Autres photos']];
      for(const [kind,label] of photoGroups){
        const photos=(w.photos||[]).map((src,i)=>({src,i,kind:['purchase','sale'].includes(w.photoKinds?.[i])?w.photoKinds[i]:'unknown'})).filter(p=>p.kind===kind);
        if(!photos.length)continue;
        panel.append(element('h3',label));const gallery=element('div',null,'gallery');
        for(const p of photos){
          if(typeof p.src!=='string'||!/^data:[-+.\w/]*;base64,[A-Za-z0-9+/=]+$/i.test(p.src))continue;
          let src=p.src,mime=src.match(/^data:([^;]*);base64,/i)?.[1]||'';
          if(!mime.startsWith('image/')){
            const bits=src.split(',')[1];
            const format=bits.startsWith('/9j/')?'jpeg':bits.startsWith('iVBOR')?'png':bits.startsWith('R0lGOD')?'gif':bits.startsWith('UklGR')?'webp':'';
            if(format){mime='image/'+format;src='data:'+mime+';base64,'+bits;}
          }
          const link=element('a');link.href=src;link.download='Folio-photo-'+(p.i+1)+'.'+(mime.match(/^image\/([\w]+)/i)?.[1]||'bin');
          if(mime.startsWith('image/')){
            const img=element('img');img.src=src;img.alt=label+' '+(p.i+1);img.loading='lazy';link.append(img);
          }else link.textContent='Télécharger la photo '+(p.i+1)+' (format original)';
          gallery.append(link);
        }
        panel.append(gallery);
      }
      if(w.photoSyncIncomplete)panel.append(element('p','Attention : certaines photos n’ont pas pu être téléchargées lors de la synchronisation.','warning'));
      if(w.workshopEvents?.length){
        panel.append(element('h3','Historique de l’atelier'));
        const phase={reception:'Réception',intervention:'Intervention',final:'État pour vente',status:'État / classement'};
        for(const event of [...w.workshopEvents].sort((a,b)=>String(a.occurredAt||'').localeCompare(String(b.occurredAt||'')))){
          const box=element('article',null,'history');box.append(element('strong',phase[event.phase]||event.phase||'Suivi'),element('p',event.occurredAt?formatDate(event.occurredAt):'','muted'));
          if(event.status)box.append(element('p',event.status,'muted'));
          if(event.notes)box.append(element('p',event.notes,'preserve'));
          if(event.measurements&&Object.keys(event.measurements).length)box.append(element('pre',JSON.stringify(event.measurements,null,2)));
          panel.append(box);
        }
      }
      if(w.study&&Object.keys(w.study).length){
        panel.append(element('h3','Étude de la montre'));
        for(const [key,value] of Object.entries(w.study))addText(panel,({history:'Historique',movement:'Mouvement',dating:'Datation',certainty:'Certitude',technical:'Technique'}[key]||key),value);
      }
      byId('detail').showModal();byId('detail-content').scrollTop=0;
    }
    byId('search').addEventListener('input',render);folderSelect.addEventListener('change',render);
    byId('close').addEventListener('click',()=>byId('detail').close());
    byId('restore').addEventListener('click',()=>download(JSON.stringify(payload),'application/json',report.filename+'.folio'));
    byId('csv').addEventListener('click',()=>download(report.csv,'text/csv;charset=utf-8',report.filename+'-tableau.csv'));
    byId('csv-detailed').addEventListener('click',()=>download(report.csvDetailed||report.csv,'text/csv;charset=utf-8',report.filename+'-detail.csv'));
    render();
  }

  function offlineHtml(report) {
    // All user data is inert JSON, never interpolated into executable JavaScript or markup.
    const json=JSON.stringify(report).replace(/</g,'\\u003c').replace(/>/g,'\\u003e').replace(/&/g,'\\u0026').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
    return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"><title>Folio · Archive hors ligne</title><style>
      :root{color-scheme:light;--bg:#f6f5f0;--paper:#fffdfa;--ink:#252924;--green:#2a493d;--line:#d8dacd;--muted:#62665e}
      *{box-sizing:border-box}body{margin:0;color:var(--ink);background:var(--bg);font:14px/1.45 system-ui,-apple-system,sans-serif}
      main{max-width:1450px;margin:auto;padding:20px}header{display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid var(--ink);padding:0 0 15px;flex-wrap:wrap}
      .brand{font-size:32px;font-weight:650;letter-spacing:-.08em}.brand span{color:var(--green)}.muted{color:var(--muted);font-size:12px}h1{font-size:24px;letter-spacing:-.04em;margin:20px 0 4px}h2{font-size:19px;margin:9px 0}h3{font-size:15px;margin:18px 0 5px}p{margin:5px 0}
      button,select,input{font:inherit;color:inherit}button{cursor:pointer}button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid #47705e;outline-offset:2px}
      .button{border:1px solid var(--line);border-radius:5px;padding:9px 13px;background:var(--paper)}.primary{background:var(--green);color:white;border-color:var(--green)}
      .actions,.filters{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.filters{margin:18px 0 9px}.filters input,.filters select{padding:9px;border:1px solid var(--line);border-radius:5px;background:var(--paper)}.filters input{flex:1;min-width:170px}
      .metrics{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border:1px solid var(--line);border-radius:7px;overflow:hidden;margin:17px 0;background:var(--paper)}
      .metric{padding:12px 15px;border-right:1px solid var(--line)}.metric:nth-child(-n+2){background:#263b32;color:#f7f6ef;border-color:#57695e}.metric:last-child{border:0}.metric span{display:block;font-size:12px;opacity:.8}.metric strong{display:block;font-size:clamp(16px,2.4vw,25px);letter-spacing:-.05em;white-space:nowrap;font-variant-numeric:tabular-nums}
      .warning:not(:empty){border-left:3px solid #a5533c;background:#f8e9df;padding:9px 12px;color:#753e2c}.table-wrap{overflow:auto;border:1px solid var(--line);border-radius:6px;background:var(--paper);max-height:68vh}
      table{border-collapse:separate;border-spacing:0;width:100%;min-width:1050px}th,td{text-align:left;padding:9px 11px;border-bottom:1px solid #e6e5db;white-space:nowrap}
      th{background:#e8e9e1;position:sticky;top:0;z-index:1;font-size:11px;color:var(--muted)}th button{border:0;padding:0;background:none;font-size:inherit;color:inherit;font-weight:650}tr:last-child td{border-bottom:0}tbody tr:hover{background:#edf1e8}
      .money{text-align:right;font-variant-numeric:tabular-nums}.cost{font-weight:650}.positive{color:#2a5947;font-weight:650}.negative{color:#a5533c}.excluded{background:#f3f1ea;color:var(--muted)}.item-link{border:0;padding:0;background:none;font-weight:600;text-align:left;text-decoration:underline;text-underline-offset:3px}
      .results{display:flex;justify-content:space-between;gap:7px;flex-wrap:wrap;margin:8px 0;font-size:12px;color:var(--muted)}
      dialog{width:min(720px,calc(100% - 24px));max-height:90vh;overflow:auto;background:var(--paper);border:1px solid var(--line);border-radius:8px;padding:18px;color:var(--ink)}dialog::backdrop{background:#25292488}.dialog-head{display:flex;justify-content:flex-end;position:sticky;top:0;background:var(--paper)}
      .price-list{display:grid;grid-template-columns:1fr auto;gap:0;margin:16px 0}.price-list dt,.price-list dd{border-bottom:1px solid var(--line);padding:7px 0;margin:0}.price-list dd{font-weight:550;text-align:right}.gallery{display:grid;grid-template-columns:repeat(auto-fit,minmax(95px,1fr));gap:7px}.gallery img{width:100%;height:auto;max-height:220px;object-fit:contain;display:block;background:var(--bg);border:1px solid var(--line);border-radius:4px}.preserve,pre{white-space:pre-wrap;overflow-wrap:anywhere}.history{border:1px solid var(--line);border-radius:5px;margin:7px 0;padding:9px}.history pre{background:var(--bg);padding:8px;font-size:12px}
      @media(max-width:700px){main{padding:12px}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.metric{border-bottom:1px solid var(--line)}.metric:last-child{grid-column:span 2}.metric strong{font-size:20px}.table-wrap{max-height:65vh}}
      @media print{.filters,.actions,.dialog-head{display:none}.table-wrap{overflow:visible;max-height:none}table{min-width:0;font-size:9px}th,td{padding:3px;white-space:normal}}
    </style></head><body><main>
      <header><div><div class="brand">folio<span>.</span></div><div class="muted">Archive hors ligne · <span id="archive-date"></span></div></div><div class="actions"><button type="button" class="button" id="csv">Tableau comptable CSV</button><button type="button" class="button" id="csv-detailed">CSV détaillé</button><button type="button" class="button primary" id="restore">Sauvegarde .folio</button></div></header>
      <h1>Collection</h1><p id="archive-info" class="muted"></p><p class="muted">Copie consultable sans connexion, en lecture seule. La sauvegarde .folio permet de réimporter les données dans Folio.</p><p id="warning" class="warning"></p>
      <div id="metrics" class="metrics"></div>
      <div class="filters"><input type="search" id="search" aria-label="Rechercher" placeholder="Rechercher une montre, un frais…"><select id="folder" aria-label="Filtrer par dossier"><option value="">Tous les dossiers</option></select></div>
      <div class="results"><span id="result-count"></span><span id="filtered-total"></span></div>
      <div class="table-wrap"><table aria-label="Catalogue Folio"><thead><tr id="head"></tr></thead><tbody id="rows"></tbody></table></div>
      <p class="muted">Clique sur un nom pour ouvrir la fiche complète, ses photos, ses frais et son historique. Clique sur un en-tête pour trier.</p>
    </main><dialog id="detail"><div class="dialog-head"><button type="button" class="button" id="close">Fermer ×</button></div><div id="detail-content"></div></dialog>
    <script type="application/json" id="folio-report">${json}</script><script>(${offlineViewer.toString()})();</script></body></html>`;
  }
  return {csv,offlineHtml};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=FolioExport;
