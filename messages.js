(() => {
  'use strict';
  const UI=window.ShowcaseChatUI,{el,button}=UI;
  let view=null,polling=false,archiveVisible=false;
  let identity=null;
  const rpc=(action,args={})=>FolioCloud.chat(action,args);
  const currentUser=()=>FolioCloud.getSession()?.user?.id||null;
  const still=s=>view===s && s.page.isConnected && currentUser()===s.owner;
  function clear(){view=null;}
  function header(s,title){const head=el('div','chat-heading');head.append(el('h2','chat-title',title));s.page.append(head);}
  function fail(s,err,retry){if(!still(s))return;s.page.querySelector('.chat-loading')?.remove();const box=el('div','chat-error-box');box.append(el('p','chat-error',err.message||'Messagerie indisponible.'),button('Réessayer','chat-secondary',retry));s.page.append(box);}
  function updateBadge(rows){UI.updateBadge(document.getElementById('folioUnread'),UI.count(rows));}
  async function fetchList(){const user=currentUser();if(!user){updateBadge([]);return [];}
    const data=await rpc('list');if(currentUser()!==user)return [];const rows=Array.isArray(data)?data:[];updateBadge(rows);return rows;}
  function paintList(s,rows){if(!still(s))return;s.rows=rows;
    const shown=rows.filter(r=>!!r.archived===archiveVisible);
    const sig=JSON.stringify(shown);if(s.list.dataset.signature===sig)return;s.list.dataset.signature=sig;
    UI.list(s.list,shown,{owner:true,open:row=>s.openThread(row.id),empty:archiveVisible?'Aucune conversation archivée.':'Aucune demande pour le moment.'});
    s.activeButton.setAttribute('aria-pressed',String(!archiveVisible));s.archiveButton.setAttribute('aria-pressed',String(archiveVisible));
  }
  function setupList(s){header(s,'Messages Showcase');const tabs=el('div','chat-tabs');
    const setTab=value=>{archiveVisible=value;s.list.dataset.signature='';paintList(s,s.rows||[]);};
    s.activeButton=button('Réception','chat-secondary',()=>setTab(false));s.archiveButton=button('Archives','chat-secondary',()=>setTab(true));
    s.activeButton.setAttribute('aria-pressed',String(!archiveVisible));s.archiveButton.setAttribute('aria-pressed',String(archiveVisible));tabs.append(s.activeButton,s.archiveButton);s.page.append(tabs);
    s.list=el('div','chat-list');s.list.append(el('p','chat-loading','Chargement…'));s.rows=[];s.page.append(s.list);
    fetchList().then(rows=>paintList(s,rows)).catch(err=>{if(still(s))s.list.replaceChildren(el('p','chat-error',err.message),button('Réessayer','chat-secondary',()=>s.reload()));});
  }
  function paintThread(s,data){if(!still(s))return;
    if(!s.transcript){s.page.replaceChildren();header(s,data.visitor_name);s.page.append(el('strong','chat-subject',data.watch_title),el('p','chat-help','Répondez ici. Vous pouvez transmettre le lien de l’annonce Vinted pour sécuriser l’achat.'));
      const log=el('div','chat-transcript');log.setAttribute('role','log');log.setAttribute('aria-live','polite');s.transcript=log;s.page.append(log);
      s.page.append(UI.composer(async draft=>{const fresh=await rpc('send',{p_conversation:s.id,p_body:draft.body,p_request:draft.id});if(still(s))paintThread(s,fresh);}));
      s.archiveBtn=button('Archiver','chat-secondary',async()=>{if(s.archiveBtn.disabled)return;s.archiveBtn.disabled=true;try{const next=await rpc('archive',{p_conversation:s.id,p_archived:!s.archived});if(still(s)){s.archived=!!next.archived;s.back();}}catch(err){if(still(s))s.status.textContent=err.message;}finally{s.archiveBtn.disabled=false;}});
      s.page.append(s.archiveBtn);s.status=el('p','chat-error');s.status.setAttribute('role','status');s.page.append(s.status);
    }
    s.archived=!!data.archived;s.archiveBtn.textContent=s.archived?'Désarchiver':'Archiver';UI.transcript(s.transcript,data,'bruno');s.status.textContent='';
  }
  function render({root,id=null,openThread,back,login}){
    const user=currentUser();
    if(view?.owner===user&&view.id===id&&view.page.isConnected&&root.contains(view.page))return;
    const page=el('section','chat-page');root.replaceChildren(page);
    const s={page,id,owner:user,openThread,back,reload:()=>{clear();render({root,id,openThread,back,login});}};view=s;
    if(!user){header(s,'Messages Showcase');page.append(el('p','chat-help','Connectez-vous à Folio pour accéder à votre messagerie privée.'),button('Se connecter','chat-primary',login));return;}
    if(!id){setupList(s);return;}
    header(s,'Conversation');page.append(el('p','chat-loading','Chargement…'));
    rpc('read',{p_conversation:id}).then(data=>{paintThread(s,data);fetchList().catch(()=>{});}).catch(err=>fail(s,err,s.reload));
  }
  async function poll(){if(polling||document.visibilityState==='hidden')return;polling=true;const s=view;const user=currentUser();
    try{
      if(identity!==user){identity=user;updateBadge([]);}
      if(!user){if(s?.page.isConnected&&s.owner)s.reload();return;}
      if(s?.id&&still(s)&&s.transcript){const data=await rpc('read',{p_conversation:s.id});paintThread(s,data);}
      if(document.getElementById('folioUnread')||(s&&!s.id&&still(s)&&s.list)){const rows=await fetchList();if(s&&!s.id&&still(s)&&s.list)paintList(s,rows);}
    }catch(err){if(s?.id&&still(s)&&s.status)s.status.textContent='Actualisation indisponible. Réessayez dans quelques instants.';}
    finally{polling=false;}
  }
  setInterval(poll,12000);document.addEventListener('visibilitychange',poll);window.addEventListener('focus',poll);
  window.FolioMessages={render,clear,poll};
})();
