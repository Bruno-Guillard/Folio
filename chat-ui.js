(() => {
  'use strict';
  const el = (tag, cls, content) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (content !== undefined && content !== null) node.textContent = String(content);
    return node;
  };
  const button = (label, cls, fn) => {
    const node = el('button', cls, label); node.type = 'button'; node.addEventListener('click', fn); return node;
  };
  const date = value => {
    try { return new Date(value).toLocaleString('fr-FR', {day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit'}); }
    catch (_) { return ''; }
  };
  const count = rows => (Array.isArray(rows) ? rows : []).reduce((n,r) => n + (r.archived ? 0 : Number(r.unread)||0),0);
  function updateBadge(node, n) {
    if (!node) return; node.textContent = n > 99 ? '99+' : String(n || ''); node.hidden = !n;
  }
  function appendBody(node, text) {
    // Never interpret buyer-supplied HTML. Only trusted HTTPS Vinted links are actionable.
    const value = String(text || '');
    const regex = /https:\/\/(?:www\.)?vinted\.fr\/(?:items|member)\/[^\s<>"']+/g;
    let last = 0;
    for (const match of value.matchAll(regex)) {
      const raw = match[0]; const href = raw.replace(/[.,;!?\)\]]+$/, '');
      node.append(document.createTextNode(value.slice(last, match.index)));
      try {
        const parsed = new URL(href);
        if (parsed.protocol !== 'https:' || !['www.vinted.fr','vinted.fr'].includes(parsed.hostname)) throw new Error('invalide');
        const link = el('a','chat-vinted-link',href); link.href = parsed.href; link.target='_blank'; link.rel='noopener noreferrer'; node.append(link,document.createTextNode(raw.slice(href.length)));
      } catch (_) { node.append(document.createTextNode(raw)); }
      last = match.index + raw.length;
    }
    node.append(document.createTextNode(value.slice(last)));
  }
  function list(root, rows, {owner=false, open, empty='Aucune conversation.'}={}) {
    root.replaceChildren();
    if (!rows.length) {root.append(el('p','chat-empty',empty)); return;}
    for (const row of rows) {
      const b = button('', 'chat-row', () => open(row));
      const copy=el('div','chat-row-copy');
      copy.append(el('strong','chat-row-title', owner ? row.visitor_name : row.watch_title));
      if(owner) copy.append(el('span','chat-row-watch',row.watch_title));
      copy.append(el('span','chat-row-preview',row.preview || 'Conversation'));
      const meta=el('div','chat-row-meta'); meta.append(el('time','chat-date',date(row.updated_at)));
      if(Number(row.unread)) meta.append(el('span','chat-badge',Number(row.unread)>99?'99+':row.unread));
      b.append(copy,meta);root.append(b);
    }
  }
  function transcript(root, data, mine) {
    const sig=JSON.stringify((data.messages||[]).map(m=>m.id));
    if(root.dataset.signature===sig) return;
    const stick=!root.dataset.signature || root.scrollHeight-root.clientHeight-root.scrollTop<65;
    root.dataset.signature=sig; root.replaceChildren();
    for (const msg of data.messages||[]) {
      const own=msg.sender===mine; const bubble=el('article','chat-bubble '+(own?'chat-own':'chat-other'));
      bubble.append(el('span','chat-author',own?'Vous':msg.sender==='bruno'?'Bruno':data.visitor_name));
      const content=el('div','chat-body'); appendBody(content,msg.body); bubble.append(content,el('time','chat-date',date(msg.created_at))); root.append(bubble);
    }
    if(stick) root.scrollTop=root.scrollHeight;
  }
  function composer(onSend, {newConversation=false}={}) {
    const form=el('form','chat-compose');
    let name=null;
    if(newConversation){const label=el('label','chat-field','Votre prénom');name=el('input');name.required=true;name.maxLength=60;name.autocomplete='given-name';name.placeholder='Prénom';label.append(name);form.append(label);}
    const label=el('label','chat-field',newConversation?'Votre message':'Message');
    const area=el('textarea');area.required=true;area.maxLength=2000;area.rows=3;area.placeholder=newConversation?'Posez votre question…':'Écrire un message…';label.append(area);form.append(label);
    const status=el('p','chat-error');status.setAttribute('role','status');
    const send=el('button','chat-primary','Envoyer');send.type='submit';form.append(status,send);
    let pending=null, busy=false;
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(busy)return;
      const body=area.value.trim();const visitor=name?.value.trim()||'';
      if(!body||(newConversation&&!visitor)){status.textContent='Merci de renseigner les champs.';return;}
      if(!pending||pending.body!==body||pending.name!==visitor) pending={id:crypto.randomUUID(),body,name:visitor};
      busy=true;send.disabled=true;area.disabled=true;if(name)name.disabled=true;status.textContent='Envoi…';
      try{await onSend(pending);area.value='';pending=null;status.textContent='';}
      catch(err){status.textContent=err?.message || 'Envoi impossible. Réessayez.';}
      finally{busy=false;send.disabled=false;area.disabled=false;if(name)name.disabled=false;}
    });
    return form;
  }
  window.ShowcaseChatUI={el,button,date,count,updateBadge,list,transcript,composer};
})();
