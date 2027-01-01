(() => {
  'use strict';

  const els = {
    main: document.getElementById('main'),
    backBtn: document.getElementById('backBtn'),
    menuBtn: document.getElementById('menuBtn'),
    subtitle: document.getElementById('subtitle'),
    fab: document.getElementById('fab'),
    sheet: document.getElementById('sheet'),
    sheetBackdrop: document.getElementById('sheetBackdrop'),
    sheetContent: document.getElementById('sheetContent'),
    backupFile: document.getElementById('backupFile'),
    syncBadge: document.getElementById('syncBadge')
  };

  const state = {
    folders: [],
    folderSortPrefs:new Map(),
    watches: [],
    view: { type: 'home', id: null },
    objectUrls: new Set(),
    editingWatchId: null,
    draftPhotos: [],
    draftPhotoKinds: [],
    draftPhotoFocuses: [],
    draftPhotoIds: [],
    draftFocusDirty: false,
    draftFocusTouched: new Set(),
    detailPhotoIndex: null,
    workshopExpanded: false,
    watchReturnAnchor: null,
    draftPhotosDirty: false,
    draftBaseUpdatedAt: null,
    workshopSaving: false,
    expenseSaving:false,
    expensePreviewUrl:null,
    suppressWatchClickUntil: 0,
    suppressFolderClickUntil: 0,
    folderDragActive:false,
    folderOrderSaving:false,
    folderAppearanceSaving:false,
    folderImagesVisible:false,
    theme:null,
    themePreviewActive:false,
    themeSaving:false,
    folderDragCleanup:null,
    syncStatus: 'local',
    syncBusy: false,
    lastSyncError: '',
    miscExpenses: 0,
    miscExpensesUpdatedAt: 0,
    miscExpensesPendingSync: false,
    studyFilters: { sale: true, sold: true, collection: true }
  };

  const uid = (prefix='id') => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2,9)}`;
  const euro = (v) => Number.isFinite(Number(v)) ? `${Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €` : '—';
  const num = (v) => v === '' || v === null || v === undefined ? null : Number(v);
  const esc = (s='') => String(s).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

  const DEFAULT_THEME={background:'#f4f5f5',primary:'#2e5548',secondary:'#b3beb8',loss:'#ad413d'};
  const THEME_LABELS={background:'Le fond',primary:'La principale',secondary:'La secondaire',loss:'Le rouge (déficits)'};
  const validHex=x=>typeof x==='string' && /^#[0-9a-f]{6}$/i.test(x);
  function normalizeTheme(value){
    if(!value || typeof value!=='object' || Array.isArray(value))return null;
    const out={};
    for(const k of Object.keys(DEFAULT_THEME))out[k]=validHex(value[k])?value[k].toLowerCase():DEFAULT_THEME[k];
    out.updatedAt=Math.max(0,Number.isFinite(Number(value.updatedAt))?Math.floor(Number(value.updatedAt)):0);
    return out;
  }
  function mixColor(a,b,t){
    const hex=n=>Math.round(n).toString(16).padStart(2,'0');
    return '#'+[1,3,5].map(i=>hex(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t)).join('');
  }
  function luminance(c){
    const v=[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    return .2126*v[0]+.7152*v[1]+.0722*v[2];
  }
  function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
  function readableInk(color,bg){
    if(contrast(color,bg)>=4.5)return color;
    const target=contrast('#ffffff',bg)>contrast('#000000',bg)?'#ffffff':'#000000';
    for(let i=1;i<=20;i++){const c=mixColor(color,target,i/20);if(contrast(c,bg)>=4.5)return c;}
    return target;
  }
  function themeTokens(theme){
    const p=normalizeTheme(theme)||{...DEFAULT_THEME,updatedAt:0};
    const dark=luminance(p.background)<.24;
    const surface=dark?mixColor(p.background,'#ffffff',.08):'#ffffff';
    const text=readableInk(dark?'#f4f6f5':'#252b29',surface);
    const muted=readableInk(dark?'#b8c2bc':'#656d69',surface);
    const onPrimary=contrast('#ffffff',p.primary)>=contrast('#000000',p.primary)?'#ffffff':'#000000';
    return {'--folio-bg':p.background,'--folio-primary':p.primary,'--folio-secondary':p.secondary,'--folio-loss':p.loss,
      '--folio-surface':surface,'--folio-surface-2':mixColor(surface,text,.055),'--folio-text':text,'--folio-muted':muted,
      '--folio-line':mixColor(surface,text,.15),'--folio-page-text':readableInk(text,p.background),'--folio-page-muted':readableInk(muted,p.background),
      '--folio-primary-ink':readableInk(p.primary,surface),'--folio-secondary-ink':readableInk(p.secondary,surface),
      '--folio-loss-ink':readableInk(p.loss,surface),'--folio-on-primary':onPrimary,'--folio-loss-on-primary':readableInk(p.loss,p.primary),
      '--folio-secondary-tint':mixColor(surface,p.secondary,.17),'--folio-primary-tint':mixColor(surface,p.primary,.09),
      '--folio-loss-tint':mixColor(surface,p.loss,.09)};
  }
  function applyTheme(theme){
    const root=document.documentElement;
    if(!root?.style)return;
    for(const [k,v] of Object.entries(themeTokens(theme)))root.style.setProperty(k,v);
  }
  // A display-only choice: keep every existing folder image, even when hidden.
  // Stored per device, independently of the synchronized library and palette.
  const FOLDER_IMAGES_KEY='folio.folder-images.visible';
  function readFolderImagesVisible(){
    try{return localStorage.getItem(FOLDER_IMAGES_KEY)==='1';}catch(_){return false;}
  }
  function setFolderImagesVisible(visible,persist=true){
    state.folderImagesVisible=visible===true;
    document.documentElement?.setAttribute?.('data-folder-images',state.folderImagesVisible?'shown':'hidden');
    if(persist)try{localStorage.setItem(FOLDER_IMAGES_KEY,state.folderImagesVisible?'1':'0');}catch(_){}
  }
  const normalizeFolderName = (name='') => String(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLocaleLowerCase('fr');

  // A dedicated persisted folder, hidden from the watch workflow, lets expense
  // entries use the same local store, photo storage, synchronization and backups.
  const EXPENSE_FOLDER_NAME='Frais divers · Historique';
  const isExpenseFolder = f => normalizeFolderName(f?.name)===normalizeFolderName(EXPENSE_FOLDER_NAME);
  const watchFolders = (folders=state.folders) => folders.filter(f=>!isExpenseFolder(f));
  function expenseItems(items=state.watches,folders=state.folders) {
    const ids=new Set(folders.filter(isExpenseFolder).map(f=>f.id));
    return items.filter(w=>ids.has(w.folderId));
  }
  function miscExpenseTotal(items=state.watches,folders=state.folders,extra=state.miscExpenses) {
    return (cents(extra)+expenseItems(items,folders).reduce((sum,w)=>sum+cents(w.buyPrice),0))/100;
  }
  const isRepairFolder = folder => {
    const key = normalizeFolderName(folder?.name);
    return key === 'reparation' || key === 'reparations';
  };

  const isSoldFolder = folder => {
    const key = normalizeFolderName(folder?.name);
    return key === 'vendu' || key === 'vendus';
  };

  const workshopFolderNames = new Set(['a reparer','a preparer','a receptionner','atelier','en reparation']);
  const isWorkshopFolder = f => workshopFolderNames.has(normalizeFolderName(f?.name));
  const folderStage = f => ({'a reparer':'repair','a vendre':'ready','en vente':'listed','vendus':'sold','vendu':'sold'}[normalizeFolderName(f?.name)] || null);
  const folderVisualStage = f => folderStage(f) || (normalizeFolderName(f?.name) === 'collection' ? 'collection' : isRepairFolder(f) ? 'service' : 'custom');
  function normalizeFolderAppearance(value) {
    if(!value || typeof value!=='object' || Array.isArray(value))return null;
    const color=typeof value.color==='string' && /^#[0-9a-f]{6}$/i.test(value.color) ? value.color.toLowerCase() : null;
    const image=typeof value.image==='string' && value.image.length<=65536 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.image) ? value.image : null;
    const updatedAt=Math.max(0,Number.isFinite(Number(value.updatedAt)) ? Math.floor(Number(value.updatedAt)) : 0);
    return {color,image,updatedAt};
  }
  function folderAccent(f){
    const p=normalizeTheme(state.theme)||DEFAULT_THEME;
    const stage=folderVisualStage(f);
    return normalizeFolderAppearance(f?.appearance)?.color || (stage==='repair'?p.loss:stage==='ready'?p.primary:p.secondary);
  }
  const FOLDER_ICON_PATHS={
    repair:'<path d="M14.4 6.3a5 5 0 0 0-6.1 6.1L3.8 17l3.2 3.2 4.6-4.5a5 5 0 0 0 6.1-6.1l-3.1 3.1-3.3-3.3z"/>',
    ready:'<rect x="5" y="5" width="14" height="14" rx="3"/><path d="m8 12 3 3 5-6"/>',
    listed:'<path d="M3.5 4h8.2l8.4 8.4a1.6 1.6 0 0 1 0 2.3l-5.4 5.4a1.6 1.6 0 0 1-2.3 0L4 11.7z"/><circle cx="8" cy="8" r="1.2"/>',
    sold:'<path d="M5 8h14l1.2 12H3.8L5 8zM9 8V6a3 3 0 0 1 6 0v2"/><path d="m9 14 2 2 4-4"/>',
    collection:'<rect x="6" y="6" width="12" height="12" rx="4"/><path d="M9 6V3h6v3m-6 12v3h6v-3m-3-9v3l2 1"/>',
    service:'<path d="M4 20 15 9m-3-4 3-3 5 5-3 3-5-5zM4 5l4 4m-3-5 3 1 1 3m5 7 5 5 2-2-5-5"/>',
    custom:'<path d="M3 7V5h7l2 3h9v12H3z"/>'
  };
  function folderAvatarHtml(f) {
    const image=normalizeFolderAppearance(f?.appearance)?.image;
    return image ? '<img src="'+esc(image)+'" alt="" draggable="false">' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+FOLDER_ICON_PATHS[folderVisualStage(f)]+'</svg>';
  }
  const stageFolder = stage => { const matches=state.folders.filter(f=>folderStage(f)===stage); return matches.length===1 ? matches[0] : null; };
  const workflowFolderRank = f => ({repair:0,ready:1,listed:2,sold:3}[folderStage(f)] ?? (normalizeFolderName(f?.name)==='collection' ? 4 : isRepairFolder(f) ? 5 : 6));
  function workshopMoveTarget(w, event) {
    const source=state.folders.find(f=>f.id===w.folderId);
    const latest=workshopEvents(w).slice().reverse().find(e=>WORKSHOP_STATES[e.status] && e.status!=='unrecorded');
    if (!source || !event.status || latest?.id!==event.id || num(w.sellPrice)!==null) return null;
    const target=folderStage(source)==='repair' && event.status==='ready' ? stageFolder('ready')
      : folderStage(source)==='ready' && ['to_check','to_repair','in_progress'].includes(event.status) ? stageFolder('repair') : null;
    return target && folderIncludedInTotals(target)===folderIncludedInTotals(source) ? target : null;
  }
  function applyWorkshopEvent(w,event) {
    const next={...w,workshopEvents:[...workshopEvents(w),event]};
    const target=workshopMoveTarget(next,event);
    return target ? {...next,folderId:target.id,order:topOrderForFolder(target.id,w.id)} : next;
  }
  const photoKind = k => k==='purchase' ? 'purchase' : 'sale';
  const photoKindLabel = k => ({purchase:'Achat',sale:'Vente'}[photoKind(k)]);
  const PHOTO_GALLERIES = [
    {kind:'purchase', title:'Photos d’achat', empty:'Aucune photo d’achat'},
    {kind:'sale', title:'Photos de vente', empty:'Aucune photo de vente'}
  ];
  // Keep the original indexes: the category is presentation only, not a second
  // copy of the photo data. Per Bruno’s preference, old unclassified photos count as sale photos.
  function photoGalleryGroups(photos) {
    return PHOTO_GALLERIES.map(g=>({...g,photos:photos.filter(p=>photoKind(p.kind)===g.kind)}));
  }
  function detailPhotoGalleries(photos,urls,active) {
    const indexed=photos.map((p,i)=>({...p,displayIndex:i}));
    return `<div class="detail-photo-galleries">${photoGalleryGroups(indexed).map(g=>`
      <section class="photo-gallery-card" aria-label="${g.title}">
        <div class="photo-gallery-heading"><h2>${g.title}</h2><span>${g.photos.length}</span></div>
        ${g.photos.length ? `<div class="photo-strip">${g.photos.map(p=>`<button type="button" class="photo-thumb-button${p.displayIndex===active?' active':''}" data-photo-index="${p.displayIndex}" aria-label="Photo ${p.index+1} · ${photoKindLabel(p.kind)}" aria-pressed="${p.displayIndex===active}"><img class="thumb" src="${urls[p.displayIndex]}" alt=""${focusAttrs(p.focus)}></button>`).join('')}</div>` : `<p class="photo-gallery-empty">${g.empty}</p>`}
      </section>`).join('')}</div>`;
  }
  function draftPhotoGalleryFields() {
    return `<div id="photoPreview" class="draft-photo-galleries">${PHOTO_GALLERIES.map(g=>`
      <section class="photo-input-wrap photo-gallery-card" data-photo-gallery="${g.kind}" aria-label="${g.title}">
        <div class="photo-gallery-heading"><h2>${g.title}</h2><span data-photo-count>0</span></div>
        <button type="button" class="btn secondary gallery-upload-btn" data-add-photos="${g.kind}" aria-label="Ajouter des ${g.title.toLowerCase()}">＋ Ajouter des photos</button><input id="${g.kind}Photos" type="file" accept="image/*" multiple hidden><div class="drop-hint">Ou glisse les fichiers ici.</div>
        <p class="photo-gallery-empty" data-photo-empty>${g.empty}</p>
        <div class="photo-preview-grid" data-photo-grid></div>
      </section>`).join('')}</div>`;
  }

  const WORKSHOP_STATES = {
    to_check: ['À contrôler','neutral'],
    to_repair: ['À réparer','red'],
    in_progress: ['En réparation','amber'],
    ready: ['Prête à vendre','green'],
    unrecorded: ['État non renseigné','neutral']
  };
  const WORKSHOP_PHASES = { reception:'Réception', intervention:'Intervention', final:'État pour la vente', status:'Changement d’état' };

  function workshopEvents(w) {
    return (Array.isArray(w?.workshopEvents) ? w.workshopEvents : [])
      .filter(e => e && e.id && WORKSHOP_PHASES[e.phase])
      .slice().sort((a,b) => (Date.parse(a.occurredAt)||0)-(Date.parse(b.occurredAt)||0) || (Date.parse(a.createdAt)||0)-(Date.parse(b.createdAt)||0) || String(a.id).localeCompare(String(b.id)));
  }
  function workshopStatus(w, folder = state.folders.find(f => f.id === w?.folderId)) {
    const event = workshopEvents(w).slice().reverse().find(e => WORKSHOP_STATES[e.status] && e.status !== 'unrecorded');
    return event?.status || (folderStage(folder)==='ready' || folderStage(folder)==='listed' ? 'ready' : isWorkshopFolder(folder) ? (folderStage(folder)==='repair' ? 'to_repair' : 'to_check') : 'unrecorded');
  }
  // The current displayed state is the folder itself; historical technical
  // assessments remain in the journal and are never rewritten as classifications.
  function watchFolderState(w, folder = state.folders.find(f => f.id === w?.folderId)) {
    const stage=folderStage(folder);
    return {label:folder?.name || 'Sans dossier',tone:({repair:'red',ready:'green',listed:'amber',sold:'green'}[stage] || 'neutral')};
  }
  function workshopBadge(w, folder) {
    const {label,tone} = watchFolderState(w, folder);
    return '<span class="atelier-badge atelier-' + tone + '"><span class="atelier-dot"></span>' + esc(label) + '</span>';
  }
  const focusCoord = v => v===null || v===undefined || v==='' || !Number.isFinite(Number(v)) ? .5 : Math.max(0,Math.min(1,Number(v)));
  function photoFocus(p) { return {x:focusCoord(p?.x),y:focusCoord(p?.y)}; }
  function sameFocus(a,b) { const p=photoFocus(a),q=photoFocus(b);return Math.abs(p.x-q.x)<.00001 && Math.abs(p.y-q.y)<.00001; }
  // Coordinates are normalized in the uncropped image. Clamp the crop to its edges.
  function focusGeometry(w,h,targetRatio=1,point={}) {
    const p=photoFocus(point);
    if (!(w>0 && h>0 && targetRatio>0)) return {left:0,top:0,width:1,height:1,positionX:50,positionY:50};
    const width=Math.min(1,h*targetRatio/w),height=Math.min(1,w/targetRatio/h);
    const left=Math.max(0,Math.min(1-width,p.x-width/2)),top=Math.max(0,Math.min(1-height,p.y-height/2));
    return {left,top,width,height,positionX:width<1?left/(1-width)*100:50,positionY:height<1?top/(1-height)*100:50};
  }
  function focusAttrs(p) { const f=photoFocus(p);return ' data-focus-x="'+f.x+'" data-focus-y="'+f.y+'"'; }
  function setFocusAttrs(img,p) { if(!img)return;const f=photoFocus(p);img.dataset.focusX=f.x;img.dataset.focusY=f.y;applyImageFocus(img); }
  function applyImageFocus(img) {
    if (!img?.naturalWidth || !img.naturalHeight || !img.clientWidth || !img.clientHeight) return;
    const g=focusGeometry(img.naturalWidth,img.naturalHeight,img.clientWidth/img.clientHeight,{x:img.dataset.focusX,y:img.dataset.focusY});
    img.style.objectPosition=g.positionX+'% '+g.positionY+'%';
  }
  function bindFocusedImages(root) {
    root?.querySelectorAll('img[data-focus-x]').forEach(img=>{
      if(!img.dataset.focusBound){img.dataset.focusBound='1';img.addEventListener('load',()=>applyImageFocus(img));}
      applyImageFocus(img);
    });
  }
  function orderedWatchPhotos(w, folder = state.folders.find(f => f.id === w?.folderId)) {
    const prefer = isWorkshopFolder(folder) ? 'purchase' : 'sale';
    const score = kind => kind === prefer ? 0 : 1;
    return (Array.isArray(w?.photos) ? w.photos : []).map((blob,index) => ({blob,index,kind:photoKind(w.photoKinds?.[index]),focus:photoFocus(w.photoFocuses?.[index]),photoId:w.photoIds?.[index]||null}))
      .sort((a,b) => score(a.kind)-score(b.kind) || a.index-b.index);
  }

  const repairFolderForItem = item => state.folders.find(f => f.id === item?.folderId && isRepairFolder(f)) || null;
  const isRepairItem = item => !!repairFolderForItem(item);

  const commonsFile = name => `https://commons.wikimedia.org/wiki/Special:Redirect/file/${encodeURIComponent(name)}?width=960`;
  const commonsSource = name => `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(name).replace(/%20/g,'_')}`;

  const HISTORY_ERAS = [
    {
      key: '1940', label: '1940', title: 'Années 1940 — utilitaire, militaire et élégance sobre',
      image: commonsFile("Lanco dress watch, anni '40.jpg"),
      photoLabel: "Montre habillée Lanco, années 1940",
      credit: 'Clyde94 · CC BY-SA 4.0',
      source: "https://commons.wikimedia.org/wiki/File:Lanco_dress_watch,_anni_'40.jpg",
      intro: "La montre-bracelet est désormais installée. La guerre renforce la recherche de lisibilité, de robustesse et de synchronisation, tandis que le civil conserve de petites montres habillées très sobres.",
      recognize: ['30–36 mm souvent', 'Chiffres arabes lisibles', 'Petite seconde fréquente', 'Remontage manuel', 'Plexi et boîtiers fins'],
      examples: ['A-11 américaine', 'WWW britannique', 'Montres habillées à petite seconde']
    },
    {
      key: '1950', label: '1950', title: 'Années 1950 — élégance d’après-guerre et automatique',
      image: commonsFile("Jaeger-LeCoultre men's dress watch ca. 1950s.jpg"),
      photoLabel: "Jaeger-LeCoultre habillée, années 1950",
      credit: 'Kjetil Ree · CC BY-SA 3.0',
      source: "https://commons.wikimedia.org/wiki/File:Jaeger-LeCoultre_men's_dress_watch_ca._1950s.jpg",
      intro: "Les cadrans deviennent plus épurés, les index appliqués et les boîtiers plus élégants. Le remontage automatique se diffuse fortement et la montre-outil moderne commence à se structurer.",
      recognize: ['Cadrans crème / argent', 'Index appliqués', 'Boîtiers or ou acier', 'Automatique en essor', 'Diamètres encore contenus'],
      examples: ['Dress watches suisses', 'Premières plongeuses modernes', 'Date et réserve de marche']
    },
    {
      key: '1960', label: '1960', title: 'Années 1960 — âge d’or de la montre-outil',
      image: commonsFile('Jaeger-LeCoultre Memovox model E855 with calibre K825 (2).JPG'),
      photoLabel: 'Jaeger-LeCoultre Memovox automatique, années 1960',
      credit: 'Ghilt · CC BY-SA 3.0',
      source: 'https://commons.wikimedia.org/wiki/File:Jaeger-LeCoultre_Memovox_model_E855_with_calibre_K825_(2).JPG',
      intro: "Plongée, aviation, chronographe, alarme et exploration donnent naissance à des designs très fonctionnels. En fin de décennie, l’électronique et le quartz annoncent une rupture majeure.",
      recognize: ['Acier très présent', 'Lunettes tournantes', 'Chronographes', 'Automatiques robustes', 'Cadrans très lisibles'],
      examples: ['Montres de plongée', 'Chronographes de sport', 'Montres à alarme', 'Quartz Astron en 1969']
    },
    {
      key: '1970', label: '1970', title: 'Années 1970 — quartz, formes audacieuses et affichage digital',
      image: commonsFile('Pulsar P4 Time Computer 3215-2 LED display watch circa 1975.png'),
      photoLabel: 'Pulsar P4 LED, vers 1975',
      credit: 'Jonathan Mauer · CC BY 4.0',
      source: 'https://commons.wikimedia.org/wiki/File:Pulsar_P4_Time_Computer_3215-2_LED_display_watch_circa_1975.png',
      intro: "Le quartz bouleverse l’industrie. LED puis LCD côtoient encore les mécaniques automatiques. Les designers expérimentent : boîtiers TV, tonneau, coussin, bracelets intégrés et cadrans colorés.",
      recognize: ['Boîtiers TV / tonneau', 'Bracelets intégrés', 'Couleurs fortes', 'LED et LCD', 'Jour-date très courant'],
      examples: ['Pulsar LED', 'Seiko 6139', 'Quartz analogique', 'Montres TV']
    },
    {
      key: '1980', label: '1980', title: 'Années 1980 — quartz démocratique, plastique et fun',
      image: commonsFile('Odyssey Quartz Panther digital watch c 1982 (front date).jpg'),
      photoLabel: 'Montre digitale quartz économique, vers 1982',
      credit: 'Multicherry · CC BY-SA 4.0',
      source: 'https://commons.wikimedia.org/wiki/File:Odyssey_Quartz_Panther_digital_watch_c_1982_(front_date).jpg',
      intro: "Le quartz devient le standard du quotidien. Les digitales bon marché se multiplient, le plastique assume la couleur et le design devient un terrain de jeu. Swatch apparaît en 1983 et G-Shock la même année.",
      recognize: ['LCD omniprésent', 'Résine / plastique', 'Boîtiers très fins ou sportifs', 'Couleurs', 'Fonctions alarme / chrono'],
      examples: ['Digitales LCD', 'Swatch', 'Premières G-Shock', 'Quartz habillées fines']
    },
    {
      key: '1990', label: '1990', title: 'Années 1990 — retour du mécanique et néo-vintage',
      image: commonsFile('Before-and-after comparison of photo retouche on Poljot Buran chronograph wristwatch from about 1990.jpg'),
      photoLabel: 'Chronographe mécanique Poljot Buran, vers 1990',
      credit: 'Pittigrilli · CC BY-SA 4.0',
      source: 'https://commons.wikimedia.org/wiki/File:Before-and-after_comparison_of_photo_retouche_on_Poljot_Buran_chronograph_wristwatch_from_about_1990.jpg',
      intro: "Le quartz reste dominant, mais la montre mécanique redevient désirable chez les amateurs. Les maisons remettent en avant complications, chronographes et héritage, tandis que le sport reste très présent.",
      recognize: ['Quartz toujours majoritaire', 'Retour mécanique', 'Chronographes', 'Sport / tool watches', 'Premiers codes néo-vintage'],
      examples: ['Chronographes mécaniques', 'Montres de plongée', 'Quartz sport', 'Rééditions patrimoniales']
    },
    {
      key: '2000', label: '2000', title: 'Années 2000 — grandes tailles et montre comme objet de style',
      image: commonsFile('2006090201 Casio-G-shock.Mod.3017-GW-056E 2006.jpg'),
      photoLabel: 'Casio G-Shock GW-056E, 2006',
      credit: 'VSchagow · CC BY-SA 4.0',
      source: 'https://commons.wikimedia.org/wiki/File:2006090201_Casio-G-shock.Mod.3017-GW-056E_2006.jpg',
      intro: "Les diamètres augmentent nettement. Les montres sportives et techniques deviennent massives, tandis que le haut de gamme mécanique connaît une forte croissance et remet les complications au premier plan.",
      recognize: ['40 mm et plus fréquent', 'Boîtiers épais', 'Sport très marqué', 'Acier / caoutchouc', 'Complications visibles'],
      examples: ['G-Shock techniques', 'Chronographes XXL', 'Plongeuses imposantes', 'Haute horlogerie mécanique']
    },
    {
      key: '2010', label: '2010 →', title: '2010 à aujourd’hui — smartwatch, micro-marques et retour aux proportions vintage',
      image: commonsFile('Apple Watch.jpg'),
      photoLabel: 'Apple Watch, 2015',
      credit: 'raneko · CC BY 2.0',
      source: 'https://commons.wikimedia.org/wiki/File:Apple_Watch.jpg',
      intro: "La montre connectée crée une nouvelle branche du marché. En parallèle, les micro-marques se multiplient et l’horlogerie mécanique redécouvre progressivement des diamètres plus contenus, le néo-vintage et les rééditions historiques.",
      recognize: ['Smartwatches', 'Micro-marques', 'Néo-vintage', 'Retour 36–39 mm', 'Bracelets intégrés et rééditions'],
      examples: ['Montres connectées', 'Rééditions patrimoniales', 'Micro-marques', 'Petits diamètres en retour']
    }
  ];

  const HISTORY_ERA_DETAILS = {
  "1940": [
    {
      "name": "Waltham Type A-11",
      "file": "Waltham Type A-11 Hack Navigational, 1942.jpg",
      "period": "1942",
      "typical": "Architecture militaire très fonctionnelle : boîtier rond compact, cadran sombre, grands chiffres arabes, minuterie très lisible et dispositif de stop-seconde pour synchroniser les hommes.",
      "heritage": "Elle conserve les proportions contenues et les cornes fines des années 1930, ainsi que le remontage manuel et une construction encore proche de la montre habillée.",
      "next": "Elle fixe le vocabulaire de la field watch d’après-guerre : contraste élevé, priorité à la lisibilité et robustesse avant décoration.",
      "note": ""
    },
    {
      "name": "ATP britannique",
      "file": "Wristlet watch (AM 18115-1).jpg",
      "period": "vers 1940",
      "typical": "Petit diamètre, petite seconde à 6 h, aiguilles luminescentes et cadran extrêmement direct : la fonction domine nettement l’esthétique.",
      "heritage": "La petite seconde et les cornes encore assez délicates prolongent les montres civiles des années 1930.",
      "next": "La minuterie périphérique, la luminescence et l’acier annoncent les montres militaires et utilitaires des années 1950.",
      "note": ""
    },
    {
      "name": "Hamilton homme",
      "file": "Vintage Hamilton Men's Wrist Watch, 17 Jewels, Made In USA, Circa 1940s (16838342505).jpg",
      "period": "années 1940",
      "typical": "Montre civile compacte avec cadran clair, chiffres/index fins et boîtier encore très dessiné : le raffinement reste important malgré la simplification générale de la décennie.",
      "heritage": "Les cornes travaillées et les proportions étroites viennent directement du langage Art déco des années 1930.",
      "next": "La lisibilité plus simple et le cadran moins décoratif annoncent la dress watch épurée des années 1950.",
      "note": ""
    },
    {
      "name": "Gruen Veri-Thin",
      "file": "Vintage Gruen Veri-Thin Men's Wrist Watch, 17 Jewels, Case Made In USA, Swiss Movement, Circa 1940 (35425955401).jpg",
      "period": "vers 1940",
      "typical": "Boîtier fin, cadran clair, index/chiffres allongés et forte recherche d’élégance : c’est la branche habillée des années 1940.",
      "heritage": "La finesse et les cornes expressives héritent de l’Art déco tardif.",
      "next": "La recherche de minceur et d’index appliqués plus graphiques prépare directement les montres habillées des années 1950.",
      "note": ""
    },
    {
      "name": "Minerva 40BR",
      "file": "Minerva 40BR.jpg",
      "period": "vers 1940",
      "typical": "Chronographe à poussoirs séparés, cadran multi-échelles et sous-compteurs : la montre devient un véritable instrument tout en restant de taille contenue.",
      "heritage": "Le boîtier rond classique et les aiguilles fines restent très proches des chronographes des années 1930.",
      "next": "La densité fonctionnelle du cadran annonce les chronographes sportifs et professionnels qui exploseront dans les années 1960.",
      "note": ""
    },
    {
      "name": "Universal Genève Tri-Compax",
      "file": "Universal-Geneve Tri-Compax.jpg",
      "period": "famille née en 1944",
      "typical": "Composition complexe mais équilibrée, multiples sous-compteurs et calendrier : la haute complication se porte désormais au poignet sans perdre l’élégance.",
      "heritage": "Le cadran symétrique et les boîtiers fins restent issus des codes classiques d’avant-guerre.",
      "next": "La combinaison complication + sport préfigure les chronographes sophistiqués des années 1950 et 1960.",
      "note": ""
    },
    {
      "name": "Lanco habillée",
      "file": "Lanco dress watch, anni '40.jpg",
      "period": "années 1940",
      "typical": "Petite montre habillée, lunette fine, cadran clair et index sobres : une silhouette typique du civil pendant et juste après la guerre.",
      "heritage": "Ses cornes relativement travaillées et sa petite taille gardent la sophistication des années 1930.",
      "next": "Le cadran plus aéré et les index géométriques annoncent le minimalisme chic des années 1950.",
      "note": ""
    },
    {
      "name": "Bovet",
      "file": "Bovet August 1944.jpg",
      "period": "1944",
      "typical": "Montre de petite taille avec forte verticalité du boîtier et détails encore très classiques, représentative d’un marché où la montre n’est pas encore devenue massive.",
      "heritage": "La forme étirée et la décoration du boîtier prolongent le goût Art déco.",
      "next": "La simplification du cadran et l’usage quotidien au poignet annoncent l’élégance plus rationnelle des années 1950.",
      "note": ""
    },
    {
      "name": "Tutima Fliegerchronograph",
      "file": "Tutima Glashütte Fliegerchronograph from World War II.jpg",
      "period": "Seconde Guerre mondiale",
      "typical": "Chronographe de pilote à cadran sombre, forte lisibilité, poussoirs larges et construction utilitaire : ici la forme répond directement à l’usage aéronautique.",
      "heritage": "Le mouvement manuel et le boîtier rond conservent la mécanique traditionnelle des années 1930.",
      "next": "Il annonce les montres-outils de pilote et les chronographes professionnels qui deviendront centraux dans les années 1950-1960.",
      "note": ""
    },
    {
      "name": "Mathey-Tissot Calamatic",
      "file": "Mathey-tissot calamatic 1947.jpg",
      "period": "1947",
      "typical": "Silhouette civile de l’immédiat après-guerre : boîtier compact, cadran clair et index plus propres, avec une présence moins décorative qu’avant-guerre.",
      "heritage": "Les cornes restent encore sculptées, signe de la transition depuis les années 1930-40.",
      "next": "La sobriété générale et l’automatisation progressive annoncent la montre habillée moderne des années 1950.",
      "note": ""
    }
  ],
  "1950": [
    {
      "name": "Doxa Automatic",
      "file": "Doxa Automatic Watch, c.1950 01.jpg",
      "period": "vers 1950",
      "typical": "Cadran clair très propre, index appliqués, petite taille et surtout remontage automatique : la modernité technique entre dans la montre habillée.",
      "heritage": "Les cornes encore marquées et les proportions fines viennent directement des années 1940.",
      "next": "L’automatique généralisé et le cadran épuré annoncent la montre suisse des années 1960.",
      "note": ""
    },
    {
      "name": "Jaeger-LeCoultre habillée",
      "file": "Jaeger-LeCoultre men's dress watch ca. 1950s.jpg",
      "period": "années 1950",
      "typical": "Index bâtons appliqués, cadran argenté, lunette fine et grande sobriété : le luxe passe désormais par la pureté plutôt que par la décoration.",
      "heritage": "Le diamètre contenu et la finesse restent hérités des années 1940.",
      "next": "Les index droits et la géométrie du cadran deviennent un langage dominant dans les années 1960.",
      "note": ""
    },
    {
      "name": "Movado or",
      "file": "Montre Movado.jpg",
      "period": "vers 1950",
      "typical": "Boîtier précieux, cadran très ouvert et bracelet intégré visuellement au boîtier : une élégance plus architecturale apparaît.",
      "heritage": "La petite taille et le travail du métal prolongent la tradition habillée des années 1940.",
      "next": "La recherche de continuité boîtier-bracelet préfigure les expérimentations de formes des années 1960-70.",
      "note": ""
    },
    {
      "name": "Omega 17 rubis",
      "file": "Vintage Omega Men's 17-Jewel Wrist Watch, Swiss-Made, Circa 1950s (13827062045).jpg",
      "period": "années 1950",
      "typical": "Cadran clair, index appliqués et boîtier rond équilibré : l’archétype de la montre habillée masculine de l’après-guerre.",
      "heritage": "Les proportions restent plus petites et plus fines que celles qui viendront ensuite.",
      "next": "La simplification du cadran et l’acier plus présent ouvrent la voie aux montres polyvalentes des années 1960.",
      "note": ""
    },
    {
      "name": "Tissot « cioccolatino »",
      "file": "Tissot \"cioccolatino\" in oro, anni '50.jpg",
      "period": "années 1950",
      "typical": "Boîtier rectangulaire compact et or : les formes non rondes restent très présentes dans la montre habillée, mais avec un dessin plus net qu’avant-guerre.",
      "heritage": "La géométrie rectangulaire est un héritage direct de l’Art déco.",
      "next": "Le boîtier plus intégré et la simplification des surfaces annoncent les formes coussin/TV des décennies suivantes.",
      "note": ""
    },
    {
      "name": "Tissot habillée rectangulaire",
      "file": "Tissot dress watch manuale anni Cinquanta.jpg",
      "period": "années 1950",
      "typical": "Petite montre habillée rectangulaire à remontage manuel, cadran clair et index appliqués : un exemple utile du maintien des formes joaillières et géométriques à côté de la montre ronde masculine dominante.",
      "heritage": "La boîte rectangulaire compacte et le rapport très étroit entre boîtier et bracelet prolongent directement l’Art déco et les petites montres habillées des années 1930–40.",
      "next": "Le cadran très simplifié et la continuité visuelle avec le bracelet annoncent le goût des années 1960–70 pour les objets plus graphiques et les architectures boîtier-bracelet plus intégrées.",
      "note": "Photo corrigée : l’ancienne illustration « Tissot 15.3 » montrait uniquement un calibre, donc elle ne permettait pas d’analyser correctement le dessin extérieur de la montre."
    },
    {
      "name": "Tissot manuelle 1958",
      "file": "Tissot Handaufzug, 1958.jpg",
      "period": "1958",
      "typical": "Montre habillée manuelle de fin de décennie : cadran clair, petite seconde à 6 h, index appliqués et cornes longues encore bien séparées de la carrure.",
      "heritage": "La petite seconde, le plexi bombé et les cornes individualisées sont des survivances fortes des années 1940–début 1950 ; en 1958, ce ne sont déjà plus les seules solutions modernes disponibles.",
      "next": "La simplification du cadran, l’allongement des index et la géométrie plus nette des cornes préparent les dress watches très rationnelles du début des années 1960.",
      "note": "Photo corrigée : l’ancienne image du Tissot 871 montrait surtout le mouvement du chronographe. Cette montre complète permet une lecture morphologique cohérente."
    },
    {
      "name": "Tissot chronographe",
      "file": "Tissot cronografo risalente a metà anni Cinquanta.jpg",
      "period": "milieu des années 1950",
      "typical": "Cadran dense mais organisé, poussoirs nets et boîtier acier : la montre outil devient compatible avec une utilisation quotidienne.",
      "heritage": "Le diamètre et les aiguilles restent encore très classiques.",
      "next": "La lecture plus sportive préfigure les chronographes de course et d’aviation des années 1960.",
      "note": ""
    },
    {
      "name": "Breitling Premier calendrier",
      "file": "Breitling Premier cronografo con calendario, anni '50.jpg",
      "period": "années 1950",
      "typical": "Chronographe à calendrier très sophistiqué, mais présenté dans une enveloppe élégante : la complication reste raffinée plutôt que massive.",
      "heritage": "La construction du boîtier et les poussoirs ronds restent hérités des chronographes des années 1940.",
      "next": "La multiplication des fonctions prépare les cadrans instrumentaux des années 1960.",
      "note": ""
    },
    {
      "name": "Omega Seamaster",
      "file": "Omega Seamaster ca. 1960.jpg",
      "period": "vers 1960 — transition",
      "typical": "Boîtier acier polyvalent, index simples et étanchéité plus crédible : la montre habillée commence à devenir une montre de tous les jours.",
      "heritage": "Le cadran clair et la finesse restent profondément années 1950.",
      "next": "L’acier, la robustesse et le dessin plus fonctionnel annoncent très clairement les années 1960.",
      "note": ""
    }
  ],
  "1960": [
    {
      "name": "Omega Seamaster",
      "file": "Omega Seamaster ca. 1960.jpg",
      "period": "vers 1960",
      "typical": "Acier, cadran clair très lisible et boîtier polyvalent : la montre sportive élégante devient un standard.",
      "heritage": "Elle garde les proportions mesurées et les index appliqués des années 1950.",
      "next": "Sa robustesse et son aspect plus utilitaire annoncent l’explosion des montres-outils de la décennie.",
      "note": ""
    },
    {
      "name": "Enicar Ultrasonic « Cioccolatone »",
      "file": "1961 Enicar Ultrasonic gold-plated \"Cioccolatone\" design.jpg",
      "period": "1961",
      "typical": "Boîtier carré/coussin plus large et présence graphique forte : on commence à sortir franchement du petit rond classique.",
      "heritage": "La finition dorée et le cadran habillé restent hérités des années 1950.",
      "next": "La masse du boîtier et sa géométrie annoncent les coussins et TV cases des années 1970.",
      "note": ""
    },
    {
      "name": "Tissot Visodate",
      "file": "Tissot Visodate, anni '60.jpg",
      "period": "années 1960",
      "typical": "Date visible, index bâtons et boîtier acier : la montre de ville devient plus pratique et plus moderne.",
      "heritage": "Elle conserve la finesse et le cadran argenté des dress watches des années 1950.",
      "next": "La date et les lignes plus droites annoncent les montres jour-date omniprésentes des années 1970.",
      "note": ""
    },
    {
      "name": "Tissot Seastar Visodate",
      "file": "Tissot Seastar Visodate automatico, anni '60.jpg",
      "period": "années 1960",
      "typical": "Automatique, date et vocation plus robuste : la montre habillée absorbe des fonctions autrefois réservées aux montres techniques.",
      "heritage": "Les index fins et la sobriété du cadran restent cinquante.",
      "next": "Le mélange élégance/robustesse annonce les sport-chic et bracelets intégrés des années 1970.",
      "note": ""
    },
    {
      "name": "ARSA manuel",
      "file": "ARSA a carica manuale anni 60 circa.jpg",
      "period": "années 1960",
      "typical": "Cadran simple, index droits et boîtier rond sans excès : un bon exemple du modernisme discret de la décennie.",
      "heritage": "Le remontage manuel et le diamètre contenu sont encore dans la continuité des années 1950.",
      "next": "La géométrie plus franche des index prépare les cadrans graphiques des années 1970.",
      "note": ""
    },
    {
      "name": "Raketa militaire",
      "file": "Raketa soviet-era military watch.jpg",
      "period": "années 1960",
      "typical": "Cadran très lisible, boîtier utilitaire et esthétique fonctionnelle : la montre-outil se décline dans de nombreux pays.",
      "heritage": "Le diamètre et la construction simple prolongent les field watches des années 1940-50.",
      "next": "Le nylon, la robustesse et la forte identité graphique annoncent les tool watches très présentes dans les années 1970.",
      "note": ""
    },
    {
      "name": "Saturn soviétique",
      "file": "Сатурн часы, 1960-е.jpg",
      "period": "années 1960",
      "typical": "Cadran clair, index très dessinés et boîtier à la géométrie plus affirmée : le style devient moins conservateur.",
      "heritage": "La taille et la structure restent celles d’une montre habillée des années 1950.",
      "next": "Les formes plus épaisses et graphiques annoncent la liberté de dessin des années 1970.",
      "note": ""
    },
    {
      "name": "Vostok Amphibia",
      "file": "Часы Восток-Амфибия, сделано в СССР.jpg",
      "period": "fin des années 1960",
      "typical": "Boîtier de plongée, lunette tournante et étanchéité : la fonction sportive impose une nouvelle silhouette.",
      "heritage": "Elle hérite de la recherche de robustesse et de lisibilité des montres militaires précédentes.",
      "next": "Le volume du boîtier et l’usage de la couleur sur la lunette annoncent les plongeuses très expressives des années 1970.",
      "note": ""
    },
    {
      "name": "Bulova Accutron 214",
      "file": "Vintage Bulova Accutron Men's Wrist Watch, Date Code M3 (1963), The Watch That Hums, Model 214, The First Model Of Accutron Watches (18413120563).jpg",
      "period": "1963",
      "typical": "Technologie à diapason : la précision électronique apparaît tout en conservant l’affichage analogique classique.",
      "heritage": "Le boîtier et les index restent visuellement proches d’une montre mécanique des années 1950.",
      "next": "L’électronique prépare directement la révolution quartz des années 1970.",
      "note": ""
    },
    {
      "name": "Seiko Astron 35A",
      "file": "Seiko Astron.jpg",
      "period": "1969",
      "typical": "Première montre quartz commercialisée : techniquement révolutionnaire, mais volontairement présentée dans un boîtier doré encore très classique.",
      "heritage": "Son apparence reste proche d’une dress watch haut de gamme des années 1960.",
      "next": "Son mouvement quartz annonce la transformation totale du marché dans les années 1970 et 1980.",
      "note": ""
    }
  ],
  "1970": [
    {
      "name": "Pulsar P4 Time Computer",
      "file": "Pulsar P4 Time Computer 3215-2 LED display watch circa 1975.png",
      "period": "vers 1975",
      "typical": "Affichage LED rouge, façade sombre et boîtier-bracelet très intégré : le cadran traditionnel disparaît complètement.",
      "heritage": "La fascination pour l’électronique vient des Accutron et premières quartz des années 1960.",
      "next": "L’affichage numérique annonce les LCD légères et bon marché des années 1980.",
      "note": ""
    },
    {
      "name": "Bulova Computron",
      "file": "Vintage Bulova Computron Digital Quartz Watch With Matching Band, Red LED Display, Goldtone Finish, Circa 1976 (26810030187).jpg",
      "period": "1976",
      "typical": "Boîtier asymétrique de type driver, LED latérale et bracelet intégré : le design assume une rupture totale avec la montre ronde.",
      "heritage": "La finition dorée garde un lien avec le luxe traditionnel des décennies précédentes.",
      "next": "Le boîtier conceptuel et l’électronique préfigurent la montre-tech objet de mode des années 1980.",
      "note": ""
    },
    {
      "name": "Timeton digital",
      "file": "Digitaluhr Timeton 1979.JPG",
      "period": "1979",
      "typical": "LCD lisible en permanence, boîtier rectangulaire et fonctions numériques : la montre devient un petit appareil électronique.",
      "heritage": "Elle reprend la logique digitale née avec les LED du milieu des années 1970.",
      "next": "La simplicité de l’affichage et le coût réduit annoncent directement les Casio mass-market des années 1980.",
      "note": ""
    },
    {
      "name": "Lucien Piccard DSM LCD",
      "file": "Lucien Piccard DSM LCD Watch.jpg",
      "period": "années 1970",
      "typical": "Écran LCD encadré par un boîtier encore bijou : électronique et codes de luxe coexistent.",
      "heritage": "Les finitions métalliques et le bracelet travaillé viennent de la montre habillée traditionnelle.",
      "next": "Le LCD devient la norme numérique des années 1980, souvent dans des boîtiers plus légers et plastiques.",
      "note": ""
    },
    {
      "name": "Zenith TimeCommand",
      "file": "Vintage Zenith Swiss-Made TimeComand Watch, Quartz Movement, Analog Time With LED Digital Readout, Souvenir Of The 1977 NHL All Star Game , Back Engraved Peter McNab, Bruins (29642324957).jpg",
      "period": "1977",
      "typical": "Affichage hybride analogique + LED : l’industrie expérimente avant que les formats ne se stabilisent.",
      "heritage": "Les aiguilles et le cadran conservent une lecture traditionnelle héritée des années 1960.",
      "next": "L’hybridation annonce les ana-digi et montres multifonctions des années 1980-90.",
      "note": ""
    },
    {
      "name": "Aquadive Time-Depth",
      "file": "1972 Aquadive Time-Depth wrist watch.jpg",
      "period": "1972",
      "typical": "Boîtier massif de plongeuse/instrument, cadran très fonctionnel et présence technique forte : le volume devient un élément de style.",
      "heritage": "L’ADN de plongeuse vient directement des montres-outils des années 1960.",
      "next": "Les volumes protecteurs et la technicité annoncent les grandes montres sport des années 1980 puis 2000.",
      "note": ""
    },
    {
      "name": "Tissot PR 516 GL",
      "file": "Tissot Armbanduhr Automatic PR 516 GL (1972).jpg",
      "period": "1972",
      "typical": "Boîtier coussin et bracelet intégré : l’objet se pense désormais comme une seule architecture continue.",
      "heritage": "Le cadran analogique et l’automatique restent issus de la tradition mécanique des années 1960.",
      "next": "Le bracelet intégré deviendra un code sport-chic majeur, réinterprété dans les décennies suivantes.",
      "note": ""
    },
    {
      "name": "ARSA coussin dégradé",
      "file": "ARSA a carica manuale con cassa a cuscino e quadrante degradé, anni '70 circa.jpg",
      "period": "années 1970",
      "typical": "Caisse coussin, cadran dégradé et proportions plus larges : trois marqueurs visuels très typiques de la décennie.",
      "heritage": "Le remontage manuel et les index restent techniquement classiques.",
      "next": "Le traitement couleur et la simplification des formes annoncent la montre mode des années 1980.",
      "note": ""
    },
    {
      "name": "Omega Seamaster automatique",
      "file": "Omega Seamaster automatico ref. 166.087, anni Settanta.jpg",
      "period": "années 1970",
      "typical": "Boîtier plus massif, angles plus francs et cadran très géométrique : même la montre suisse traditionnelle adopte le langage seventies.",
      "heritage": "L’automatique et la vocation polyvalente viennent des Seamaster des années 1950-60.",
      "next": "La simplification de la carrure prépare les quartz minces et intégrées des années 1980.",
      "note": ""
    },
    {
      "name": "Ancre Antishoc",
      "file": "1970s Watch Ancre Antishoc stainless steel back antmagnetic (51878890718).jpg",
      "period": "années 1970",
      "typical": "Montre mécanique populaire à boîtier large et dessin simple : les formes audacieuses ne sont plus réservées au haut de gamme.",
      "heritage": "Le cadran analogique et les index bâtons prolongent la normalisation des années 1960.",
      "next": "La démocratisation du design prépare l’explosion des montres quartz accessibles des années 1980.",
      "note": ""
    }
  ],
  "1980": [
    {
      "name": "Swatch GB101",
      "file": "Swatch GB101.jpg",
      "period": "1983",
      "typical": "Boîtier plastique monobloc, cadran graphique et construction simplifiée : la montre devient un produit de mode industriel assumé.",
      "heritage": "La couleur et la liberté de design viennent des expérimentations des années 1970.",
      "next": "Le principe de collection, de séries et de renouvellement rapide annonce la montre-accessoire des années 1990.",
      "note": ""
    },
    {
      "name": "Prototype Swatch",
      "file": "Swatch proto 1981.jpg",
      "period": "1981",
      "typical": "Réduction du nombre de pièces, plastique et géométrie très simple : l’objectif est autant industriel qu’esthétique.",
      "heritage": "Le quartz et le minimalisme électronique sont hérités de la décennie précédente.",
      "next": "Cette logique de produit accessible et design ouvrira la voie aux collections massives des années 1990.",
      "note": ""
    },
    {
      "name": "Swatch 1985",
      "file": "Swatch-1985 hg.jpg",
      "period": "1985",
      "typical": "Couleurs franches, cadran comme support graphique et bracelet plastique : l’horlogerie assume pleinement la culture pop.",
      "heritage": "Les palettes fortes prolongent les cadrans colorés des années 1970.",
      "next": "L’idée de montre identitaire, presque vestimentaire, s’amplifiera dans les années 1990.",
      "note": ""
    },
    {
      "name": "Casio AX-1",
      "file": "Casio AX-1.jpg",
      "period": "années 1980",
      "typical": "Boîtier rectangulaire, LCD et boutons multiples : l’esthétique est directement dictée par l’électronique et les fonctions.",
      "heritage": "Il descend directement des LCD apparus à la fin des années 1970.",
      "next": "La miniaturisation et les fonctions multiples annoncent les databanks, radio-pilotées et wearables ultérieurs.",
      "note": ""
    },
    {
      "name": "Casio TC500",
      "file": "Casio TC500 Touch Sensor Watch.jpg",
      "period": "1983",
      "typical": "Capteur tactile sur le verre : l’interaction avec la montre dépasse déjà le simple poussoir mécanique.",
      "heritage": "Le format LCD carré reste typiquement issu des digitales des années 1970.",
      "next": "L’interface tactile préfigure très directement les montres connectées des années 2010.",
      "note": ""
    },
    {
      "name": "Casio CA-502",
      "file": "Casio CA-502 (1984) (48403055572).jpg",
      "period": "1984",
      "typical": "Clavier calculatrice, LCD et bracelet métal : la montre devient un terminal personnel miniature.",
      "heritage": "L’affichage et la forme rectangulaire viennent de la révolution digitale des années 1970.",
      "next": "La concentration de fonctions annonce les montres databank des années 1990 puis les smartwatches.",
      "note": ""
    },
    {
      "name": "Piratron LCD",
      "file": "LCD-Uhr Piratron 1985.jpg",
      "period": "1985",
      "typical": "Digital très lisible, boîtier simple et électronique standardisée : le quartz est désormais complètement quotidien.",
      "heritage": "La technologie est l’aboutissement des expérimentations LED/LCD des années 1970.",
      "next": "La banalisation de l’électronique prépare une décennie 1990 où le quartz devient invisible parce qu’omniprésent.",
      "note": ""
    },
    {
      "name": "Tissot RockWatch",
      "file": "Tissot Rockwatch, circa 1985.jpg",
      "period": "vers 1985",
      "typical": "Boîtier en pierre et design conceptuel : la matière elle-même devient le sujet de la montre.",
      "heritage": "L’expérimentation de matériaux et de formes prolonge la liberté créative des années 1970.",
      "next": "Cette logique de design-objet annonce les collections lifestyle et les séries limitées des années 1990-2000.",
      "note": ""
    },
    {
      "name": "Breil quartz sport-chic",
      "file": "Breil al quarzo, metà anni '80 circa, omaggio all'Audemars Piguet Royal Oak..jpg",
      "period": "milieu des années 1980",
      "typical": "Bracelet intégré, lunette géométrique et quartz : les codes luxueux des années 1970 sont démocratisés par l’électronique.",
      "heritage": "Le bracelet intégré vient directement du sport-chic seventies.",
      "next": "La combinaison métal/quartz et dessin affirmé restera très présente dans les années 1990.",
      "note": ""
    },
    {
      "name": "Omega Seamaster quartz Séoul",
      "file": "Omega Seamaster crono al quarzo celebrativo delle Olimpiadi di Seoul del 1988 in cui Omega ha ricoperto il ruolo di cronometrista ufficiale.jpg",
      "period": "1988",
      "typical": "Chronographe quartz sportif, fonctions nombreuses et esthétique très instrumentale : le quartz est aussi haut de gamme.",
      "heritage": "La vocation sport/outil vient des chronographes des années 1960-70.",
      "next": "Le mélange technique + prestige prépare les grandes montres sport des années 1990-2000.",
      "note": ""
    }
  ],
  "1990": [
    {
      "name": "Tissot PRX",
      "file": "Tissot PRX dei primi anni '90.jpg",
      "period": "début des années 1990",
      "typical": "Bracelet intégré, boîtier plat et quartz : le sport-chic des années 1970 est devenu plus fin et plus rationnel.",
      "heritage": "L’architecture intégrée vient directement des années 1970-80.",
      "next": "La sobriété de surface et les proportions contenues annoncent le retour néo-vintage des années 2010.",
      "note": ""
    },
    {
      "name": "Swatch Autoquarz",
      "file": "Swatch Swiss Autoquarz, 1998.jpg",
      "period": "1998",
      "typical": "La montre populaire réintroduit une dimension mécanique/énergétique dans un univers dominé par le quartz.",
      "heritage": "Le boîtier coloré et l’esprit ludique viennent des Swatch des années 1980.",
      "next": "Le regain d’intérêt pour le fonctionnement mécanique annonce la renaissance horlogère des années 2000.",
      "note": ""
    },
    {
      "name": "Swatch SPMZ105",
      "file": "Swatch Uhr.jpg",
      "period": "1997",
      "typical": "Design, packaging et série deviennent aussi importants que la fonction horaire : la montre est pleinement un objet culturel.",
      "heritage": "Elle prolonge la logique mode et collection de la Swatch des années 1980.",
      "next": "Cette approche de marque/lifestyle annonce les collaborations et micro-séries des années 2000-2010.",
      "note": ""
    },
    {
      "name": "Tissot Ceraten",
      "file": "Tissot Ceraten, fine anni '80-primi anni '90.jpg",
      "period": "fin 1980 / début 1990",
      "typical": "Céramique, lignes très lisses et bracelet intégré : le matériau high-tech donne une esthétique plus froide et minimaliste.",
      "heritage": "La géométrie et le quartz viennent des années 1980.",
      "next": "La céramique technique deviendra un matériau majeur du haut de gamme des années 2000.",
      "note": ""
    },
    {
      "name": "Mondia Mistral Moonphase",
      "file": "Mondia Mistral Moonphase al quarzo, fine anni '80 - inizio anni '90.jpg",
      "period": "fin 1980 / début 1990",
      "typical": "Le quartz se pare de complications visuelles classiques comme la phase de lune : technologie moderne, apparence patrimoniale.",
      "heritage": "Le quartz et les boîtiers fins restent typiquement années 1980.",
      "next": "Le retour des codes historiques annonce la vague néo-vintage et la renaissance mécanique des années 2000.",
      "note": ""
    },
    {
      "name": "Chronoswiss",
      "file": "Chronoswiss 1989.jpg",
      "period": "1989 — repère de transition",
      "typical": "Boîtier classique, cadran très horloger et mécanique mise en avant : l’amateur recommence à valoriser le mouvement et l’artisanat.",
      "heritage": "La taille reste relativement contenue et le dessin s’oppose volontairement au plastique/quartz des années 1980.",
      "next": "Cette posture patrimoniale devient l’un des grands moteurs du renouveau mécanique des années 1990-2000.",
      "note": ""
    },
    {
      "name": "Poljot Buran",
      "file": "Before-and-after comparison of photo retouche on Poljot Buran chronograph wristwatch from about 1990.jpg",
      "period": "vers 1990",
      "typical": "Chronographe mécanique au dessin classique : un bon contrepoint au quartz dominant, révélateur de la persistance des mouvements mécaniques.",
      "heritage": "La construction s’inscrit dans la continuité des chronographes utilitaires des décennies précédentes.",
      "next": "La redécouverte du chronographe mécanique annonce le marché collectionneur des années 2000.",
      "note": ""
    },
    {
      "name": "Swatch Irony",
      "file": "Swatch Irony da donna, fine anni '90 - inizio anni 2000.jpg",
      "period": "fin 1990 / début 2000",
      "typical": "Le langage Swatch quitte le tout-plastique pour le métal : la montre mode cherche plus de perception de qualité.",
      "heritage": "La logique de collection et le quartz viennent des années 1980-90.",
      "next": "Le métal, l’épaisseur et le look plus premium annoncent les montres lifestyle des années 2000.",
      "note": ""
    },
    {
      "name": "Junghans MEGA 1",
      "file": "Junghans-MEGA1-watch.jpg",
      "period": "1990",
      "typical": "Première montre-bracelet radio-pilotée : la précision vient désormais d’un signal externe, sans modifier radicalement l’usage quotidien.",
      "heritage": "Elle s’appuie sur la maturité du quartz et de l’électronique des années 1980.",
      "next": "La connexion à une infrastructure externe annonce les objets synchronisés puis les smartwatches.",
      "note": ""
    },
    {
      "name": "Casio F-91W",
      "file": "Casio f91w digital watch.png",
      "period": "1989, icône des années 1990",
      "typical": "Ultra simple, légère, fiable et bon marché : la digitale devient un objet universel plutôt qu’un gadget futuriste.",
      "heritage": "Son LCD et son boîtier résine sont l’héritage direct des années 1980.",
      "next": "Sa logique fonctionnelle minimale cohabitera avec les montres sport plus massives des années 2000.",
      "note": ""
    }
  ],
  "2000": [
    {
      "name": "Seiko quartz",
      "file": "Seiko watch.jpg",
      "period": "achetée en 2004",
      "typical": "Montre quartz de ville très rationnelle : lisibilité, faible entretien et boîtier acier sans extravagance.",
      "heritage": "Elle prolonge la domination du quartz installée dans les années 1980-90.",
      "next": "La sobriété fonctionnelle annonce le retour à des designs plus simples et néo-vintage dans les années 2010.",
      "note": ""
    },
    {
      "name": "Festina",
      "file": "Festina watch.jpg",
      "period": "2006",
      "typical": "Montre sport/lifestyle à présence plus forte : bracelets métal, cadrans chargés et diamètre accru deviennent courants.",
      "heritage": "Le quartz sportif et les fonctions chronographe viennent des années 1990.",
      "next": "Le goût des montres imposantes prépare le pic des grandes tailles avant le retour progressif à des diamètres plus contenus.",
      "note": ""
    },
    {
      "name": "Casio G-Shock GW-056E",
      "file": "2006090201 Casio-G-shock.Mod.3017-GW-056E 2006.jpg",
      "period": "2006",
      "typical": "Résine, protection massive et fonctions électroniques : la robustesse devient un langage esthétique complet.",
      "heritage": "L’ADN G-Shock vient directement des années 1980 et de la montre digitale utilitaire.",
      "next": "La fonction connectée/solaire/radio-pilotée annonce les montres techniques intelligentes des années 2010.",
      "note": ""
    },
    {
      "name": "Fossil",
      "file": "Wristwatch on hand.JPG",
      "period": "2007",
      "typical": "Montre mode sur bracelet métal, boîtier généreux et présence visuelle forte : l’horlogerie devient un accessoire de style grand public.",
      "heritage": "Elle reprend la logique lifestyle des années 1990.",
      "next": "L’importance du design de marque prépare les collaborations, micro-marques et marketing communautaire des années 2010.",
      "note": ""
    },
    {
      "name": "BRM Birotor",
      "file": "BRM BIROTOR.jpg",
      "period": "2008",
      "typical": "Mécanique volontairement spectaculaire, construction visible et design industriel : le mouvement redevient un argument esthétique majeur.",
      "heritage": "Cela prolonge la renaissance mécanique amorcée dans les années 1990.",
      "next": "La mise en scène du mécanisme annonce la haute horlogerie contemporaine et les micro-marques techniques.",
      "note": ""
    },
    {
      "name": "Roman Watch",
      "file": "Roman Watch.jpg",
      "period": "2008",
      "typical": "Montre classique de ville, chiffres romains et cadran traditionnel : au milieu des montres XXL, le classicisme reste très présent.",
      "heritage": "Le vocabulaire reprend directement les dress watches historiques.",
      "next": "Cette continuité facilite le grand retour des codes vintage et des petits diamètres dans les années 2010.",
      "note": ""
    },
    {
      "name": "Casio titane",
      "file": "Ti covered watches.jpg",
      "period": "2006",
      "typical": "Titane, bracelet intégré et quartz : les matériaux techniques deviennent accessibles au quotidien.",
      "heritage": "Le quartz multifonction et le métal intégré viennent des années 1980-90.",
      "next": "La recherche de légèreté et de matériaux prépare les wearables et montres sport techniques des années 2010.",
      "note": ""
    },
    {
      "name": "Breitling Aerospace Avantage",
      "file": "Breitling Aerospace Avantage.jpg",
      "period": "années 2000",
      "typical": "Ana-digi, titane et fonctions professionnelles : la montre instrument devient plus grande et plus sophistiquée.",
      "heritage": "Elle hérite des ana-digi et quartz haut de gamme des années 1980-90.",
      "next": "La densité fonctionnelle annonce le terrain sur lequel les smartwatches entreront en concurrence.",
      "note": ""
    },
    {
      "name": "Omega Planet Ocean",
      "file": "Omega Seamaster Planet Ocean (16251735477).jpg",
      "period": "famille lancée en 2005",
      "typical": "Plongeuse très robuste, boîtier épais, lunette marquée et grande présence : l’esthétique tool watch est volontairement amplifiée.",
      "heritage": "Elle reprend les codes des plongeuses des années 1960-70.",
      "next": "La réinterprétation patrimoniale annonce la vague heritage et néo-vintage des années 2010.",
      "note": ""
    },
    {
      "name": "Tissot T-Touch",
      "file": "Tissot T-Touch.jpg",
      "period": "icône des années 2000",
      "typical": "Verre tactile, affichage analogique + digital et capteurs : la montre classique absorbe des interactions électroniques avancées.",
      "heritage": "Elle hérite des ana-digi et montres calculatrices des années 1980-90.",
      "next": "Le geste tactile et les capteurs annoncent directement les smartwatches de la décennie suivante.",
      "note": ""
    }
  ],
  "2010": [
    {
      "name": "Apple Watch",
      "file": "Apple Watch.jpg",
      "period": "2015",
      "typical": "Écran intégral, interface tactile, notifications et capteurs : la montre devient une extension du smartphone.",
      "heritage": "Elle reprend les idées de tactile, de synchronisation et de capteurs expérimentées depuis les années 1980-2000.",
      "next": "Elle ouvre une branche durable où logiciel, santé et services deviennent aussi importants que l’objet horloger.",
      "note": ""
    },
    {
      "name": "Pebble Time",
      "file": "Pebble Time front.jpg",
      "period": "2015",
      "typical": "Écran e-paper, notifications et autonomie pensée comme un compromis : la smartwatch cherche encore son langage propre.",
      "heritage": "Le boîtier rectangulaire et l’affichage digital rappellent les montres électroniques des années 1980.",
      "next": "Le principe d’écosystème d’applications annonce la maturité des plateformes connectées.",
      "note": ""
    },
    {
      "name": "Alcatel Smartwatch",
      "file": "Alcatel Smartwatch.jpg",
      "period": "2015",
      "typical": "Écran numérique dans une silhouette ronde : tentative de concilier montre traditionnelle et interface connectée.",
      "heritage": "La forme ronde hérite directement de l’horlogerie classique.",
      "next": "Cette hybridation devient un standard pour de nombreuses smartwatches contemporaines.",
      "note": ""
    },
    {
      "name": "Lenovo Smartwatch",
      "file": "LenovoWatch.jpg",
      "period": "2015",
      "typical": "Design de montre classique avec composant numérique : la décennie expérimente plusieurs façons de cacher la technologie.",
      "heritage": "Les proportions et le cadran s’inspirent des montres mécaniques traditionnelles.",
      "next": "L’intégration discrète de fonctions numériques annonce les hybrides connectées actuelles.",
      "note": ""
    },
    {
      "name": "Nomos Metro",
      "file": "Nomos Glashütte Metro.jpg",
      "period": "années 2010",
      "typical": "Petit diamètre relatif, cadran très aéré et minimalisme graphique : contrepoint net à la course aux grandes tailles des années 2000.",
      "heritage": "La pureté formelle reprend des codes du modernisme des années 1950-60.",
      "next": "Elle participe au retour durable vers des proportions plus contenues et des designs sobres.",
      "note": ""
    },
    {
      "name": "Nomos Tangente neomatik 41 Update",
      "file": "Nomos Glashütte Tangente neomatik 41 Update.jpg",
      "period": "fin des années 2010",
      "typical": "Mécanique fine, typographie minimaliste et complication intégrée discrètement : le mouvement traditionnel est présenté avec un design contemporain.",
      "heritage": "Le langage Bauhaus et la finesse renvoient aux montres habillées du milieu du XXe siècle.",
      "next": "Cette synthèse patrimoine + modernité devient un axe majeur des marques indépendantes et micro-marques.",
      "note": ""
    },
    {
      "name": "G-Shock moderne",
      "file": "G-Shock.jpg",
      "period": "années 2010",
      "typical": "La robustesse extrême reste assumée visuellement : gros volumes, protections et lecture digitale.",
      "heritage": "L’ADN est directement celui des premières G-Shock des années 1980.",
      "next": "L’ajout progressif de solaire, radio, Bluetooth et capteurs rapproche la tool watch de la smartwatch.",
      "note": ""
    },
    {
      "name": "Mondia Campus",
      "file": "Mondia Campus, anni 2010.jpg",
      "period": "années 2010",
      "typical": "Montre analogique simple, lisible et rétro : le vintage redevient une référence esthétique explicite.",
      "heritage": "Les index et proportions font écho aux montres de ville des années 1950-60.",
      "next": "Cette relecture historique annonce la multiplication des rééditions fidèles et des petites tailles dans les années 2020.",
      "note": ""
    },
    {
      "name": "Breil Manta quartz",
      "file": "Breil Manta al quarzo, metà anni 2010.jpg",
      "period": "milieu des années 2010",
      "typical": "Montre sport-lifestyle encore assez imposante : les années 2010 ne rompent pas immédiatement avec les volumes des années 2000.",
      "heritage": "Le boîtier massif et le quartz sportif prolongent les années 2000.",
      "next": "En parallèle, la tendance opposée vers des dimensions plus petites prépare la diversité actuelle du marché.",
      "note": ""
    },
    {
      "name": "Breitling Superocean II 36",
      "file": "Breitling Superocean II 36 - 2017.jpg",
      "period": "2017",
      "typical": "Plongeuse sportive dans un diamètre de 36 mm : exemple parlant du retour à des proportions plus mesurées sans abandonner les codes tool watch.",
      "heritage": "Lunette, étanchéité et lecture forte viennent des plongeuses des années 1960-70.",
      "next": "Le petit diamètre anticipe la normalisation actuelle des formats 36–39 mm, y compris sur des montres sportives.",
      "note": ""
    }
  ]
};

  // Lecture experte : les codes de style se chevauchent entre décennies.
  // Une datation solide croise toujours esthétique, référence de boîte, calibre,
  // numéro de série, marquages de cadran et cohérence des composants.
  const HISTORY_ERA_EXPERT = {
    '1940': {
      display: "La petite seconde reste extrêmement courante parce qu’elle découle directement de l’architecture traditionnelle du rouage : la quatrième roue porte naturellement la seconde à 6 h. La seconde centrale existe déjà, notamment sur des montres militaires et techniques, mais elle n’est pas encore devenue la présentation banale qu’elle sera ensuite.",
      case: "Les diamètres masculins restent généralement contenus. Les boîtiers sont ronds, relativement fins, avec des cornes encore assez individualisées : droites, goutte, ogive ou légèrement arquées. Le plexiglas bombé permet une lunette fine mais donne beaucoup de volume visuel au cadran.",
      dial: "Sur les montres militaires, chiffres arabes, chemin de fer et matière luminescente dominent. Sur les civiles, on rencontre encore volontiers chiffres mixtes, cadrans deux tons, aiguilles feuille ou seringue et petite seconde. Les index appliqués commencent néanmoins à alléger le cadran.",
      movement: "Le remontage manuel domine largement. Les protections antichoc se diffusent mais ne sont pas universelles. La précision et la facilité d’entretien priment souvent sur la minceur ou la complication.",
      transition: "Vers la fin de la décennie, l’étanchéité, l’automatique et la seconde centrale déplacent progressivement la montre masculine de la logique 'petite montre habillée' vers celle de la montre quotidienne polyvalente des années 1950."
    },
    '1950': {
      display: "La seconde centrale devient progressivement la lecture moderne par défaut, particulièrement sur les automatiques, mais la petite seconde reste parfaitement normale sur de nombreux calibres manuels hérités des années 1930–40. La présence d’une petite seconde ne suffit donc absolument pas à dater une montre des années 1940.",
      case: "Les boîtiers ronds de 33 à 36 mm sont fréquents. Les cornes deviennent un terrain de style : facettées, lyre, 'bombe', droites ou très effilées. Une lunette étroite et un plexi fortement bombé donnent souvent un grand cadran pour un diamètre pourtant modeste.",
      dial: "C’est l’âge des cadrans argentés, crème ou champagne, des index appliqués et des aiguilles dauphine. Les chiffres arabes complets reculent sur la montre habillée au profit d’un graphisme plus léger. Les guichets de date se diffusent mais restent encore une vraie information de design.",
      movement: "L’automatique passe du statut de spécialité à celui de proposition majeure. Les systèmes bumper coexistent avec les rotors à rotation complète. Les familles manuelles éprouvées restent toutefois omniprésentes, surtout dans les montres fines et simples.",
      transition: "À la fin des années 1950, les index bâtons se rectifient, les cornes se tendent, l’acier progresse et les fonctions 'outil' deviennent plus lisibles : on entre visuellement dans le vocabulaire des années 1960."
    },
    '1960': {
      display: "La seconde centrale est désormais dominante sur la montre quotidienne automatique et sur de nombreuses montres-outils. Une petite seconde sur une trois-aiguilles du début des années 1960 est donc souvent un héritage technique d’un calibre manuel plus ancien plutôt qu’un signe stylistique spécifiquement 'sixties'. Les chronographes, eux, conservent naturellement leurs compteurs subsidiaires.",
      case: "Le début de décennie reste très rond et mesuré, mais les cornes sont souvent plus tendues et géométriques qu’au début des années 1950. En avançant vers 1967–69, tonneau, coussin, carrures épaissies et premiers dessins bracelet-boîtier plus continus annoncent déjà les années 1970.",
      dial: "Index bâtons, cadrans argentés soleillés ou mats, aiguilles droites et typographie plus rationnelle dominent la montre civile. Sur les montres-outils, contraste, lunette fonctionnelle, échelles et matière lumineuse prennent le pas sur la décoration.",
      movement: "Le rotor automatique à rotation complète est devenu banal, mais le manuel reste très présent. Les calibres électriques à diapason puis le quartz arrivent comme ruptures techniques majeures. La fréquence et la précision deviennent des arguments commerciaux de premier plan.",
      transition: "La fin de la décennie est cruciale : chronographe automatique, électronique, quartz, boîtiers plus épais et bracelets intégrés apparaissent avant 1970. Beaucoup de montres de 1968–69 ont donc déjà l’air 'années 70'."
    },
    '1970': {
      display: "Jour-date, seconde centrale, chronographes automatiques et quartz analogiques coexistent avec LED puis LCD. Le changement n’est pas seulement esthétique : l’affichage lui-même devient un terrain d’innovation, et le saut d’une seconde des quartz finira par devenir un signe immédiatement reconnaissable.",
      case: "Coussin, tonneau, TV case et carrure monobloc gagnent du terrain. Les surfaces brossées deviennent importantes et les arêtes séparent souvent plusieurs plans de finition. Le bracelet commence fréquemment à prolonger le boîtier au lieu d’être un simple accessoire fixé entre deux cornes isolées.",
      dial: "Couleurs fumées, dégradés, bleu, brun, vert, orange et typographies épaisses apparaissent beaucoup plus franchement. Les index peuvent être larges, les réhauts plus présents, et la date/jour-date s’intègre au graphisme général.",
      movement: "Le mécanique ne disparaît pas : automatique et chronographe automatique progressent encore au début de la décennie. Mais la miniaturisation du quartz, puis l’industrialisation du LCD, changent brutalement le rapport précision/coût/épaisseur.",
      transition: "En fin de décennie, la recherche de finesse et de simplification électronique prépare les années 1980 : boîtiers quartz plus minces, bracelets métalliques intégrés, écrans LCD permanents et production de masse."
    },
    '1980': {
      display: "Le quartz analogique est devenu ordinaire et le LCD n’est plus une curiosité. Chronomètre, alarme, calculatrice et fonctions mémoire transforment la montre digitale en petit instrument électronique porté au poignet.",
      case: "Deux directions coexistent : ultra-fin et habillé d’un côté, résine protectrice et volume fonctionnel de l’autre. Le métal doré, le bicolore et les bracelets intégrés donnent aussi une signature très identifiable aux quartz habillées.",
      dial: "Le cadran peut devenir extrêmement minimal ou, au contraire, disparaître derrière un écran. Swatch fait du cadran, du bracelet et de la couleur un seul objet graphique, alors que G-Shock fait du boîtier de protection une partie visible du design.",
      movement: "Le coût et la fiabilité du quartz changent l’économie de la montre. La construction peut être pensée pour l’assemblage automatisé, avec moins de pièces et moins d’opérations manuelles. Le mécanique devient beaucoup moins central dans l’entrée et le milieu de gamme.",
      transition: "À la fin des années 1980, le quartz est acquis. La décennie suivante va donc chercher autre chose : retour du mécanique comme objet de désir, design plus sobre et premiers discours patrimoniaux."
    },
    '1990': {
      display: "Le quartz reste massif mais cesse d’être l’unique symbole de modernité. Le mécanique réapparaît comme signe de tradition et de valeur, tandis que le radio-pilotage et l’Autoquartz montrent que l’innovation électronique continue.",
      case: "Les proportions sont souvent plus sages que dans les années 2000 : 34–39 mm reste très courant. Les boîtiers acier simples, les lunettes polies et les bracelets métalliques à maillons fins donnent un aspect plus neutre et quotidien.",
      dial: "Minimalisme, noir, blanc, bleu sombre et typographies nettes remplacent en partie l’exubérance seventies/eighties. Les chronographes restent cependant très présents, notamment dans le sport.",
      movement: "La décennie juxtapose quartz mûr, mécanique relancé, systèmes hybrides et radio-pilotage. Cette pluralité est importante : une montre des années 1990 ne se date plus seulement par sa technologie.",
      transition: "Le retour du prestige mécanique et la montée du sport de luxe préparent directement les années 2000, où diamètre, épaisseur, complications visibles et identité de marque vont fortement augmenter."
    },
    '2000': {
      display: "La lisibilité devient souvent spectaculaire : grandes aiguilles, grands chiffres, écrans techniques ou cadrans multicouches. Le chronographe et la plongeuse sont des archétypes très visibles de la décennie.",
      case: "Le diamètre augmente nettement et 40–44 mm devient banal dans de nombreuses familles masculines. L’épaisseur est assumée ; protège-couronnes, lunettes massives, poussoirs et caoutchouc donnent un aspect instrumental.",
      dial: "Les cadrans gagnent en relief : index appliqués épais, réhauts, sous-compteurs creusés, textures et Super-LumiNova abondante. Le design cherche souvent l’impact immédiat plutôt que la discrétion.",
      movement: "Quartz sophistiqué, radio-pilotage, solaire, tactile et mécanique haut de gamme coexistent. Côté mécanique, le fond transparent et la communication sur le calibre deviennent beaucoup plus fréquents.",
      transition: "À la fin des années 2000, deux réactions se préparent : la smartwatch transforme la fonction de l’objet, tandis que la montre mécanique commence à revenir vers des proportions et codes plus historiques."
    },
    '2010': {
      display: "L’écran connecté devient un type de montre à part entière, mais le cadran analogique connaît simultanément un retour aux codes historiques. Les deux univers évoluent en parallèle plutôt que l’un remplaçant complètement l’autre.",
      case: "Après les très grands diamètres des années 2000, le marché mécanique revient progressivement vers 36–40 mm. Les cornes plus courtes, les boîtiers inspirés d’archives et les rééditions exactes deviennent des choix conscients de design.",
      dial: "Le néo-vintage remet en avant cadrans sectoriels, teintes crème, aiguilles anciennes et typographies historiques, tandis que le minimalisme contemporain simplifie à l’extrême index et textes. Les smartwatches rendent, à l’inverse, le cadran entièrement logiciel.",
      movement: "Silicium, longues réserves de marche, anti-magnétisme, mouvements manufacture et production automatisée progressent. Dans le connecté, capteurs, processeur, écran et logiciel remplacent complètement l’architecture horlogère traditionnelle.",
      transition: "La période actuelle n’a pas encore de 'style final' : elle se définit précisément par la coexistence de la montre connectée, du néo-vintage, de la micro-marque et d’une forte revalorisation du mécanique."
    }
  };

  const HISTORY_EXPERT_OVERRIDES = {
    '1950|Omega Seamaster': {
      verdict: "Une pièce charnière : visuellement encore très 1950, mais déjà pensée comme montre quotidienne robuste. La petite seconde, si présente sur cet exemplaire, n’est pas un signe d’avant-garde ; elle vient de l’architecture des grandes familles manuelles Omega de 30 mm.",
      observations: [
        ['Petite seconde à 6 h', "C’est un héritage direct des mouvements manuels traditionnels, où la quatrième roue entraîne naturellement une seconde décentrée. Chez Omega, les branches 26x à petite seconde restent en production jusqu’au début des années 1960. À cette date, la seconde centrale existe depuis longtemps : la petite seconde doit donc être lue comme une continuité technique et esthétique, pas comme une nouveauté de 1960."],
        ['Proportions', "Environ 35 mm : c’est déjà une présence confortable pour une montre civile de la fin des années 1950, sans atteindre les volumes des montres-outils ou des boîtiers coussin ultérieurs. Le rapport grand cadran / lunette fine est très mid-century."],
        ['Cadran et index', "Cadran clair, index appliqués allongés et faible quantité de texte : on quitte les cadrans à chiffres complets des décennies précédentes pour une lecture plus abstraite. Cette simplification devient dominante au tournant des années 1960."],
        ['Aiguilles et verre', "Les aiguilles fines de type dauphine/feuille et le plexiglas bombé appartiennent encore au vocabulaire raffiné des années 1950. Le plexi n’est cependant pas un marqueur chronologique suffisant : il restera courant longtemps après."],
        ['Cornes', "Les cornes sont encore nettement séparées de la carrure, mais plus tendues et moins décoratives que beaucoup de cornes goutte, lyre ou fortement bombées des années 1940–50. C’est précisément ce resserrement géométrique qui fait transition vers les boîtiers plus rationnels des années 1960."],
        ['Ce que le nom Seamaster signifie ici', "Il faut éviter de projeter l’image moderne de la Seamaster plongeuse. La famille née en 1948 est d’abord une montre civile robuste et mieux protégée contre l’humidité. Une Seamaster de ce type peut donc être très habillée sans être incohérente avec son nom."]
      ],
      heritage: "La petite seconde, les aiguilles effilées, le plexiglas bombé, le cuir et l’absence de date placent cette montre dans la continuité directe des trois-aiguilles manuelles des années 1940–50. Même vers 1960, cette grammaire reste totalement actuelle chez Omega.",
      typical: "Ce qui la place au tournant des années 1960 est moins la petite seconde que la rationalisation générale : 35 mm, index bâtons appliqués, cadran très dégagé, carrure acier propre et cornes plus rectilignes. On obtient une montre quotidiennement robuste sans l’apparence d’un instrument professionnel.",
      next: "Elle n’annonce les années 1970 que discrètement. Ce sont surtout l’acier, les index plus rectilignes et la simplification du cadran qui préparent la suite. Il manque encore les signatures réellement seventies : date/jour-date plus envahissante, carrure coussin ou tonneau, surfaces brossées larges et bracelet beaucoup plus intégré.",
      caution: "Sans référence intérieure de fond et sans calibre visible, on ne doit pas attribuer un numéro de calibre précis à partir de la photo seule. Pour dater à quelques années près, il faut croiser référence de boîte, numéro de mouvement et configuration du cadran."
    },
    '1960|Omega Seamaster': {
      verdict: "Cette Seamaster est surtout intéressante parce qu’elle montre qu’une montre fabriquée vers 1960 peut porter plusieurs générations de codes à la fois. Sa petite seconde est plutôt un héritage des années 1940–50 ; ses index, ses proportions et sa carrure appartiennent pleinement au passage vers les années 1960.",
      observations: [
        ['Petite seconde : plutôt avant que pendant', "Sur une trois-aiguilles manuelle vers 1960, la petite seconde ne doit pas être qualifiée de 'typique des années 60'. Elle vient d’une architecture de mouvement plus ancienne. Chez Omega, les 30 mm de la branche 26x (266/267/268/269 notamment) utilisent la petite seconde et restent produits jusqu’au début des années 1960, tandis que la branche 28x propose déjà la seconde centrale. C’est donc un code survivant, pas une nouveauté."],
        ['Pourquoi la seconde centrale gagne', "La seconde centrale donne une lecture plus immédiate et une impression plus dynamique, très adaptée à la montre automatique et à la montre-outil. Dans les années 1950 puis 1960, elle devient progressivement la norme visuelle de la trois-aiguilles moderne. La petite seconde subsiste surtout sur des familles manuelles éprouvées et sur certaines montres volontairement plus classiques."],
        ['Diamètre ≈ 35 mm', "Le fichier Wikimedia décrit cette Seamaster comme une montre d’environ 35 mm, manuelle, à petite seconde. 35 mm est déjà généreux par rapport à beaucoup de dress watches antérieures de 32–34 mm, mais reste totalement dans les proportions élégantes du début des années 1960. Il ne faut pas appliquer les standards actuels de taille."],
        ['Index bâtons appliqués', "Ils sont beaucoup plus révélateurs du tournant 1955–65 que la petite seconde. Les index se réduisent à des volumes métalliques simples, supprimant presque entièrement les chiffres arabes. Le cadran devient une composition de traits, ce qui renforce la modernité et la lisibilité."],
        ['Aiguilles', "Les aiguilles effilées de type dauphine restent un héritage fort des années 1950. Au cours des années 1960, les aiguilles bâtons et droites deviennent plus fréquentes, surtout avec les cadrans plus fonctionnels. La présence de dauphines situe donc volontiers cette montre dans le début de décennie ou dans un registre conservateur."],
        ['Cornes', "Les cornes restent séparées du boîtier et clairement dessinées : on est encore très loin du bracelet intégré et des carrures monoblocs des années 1970. En revanche, elles sont plus droites, plus tendues et plus anguleuses que les cornes décoratives/goutte ou très galbées des années 1940–50. C’est un bon indice de transition."],
        ['Lunette fine + plexi bombé', "La lunette très mince agrandit visuellement le cadran, tandis que le plexiglas bombé maintient un profil doux. Le plexi est encore parfaitement normal en 1960 ; il ne permet pas à lui seul de dater une montre, car il restera courant durant les décennies suivantes."],
        ['Pas de date', "L’absence de date renforce le caractère classique. La date n’est pas rare en 1960, loin de là, mais elle devient de plus en plus banale sur la montre quotidienne au cours des années 1960 puis presque attendue sur beaucoup de modèles des années 1970. Une trois-aiguilles sans date peut donc paraître plus conservatrice."],
        ['Seamaster ≠ forcément plongeuse', "Le nom Seamaster naît en 1948 autour d’une montre civile robuste et mieux protégée contre l’humidité. Cette pièce n’a donc pas besoin d’une lunette de plongée pour être cohérente avec la collection. La branche professionnelle de plongée constitue un autre développement de la famille."],
        ['Ce qui permettrait de dater réellement', "Le style donne une fenêtre, pas une année. Pour passer d’un 'vers 1960' à une datation précise, il faut la référence à l’intérieur du fond, le calibre, le numéro de mouvement, le type de couronne, les marquages du cadran et vérifier que cadran/aiguilles correspondent bien à la référence."]
      ],
      heritage: "La petite seconde, le remontage manuel, les aiguilles effilées, le cuir et le plexi bombé prolongent directement la montre habillée robuste des années 1950. Ici, la petite seconde est même l’un des meilleurs exemples d’un code technique qui traverse la frontière des décennies sans disparaître immédiatement.",
      typical: "Le cœur '1960' se lit dans la simplification : index bâtons, cadran dégagé, acier, diamètre autour de 35 mm et cornes plus tendues. Le boîtier reste élégant, mais sa géométrie est plus rationnelle et moins décorative que beaucoup de pièces des années 1950.",
      next: "Pour aller franchement vers 1970, on attendrait davantage de masse et de continuité boîtier-bracelet : coussin/tonneau, surfaces brossées, jour-date, cadrans plus graphiques ou colorés. Cette Seamaster n’en est pas encore là ; elle appartient plutôt au premier versant des années 1960.",
      caution: "La photo Commons ne donne pas la référence ni le calibre. Les familles Omega 30 mm comportent plusieurs variantes très proches ; toute attribution précise doit être confirmée mouvement ouvert et fond lu."
    },
    '1960|Enicar Ultrasonic « Cioccolatone »': {
      verdict: "Cette Enicar est intéressante parce que sa boîte carrée/coussin anticipe visuellement les années 1970 alors que son traitement de cadran et sa finition dorée restent très ancrés dans l’élégance des années 1950–début 1960.",
      observations: [
        ['Carrure', "Le boîtier n’est plus un simple cercle muni de quatre cornes : la carrure devient elle-même le dessin. Cette logique de masse continue autour du cadran préfigure directement les coussins, tonneaux et TV cases qui seront beaucoup plus fréquents dix ans plus tard."],
        ['Cornes', "Elles sont visuellement absorbées par la carrure. C’est un contraste important avec les dress watches des années 1950 où la corne est souvent un élément décoratif autonome."],
        ['Cadran', "Le cadran reste très classique : index appliqués, faible contraste, hiérarchie sobre. Cette retenue évite encore la couleur et les gros réhauts des années 1970."],
        ['Finition dorée', "Le doré n’est pas en soi un marqueur de décennie. Ici il rattache surtout la montre au registre habillé d’après-guerre, alors que la forme de boîte est nettement plus prospective."],
        ['Lecture de transition', "C’est exactement le type de pièce qu’il faut éviter de dater sur un seul indice : cadran = plutôt conservateur ; boîte = nettement en avance. L’association des deux est typique des expérimentations du début des années 1960."]
      ]
    },
    '1950|Tissot habillée rectangulaire': {
      verdict: "Cette petite Tissot montre qu’une décennie ne se résume jamais à une seule silhouette. Le rond masculin domine le marché des années 1950, mais les montres habillées féminines et joaillières conservent volontiers des géométries carrées ou rectangulaires issues de l’Art déco.",
      observations: [
        ['Boîte rectangulaire', "La forme rectangulaire n’est pas une invention des années 1950 : elle vient directement des années 1920–40. Son maintien ici est donc un héritage, pas un marqueur chronologique suffisant en soi."],
        ['Proportions', "Le boîtier est très petit et presque bijou. Cette miniaturisation est courante sur les montres habillées féminines de l’époque et ne doit pas être comparée directement aux diamètres des montres masculines contemporaines."],
        ['Cornes / bracelet', "Les cornes sont visuellement absorbées par le bracelet métallique fin. Cette continuité boîtier-bracelet reste encore décorative, mais elle préfigure la recherche d’intégration qui deviendra beaucoup plus architecturale dans les années 1960–70."],
        ['Cadran', "Les index appliqués simples et la faible quantité de texte montrent le mouvement général des années 1950 vers des cadrans plus propres. C’est plus moderne que les cadrans très chiffrés de l’entre-deux-guerres."],
        ['Aiguilles', "Les aiguilles restent fines et discrètes, dimensionnées pour une montre habillée. Ici, leur sobriété participe davantage à la fonction joaillière qu’à une logique de montre-outil."],
        ['Ce qui date réellement', "Le meilleur indice n’est donc pas la forme rectangulaire seule, mais la combinaison : très petit boîtier, bracelet métal fin, cadran épuré à index appliqués et remontage manuel. Ensemble, ces éléments sont cohérents avec une montre habillée des années 1950."]
      ],
      heritage: "L’architecture générale reste très liée aux montres-bijoux et aux formes Art déco des décennies précédentes.",
      typical: "Le traitement plus propre du cadran et des index est en revanche pleinement dans la modernisation graphique des années 1950.",
      next: "L’intégration visuelle du bracelet et la simplification des surfaces annoncent les expériences plus radicales des années 1960–70.",
      caution: "Sur ce type de petite Tissot, la forme seule peut tromper fortement. Pour une datation serrée, il faut relever référence de boîte et calibre, car des architectures rectangulaires proches ont été produites pendant plusieurs décennies."
    },
    '1950|Tissot manuelle 1958': {
      verdict: "Cette Tissot de 1958 est un excellent exemple de fin de décennie : encore très attachée aux codes habillés des années 1940–50, mais déjà plus épurée et géométrique. La petite seconde est ici un héritage technique et stylistique, pas un signe 'typique de 1958' à elle seule.",
      observations: [
        ['Petite seconde à 6 h', "En 1958, la petite seconde reste parfaitement normale sur un calibre manuel, mais elle est historiquement plus ancienne que la décennie. La seconde centrale est déjà largement diffusée, notamment sur les automatiques et les montres quotidiennes. Ici, la petite seconde signale donc surtout la continuité d’une architecture de mouvement traditionnelle."],
        ['Cadran', "Le cadran clair est très ouvert, avec beaucoup d’espace négatif. Les chiffres 12, 3 et 9 cohabitent avec des index appliqués : c’est encore plus décoratif qu’un cadran entièrement bâtons du début des années 1960, mais déjà beaucoup plus léger qu’un cadran chiffré des années 1940."],
        ['Index', "Les index appliqués longs et minces deviennent un vocabulaire majeur de l’après-guerre. Leur allongement vertical et leur dessin assez rectiligne contribuent ici à moderniser une montre dont l’architecture générale reste classique."],
        ['Aiguilles', "Les aiguilles fines et facettées restent dans le registre dress watch. Elles sont moins instrumentales que les aiguilles larges et fortement luminescentes qui se généralisent sur les montres-outils des années 1960."],
        ['Plexiglas', "Le plexi fortement bombé produit des déformations visibles en périphérie. C’est très courant dans les années 1950, mais ce n’est pas un critère de datation précis : ce type de verre reste présent bien après 1960."],
        ['Cornes', "Les cornes sont longues, effilées et clairement détachées de la carrure ronde. C’est un langage très 1950s : la corne est encore un élément dessiné en soi. Au cours des années 1960 puis surtout 1970, la carrure tend davantage à absorber les cornes ou à prolonger directement le bracelet."],
        ['Boîtier doré', "La teinte dorée place la montre dans un registre habillé, mais l’or ou le plaqué-or traverse toutes les décennies. Il ne faut jamais le considérer comme un marqueur des années 1950 sans les autres indices."],
        ['Absence de date', "À la fin des années 1950, la date est déjà très répandue. Son absence donne à cette pièce un caractère plus conservateur et plus puriste, cohérent avec une montre manuelle habillée plutôt qu’avec la montre automatique quotidienne qui dominera les années 1960."],
        ['Lecture chronologique', "La combinaison est donc très parlante : petite seconde + cornes autonomes + plexi bombé = héritage ; index plus longs + cadran plus dépouillé = modernisation de fin des années 1950 ; la prochaine étape sera la seconde centrale, la date et des boîtiers plus fonctionnels dans les années 1960."]
      ],
      heritage: "Petite seconde, plexi bombé, architecture manuelle et cornes très individualisées viennent directement du vocabulaire des années 1940–début 1950.",
      typical: "Les index appliqués étirés, la respiration du cadran et la simplification générale sont en revanche très représentatifs de la modernisation de la seconde moitié des années 1950.",
      next: "Cette épuration annonce les dress watches du début des années 1960 ; en revanche, elle n’annonce pas encore les boîtiers coussin, tonneau ou intégrés de la fin des sixties et des années 1970.",
      caution: "Cette photo documente une Tissot donnée comme 1958 sur Wikimedia Commons. Pour identifier précisément la référence et le calibre de l’exemplaire, il faut ouvrir le fond et relever les marquages ; le style seul ne permet pas d’attribuer un calibre exact."
    },
    '1960|Tissot Visodate': {
      verdict: "La Visodate montre comment la date devient une fonction quotidienne intégrée à une montre encore très habillée. Son intérêt chronologique est moins spectaculaire que celui d’une plongeuse, mais beaucoup plus représentatif de ce que les hommes portent réellement dans les années 1960.",
      observations: [
        ['Date', "Le guichet de date ne constitue plus une complication exotique : il s’intègre au cadran comme information de tous les jours. Cette banalisation prépare le jour-date très courant des années 1970."],
        ['Index', "Les bâtons appliqués et la faible quantité de chiffres donnent une structure très rationnelle au cadran, caractéristique de la modernisation graphique de la fin des années 1950 et des années 1960."],
        ['Boîtier', "Le rond classique demeure, avec une lunette contenue et des cornes nettes. C’est le cœur du design sixties civil, bien avant l’explosion coussin/tonneau de la décennie suivante."],
        ['Automatique / usage', "Visodate est à comprendre dans l’évolution vers la montre qu’on porte tous les jours : remontage automatique, date, meilleure résistance aux agressions quotidiennes, tout en conservant une apparence de dress watch."],
        ['Transition', "Ce sont la fonction date et la rectification des lignes, plus que le volume, qui annoncent 1970. Le bracelet reste encore visuellement séparé de la boîte."]
      ]
    },
    '1960|Tissot Seastar Visodate': {
      verdict: "La Seastar Visodate fusionne deux tendances essentielles : l’habillé suisse des années 1950 et la montre quotidienne plus étanche, automatique et fonctionnelle des années 1960.",
      observations: [
        ['Seastar', "Le nom renvoie chez Tissot à une génération de montres étanches enregistrée dès 1952. Dans les années 1960, l’étanchéité cesse d’imposer forcément un aspect militaire ou plongeur : elle peut être intégrée à une montre de ville."],
        ['Date + automatique', "Le couple remontage automatique / date devient l’une des architectures les plus représentatives de la montre masculine quotidienne de la décennie."],
        ['Dessin', "Index fins, cadran clair et boîtier rond conservent le vocabulaire habillé de l’après-guerre. Les lignes sont toutefois plus nettes et moins décoratives."],
        ['Vers 1970', "La logique de robustesse polyvalente ouvrira la voie aux séries sport-chic et aux boîtiers/bracelets beaucoup plus intégrés. Ici, la transition reste fonctionnelle avant d’être formelle."]
      ]
    },
    '1960|Bulova Accutron 214': {
      verdict: "L’Accutron est une vraie rupture technique habillée dans une esthétique encore familière. C’est précisément ce contraste qui la rend fondamentale pour comprendre les années 1960.",
      observations: [
        ['Diapason', "Le calibre 214 remplace l’organe réglant mécanique traditionnel par un diapason entretenu électriquement. La fréquence très supérieure au balancier mécanique améliore la stabilité et produit le fameux bourdonnement continu."],
        ['Seconde', "La trotteuse très fluide est un indice fonctionnel important : elle contraste à la fois avec le battement mécanique visible et, plus tard, avec le saut d’une seconde qui deviendra emblématique du quartz."],
        ['Cadran', "L’affichage reste analogique et très classique. L’innovation est donc cachée sous une apparence de montre suisse/américaine conventionnelle : une stratégie fréquente lors des premières ruptures technologiques."],
        ['Couronne / architecture', "Sur beaucoup d’Accutron 214, la mise à l’heure se fait par le fond plutôt que par une couronne traditionnelle à 3 h, ce qui participe à l’identité technique du modèle."],
        ['Vers le quartz', "L’Accutron montre que l’industrie cherche déjà à dépasser le balancier mécanique avant 1969. Le quartz ne surgit donc pas dans un vide technologique ; il est l’étape suivante d’une décennie d’électronisation."]
      ]
    },
    '1960|Seiko Astron 35A': {
      verdict: "L’Astron est techniquement en avance sur sa décennie mais esthétiquement volontairement prudente. C’est l’un des meilleurs exemples d’une innovation radicale dissimulée dans un langage de montre habillée classique.",
      observations: [
        ['Quartz', "Commercialisée le 25 décembre 1969, l’Astron est la première montre-bracelet à quartz commercialisée. Le calibre 35A utilise un oscillateur électronique et un moteur pas à pas ; la précision annoncée se situe à un ordre de grandeur totalement différent du mécanique courant."],
        ['Seconde sautante', "Le moteur pas à pas impose la progression seconde par seconde qui deviendra, paradoxalement, l’un des signes visuels les plus ordinaires de la montre quartz des décennies suivantes."],
        ['Boîtier en or', "La technologie coûte extrêmement cher au lancement ; Seiko la présente donc dans un boîtier précieux et un registre haut de gamme, pas dans une montre électronique bon marché."],
        ['Cadran conservateur', "Index appliqués, aiguilles conventionnelles et absence d’esthétique futuriste agressive : extérieurement, l’Astron reste très proche d’une dress watch de luxe de 1969."],
        ['Ce qu’elle annonce', "Elle annonce bien davantage que le style des années 1970 : elle annonce une nouvelle économie industrielle de la montre, où précision, miniaturisation électronique et production en volume vont bouleverser le marché mondial."]
      ]
    },
    '1940|Waltham Type A-11': {
      verdict: "L’A-11 est un excellent exemple de design dicté par une spécification militaire plutôt que par la mode : la fonction produit une esthétique qui influencera durablement la field watch.",
      observations: [
        ['Cadran', "Chiffres arabes complets, contraste maximal et minuterie périphérique : chaque élément sert la lecture rapide, y compris dans des conditions difficiles."],
        ['Seconde centrale', "La seconde centrale est importante ici car elle facilite la synchronisation visuelle. C’est un bon rappel que la petite seconde reste courante dans les années 1940 sans être universelle."],
        ['Hacking', "Sur les variantes conformes à la spécification A-11, l’arrêt de seconde permet la synchronisation à la seconde près, fonction directement liée à l’usage militaire."],
        ['Boîtier', "Petit diamètre selon nos standards actuels, cornes simples et construction utilitaire. La perception moderne d’une 'petite montre' fausse facilement la lecture : ces dimensions étaient normales et fonctionnelles."],
        ['Héritage', "La lisibilité militaire vient des montres de service de l’entre-deux-guerres ; elle annonce les field watches d’après-guerre et, plus largement, la montre-outil moderne."]
      ]
    },
    '1970|Pulsar P4 Time Computer': {
      verdict: "La Pulsar ne se contente pas d’adopter une nouvelle technologie : elle supprime cadran, aiguilles et index. C’est une rupture de l’interface horlogère elle-même.",
      observations: [
        ['LED', "Les diodes rouges consomment trop pour rester allumées en permanence : l’heure est appelée à la demande. Cette contrainte technique explique directement l’ergonomie et l’esthétique du produit."],
        ['Boîtier', "La face sombre vitrée devient une surface continue, presque sans hiérarchie entre 'verre' et 'cadran'. Le boîtier est dessiné autour d’un module électronique plutôt qu’autour d’un mouvement rond traditionnel."],
        ['Absence d’aiguilles', "C’est une vraie rupture culturelle : pour la première fois à grande échelle, lire l’heure ne signifie plus interpréter la position d’aiguilles."],
        ['Vers LCD', "Le LED spectaculaire sera rapidement concurrencé par le LCD, beaucoup moins énergivore et capable d’affichage permanent. Le P4 appartient donc à une phase brève mais essentielle du milieu des années 1970."]
      ]
    },
    '1970|Tissot PR 516 GL': {
      verdict: "La PR 516 relie directement le sport mécanique des années 1960 au sport-chic intégré des années 1970.",
      observations: [
        ['Origine fonctionnelle', "La famille PR 516 naît au milieu des années 1960 autour de l’idée de robustesse, avec mouvement protégé et communication automobile. Ce socle technique est antérieur à l’esthétique seventies."],
        ['Boîtier/bracelet', "La continuité visuelle entre carrure et bracelet devient beaucoup plus forte : on ne lit plus quatre cornes isolées plus un bracelet, mais un objet continu. C’est l’un des marqueurs les plus solides du passage vers les années 1970."],
        ['Finitions', "Les surfaces brossées et les arêtes larges prennent davantage d’importance que le poli intégral des dress watches 1950–60."],
        ['Sport-chic', "Elle préfigure le langage qui fera de la montre acier à bracelet intégré un objet à la fois sportif et statutaire durant les années 1970."]
      ]
    },
    '1980|Swatch GB101': {
      verdict: "La première génération Swatch n’est pas seulement 'colorée' : elle repense la construction industrielle de la montre suisse.",
      observations: [
        ['Construction', "Le projet Swatch réduit drastiquement le nombre de composants et intègre des fonctions structurelles dans le boîtier lui-même, ce qui permet un assemblage automatisé et un prix beaucoup plus bas."],
        ['Plastique', "Le plastique n’est pas un simple habillage économique : il autorise légèreté, couleur, moulage rapide et renouvellement fréquent du design."],
        ['Quartz', "Le quartz n’est plus présenté comme technologie futuriste prestigieuse comme en 1969 ; il devient une infrastructure fiable et bon marché sur laquelle on construit un objet de mode."],
        ['Montre comme accessoire', "La Swatch transforme la logique d’achat : on peut posséder plusieurs montres selon la tenue ou l’humeur. C’est un basculement culturel autant qu’industriel."],
        ['Héritage', "Le cadran à aiguilles reste extrêmement traditionnel. Le changement radical est dans le produit, la fabrication, le matériau et le marketing, pas dans la manière de lire l’heure."]
      ]
    },
    '1980|Casio TC500': {
      verdict: "Le TC-500 pousse la logique digitale jusqu’à transformer le verre en interface de saisie : il annonce directement des usages que l’on associera beaucoup plus tard aux objets connectés.",
      observations: [
        ['Écran', "Le grand LCD occupe la majeure partie de la face : le rapport entre boîtier et affichage devient celui d’un appareil électronique plutôt que d’une montre traditionnelle."],
        ['Tactile', "Les touches de calculatrice apparaissent sur le verre et sont activées au doigt. La surface transparente cesse d’être seulement une protection ; elle devient une interface."],
        ['Fonctions', "Calculatrice, heure et fonctions électroniques coexistent. La montre devient terminal de poche miniature, tendance très forte chez Casio durant la décennie."],
        ['Ce qui annonce la suite', "La logique écran + interface + logiciel est conceptuellement beaucoup plus proche d’une smartwatch que d’une montre mécanique, même si les capacités restent évidemment limitées par l’électronique de l’époque."]
      ]
    },
    '1980|Tissot RockWatch': {
      verdict: "La RockWatch est un exemple parfait de la manière dont les années 1980 déplacent la valeur de la montre du mécanisme vers le matériau, le concept et l’image.",
      observations: [
        ['Boîtier en pierre', "La pierre naturelle devient directement la carrure et le cadran. Les variations de texture rendent chaque exemplaire visuellement unique."],
        ['Quartz', "Le quartz très compact permet cette liberté : le mouvement n’impose plus la même architecture de boîte qu’un calibre mécanique traditionnel."],
        ['Minimalisme', "Deux aiguilles et très peu d’index laissent le matériau parler. C’est presque l’inverse de la montre-outil chargée des décennies précédentes."],
        ['Années 1980', "Le produit associe technologie industrielle fiable et objet-concept fortement marketé : combinaison très représentative de la décennie."]
      ]
    },
    '1990|Junghans MEGA 1': {
      verdict: "La MEGA 1 montre que le quartz des années 1990 ne se contente plus d’être précis : il cherche à être automatiquement exact grâce à une référence horaire extérieure.",
      observations: [
        ['Radio-pilotage', "La montre reçoit un signal horaire radio et corrige automatiquement son affichage. La notion de précision se déplace : il ne s’agit plus seulement d’un bon oscillateur interne, mais d’une synchronisation externe."],
        ['Design', "Le boîtier et l’affichage assument l’électronique, sans chercher à imiter une montre mécanique."],
        ['Héritage', "Elle prolonge quinze ans d’expérimentation digitale et quartz, mais remplace l’accumulation de fonctions par une fonction centrale : l’heure exacte sans réglage manuel."],
        ['Vers le connecté', "L’idée qu’une montre reçoit une information extérieure et se corrige elle-même prépare conceptuellement GPS, Bluetooth et smartwatch."]
      ]
    },
    '1990|Casio F-91W': {
      verdict: "Le F-91W est moins intéressant par l’innovation pure que par la maturité : il condense les acquis de la montre digitale des années 1980 dans un produit extrêmement simple, fin et industrialisé.",
      observations: [
        ['Boîtier résine', "Petit, léger, rectangulaire, peu coûteux : la résine n’est plus un manifeste comme au début de G-Shock mais une solution parfaitement banalisée."],
        ['LCD', "Affichage permanent, jour/date et indications secondaires : l’interface digitale est devenue un langage standard que l’utilisateur comprend immédiatement."],
        ['Fonctions', "Alarme, chronographe et éclairage représentent désormais un socle fonctionnel accessible, là où des fonctions comparables étaient spectaculaires une décennie plus tôt."],
        ['Datation', "Son dessin peut sembler 'années 80' parce qu’il conserve cette grammaire. C’est justement un bon exemple de survivance stylistique : une décennie n’efface jamais brutalement la précédente."]
      ]
    },
    '2000|Omega Planet Ocean': {
      verdict: "La Planet Ocean concentre plusieurs signatures des années 2000 : retour patrimonial, diamètre important, épaisseur assumée et langage de plongeuse rendu plus luxueux et plus démonstratif.",
      observations: [
        ['Proportions', "Le boîtier dépasse nettement les dimensions des Seamaster civiles des années 1950–60. La présence au poignet devient une valeur esthétique en soi."],
        ['Lunette et étanchéité', "Les codes historiques de la plongeuse — lunette tournante, grands index lumineux, forte étanchéité — sont amplifiés plutôt que simplement reproduits."],
        ['Cadran', "Index volumineux, aiguilles larges et matière lumineuse abondante donnent une lecture immédiatement sportive, même hors contexte de plongée."],
        ['Patrimoine', "Le design évoque les plongeuses Omega historiques mais ne cherche pas encore la reproduction fidèle qui deviendra très courante dans le néo-vintage des années 2010."],
        ['Mouvement', "La communication autour du calibre et de l’échappement co-axial illustre également le retour du mouvement mécanique au centre du discours de marque."]
      ]
    },
    '2000|Tissot T-Touch': {
      verdict: "La T-Touch est un jalon important parce qu’elle ajoute une interface tactile au verre tout en conservant de vraies aiguilles : elle fusionne montre analogique et instrument électronique.",
      observations: [
        ['Verre tactile', "Le verre devient une surface de commande permettant d’appeler des fonctions. Comme sur le Casio TC-500 plus tôt, la protection devient interface, mais ici dans une montre analogique suisse hautement instrumentée."],
        ['Aiguilles multifonctions', "Les aiguilles ne servent pas uniquement à l’heure : elles participent à l’indication de certaines fonctions, reliant mécaniquement la lecture traditionnelle à l’électronique."],
        ['Capteurs', "Altimètre, baromètre, thermomètre ou boussole selon version transforment la montre en outil outdoor."],
        ['Vers la smartwatch', "Elle n’est pas connectée au sens moderne, mais elle prépare l’idée d’une montre-interface dotée de capteurs et de plusieurs modes d’utilisation."]
      ]
    },
    '2010|Apple Watch': {
      verdict: "Avec l’Apple Watch, le cadran cesse d’être un composant matériel fixe : il devient une interface logicielle. C’est une rupture aussi profonde, pour l’usage, que le passage aux affichages digitaux des années 1970.",
      observations: [
        ['Écran', "L’affichage est reconfigurable : cadran, complication, notification et application partagent la même surface. La notion même de 'design du cadran' devient logicielle."],
        ['Boîtier', "La forme rectangulaire aux angles très arrondis optimise la surface d’écran et le toucher plutôt qu’elle ne dérive d’un mouvement rond."],
        ['Couronne', "La Digital Crown réinterprète un organe historique de la montre comme contrôleur d’interface, mélange volontaire de référence horlogère et interaction numérique."],
        ['Capteurs', "La montre mesure et communique ; l’heure n’est plus sa fonction dominante. Cela change la hiérarchie fonctionnelle traditionnelle de l’objet."],
        ['Effet sur l’horlogerie mécanique', "Paradoxalement, l’essor de la smartwatch renforce aussi la distinction de la montre mécanique comme objet culturel, artisanal ou patrimonial plutôt que simple outil horaire."]
      ]
    },
    '2010|Nomos Metro': {
      verdict: "La Metro montre une autre direction des années 2010 : revenir à des proportions raisonnables et à une mécanique très lisible tout en évitant le pastiche vintage.",
      observations: [
        ['Proportions', "La boîte reste relativement contenue et fine, à rebours de la course aux très grands diamètres des années 2000."],
        ['Cornes', "Les cornes filiformes donnent une présence graphique forte sans ajouter de masse. Elles ne copient pas directement une forme historique précise : c’est un modernisme contemporain."],
        ['Cadran', "Grande respiration, typographie claire, petite seconde et touches de couleur : la petite seconde revient ici comme choix esthétique et architectural, non comme survivance d’un calibre ancien."],
        ['Mouvement', "Le regain d’intérêt pour les calibres manufacture, leur finition et leur architecture est au cœur de la valeur perçue de nombreuses montres mécaniques de la période."],
        ['Lecture chronologique', "C’est un bon rappel qu’un détail ancien peut revenir avec un sens nouveau : petite seconde en 1960 = souvent héritage ; petite seconde chez Nomos = décision de design contemporaine assumée."]
      ]
    }
  };

  function historyExpertFor(item, eraKey) {
    const era = HISTORY_ERA_EXPERT[eraKey] || {};
    const key = `${eraKey}|${item.name}`;
    const override = HISTORY_EXPERT_OVERRIDES[key] || {};
    const hay = `${item.name} ${item.file} ${item.typical} ${item.heritage} ${item.next}`.toLocaleLowerCase('fr');
    const observations = override.observations ? [...override.observations] : [];

    const add = (label, text) => {
      if (!observations.some(([l]) => l === label)) observations.push([label, text]);
    };

    if (/chronograph|chrono|tri-compax|premier|buran/.test(hay)) {
      add('Architecture du cadran', "Les compteurs subsidiaires ne doivent pas être confondus avec une simple petite seconde de montre trois-aiguilles : ils découlent de la fonction chronographe. Leur nombre, leur diamètre, l’échelle périphérique et la position des poussoirs sont souvent plus utiles pour dater une pièce que la présence même de sous-compteurs.");
    } else if (/digital|lcd|led|computron|timecommand|piratron|casio|pulsar|smartwatch|apple watch|pebble/.test(hay)) {
      add('Mode d’affichage', "Ici l’affichage est un élément technique autant qu’esthétique. Il faut observer s’il est LED à activation ponctuelle, LCD permanent, analogique-quartz ou écran logiciel : ces solutions ne se succèdent pas proprement, elles se chevauchent et donnent des fenêtres de datation différentes.");
    } else {
      add('Affichage des secondes', era.display || "La position et le mode d’affichage de la seconde sont un indice important, mais jamais suffisant seuls pour dater une montre.");
    }

    if (/automatic|automatique|autoquarz/.test(hay)) {
      add('Architecture de mouvement', "La mention ou l’architecture automatique doit être replacée dans sa génération : bumper, rotor complet, hybride ou système électronique n’ont pas le même sens chronologique. Un automatique n’est pas en soi un marqueur des années 1960 : la diffusion est déjà forte dans les années 1950.");
    } else if (/quartz|astron|accutron|mega|rockwatch/.test(hay)) {
      add('Technologie', "La technologie du mouvement est ici un marqueur plus solide que la seule forme du boîtier. Il faut toutefois distinguer date de l’invention, date de commercialisation et moment où la technologie devient réellement banale sur le marché.");
    } else {
      add('Mouvement', era.movement || "Le type de mouvement permet souvent de resserrer fortement la datation lorsqu’on connaît le calibre exact.");
    }

    if (/coussin|cioccolatone|rectang|computron|tv|timecommand|rockwatch|t-touch|apple|pebble/.test(hay)) {
      add('Boîtier et géométrie', "La carrure ne sert plus seulement à entourer un mouvement rond : sa forme devient un choix de design autonome. Il faut regarder la continuité entre carrure, cornes et bracelet, ainsi que la répartition poli/brossé, plutôt que de se limiter à 'rond ou carré'.");
    } else {
      add('Boîtier et cornes', era.case || "Les cornes, la lunette et la carrure sont des indices de datation majeurs lorsqu’on les lit ensemble.");
    }

    add('Cadran, index et aiguilles', era.dial || "La typographie, la construction des index et la forme des aiguilles évoluent souvent plus progressivement que les mouvements ; elles sont donc particulièrement utiles pour repérer les pièces de transition.");

    if (/amphibia|aquadive|planet ocean|superocean|seastar|seamaster|military|militaire|a-11|atp|flieger/.test(hay)) {
      add('Fonction et construction', "Sur une montre à vocation militaire, étanche ou sportive, la fonction peut expliquer des choix qui seraient atypiques sur une dress watch de la même année : grosse couronne, contraste, matière lumineuse, lunette, fond plus robuste ou carrure plus épaisse. Il faut toujours comparer avec la bonne famille d’usage.");
    }

    add('Lecture de transition', era.transition || "Une pièce de transition mélange souvent plusieurs générations de codes ; c’est précisément ce mélange qui permet de comprendre son époque.");

    return {
      verdict: override.verdict || `Cette pièce doit se lire comme un faisceau d’indices, pas comme une somme de clichés de décennie. ${item.typical}`,
      observations,
      heritage: override.heritage || `${item.heritage} ${eraKey !== '1940' ? 'Ce point doit être lu comme une continuité : un code ancien peut rester en production plusieurs années après l’apparition d’une solution plus moderne.' : ''}`,
      typical: override.typical || `${item.typical} Ce qui compte ici est la combinaison de plusieurs indices concordants : proportions, géométrie de boîte, affichage, typographie, mouvement et fonction.` ,
      next: override.next || `${item.next} Il s’agit d’un signe de transition, pas nécessairement d’un élément déjà dominant au moment où cette montre est fabriquée.`,
      caution: override.caution || "Datation stylistique ≠ datation absolue. Pour confirmer une période à quelques années près, il faut croiser la référence de boîte, le calibre, le numéro de série, les marquages du cadran, le type de couronne et la cohérence des composants."
    };
  }


  const HISTORY_TIMELINE = [
    ['XVIe siècle', 'Les premières montres portatives à ressort apparaissent en Europe. Elles sont encore portées en pendentif ou dans la poche.'],
    ['1810', 'Breguet reçoit la commande documentée d’une montre conçue pour être portée au poignet pour Caroline Murat, reine de Naples.'],
    ['1868', 'Patek Philippe réalise une montre-bracelet suisse pour la comtesse Koscowicz : le bracelet est désormais pensé avec le boîtier.'],
    ['1904', 'Louis Cartier conçoit pour l’aviateur Alberto Santos-Dumont une montre permettant de lire l’heure sans lâcher les commandes : un jalon majeur de la montre-bracelet masculine.'],
    ['1914–1918', 'La Première Guerre mondiale accélère fortement l’usage de la montre au poignet chez les hommes : lire l’heure rapidement devient une nécessité opérationnelle.'],
    ['1926', 'Rolex présente l’Oyster, montre-bracelet étanche à l’eau et à la poussière grâce à un boîtier hermétique.'],
    ['1931', 'Le rotor Perpetual de Rolex popularise le remontage automatique à rotor libre, principe devenu central dans la montre automatique moderne.'],
    ['1940s', 'La lisibilité et la robustesse militaires influencent durablement la montre de terrain ; le civil reste dominé par les petites montres habillées.'],
    ['1950s', 'L’automatique se généralise, la date progresse et les grandes familles de montres-outils — plongée, exploration, aviation — prennent forme.'],
    ['1960s', 'Chronographes, plongeuses, alarmes et montres électriques se développent. Le 25 décembre 1969, Seiko commercialise l’Astron 35SQ, première montre-bracelet à quartz commercialisée.'],
    ['1970s', 'Quartz, LED et LCD transforment le marché. En 1973, Seiko commercialise une montre LCD à affichage continu six chiffres ; les formes deviennent beaucoup plus libres.'],
    ['1980s', 'Le quartz devient massif et accessible. Swatch naît en 1983 ; les digitales et les montres sport en résine deviennent des objets populaires.'],
    ['1990s', 'Le quartz reste roi du volume, mais la mécanique connaît un renouveau culturel et commercial, notamment dans le luxe et chez les collectionneurs.'],
    ['2000s', 'Les montres grossissent, la montre mécanique haut de gamme devient un marqueur de style, et le marché des sportives techniques explose.'],
    ['2010s–2020s', 'Smartwatches, micro-marques, ventes en ligne et réseaux sociaux élargissent l’univers. En parallèle, le vintage inspire un retour progressif aux formats plus contenus.']
  ];


  const newUuid = () => crypto.randomUUID();
  const isUuid = value => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ''));

  function setSyncStatus(status, error='') {
    state.syncStatus = status;
    state.lastSyncError = error || '';
    if (!els.syncBadge) return;
    els.syncBadge.className = `sync-badge ${status}`;
    els.syncBadge.disabled = status === 'syncing';
    els.syncBadge.setAttribute('aria-busy', String(status === 'syncing'));
    if (status === 'syncing') {
      els.syncBadge.innerHTML = '<span class="sync-progress">Sync</span>';
      els.syncBadge.title = 'Synchronisation en cours';
      els.syncBadge.setAttribute('aria-label', 'Synchronisation en cours');
    } else if (status === 'synced') {
      els.syncBadge.textContent = 'Synchronisé';
      els.syncBadge.title = 'Actualiser les montres';
      els.syncBadge.setAttribute('aria-label', 'Actualiser Folio — dernier échange réussi');
    } else if (status === 'error') {
      els.syncBadge.textContent = 'À synchroniser';
      els.syncBadge.title = 'Réessayer la synchronisation' + (error ? ' : ' + error : '');
      els.syncBadge.setAttribute('aria-label', 'Réessayer la synchronisation');
    } else {
      els.syncBadge.textContent = 'Local';
      els.syncBadge.title = 'Connecter Folio à ta bibliothèque';
      els.syncBadge.setAttribute('aria-label', 'Activer la synchronisation');
    }
  }

  async function stableUuid(namespace, value) {
    const source = `${namespace}:${String(value)}`;
    if (!crypto.subtle) return newUuid();
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source)));
    const b = digest.slice(0, 16);
    b[6] = (b[6] & 0x0f) | 0x50;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
  }

  async function normalizeLocalIds() {
    const folders = await WatchDB.getAll('folders');
    const watches = await WatchDB.getAll('watches');
    const needs = folders.some(f => !isUuid(f.id)) || watches.some(w => !isUuid(w.id));
    if (!needs) return false;

    const folderMap = new Map();
    for (const f of folders) folderMap.set(f.id, isUuid(f.id) ? f.id : await stableUuid('folio-folder', f.id));
    const itemMap = new Map();
    for (const w of watches) itemMap.set(w.id, isUuid(w.id) ? w.id : await stableUuid('folio-item', w.id));

    await WatchDB.clear('watches');
    await WatchDB.clear('folders');
    for (const f of folders) {
      await WatchDB.put('folders', {
        ...f,
        id: folderMap.get(f.id),
        pendingSync: true,
        updatedAt: Number(f.updatedAt) || Number(f.createdAt) || Date.now()
      });
    }
    for (const w of watches) {
      await WatchDB.put('watches', {
        ...w,
        id: itemMap.get(w.id),
        folderId: folderMap.get(w.folderId) || w.folderId,
        pendingSync: 'full',
        updatedAt: Number(w.updatedAt) || Number(w.createdAt) || Date.now()
      });
    }
    return true;
  }

  function defaultFolderNamesOnly() {
    if (state.watches.length) return false;
    if (!state.folders.length || state.folders.length > 6) return false;
    const allowed = new Set(['en vente', 'vendus', 'collection', 'reparation', 'reparations', 'a reparer', 'a vendre']);
    return state.folders.every(f => allowed.has(normalizeFolderName(f.name)));
  }

  async function enqueueDelete(kind, entityId) {
    await WatchDB.put('syncQueue', {
      id: newUuid(),
      kind,
      entityId,
      createdAt: Date.now()
    });
  }

  async function processDeleteQueue() {
    if (!FolioCloud.isSignedIn()) return;
    const jobs = (await WatchDB.getAll('syncQueue')).sort((a,b) => (a.createdAt || 0) - (b.createdAt || 0));
    for (const job of jobs) {
      if (job.kind === 'delete-item') await FolioCloud.deleteItem(job.entityId);
      if (job.kind === 'delete-folder') await FolioCloud.deleteFolder(job.entityId);
      await WatchDB.del('syncQueue', job.id);
    }
  }

  async function clearFolderPending(folderId,syncedOrder) {
    const current = await WatchDB.get('folders', folderId);
    if (!current) return;
    await WatchDB.put('folders', { ...current, pendingSync:false, folderOrderPending:Number(current.order)===Number(syncedOrder)?false:!!current.folderOrderPending });
  }

  async function clearItemPending(itemId, photoRows=null) {
    const current = await WatchDB.get('watches', itemId);
    if (!current) return;
    const photoState=Array.isArray(photoRows) ? {photoIds:photoRows.map(r=>r.id),photoFocusEdits:{},photoSyncIncomplete:false} : {};
    await WatchDB.put('watches', { ...current,...photoState, pendingSync: false });
  }
  async function pushPhotoFocusEdits(w) {
    const edits=Object.entries(w.photoFocusEdits || {});
    if(!edits.length)return;
    for(const [id,p] of edits){
      const updated=await FolioCloud.updatePhotoFocus(w.id,id,photoFocus(p));
      const current=await WatchDB.get('watches',w.id);
      if(!current)return;
      if(sameFocus(current.photoFocusEdits?.[id],p)){
        const remaining={...current.photoFocusEdits};delete remaining[id];
        await WatchDB.put('watches',{...current,photoFocusEdits:remaining});
      }
      if(!updated)toast('Photo modifiée sur un autre appareil : actualise puis recentre-la de nouveau.');
    }
  }

  async function saveLocalSettings({ miscExpenses = state.miscExpenses, updatedAt = Date.now(), pendingSync = true } = {}) {
    const next = {
      id: 'main',
      miscExpenses: Math.max(0, Number(miscExpenses) || 0),
      updatedAt: Number(updatedAt) || Date.now(),
      pendingSync: !!pendingSync
    };
    await WatchDB.put('settings', next);
    state.miscExpenses = next.miscExpenses;
    state.miscExpensesUpdatedAt = next.updatedAt;
    state.miscExpensesPendingSync = next.pendingSync;
    return next;
  }

  async function saveThemeLocal(palette,{pendingSync=true}={}){
    const theme=normalizeTheme(palette);
    await WatchDB.put('settings',{id:'theme',palette:theme,pendingSync:!!pendingSync});
    state.theme=theme;
    if(!state.themePreviewActive)applyTheme(theme);
    return theme;
  }
  async function pushThemePending(){
    const row=await WatchDB.get('settings','theme');
    if(!row?.pendingSync || !row.palette)return;
    await FolioCloud.updateTheme(normalizeTheme(row.palette));
    const current=await WatchDB.get('settings','theme');
    if(current && current.palette?.updatedAt===row.palette.updatedAt)await WatchDB.put('settings',{...current,pendingSync:false});
  }
  async function clearSettingsPending() {
    const current = await WatchDB.get('settings', 'main');
    if (!current) return;
    await WatchDB.put('settings', { ...current, pendingSync: false });
    state.miscExpensesPendingSync = false;
  }

  async function syncSettingsRecord(settings, { quiet=false } = {}) {
    if (!FolioCloud.isSignedIn()) return false;
    try {
      setSyncStatus('syncing');
      await FolioCloud.upsertSettings(settings);
      await clearSettingsPending();
      setSyncStatus('synced');
      return true;
    } catch (err) {
      console.error(err);
      setSyncStatus('error', err.message);
      if (!quiet) toast('Frais divers enregistrés localement · synchronisation en attente');
      return false;
    }
  }

  async function syncFolderRecord(folder, { quiet=false } = {}) {
    if (!FolioCloud.isSignedIn()) return false;
    try {
      setSyncStatus('syncing');
      await FolioCloud.upsertFolder(folder);
      await clearFolderPending(folder.id,folder.order);
      setSyncStatus('synced');
      return true;
    } catch (err) {
      console.error(err);
      setSyncStatus('error', err.message);
      if (!quiet) toast('Enregistré localement · synchronisation en attente');
      return false;
    }
  }

  async function syncItemRecord(item, { full=true, quiet=false } = {}) {
    if (!FolioCloud.isSignedIn()) return false;
    try {
      setSyncStatus('syncing');
      const folder = item.folderId ? await WatchDB.get('folders', item.folderId) : null;
      if (folder?.pendingSync) {
        await FolioCloud.upsertFolder(folder);
        await clearFolderPending(folder.id,folder.order);
      }
      let rows=null;
      if (full) rows=await FolioCloud.saveItemWithPhotos(item);
      else await FolioCloud.upsertItem(item);
      await clearItemPending(item.id,rows);
      setSyncStatus('synced');
      return true;
    } catch (err) {
      console.error(err);
      setSyncStatus('error', err.message);
      if (!quiet) toast('Enregistré localement · synchronisation en attente');
      return false;
    }
  }

  async function markAllPendingFull({restoreAppearance=false}={}) {
    const folders = await WatchDB.getAll('folders');
    const watches = await WatchDB.getAll('watches');
    for (const f of folders) await WatchDB.put('folders', { ...f, pendingSync: true, ...(restoreAppearance && f.appearance ? {folderAppearancePending:true} : {}) });
    for (const w of watches) await WatchDB.put('watches', { ...w, pendingSync: 'full', workshopEvents: workshopEvents(w).map(e => ({ ...e, pending:true })) });
    const settings = await WatchDB.get('settings', 'main');
    if (settings) await WatchDB.put('settings', { ...settings, pendingSync: true });
    if(restoreAppearance){const theme=await WatchDB.get('settings','theme');if(theme?.palette)await WatchDB.put('settings',{...theme,pendingSync:true});}
  }


  async function reconcileLocalFoldersWithRemote(remote) {
    if (!remote?.folders?.length) return;
    const localFolders = await WatchDB.getAll('folders');
    const localWatches = await WatchDB.getAll('watches');
    const remoteById = new Map(remote.folders.map(f => [f.id, f]));
    const remoteByName = new Map(remote.folders.map(f => [String(f.name || '').trim().toLocaleLowerCase('fr'), f]));
    let changed = false;

    for (const local of localFolders) {
      if (remoteById.has(local.id)) continue;
      const match = remoteByName.get(String(local.name || '').trim().toLocaleLowerCase('fr'));
      if (!match) continue;

      for (const w of localWatches.filter(x => x.folderId === local.id)) {
        await WatchDB.put('watches', {
          ...w,
          folderId: match.id,
          updatedAt: Date.now(),
          pendingSync: w.pendingSync === 'full' ? 'full' : 'meta'
        });
      }
      await WatchDB.del('folders', local.id);
      const existingRemoteFolder = await WatchDB.get('folders', match.id);
      if (!existingRemoteFolder) {
        await WatchDB.put('folders', {
          id: match.id,
          name: match.name || local.name,
          order: Number(match.sort_order) || 0,
          includeInTotals: match.include_in_totals !== false,
          createdAt: remoteTime(match.created_at),
          updatedAt: remoteTime(match.updated_at),
          appearance: local.folderAppearancePending ? normalizeFolderAppearance(local.appearance) : normalizeFolderAppearance(match.appearance),
          folderAppearancePending: !!local.folderAppearancePending,
          pendingSync: false
        });
      } else if (local.folderAppearancePending && !existingRemoteFolder.folderAppearancePending) {
        await WatchDB.put('folders',{...existingRemoteFolder,appearance:normalizeFolderAppearance(local.appearance),folderAppearancePending:true});
      }
      changed = true;
    }
    if (changed) await loadData();
  }

  async function pushPending(remoteFolderIds=null) {
    const folders = await WatchDB.getAll('folders');
    const upsertedFolders=new Set();
    for (const f of folders.filter(x => x.pendingSync)) {
      await FolioCloud.upsertFolder(f);
      upsertedFolders.add(f.id);
      await clearFolderPending(f.id,f.order);
    }
    // A reorder is an isolated PATCH; never rewrite name/accounting flags just
    // because a folder moved. Unsynced newly created folders use the normal upsert.
    for(const f of (await WatchDB.getAll('folders')).filter(f=>f.folderOrderPending&&!f.pendingSync)){
      if(remoteFolderIds && !remoteFolderIds.has(f.id))continue; // deleted remotely; the subsequent pull removes it
      if(!await FolioCloud.updateFolderOrder(f.id,f.order))throw new Error('L’ordre du dossier n’a pas pu être synchronisé.');
      const current=await WatchDB.get('folders',f.id);
      if(current && current.order===f.order)await WatchDB.put('folders',{...current,folderOrderPending:false});
    }
    // Appearance has its own pending flag and isolated PATCH. Renaming, reordering
    // and excluding a folder must not overwrite an image edited on another device.
    for(const f of (await WatchDB.getAll('folders')).filter(f=>f.folderAppearancePending)){
      if(remoteFolderIds && !remoteFolderIds.has(f.id) && !upsertedFolders.has(f.id))continue;
      const appearance=normalizeFolderAppearance(f.appearance);
      if(!await FolioCloud.updateFolderAppearance(f.id,appearance))throw new Error('L’apparence du dossier n’a pas pu être synchronisée.');
      const current=await WatchDB.get('folders',f.id);
      if(current && JSON.stringify(normalizeFolderAppearance(current.appearance))===JSON.stringify(appearance)){
        await WatchDB.put('folders',{...current,folderAppearancePending:false});
      }
    }
    const watches = await WatchDB.getAll('watches');
    for (const w of watches.filter(x => x.pendingSync)) {
      let rows=null;
      if (w.pendingSync === 'meta') await FolioCloud.upsertItem(w);
      else rows=await FolioCloud.saveItemWithPhotos(w);
      await clearItemPending(w.id,rows);
    }
    for (const w of await WatchDB.getAll('watches')) await pushPhotoFocusEdits(w);
    // Les événements sont append-only ; un identifiant stable rend les retries idempotents.
    for (const w of watches) {
      const pending = workshopEvents(w).filter(e => e.pending);
      if (pending.length) await FolioCloud.appendWorkshopEvents(w.id, pending);
    }
    const settings = await WatchDB.get('settings', 'main');
    if (settings?.pendingSync) {
      await FolioCloud.upsertSettings(settings);
      await clearSettingsPending();
    }
    await pushThemePending();
  }

  function remoteTime(value) {
    const n = Date.parse(value || '');
    return Number.isFinite(n) ? n : Date.now();
  }

  async function mapWithConcurrency(list, limit, fn) {
    const out = new Array(list.length);
    let cursor = 0;
    const workers = Array.from({ length: Math.min(limit, list.length) }, async () => {
      while (true) {
        const i = cursor++;
        if (i >= list.length) break;
        out[i] = await fn(list[i], i);
      }
    });
    await Promise.all(workers);
    return out;
  }

  async function applyRemoteLibrary(remote) {
    const existing = new Map((await WatchDB.getAll('watches')).map(w => [w.id, w]));
    const eventsByItem = new Map();
    for (const row of remote.workshopEvents || []) {
      if (!eventsByItem.has(row.item_id)) eventsByItem.set(row.item_id, []);
      eventsByItem.get(row.item_id).push({ id:row.id, phase:row.phase, status:row.status, notes:row.notes || '', measurements:row.measurements || {}, occurredAt:row.occurred_at, createdAt:row.created_at, source:row.source, pending:false });
    }
    const photosByItem = new Map();
    for (const row of remote.photos || []) {
      if (!photosByItem.has(row.item_id)) photosByItem.set(row.item_id, []);
      photosByItem.get(row.item_id).push(row);
    }
    for (const rows of photosByItem.values()) rows.sort((a,b) => (a.sort_order || 0) - (b.sort_order || 0));

    const localItems = await mapWithConcurrency(remote.items || [], 4, async row => {
      const rows = photosByItem.get(row.id) || [];
      const old = existing.get(row.id);
      const updatedAt = remoteTime(row.updated_at);
      let photos = null;
      let photoSyncIncomplete=false;
      let kinds = rows.map(r => photoKind(r.photo_kind));
      let ids=rows.map(r=>r.id || null);
      const edits=old?.photoFocusEdits || {};
      let focuses=rows.map(r=>photoFocus(edits[r.id] || {x:r.focus_x,y:r.focus_y}));
      const sameIds=rows.length>0 && ids.every((id,i)=>id && id===old?.photoIds?.[i]);
      if (old && !old.pendingSync && !old.photoSyncIncomplete && (sameIds || (Math.abs((Number(old.updatedAt) || 0) - updatedAt) < 1000 && !old.photoIds?.some(Boolean))) && (old.photos || []).length === rows.length) {
        photos = old.photos || [];
      } else {
        try {
          photos = await mapWithConcurrency(rows, 4, r => FolioCloud.downloadPhoto(r.storage_path));
        } catch (err) {
          console.warn('Folio: certaines photos n’ont pas pu être téléchargées', err);
          photoSyncIncomplete=true;
          photos = old?.photos || [];
          kinds = (old?.photoKinds || []).map(photoKind);
          ids=(old?.photoIds || []).slice();
          focuses=(old?.photos || []).map((_,i)=>photoFocus(old?.photoFocuses?.[i]));
        }
      }
      const events = new Map((eventsByItem.get(row.id) || []).map(e => [e.id,e]));
      for (const e of workshopEvents(old).filter(e => e.pending)) if (!events.has(e.id)) events.set(e.id,e);
      return {
        id: row.id,
        folderId: row.folder_id,
        name: row.name || '',
        listingTitle: row.listing_title || '',
        askingPrice: row.asking_price === null || row.asking_price === undefined ? null : Number(row.asking_price),
        description: row.description || '',
        study: row.study_json && typeof row.study_json === 'object' ? row.study_json : null,
        buyPrice: row.purchase_price === null ? null : Number(row.purchase_price),
        sellPrice: row.sale_price === null ? null : Number(row.sale_price),
        fees: row.fees === null || row.fees === undefined ? sumExtraCosts(row.extra_costs) : Number(row.fees),
        extraCosts: Array.isArray(row.extra_costs) ? row.extra_costs : null,
        order: Number(row.sort_order) || 0,
        photos,
        photoSyncIncomplete,
        photoKinds: kinds,
        photoIds:ids,
        photoFocuses:focuses,
        photoFocusEdits:edits,
        workshopEvents: [...events.values()],
        createdAt: remoteTime(row.created_at),
        updatedAt,
        pendingSync: false
      };
    });

    const localFolders = (remote.folders || []).map(row => ({
      id: row.id,
      name: row.name || '',
      order: Number(row.sort_order) || 0,
      includeInTotals: row.include_in_totals !== false,
      createdAt: remoteTime(row.created_at),
      updatedAt: remoteTime(row.updated_at),
      appearance: normalizeFolderAppearance(row.appearance),
      folderAppearancePending:false,
      pendingSync: false
    }));

    await WatchDB.clear('watches');
    await WatchDB.clear('folders');
    for (const f of localFolders) await WatchDB.put('folders', f);
    for (const w of localItems) await WatchDB.put('watches', w);
    if (remote.settings) {
      await WatchDB.put('settings', {
        id: 'main',
        miscExpenses: Number(remote.settings.misc_expenses) || 0,
        updatedAt: remoteTime(remote.settings.updated_at),
        pendingSync: false
      });
    }
    if(remote.settings && Object.hasOwn(remote.settings,'theme')){
      const localTheme=await WatchDB.get('settings','theme');
      if(!localTheme?.pendingSync)await saveThemeLocal(remote.settings.theme,{pendingSync:false});
    }
    await loadData();
  }

  async function syncNow({ silent=false } = {}) {
    if (!FolioCloud.isSignedIn()) {
      setSyncStatus('local');
      if (!silent) showLoginSheet();
      return false;
    }
    if (state.syncBusy || state.workshopSaving || state.expenseSaving || state.folderDragActive || state.folderOrderSaving || state.folderAppearanceSaving || state.themeSaving) return false;
    state.syncBusy = true;
    setSyncStatus('syncing');
    try {
      await normalizeLocalIds();
      await loadData();
      await processDeleteQueue();
      await pushThemePending();

      let remote = await FolioCloud.fetchLibrary();
      const remoteHasData = (remote.folders?.length || 0) + (remote.items?.length || 0) > 0;
      if (remoteHasData) await reconcileLocalFoldersWithRemote(remote);

      if (remoteHasData && defaultFolderNamesOnly() && !state.folders.some(f=>f.folderOrderPending||f.folderAppearancePending)) {
        // Sur un nouvel appareil, ne pousse pas trois dossiers locaux vides devant une bibliothèque existante.
        await applyRemoteLibrary(remote);
      } else {
        if (!remoteHasData) await markAllPendingFull({restoreAppearance:true});
        await pushPending(remoteHasData ? new Set((remote.folders||[]).map(f=>f.id)) : null);
        remote = await FolioCloud.fetchLibrary();
        if ((remote.folders?.length || 0) + (remote.items?.length || 0) > 0) await applyRemoteLibrary(remote);
      }

      if (!state.folders.length) {
        await initDefaults();
        await loadData();
        await pushPending();
      }

      // Les bibliothèques créées avant V6.4 reçoivent automatiquement le dossier Réparation.
      await ensureRepairFolder({ sync:true });
      await ensureWorkshopFolder({ sync:true });
      await ensureReadyFolder({ sync:true });
      await loadData();

      setSyncStatus('synced');
      render();
      if (!silent) toast('Folio synchronisé');
      return true;
    } catch (err) {
      console.error(err);
      setSyncStatus('error', err.message);
      if (!silent) alert(`Synchronisation impossible : ${err.message}`);
      return false;
    } finally {
      state.syncBusy = false;
    }
  }

  function showLoginSheet() {
    openSheet(`
      <h2 class="sheet-title">Connexion Folio</h2>
      <form id="loginForm" class="form">
        <div class="login-note">Connecte ton Mac et ton téléphone avec le même compte pour retrouver automatiquement la même bibliothèque.</div>
        <div class="field"><label>Adresse e-mail</label><input id="loginEmail" type="email" autocomplete="username" required></div>
        <div class="field"><label>Mot de passe</label><input id="loginPassword" type="password" autocomplete="current-password" required></div>
        <div class="form-actions"><button type="button" class="btn secondary" data-close>Plus tard</button><button class="btn primary">Se connecter</button></div>
      </form>`);
    els.sheetContent.querySelector('[data-close]').addEventListener('click', closeSheet);
    els.sheetContent.querySelector('#loginForm').addEventListener('submit', async e => {
      e.preventDefault();
      const button = e.currentTarget.querySelector('.btn.primary');
      button.disabled = true;
      button.textContent = 'Connexion…';
      try {
        const email = els.sheetContent.querySelector('#loginEmail').value.trim();
        const password = els.sheetContent.querySelector('#loginPassword').value;
        await FolioCloud.signIn(email, password);
        closeSheet();
        await syncNow({ silent:false });
      } catch (err) {
        console.error(err);
        alert(`Connexion impossible : ${err.message}`);
        button.disabled = false;
        button.textContent = 'Se connecter';
      }
    });
  }

  function showSyncMenu() {
    if (!FolioCloud.isSignedIn()) return showLoginSheet();
    const user = FolioCloud.getUser();
    openSheet(`
      <h2 class="sheet-title">Synchronisation</h2>
      <div class="account-card">Compte Folio :<br><strong>${esc(user?.email || 'Utilisateur connecté')}</strong></div>
      <div class="sheet-list" style="margin-top:10px;">
        <button class="sheet-action" data-sync="now"><strong>Synchroniser maintenant</strong><small>Récupère les changements faits sur tes autres appareils.</small></button>
        <button class="sheet-action" data-sync="logout"><strong>Se déconnecter</strong><small>Les données déjà téléchargées restent disponibles localement sur cet appareil.</small></button>
      </div>`);
    els.sheetContent.querySelector('[data-sync="now"]').addEventListener('click', async () => { closeSheet(); await syncNow({ silent:false }); });
    els.sheetContent.querySelector('[data-sync="logout"]').addEventListener('click', async () => {
      await FolioCloud.signOut();
      closeSheet();
      setSyncStatus('local');
      if (['messages','message-thread'].includes(state.view.type)) setView('home');
      globalThis.FolioMessages?.poll();
      toast('Synchronisation déconnectée');
    });
  }

  async function syncImportedLibrary() {
    if (!FolioCloud.isSignedIn()) return;
    await normalizeLocalIds();
    await markAllPendingFull();
    await loadData();
    syncNow({ silent:true });
  }

  function cleanupObjectUrls() {
    for (const url of state.objectUrls) URL.revokeObjectURL(url);
    state.objectUrls.clear();
  }

  function blobUrl(blob) {
    if (!(blob instanceof Blob)) return null;
    const url = URL.createObjectURL(blob);
    state.objectUrls.add(url);
    return url;
  }

  // The persisted fees field remains the accounting aggregate; details are a breakdown, never an additional charge.
  const cents = value => Math.round((Number.isFinite(Number(value)) ? Number(value) : 0) * 100);
  const sumExtraCosts = lines => (Array.isArray(lines) ? lines : []).reduce((n,line)=>n+cents(line?.amount),0)/100;
  const feeTotal = w => w?.fees !== null && w?.fees !== undefined && w?.fees !== '' && Number.isFinite(Number(w.fees)) ? Number(w.fees) : sumExtraCosts(w?.extraCosts);
  const totalCost = w => (cents(w?.buyPrice)+cents(feeTotal(w)))/100;
  function extraCostLines(w) {
    const lines=(Array.isArray(w?.extraCosts)?w.extraCosts:[]).filter(line=>line && line.amount !== null && line.amount !== '' && Number.isFinite(Number(line.amount))).map(line=>({label:String(line.label||'Frais non détaillés'),amount:cents(line.amount)/100}));
    const remainder=cents(feeTotal(w))-cents(sumExtraCosts(lines));
    if(remainder!==0)lines.push({label:!lines.length?'Frais non détaillés':remainder>0?'Frais non détaillés':'Ajustement des frais (ancien total)',amount:remainder/100});
    return lines;
  }

  function watchProfit(w, folder=state.folders.find(f=>f.id===w?.folderId)) {
    const sell = num(w.sellPrice);
    // Keep the existing realized-profit rule, including service costs before invoicing.
    if (isRepairFolder(folder)) return (cents(sell)-cents(totalCost(w)))/100;
    if (sell === null) return null;
    return (cents(sell)-cents(totalCost(w)))/100;
  }

  function totals(watches) {
    let buy = 0, sell = 0, fees = 0, profit = 0;
    for (const w of watches) {
      buy += cents(w.buyPrice);
      fees += cents(feeTotal(w));
      if (num(w.sellPrice) !== null) sell += cents(w.sellPrice);
      const p = watchProfit(w);
      if (p !== null) profit += cents(p);
    }
    return { buy:buy/100, sell:sell/100, fees:fees/100, cost:(buy+fees)/100, profit:profit/100 };
  }

  function folderIncludedInTotals(folder) {
    return !isExpenseFolder(folder) && (!folder || folder.includeInTotals !== false);
  }

  function watchesIncludedInGeneralTotals() {
    const folderById = new Map(state.folders.map(f => [f.id, f]));
    return state.watches.filter(w => folderIncludedInTotals(folderById.get(w.folderId)));
  }

  function profitClass(value) {
    if (value > 0) return 'positive';
    if (value < 0) return 'negative';
    return '';
  }

  function summaryHtml(t, title='Total général', labels={ buy:'Coût total', sell:'Vente', profit:'Bénéfice' }) {
    return `
      <section class="summary">
        <div class="summary-title">${esc(title)}</div>
        <div class="summary-grid">
          <div class="metric"><div class="metric-label">${esc(labels.buy)}</div><div class="metric-value">${euro(t.cost)}</div></div>
          <div class="metric"><div class="metric-label">${esc(labels.sell)}</div><div class="metric-value">${euro(t.sell)}</div></div>
          <div class="metric"><div class="metric-label">${esc(labels.profit)}</div><div class="metric-value ${profitClass(t.profit)}">${euro(t.profit)}</div></div>
        </div>
      </section>`;
  }

  function homeSummaryHtml(t) {
    const misc = miscExpenseTotal();
    const treasury = (cents(t.sell)-cents(t.cost)-cents(misc))/100;
    return `
      <section class="summary home-summary" aria-label="Total général">
        <div class="home-ledger-primary">
          <div class="metric">
            <div class="metric-label">Bénéfice réalisé</div>
            <div class="metric-value ${profitClass(t.profit)}">${euro(t.profit)}</div>
          </div>
          <div class="metric treasury-block">
            <div class="metric-label">Trésorerie</div>
            <div class="metric-value ${profitClass(treasury)}">${euro(treasury)}</div>
          </div>
        </div>
        <div class="home-ledger-secondary">
          <div class="metric"><div class="metric-label">Coût total</div><div class="metric-value">${euro(t.cost)}</div></div>
          <div class="metric"><div class="metric-label">Recette</div><div class="metric-value">${euro(t.sell)}</div></div>
          <div class="metric misc-expense-block">
            <button type="button" class="misc-expenses-link" data-action="open-expenses" aria-label="Frais divers : ${euro(misc)}. Ouvrir l’historique">
              <span class="metric-label">Frais divers</span>
              <span class="misc-expenses-value"><span class="metric-value">${euro(misc)}</span><span class="misc-expenses-arrow" aria-hidden="true">›</span></span>
            </button>
          </div>
        </div>
      </section>`;
  }

  async function initDefaults() {
    const folders = await WatchDB.getAll('folders');
    if (folders.length) return;
    const now = Date.now();
    const defaults = ['À réparer', 'À vendre', 'En vente', 'Vendus', 'Collection', 'Réparation'];
    for (let i = 0; i < defaults.length; i++) {
      await WatchDB.put('folders', {
        id: newUuid(),
        name: defaults[i],
        order: i,
        includeInTotals: true,
        createdAt: now + i,
        updatedAt: now + i,
        pendingSync: true
      });
    }
  }

  async function ensureRepairFolder({ sync=true } = {}) {
    const folders = await WatchDB.getAll('folders');
    const existing = folders.find(isRepairFolder);
    if (existing) return existing;

    const now = Date.now();
    const folder = {
      id: newUuid(),
      name: 'Réparation',
      order: folders.length,
      includeInTotals: true,
      createdAt: now,
      updatedAt: now,
      pendingSync: true
    };
    await WatchDB.put('folders', folder);
    if (sync && FolioCloud.isSignedIn()) await syncFolderRecord(folder, { quiet:true });
    return folder;
  }

  async function ensureWorkshopFolder({ sync=true } = {}) {
    const folders = await WatchDB.getAll('folders');
    if (folders.some(f => normalizeFolderName(f.name) === 'a reparer')) return;
    const now = Date.now();
    const folder = { id:newUuid(), name:'À réparer', order:folders.length, includeInTotals:true, createdAt:now, updatedAt:now, pendingSync:true };
    await WatchDB.put('folders', folder);
    if (sync && FolioCloud.isSignedIn()) await syncFolderRecord(folder, { quiet:true });
  }

  async function ensureReadyFolder({ sync=true } = {}) {
    const folders = await WatchDB.getAll('folders');
    if (folders.some(f=>folderStage(f)==='ready')) return;
    const now=Date.now(), source=folders.find(f=>folderStage(f)==='repair');
    const folder={id:newUuid(),name:'À vendre',order:folders.length,includeInTotals:source?.includeInTotals!==false,createdAt:now,updatedAt:now,pendingSync:true};
    await WatchDB.put('folders',folder);
    if (sync && FolioCloud.isSignedIn()) await syncFolderRecord(folder,{quiet:true});
  }

  // Legacy sort_order values retain the established workflow order. A reserved
  // integer range identifies folders explicitly positioned by the user.
  const MANUAL_FOLDER_ORDER_BASE=1000000;
  function hasManualFolderOrder(f) {
    return Number.isInteger(Number(f?.order)) && Number(f.order)>=MANUAL_FOLDER_ORDER_BASE;
  }
  function displayFolderOrder(folders) {
    return folders.slice().sort((a,b)=>{
      const am=hasManualFolderOrder(a),bm=hasManualFolderOrder(b);
      if(am!==bm)return am?-1:1;
      if(am&&bm&&Number(a.order)!==Number(b.order))return Number(a.order)-Number(b.order);
      return workflowFolderRank(a)-workflowFolderRank(b) || (Number(a.createdAt)||0)-(Number(b.createdAt)||0) || String(a.id).localeCompare(String(b.id));
    });
  }

  function folderOrderChanges(folders,orderedIds) {
    const byId=new Map(folders.map(f=>[String(f.id),f]));
    if(orderedIds.length!==byId.size || new Set(orderedIds).size!==byId.size || orderedIds.some(id=>!byId.has(id)))return null;
    if(displayFolderOrder(folders).every((f,i)=>String(f.id)===orderedIds[i]))return [];
    return orderedIds.map((id,i)=>({...byId.get(id),order:MANUAL_FOLDER_ORDER_BASE+i,folderOrderPending:true}))
      .filter(f=>Number(byId.get(String(f.id)).order)!==f.order);
  }

  async function persistFolderOrder(orderedIds) {
    if(state.syncBusy || state.workshopSaving || state.folderOrderSaving || state.folderAppearanceSaving || state.syncStatus==='syncing'){
      toast('Synchronisation en cours. Réessaie dans quelques instants.');return false;
    }
    state.folderOrderSaving=true;
    let saved=false;
    try{
      const folders=await WatchDB.getAll('folders');
      const changed=folderOrderChanges(watchFolders(folders),orderedIds);
      if(changed===null){toast('Les dossiers ont changé. Réessaie.');return false;}
      if(!changed.length)return false;
      await WatchDB.putMany('folders',changed);
      await loadData();
      saved=true;
    }catch(err){
      console.error(err);toast('Impossible d’enregistrer cet ordre.');
    }finally{state.folderOrderSaving=false;}
    if(saved&&FolioCloud.isSignedIn())syncNow({silent:true});
    return saved;
  }

  async function loadData() {
    state.folders = displayFolderOrder(await WatchDB.getAll('folders'));
    state.watches = (await WatchDB.getAll('watches')).sort((a,b) => b.createdAt - a.createdAt);
    const settings = await WatchDB.get('settings', 'main');
    state.miscExpenses = Number(settings?.miscExpenses) || 0;
    state.miscExpensesUpdatedAt = Number(settings?.updatedAt) || 0;
    state.miscExpensesPendingSync = !!settings?.pendingSync;
    const palette=await WatchDB.get('settings','theme');
    state.theme=normalizeTheme(palette?.palette);
    if(!state.themePreviewActive)applyTheme(state.theme);
  }

  // Preferences affect presentation only; the manually saved sort_order stays intact.
  const FOLDER_SORT_MODES=['manual','name','buyPrice','costTotal','askingPrice','sellPrice','createdAt'];
  const naturalNameOrder=new Intl.Collator('fr',{numeric:true,sensitivity:'base'});
  const folderSortKey=id=>'folio-folder-sort-v1:'+id;
  function normalizeFolderSort(value) {
    const mode=FOLDER_SORT_MODES.includes(value?.mode)?value.mode:'manual';
    const direction=value?.direction==='desc'?'desc':value?.direction==='asc'?'asc':mode==='createdAt'?'desc':'asc';
    return {mode,direction};
  }
  function getFolderSort(id) {
    if(!state.folderSortPrefs.has(id)){
      let value;
      try{value=JSON.parse(localStorage.getItem(folderSortKey(id))||'null');}catch(_){}
      state.folderSortPrefs.set(id,normalizeFolderSort(value));
    }
    return state.folderSortPrefs.get(id);
  }
  function setFolderSort(id,value) {
    const next=normalizeFolderSort(value);
    state.folderSortPrefs.set(id,next);
    try{localStorage.setItem(folderSortKey(id),JSON.stringify(next));}catch(_){}
    return next;
  }
  function manualWatchOrder(a,b) {
    const ao=num(a.order),bo=num(b.order);
    const ah=ao!==null&&Number.isFinite(ao),bh=bo!==null&&Number.isFinite(bo);
    if(ah&&bh&&ao!==bo)return ao-bo;
    if(ah!==bh)return ah?-1:1;
    return (Number(b.createdAt)||0)-(Number(a.createdAt)||0) || String(a.id).localeCompare(String(b.id));
  }
  function folderWatches(folderId,sort=getFolderSort(folderId)) {
    const {mode,direction}=normalizeFolderSort(sort),mult=direction==='desc'?-1:1;
    const value=w=>{
      if(mode==='name')return String(w.name||'').trim()||null;
      if(mode==='costTotal')return num(w.buyPrice)===null&&!feeTotal(w)?null:totalCost(w);
      const n=num(w[mode]);
      return n!==null&&Number.isFinite(n)?n:null;
    };
    return state.watches.filter(w=>w.folderId===folderId).sort((a,b)=>{
      if(mode==='manual')return manualWatchOrder(a,b);
      const av=value(a),bv=value(b);
      // Unknown prices/names/dates remain at the end in both directions.
      if(av===null||bv===null)return av===bv?manualWatchOrder(a,b):av===null?1:-1;
      const diff=mode==='name'?naturalNameOrder.compare(av,bv):av-bv;
      return diff*mult || manualWatchOrder(a,b);
    });
  }
  function folderSortHtml(folder) {
    const sort=getFolderSort(folder.id),repair=isRepairFolder(folder);
    const choices=[['manual','Ordre manuel'],['name','Nom / numéro'],['costTotal','Coût total'],['buyPrice',repair?'Coût de base':'Prix d’achat'],...(!repair?[['askingPrice','Prix demandé']]:[]),['sellPrice',repair?'Prix réparation':'Prix de vente'],['createdAt','Date de création']];
    const labels=sort.mode==='createdAt'?{asc:'Anciennes d’abord',desc:'Récentes d’abord'}:{asc:'Croissant',desc:'Décroissant'};
    const direction=sort.mode!=='manual'?`<button type="button" class="folder-sort-direction" data-sort-direction aria-label="Ordre : ${labels[sort.direction]}. Inverser le tri"><span aria-hidden="true">${sort.direction==='asc'?'↑':'↓'}</span> ${labels[sort.direction]}</button>`:'';
    return `<div class="folder-sort"><label for="folderSortMode">Classer par</label><select id="folderSortMode" aria-label="Classer par">${choices.map(([k,label])=>`<option value="${k}" ${k===sort.mode?'selected':''}>${esc(label)}</option>`).join('')}</select>${direction}</div>`;
  }
  function bindFolderSort(folderId) {
    document.getElementById('folderSortMode')?.addEventListener('change',e=>{
      const mode=e.target.value;
      setFolderSort(folderId,{mode,direction:mode==='createdAt'?'desc':'asc'});render();
    });
    document.querySelector('[data-sort-direction]')?.addEventListener('click',()=>{
      const sort=getFolderSort(folderId);
      setFolderSort(folderId,{mode:sort.mode,direction:sort.direction==='asc'?'desc':'asc'});render();
    });
  }

  function topOrderForFolder(folderId, excludeId = null) {
    const orders = state.watches
      .filter(w => w.folderId === folderId && w.id !== excludeId)
      .map(w => Number(w.order))
      .filter(Number.isFinite);
    return orders.length ? Math.min(...orders) - 1 : -1;
  }

  // The installed Android PWA uses the browser's real back stack. Each
  // navigation level gets one entry; the app arrow consumes the same entries.
  const BROWSER_NAV_KEY='folio-navigation-v1';
  const browserNav={session:null,pending:false};
  function viewDepth(view) {
    return ['watch','brand','study','history-era','message-thread'].includes(view?.type) ? 2 : view?.type && view.type!=='home' ? 1 : 0;
  }
  function parentView(view) {
    if(view.type==='watch') return {type:'folder',id:state.watches.find(w=>w.id===view.id)?.folderId||null};
    const parent={brand:'brands',study:'studies','history-era':'history','message-thread':'messages'}[view.type];
    return {type:parent||'home',id:null};
  }
  function navEntry(view) {
    return {key:BROWSER_NAV_KEY,session:browserNav.session,depth:viewDepth(view),view:{type:view.type,id:view.id??null}};
  }
  function matchesBrowserNav(entry) {
    return !!entry && entry.key===BROWSER_NAV_KEY && entry.session===browserNav.session && [0,1,2].includes(entry.depth);
  }
  function syncViewHistory() {
    if(!browserNav.session || browserNav.pending) return;
    const history=window.history;
    const next=navEntry(state.view);
    const current=history.state;
    if(!matchesBrowserNav(current)) {
      history.replaceState(navEntry({type:'home'}),'');
      if(next.depth===0)return;
      if(next.depth===2)history.pushState(navEntry(parentView(state.view)),'');
      history.pushState(next,'');
      return;
    }
    if(next.depth<current.depth) {
      browserNav.pending=true;
      history.go(next.depth-current.depth);
    } else if(next.depth>current.depth) {
      if(next.depth-current.depth===2) history.pushState(navEntry(parentView(state.view)),'');
      history.pushState(next,'');
    } else history.replaceState(next,'');
  }
  function onBrowserPopState(event) {
    const entry=event.state;
    if(browserNav.pending) {
      // A programmatic return (app arrow, delete, import) has already
      // updated the UI. Reconcile the history entry without rerendering it.
      browserNav.pending=false;
      syncViewHistory();
      return;
    }
    if(!matchesBrowserNav(entry))return; // do not trap the real Back at home
    const depth=viewDepth(state.view);
    if(entry.depth<depth) {
      if(entry.depth===0) setView('home');
      else navigateBack(); // includes finding the watch in its current folder
    } else if(entry.view?.type) {
      // Browser Forward, or revisiting another entry of the same depth.
      setView(entry.view.type,entry.view.id??null);
    }
  }
  function initBrowserNavigation() {
    if(typeof window==='undefined' || !window.history?.pushState) return;
    const existing=window.history.state;
    browserNav.session=existing?.key===BROWSER_NAV_KEY && existing.session ? existing.session : newUuid();
    window.addEventListener('popstate',onBrowserPopState);
    // Folio restores the selected card itself; browser auto-restoration would
    // otherwise overwrite that scroll position after popstate.
    if('scrollRestoration' in window.history)window.history.scrollRestoration='manual';
    syncViewHistory();
  }

  function findWatchCard(watchId) {
    return Array.from(els.main.querySelectorAll('[data-watch-id]')).find(card=>card.dataset.watchId===watchId) || null;
  }

  function rememberWatchReturn(watchId) {
    const card=findWatchCard(watchId);
    state.watchReturnAnchor=card ? {watchId,folderId:state.view.id,top:card.getBoundingClientRect().top} : null;
  }

  function restoreWatchPosition(watchId, previousTop=null) {
    const card=findWatchCard(watchId);
    if (!card) return false;
    const rect=card.getBoundingClientRect();
    const headerHeight=document.querySelector('.topbar')?.getBoundingClientRect().height || 0;
    const minTop=headerHeight+8;
    const maxTop=Math.max(minTop,window.innerHeight-rect.height-8);
    // Keep the card at its previous position; a moved/new watch is centered
    // in the available viewport. Never hide its top under the sticky header.
    const preferred=Number.isFinite(previousTop) ? previousTop : (minTop+maxTop)/2;
    const targetTop=Math.max(minTop,Math.min(maxTop,preferred));
    window.scrollTo({top:Math.max(0,window.scrollY+rect.top-targetTop),behavior:'instant'});
    return true;
  }

  function setView(type, id=null, {returnWatchId=null, returnTop=null}={}) {
    if(type==='watch' && state.view.type==='folder') rememberWatchReturn(id);
    else if(type!=='watch' || state.view.type!=='watch' || state.view.id!==id) state.watchReturnAnchor=null;
    closeSheet();
    if(type!=='watch' || state.view.type!=='watch' || state.view.id!==id) { state.detailPhotoIndex=null; state.workshopExpanded=false; }
    state.view = { type, id };
    render();
    if(state.view.type!==type || state.view.id!==id)return;
    syncViewHistory();
    if(type==='folder' && returnWatchId && restoreWatchPosition(returnWatchId,returnTop))return;
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function returnFromWatch() {
    const watchId=state.view.id;
    const w=state.watches.find(x=>x.id===watchId);
    const anchor=state.watchReturnAnchor;
    if(!w?.folderId) return setView('home');
    const returnTop=anchor?.watchId===watchId && anchor.folderId===w.folderId ? anchor.top : null;
    setView('folder',w.folderId,{returnWatchId:watchId,returnTop});
  }

  function render() {
    state.folderDragCleanup?.();
    state.folderDragCleanup=null;
    cleanupObjectUrls();
    const { type, id } = state.view;
    els.backBtn.classList.toggle('hidden', type === 'home');
    els.fab.classList.remove('hidden');

    if (type === 'messages' || type === 'message-thread') {
      els.subtitle.textContent='Messagerie Showcase';
      els.fab.classList.add('hidden');
      return globalThis.FolioMessages.render({root:els.main,id:type==='message-thread'?id:null,openThread:threadId=>setView('message-thread',threadId),back:()=>setView('messages'),login:showLoginSheet});
    }
    globalThis.FolioMessages?.clear();
    if (type === 'home') return renderHome();
    if (type === 'folder') return renderFolder(id);
    if (type === 'expenses') return renderMiscExpenses();
    if (type === 'watch') return renderWatch(id);
    if (type === 'studies') return renderStudies();
    if (type === 'study') return renderStudy(id);
    if (type === 'brands') return renderBrands();
    if (type === 'brand') return renderBrand(id);
    if (type === 'history') return renderHistory();
    if (type === 'history-era') return renderHistoryEraDetail(id);
  }

  function folderRowHtml(f, fw) {
    const ft = totals(fw);
    const repair = isRepairFolder(f);
    const included = folderIncludedInTotals(f);
    const includeLabel = 'Inclure dans les totaux : ' + f.name;
    const visualStage = folderVisualStage(f);
    const customAccent=normalizeFolderAppearance(f.appearance)?.color;
    return `
      <div class="folder-card ${included ? '' : 'excluded-from-totals'} ${repair ? 'repair-folder-card' : ''}" data-folder-stage="${visualStage}" data-folder-row="${esc(f.id)}"${customAccent ? ' style="--folder-custom-color:'+customAccent+'"' : ''}>
        <button type="button" class="folder-avatar-button" data-folder-appearance="${esc(f.id)}" aria-label="Personnaliser le dossier ${esc(f.name)}" title="Changer l’image et la couleur"><span class="folder-avatar">${folderAvatarHtml(f)}</span></button>
        <button type="button" class="folder-card-open" data-folder-id="${esc(f.id)}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" title="Appui prolongé puis glisser pour réorganiser">
          <div class="folder-top"><div class="folder-name">${esc(f.name)}</div><span class="folder-count">${fw.length} objet${fw.length > 1 ? 's' : ''}</span></div>
          <div class="folder-stats">
            <div class="stat-row" data-zero="${ft.cost === 0}"><span>Coût total</span><strong>${euro(ft.cost)}</strong></div>
            <div class="stat-row" data-zero="${ft.sell === 0}"><span>${repair ? 'Recette' : 'Vente'}</span><strong>${euro(ft.sell)}</strong></div>
            <div class="stat-row" data-zero="${ft.profit === 0}"><span>Bénéfice</span><strong class="${profitClass(ft.profit)}">${euro(ft.profit)}</strong></div>
          </div>
        </button>
        <label class="folder-total-toggle" title="${esc(includeLabel)}">
          <span>Totaux</span><input type="checkbox" data-folder-total-toggle="${esc(f.id)}" aria-label="${esc(includeLabel)}" ${included ? 'checked' : ''}>
        </label>
      </div>`;
  }

  function bindFolderSorting() {
    const root=document.querySelector?.('[data-folder-grid]');
    if(!root)return;
    const cards=()=>Array.from(root.querySelectorAll('[data-folder-row]'));
    const ids=()=>cards().map(el=>el.dataset.folderRow);
    const cardOf=target=>target?.closest?.('.folder-card-open')?.closest('[data-folder-row]');
    let gesture=null, timer=null, scrollFrame=0;

    function clearTimer(){if(timer!==null){clearTimeout(timer);timer=null;}}
    function restoreOrder(order){
      const byId=new Map(cards().map(el=>[el.dataset.folderRow,el]));
      order.forEach(id=>{const el=byId.get(id);if(el)root.appendChild(el);});
    }
    function stop(restore=false){
      clearTimer();
      if(scrollFrame){cancelAnimationFrame(scrollFrame);scrollFrame=0;}
      const g=gesture;gesture=null;
      if(!g)return;
      if(g.active&&restore)restoreOrder(g.original);
      g.card.classList.remove('is-folder-dragging');
      root.classList.remove('is-folder-sorting');
      state.folderDragActive=false;
      if(g.active)state.suppressFolderClickUntil=Date.now()+550;
      if(g.type==='mouse'&&g.active)try{root.releasePointerCapture(g.id);}catch(_){}
    }
    state.folderDragCleanup=()=>stop(true);
    function start(card,id,type,x,y,button){
      if(gesture || state.folderOrderSaving)return;
      gesture={card,button,id,type,startX:x,startY:y,y,active:false,original:ids()};
      timer=setTimeout(()=>activate(),350);
    }
    function activate(){
      clearTimer();
      const g=gesture;
      if(!g || !root.isConnected)return stop();
      if(state.syncBusy || state.workshopSaving || state.folderOrderSaving || state.syncStatus==='syncing'){
        state.suppressFolderClickUntil=Date.now()+450;
        toast('Synchronisation en cours. Réessaie dans quelques instants.');
        return stop();
      }
      g.active=true;
      state.folderDragActive=true;
      root.classList.add('is-folder-sorting');
      g.card.classList.add('is-folder-dragging');
      // Capture on the stationary grid, not the card that is moved in the DOM.
      if(g.type==='mouse')try{root.setPointerCapture(g.id);}catch(_){}
      if(g.type==='touch')try{navigator.vibrate?.(18);}catch(_){}
    }
    function moveAt(y){
      const g=gesture;if(!g?.active)return;
      g.y=y;
      // Cross a neighbour's centre before swapping. Use live DOM bounds.
      const others=cards().filter(el=>el!==g.card);
      const before=others.find(el=>{const r=el.getBoundingClientRect();return y<r.top+r.height/2;})||null;
      if(g.card.nextElementSibling!==before)root.insertBefore(g.card,before);
    }
    function autoScroll(){
      scrollFrame=0;
      const g=gesture;if(!g?.active)return;
      const top=Math.max(85,document.querySelector('.topbar')?.getBoundingClientRect().bottom||0);
      const bottom=window.innerHeight;
      const delta=g.y<top+28?-Math.min(14,(top+28-g.y)/3):g.y>bottom-45?Math.min(14,(g.y-(bottom-45))/3):0;
      if(!delta)return;
      const old=window.scrollY;
      window.scrollBy(0,delta);
      moveAt(g.y);
      if(window.scrollY!==old)scrollFrame=requestAnimationFrame(autoScroll);
    }
    function scheduleScroll(){if(!scrollFrame)scrollFrame=requestAnimationFrame(autoScroll);}
    async function commit(order,original,focusId=null){
      if(order.every((id,i)=>id===original[i]))return;
      const saved=await persistFolderOrder(order);
      if(state.view.type==='home'){
        render();
        if(focusId){
          Array.from(document.querySelectorAll('.folder-card-open')).find(btn=>btn.dataset.folderId===focusId)?.focus({preventScroll:true});
        }
      }
      if(saved)toast('Ordre des dossiers enregistré');
    }
    function finish(cancelled=false){
      const g=gesture;if(!g)return;
      const order=ids(),active=g.active,original=g.original;
      stop(cancelled);
      if(active&&!cancelled)commit(order,original);
    }

    root.addEventListener('pointerdown',e=>{
      if(e.pointerType!=='mouse'||e.button!==0)return;
      const card=cardOf(e.target);if(!card)return;
      const button=card.querySelector('.folder-card-open');
      start(card,e.pointerId,'mouse',e.clientX,e.clientY,button);
    });
    root.addEventListener('pointermove',e=>{
      const g=gesture;if(!g||g.type!=='mouse'||g.id!==e.pointerId)return;
      if(!g.active&&Math.abs(e.clientY-g.startY)>6)activate();
      else if(!g.active&&Math.abs(e.clientX-g.startX)>12)return stop();
      if(gesture?.active){e.preventDefault();moveAt(e.clientY);scheduleScroll();}
    });
    root.addEventListener('pointerup',e=>{if(gesture?.type==='mouse'&&gesture.id===e.pointerId){if(gesture.active)e.preventDefault();finish();}});
    root.addEventListener('pointercancel',e=>{if(gesture?.type==='mouse'&&gesture.id===e.pointerId)finish(true);});
    root.addEventListener('pointerleave',()=>{if(gesture?.type==='mouse'&&!gesture.active)stop();});
    root.addEventListener('lostpointercapture',e=>{if(gesture?.type==='mouse'&&gesture.id===e.pointerId)finish(true);});

    root.addEventListener('touchstart',e=>{
      if(e.touches.length!==1){if(gesture?.type==='touch')finish(true);return;}
      const card=cardOf(e.target);if(!card)return;
      const t=e.changedTouches[0];if(!t)return;
      start(card,t.identifier,'touch',t.clientX,t.clientY,card.querySelector('.folder-card-open'));
    },{passive:true});
    root.addEventListener('touchmove',e=>{
      const g=gesture;if(!g||g.type!=='touch')return;
      const t=Array.from(e.touches).find(x=>x.identifier===g.id);if(!t)return;
      if(!g.active){
        if(Math.hypot(t.clientX-g.startX,t.clientY-g.startY)>10)stop();
        return;
      }
      if(e.cancelable)e.preventDefault();
      moveAt(t.clientY);scheduleScroll();
    },{passive:false});
    root.addEventListener('touchend',e=>{
      if(gesture?.type!=='touch'||!Array.from(e.changedTouches).some(t=>t.identifier===gesture.id))return;
      if(gesture.active&&e.cancelable)e.preventDefault();
      finish();
    },{passive:false});
    root.addEventListener('touchcancel',()=>{if(gesture?.type==='touch')finish(true);});
    root.addEventListener('contextmenu',e=>{if(gesture?.type==='touch'||state.folderDragActive)e.preventDefault();});
    root.addEventListener('keydown',e=>{
      if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
      const card=cardOf(e.target);if(!card||gesture)return;
      const original=ids(),order=original.slice(),id=card.dataset.folderRow;
      const from=order.indexOf(id),to=from+(e.key==='ArrowUp'?-1:1);
      e.preventDefault();
      if(to<0||to>=order.length)return;
      [order[from],order[to]]=[order[to],order[from]];
      commit(order,original,id);
    });
  }

  function renderHome() {
    const folders=watchFolders(), expenseCount=expenseItems().length;
    const watchCount=state.watches.length-expenseCount;
    els.subtitle.textContent = `${watchCount} objet${watchCount > 1 ? 's' : ''}`;
    els.fab.setAttribute('aria-label', 'Ajouter un objet');
    els.fab.classList.add('hidden');
    const t = totals(watchesIncludedInGeneralTotals());
    let html = homeSummaryHtml(t);
    html += `<button type="button" class="chat-entry" data-action="open-messages"><strong>Messages Showcase</strong><span id="folioUnread" class="chat-badge" hidden></span><span class="chat-entry-arrow" aria-hidden="true">›</span></button>`;
    html += `<div class="section-head home-folders-head"><div class="home-folder-actions"><button type="button" class="text-btn" data-action="new-folder" aria-label="Nouveau dossier">＋ Dossier</button><button type="button" class="text-btn home-add-watch" data-action="new-watch" aria-label="Ajouter une montre">＋ Montre</button></div></div>`;

    if (!folders.length) {
      html += `<div class="empty"><span class="big">⌁</span>Aucun dossier pour le moment.</div>`;
    } else {
      html += `<div class="folder-column-head" aria-hidden="true"><div class="folder-column-labels"><span>Nom</span><span>Coût total</span><span>Recette</span><span>Bénéfice</span></div><span class="folder-total-heading">Total</span></div><div class="folder-grid" data-folder-grid>`;
      for (const f of folders) {
        const fw = state.watches.filter(w => w.folderId === f.id);
        html += folderRowHtml(f, fw);
      }
      html += `</div>`;
    }

    const soldFolder = state.folders.find(isSoldFolder);
    const soldCount = state.watches.filter(w => studyHasContent(w.study)).length;
    html += `
      <div class="home-documentation" role="region" aria-label="Documentation">
      <section class="brands-entry-wrap">
        <button class="brands-entry" data-action="open-brands">
          <div class="brands-entry-icon">M</div>
          <div class="brands-entry-copy">
            <strong>Marques</strong>
            <span>Maisons, innovations, rachats et mouvements classés par époque.</span>
          </div>
          <div class="brands-entry-arrow">›</div>
        </button>
      </section>
      <section class="study-entry-wrap">
        <button class="study-entry" data-action="open-studies">
          <div class="study-entry-icon">⌕</div>
          <div class="study-entry-copy">
            <strong>Études de montres</strong>
            <span>${soldCount} étude${soldCount > 1 ? 's' : ''} renseignée${soldCount > 1 ? 's' : ''} · analyses techniques et datation.</span>
          </div>
          <div class="study-entry-arrow">›</div>
        </button>
      </section>
      <section class="history-entry-wrap">
        <button class="history-entry" data-action="open-history">
          <div class="history-entry-icon">⌚</div>
          <div class="history-entry-copy">
            <strong>Histoire</strong>
            <span>Repères, grandes époques, innovations et styles de montres.</span>
          </div>
          <div class="history-entry-arrow">›</div>
        </button>
      </section>
      </div>`;

    els.main.innerHTML = html;
    bindCommon();
    bindFolderSorting();
    globalThis.FolioMessages?.poll();
  }


  const BRAND_GUIDES = [
    {
      key:'seiko', name:'Seiko', country:'Japon', founded:'1881',
      intro:"De l’atelier de Kintaro Hattori aux premières mondiales du quartz, du chronographe automatique et du Spring Drive, Seiko est l’une des manufactures les plus importantes pour comprendre l’horlogerie japonaise moderne.",
      ownership:"Groupe japonais indépendant autour de Seiko Group / Seiko Watch Corporation. Attention à ne pas confondre Seiko Watch, Seiko Instruments et Seiko Epson : historiquement, plusieurs entités et manufactures ont produit des mouvements Seiko.",
      milestones:[
        ['1881','Kintaro Hattori ouvre son commerce de montres à Tokyo.'],
        ['1892','Création de Seikosha, future base industrielle de la marque.'],
        ['1913','Laurel : première montre-bracelet produite au Japon.'],
        ['1959','Gyro Marvel : première automatique Seiko.'],
        ['1960','Naissance de Grand Seiko.'],
        ['1969','Astron : première montre-bracelet à quartz commercialisée ; 6139 : l’un des tout premiers chronographes automatiques.'],
        ['1999','Commercialisation de Spring Drive.']
      ],
      movements:[
        ['1950–1959','Marvel / 560','1956','≈1959','Manuel, architecture moderne pour Seiko ; étape majeure avant Crown et Grand Seiko.',[
          ['Marvel 560','Manuel, seconde centrale, base d’une génération plus moderne de calibres Seiko.'],
          ['Crown 560/57x','Évolution plus grande et plus ambitieuse ; donnera notamment accès aux premières Grand Seiko.']
        ]],
        ['1959–1961','Gyro Marvel','1959','≈1961','Première famille automatique Seiko, rotor central.',[
          ['Gyro Marvel 290','Première automatique Seiko de série ; architecture encore très marquée fin des années 1950.']
        ]],
        ['1961–1966','66 / 6601','1961','≈1966','Automatique 17 rubis, 18 000 A/h ; très présente dans Sportsmatic.',[
          ['6601A / 6601B','Automatique trois aiguilles sans calendrier ; Sportsmatic.'],
          ['6606','Évolution avec calendrier, dans la même grande lignée technique.']
        ]],
        ['1965–1970','62xx','1965','≈1970','Famille automatique importante ; inclut notamment 6217, premier calibre de plongeuse professionnelle Seiko.',[
          ['6206','Automatique jour-date, utilisé notamment dans Seikomatic.'],
          ['6217','Automatique date ; célèbre pour la 62MAS, première plongeuse professionnelle Seiko.'],
          ['6218','Version plus haut de gamme avec jour-date selon variantes.']
        ]],
        ['1967–1979','61xx','1967','≈1979','Grande famille automatique Suwa à 21 600 A/h ; architecture robuste et très diffusée.',[
          ['6105','Date, 17 rubis ; versions A/B, certaines avec stop-seconde. Très lié aux plongeuses Seiko de la fin des années 1960–70.','1968','1977','62xx date','6306 / 6309'],
          ['6106','Jour-date, 17/23/25 rubis selon versions, quickset date et stop-seconde ; base importante de la famille.','1967','≈1976–1977','62xx jour-date','7006 / 7009'],
          ['6119A / B','Jour-date, 21 rubis, sans stop-seconde ; date rapide par pression de couronne.','1967','1976','Sportsmatic / 66xx','6119C puis 7006 / 7009'],
          ['6119C','Jour-date, 21 rubis ; quickset jour + date par pression différenciée de la couronne.','≈1969','1976','6119A / B','7006 / 7009'],
          ['6117 / 6118','Dérivés GMT / complications de la même famille.','1968','≈1976–1977'],
          ['6159','Version haute fréquence 36 000 A/h dérivée de la lignée 61 pour plongeuses professionnelles.','1968','1979']
        ]],
        ['1969–1979','6139 / 6138','1969','≈1979','Chronographes automatiques intégrés, roue à colonnes et embrayage vertical.',[
          ['6139A / B','Chronographe automatique 30 min, jour-date ; 17 ou 21 rubis selon versions.','1969','1979'],
          ['6138A / B','Chronographe automatique avec totalisateurs 30 min + 12 h, jour-date.','1970','1979']
        ]],
        ['1970–1996','70xx / 700x','≈1970','1996','Famille Daini très diffusée, base de nombreuses Seiko 5.',[
          ['7005','Date seule ; architecture simple, automatique sans remontage manuel.','1969','≈1977–1979'],
          ['7006','Jour-date ; prédécesseur direct du 7009.','1969','≈1978–1981','6119 / 6106','7009A'],
          ['7009A','Jour-date, 17 rubis, 21 600 A/h ; sans stop-seconde ni remontage manuel, quickset amélioré. Produit jusqu’en 1996.','1976','1996','7006 / 6119','7S26'],
          ['7002','Date seule, dérivé plus tardif très utilisé dans les plongeuses Seiko 150/200 m.','1988','1997']
        ]],
        ['1976–1990s','63xx','≈1976','≈1990s','Famille automatique robuste, particulièrement importante dans les plongeuses et les Seiko 5.',[
          ['6306','Jour-date, 21 rubis, stop-seconde ; principalement marché japonais.','1976','1981'],
          ['6309','Jour-date, 17 rubis, 21 600 A/h ; sans stop-seconde, célèbre dans les plongeuses « Turtle » et de nombreuses Seiko 5.','1976','1988','6105 / 6306','7002 pour les plongeuses ; 7S26 pour la lignée économique'],
          ['6319','Jour-date, dérivé de la même famille, très répandu dans les années 1980.','≈1976','1988']
        ]],
        ['1996–2019','7Sxx','1996','≈2019','Nouvelle génération économique et durable, héritière de la philosophie des 700x.',[
          ['7S26','Jour-date, 21 rubis, 21 600 A/h ; sans remontage manuel ni stop-seconde.','1996','2019','7009A','4R36'],
          ['7S36','Version 23 rubis, fonctions similaires au 7S26.','1996','2019']
        ]],
        ['2010–auj.','4Rxx','≈2010','actuel','Évolution moderne avec remontage manuel et stop-seconde.',[
          ['4R35','Date seule.','2010','actuel'],
          ['4R36','Jour-date.','2011','actuel','7S36 / 7S26','actuel / évolutions 4R'],
          ['4R34','GMT 24 h sur base moderne Seiko.']
        ]],
        ['2006–auj.','6Rxx','≈2006','actuel','Famille de milieu de gamme supérieure à la série 4R, réserve et finitions améliorées selon générations.',[
          ['6R15','Ancienne génération à ~50 h de réserve.','2006','2020'],
          ['6R35','≈70 h de réserve, utilisé notamment dans Prospex et Presage.','2019','actuel'],
          ['6R54','GMT moderne à longue réserve de marche.']
        ]]
      ],
      source:'https://www.seikowatches.com/fr-fr/special/heritage/'
    },
    {
      key:'citizen', name:'Citizen', country:'Japon', founded:'1918 / 1930',
      intro:"Citizen a construit son identité sur l’industrialisation de montres fiables et accessibles, puis sur la miniaturisation, l’électronique et l’énergie solaire. La maison est aussi devenue un acteur majeur du mouvement vendu à d’autres marques via Miyota.",
      ownership:"Citizen Watch Co. est le centre du groupe Citizen. Le groupe a notamment acquis Bulova en 2008 et possède Miyota, important fabricant de mouvements.",
      milestones:[
        ['1918','Fondation du Shokosha Watch Research Institute.'],
        ['1924','Première montre de poche portant le nom Citizen.'],
        ['1930','Création de Citizen Watch Co.'],
        ['1956','Parashock : première montre japonaise avec système antichoc présenté publiquement par Citizen.'],
        ['1962','Diamond Flake : record de finesse pour une montre mécanique à seconde centrale.'],
        ['1976','Crystron Solar Cell : l’une des premières montres analogiques à énergie solaire.'],
        ['1995','Déploiement de la désignation Eco-Drive.']
      ],
      movements:[
        ['1950–1960s','Homer / 02xx et familles manuelles','≈1960','≈1970s','Mouvements manuels simples et robustes, très répandus dans les Citizen habillées.',[
          ['Homer / Homer Date','Familles manuelles économiques et robustes, nombreuses variantes avec ou sans date.'],
          ['Diamond Flake','Famille manuelle extra-plate, importante dans la recherche de finesse au début des années 1960.']
        ]],
        ['1960s–1970s','52xx / 54xx','≈1965','≈1970s','Familles automatiques de transition vers les architectures Citizen plus modernes.',[
          ['5200 / 5201','Automatiques selon variantes, plusieurs niveaux de rubis et calendriers.'],
          ['5400 series','Familles automatiques proches chronologiquement, utilisées dans plusieurs gammes Citizen.']
        ]],
        ['1974–1970s','80xx haute fréquence','1974','≈fin 1970s','Première branche 80xx à 28 800 A/h avant la longue série 82xx.',[
          ['8050A','Automatique 28 800 A/h, 21 rubis, jour-date.'],
          ['8060A','Automatique 28 800 A/h, jour-date, utilisé notamment sur certaines Citizen/Eagle 7.']
        ]],
        ['1975–auj.','82xx / 8200','≈1975','actuel / dérivés','Grande famille automatique Citizen/Miyota à 21 600 A/h, extrêmement durable et largement réutilisée.',[
          ['8200 / 8200A','Jour-date, généralement 21 rubis, 21 600 A/h ; quickset jour + date, souvent jour bilingue.','≈1977','≈2006 pour 8200 vintage ; dérivés ultérieurs','80xx haute fréquence','8205 / autres 82xx modernes'],
          ['8210 / 8210A','Date seule, 21 600 A/h ; branche plus simple de la famille.','≈fin 1970s','usage prolongé'],
          ['8203','Dérivé jour-date utilisé notamment dans des Promaster.','≈1980s','≈2000s+'],
          ['8260 / 8270','Variantes manuelles de la famille 82.'],
          ['8280','Jour-date, proche du 8200 mais architecture/calendrier spécifiques.']
        ]],
        ['1980s–auj.','Miyota 82xx export','≈1980','actuel','Déclinaisons vendues à de nombreuses marques tierces.',[
          ['8215','Date seule, 21 rubis, 21 600 A/h ; mouvement automatique industriel très diffusé.','≈1980s','actuel','8210 / famille 82xx','9015 pour une architecture plus fine et plus moderne'],
          ['8205','Jour-date, version export courante.','1986','actuel','8200 / 8200A','actuel / 82xx modernes'],
          ['821A / 8315','Évolutions récentes, avec finitions ou réserve améliorées selon variantes.','≈2010s / 2017','actuel']
        ]],
        ['1990s–auj.','Eco-Drive','≈1995','actuel','Familles quartz solaires utilisant une cellule sous le cadran et un accumulateur rechargeable.',[
          ['E0xx / E1xx','Trois aiguilles/date, nombreuses variantes.'],
          ['B6xx / B8xx','Familles multifonctions et chronographes selon références.'],
          ['J8xx / H8xx','Générations modernes avec fonctions avancées, radio ou GPS selon familles.']
        ]],
        ['2009–auj.','Miyota 90xx','≈2009','actuel','Automatiques plus fins à 28 800 A/h, destinés à un segment supérieur.',[
          ['9015','Date seule, remontage manuel + stop-seconde ; très diffusé chez les micro-marques.','2009','actuel','8215 (positionnement industriel inférieur)','90xx dérivés : 9039 / 9075'],
          ['9039','Sans date, cadran propre sans position fantôme.','2018','actuel','9015','actuel'],
          ['9075','GMT « flyer » à heure locale sautante.','2021','actuel','90xx automatique','actuel']
        ]],
        ['2021–auj.','Calibre 0200 moderne','2021','actuel','Mécanique haut de gamme moderne de The Citizen, architecture distincte du 0200 historique.',[
          ['0200','Automatique haut de gamme, finition et réglage supérieurs, développé avec l’apport de La Joux-Perret au sein du groupe Citizen.']
        ]]
      ],
      source:'https://www.citizenwatch-global.com/about/technology/eco-drive/'
    },
    {
      key:'omega', name:'Omega', country:'Suisse', founded:'1848',
      intro:"Omega est essentielle pour comprendre l’industrialisation suisse de précision, les chronomètres, l’exploration, le chronographe et, plus récemment, l’échappement Co‑Axial.",
      ownership:"Omega appartient aujourd’hui au Swatch Group. La maison a rejoint SSIH en 1930 avec Tissot ; SSIH et ASUAG ont ensuite fusionné dans le groupe qui deviendra Swatch Group.",
      milestones:[
        ['1848','Louis Brandt fonde l’atelier à La Chaux-de-Fonds.'],
        ['1894','Le calibre Omega donne son nom à la marque.'],
        ['1930','Alliance SSIH avec Tissot.'],
        ['1957','Lancement des Speedmaster, Seamaster 300 et Railmaster.'],
        ['1969','Speedmaster portée lors d’Apollo 11.'],
        ['1999','Industrialisation de l’échappement Co-Axial dans une montre de série.'],
        ['2015','Déploiement du standard Master Chronometer avec METAS.']
      ],
      movements:[
        ['1939–1960s','30T2 / 26x–28x','1939','≈1963','Grande famille manuelle 30 mm, connue pour sa robustesse et ses versions chronomètre.'],
        ['1940s–1968','321','1946','1968','Chronographe à roue à colonnes d’origine Lémania ; Speedmaster pré-lunaire.'],
        ['1955–1960s','500 / 501 / 503','1955','≈1960','Premières grandes générations automatiques à rotor complet de l’après-guerre.'],
        ['1958–1970s','55x / 56x','1958','≈1970s','Famille automatique emblématique des Constellation et Seamaster.'],
        ['1968–1996','861','1968','≈1996','Chronographe à came remplaçant le 321 dans la Speedmaster Professional.'],
        ['1996–2021','1861 / 1863','1996','≈2021','Évolution du 861, longtemps moteur standard de la Moonwatch.'],
        ['2007–2010s','8500 / 8501','2007','≈2010s','Premier mouvement Omega moderne largement conçu autour du Co‑Axial.'],
        ['2016–auj.','8800 / 8900','≈2016','actuel','Familles Master Chronometer Co‑Axial antimagnétiques.'],
        ['2019–auj.','321 réédité','2019','actuel','Reconstruction moderne du calibre historique 321.']
      ],
      source:'https://www.omegawatches.com/'
    },
    {
      key:'rolex', name:'Rolex', country:'Suisse / origine britannique', founded:'1905',
      intro:"Rolex s’est moins distinguée par la multiplication des complications que par l’industrialisation de solutions devenues fondamentales : étanchéité Oyster, remontage automatique Perpetual, robustesse et continuité de calibres.",
      ownership:"Rolex SA est contrôlée par la Fondation Hans Wilsdorf. La marque n’appartient à aucun grand groupe horloger coté.",
      milestones:[
        ['1905','Hans Wilsdorf et Alfred Davis fondent Wilsdorf & Davis à Londres.'],
        ['1908','Dépôt de la marque Rolex.'],
        ['1926','Boîtier Oyster étanche.'],
        ['1931','Rotor automatique Perpetual.'],
        ['1945','Datejust avec date à guichet changeant automatiquement.'],
        ['1953','Submariner et Explorer.'],
        ['2000','Calibre 4130 : chronographe Daytona entièrement intégré Rolex.']
      ],
      movements:[
        ['1950s','1030','≈1950','≈1960','Premier grand automatique Rolex entièrement développé pour une production moderne à grande échelle.'],
        ['1957–1980s','15xx','≈1957','≈1988','Famille 1520/1530/1560/1570, référence historique de robustesse.'],
        ['1977–1988','3035','1977','≈1988','28 800 A/h et date rapide ; transition vers la génération 31xx.'],
        ['1988–2020','3135','1988','≈2020','L’un des calibres automatiques Rolex les plus durables et diffusés.'],
        ['2000–2023','4130','2000','≈2023','Chronographe intégré Daytona à embrayage vertical.'],
        ['2015–auj.','3235','2015','actuel','Nouvelle génération avec échappement Chronergy et réserve accrue.'],
        ['2023–auj.','4131','2023','actuel','Successeur du 4130 dans le Daytona.']
      ],
      source:'https://www.rolex.com/fr/about-rolex/history'
    },
    {
      key:'longines', name:'Longines', country:'Suisse', founded:'1832',
      intro:"Longines a produit certains des chronographes et calibres manuels les plus remarquables du XXe siècle avant de s’intégrer progressivement au système industriel ASUAG/ETA puis Swatch Group.",
      ownership:"Longines appartient au Swatch Group. La marque a cessé de produire l’ensemble de ses ébauches en interne et utilise aujourd’hui des mouvements ETA développés ou adaptés spécifiquement.",
      milestones:[
        ['1832','Fondation à Saint-Imier.'],
        ['1867','Usine des Es Longines et calibre 20A.'],
        ['1913','13.33Z : chronographe-bracelet à poussoir.'],
        ['1936','13ZN, chronographe intégré hautement recherché.'],
        ['1947','30CH, successeur du 13ZN.'],
        ['1983','Longines entre dans le périmètre du groupe issu de la fusion ASUAG/SSIH.']
      ],
      movements:[
        ['1913–1930s','13.33Z','1913','≈1936','Chronographe intégré précoce pour montre-bracelet.'],
        ['1936–1950s','13ZN','1936','≈1951','Chronographe roue à colonnes, souvent avec retour en vol selon versions.'],
        ['1947–1960s','30CH','1947','≈1967','Successeur du 13ZN ; dernier grand chronographe manufacture historique de Longines.'],
        ['1955–1960s','30L / 302–30x','1955','≈1967','Manuel 30 mm très réputé, simple et précis.'],
        ['1977–1980s','990','1977','≈1980s','Automatique extra-plat à double barillet ; l’un des derniers grands mouvements Longines développés en interne.'],
        ['1990s–auj.','L6xx / L7xx / L8xx ETA dédiés','≈1990s','actuel','Familles ETA adaptées ou exclusives ; L888 est une évolution moderne à réserve accrue.']
      ],
      source:'https://www.longines.com/fr/universe'
    },
    {
      key:'tissot', name:'Tissot', country:'Suisse', founded:'1853',
      intro:"Tissot illustre particulièrement bien l’industrialisation suisse du milieu de gamme : manufacture historique, alliance avec Omega, expérimentations de matériaux et adoption précoce de solutions ETA rationalisées.",
      ownership:"Tissot appartient au Swatch Group. En 1930, Tissot et Omega forment SSIH ; le regroupement ASUAG/SSIH donnera ensuite naissance au Swatch Group.",
      milestones:[
        ['1853','Fondation au Locle.'],
        ['1930','Alliance avec Omega au sein de SSIH.'],
        ['1950s','Développement d’une production très industrialisée et de familles de calibres communes.'],
        ['1971','Astrolon / IDEA 2001 : montre mécanique en matériaux synthétiques.'],
        ['1980s','RockWatch puis WoodWatch : expérimentation de matériaux de boîte.'],
        ['2010s','Powermatic 80 : réserve de marche fortement accrue sur une base ETA.']
      ],
      movements:[
        ['1930s–1950s','27 / 27B','≈1936','≈1950s','Grande famille manuelle Tissot, nombreuses variantes petite et seconde centrale.'],
        ['1950s–1960s','28.5 / 781–784','≈1950s','≈1960s','Familles manuelles et automatiques largement diffusées.'],
        ['1960s–1970s','24xx','≈1960s','≈1970s','Mouvements automatiques de transition avant domination croissante des bases ETA.'],
        ['1971–1970s','2250 Astrolon','1971','≈1970s','Mouvement mécanique utilisant de nombreuses pièces en matière synthétique.'],
        ['1980s–2010s','ETA 2824 / 2892 dérivés','≈1980s','≈2010s','Socle de nombreux modèles automatiques modernes Tissot.'],
        ['2012–auj.','Powermatic 80 / C07','≈2012','actuel','Famille ETA dérivée du 2824, fréquence abaissée et réserve portée à environ 80 h.']
      ],
      source:'https://www.tissotwatches.com/fr-fr/tissot-world-history.html'
    },
    {
      key:'zenith', name:'Zenith', country:'Suisse', founded:'1865',
      intro:"Zenith combine tradition de manufacture de précision et une innovation majeure : El Primero, chronographe automatique intégré haute fréquence présenté en 1969.",
      ownership:"Zenith appartient à LVMH depuis 1999.",
      milestones:[
        ['1865','Georges Favre-Jacot fonde la manufacture au Locle.'],
        ['1948','Calibre 135 de chronométrie.'],
        ['1969','Présentation d’El Primero, chronographe automatique intégré à 36 000 A/h.'],
        ['1975','Arrêt programmé de la production mécanique ; Charles Vermot préserve clandestinement l’outillage El Primero.'],
        ['1986','Reprise de la production El Primero.'],
        ['1999','Acquisition par LVMH.']
      ],
      movements:[
        ['1948–1962','135','1948','≈1962','Manuel de chronométrie, très réputé pour ses performances en concours.'],
        ['1950s–1960s','25xx','≈1950s','≈1960s','Familles manuelles et automatiques de manufacture.'],
        ['1969–1975','3019 PHC El Primero','1969','1975','Chronographe automatique intégré, 36 000 A/h, date.'],
        ['1986–2000s','400 / 400Z El Primero','1986','≈2000s','Relance industrielle d’El Primero avec nombreuses variantes.'],
        ['2000s–2010s','Elite 670 / 680','≈1990s','≈2010s','Famille automatique plus simple et fine que l’El Primero.'],
        ['2019–auj.','El Primero 3600','2019','actuel','Nouvelle génération affichant directement le 1/10e de seconde.']
      ],
      source:'https://www.zenith-watches.com/fr_fr/brand/timeline'
    },
    {
      key:'bulova', name:'Bulova', country:'États-Unis / Suisse / Japon', founded:'1875',
      intro:"Bulova a joué un rôle considérable dans l’industrialisation américaine et surtout dans l’électronique horlogère avec Accutron, dont le diapason à transistor constitue un chaînon majeur entre mécanique et quartz.",
      ownership:"Bulova a été acquise par Citizen Watch Co. en 2008.",
      milestones:[
        ['1875','Joseph Bulova fonde son activité à New York.'],
        ['1920s','Industrialisation poussée et standardisation des composants.'],
        ['1960','Accutron : montre électronique à diapason.'],
        ['1969','Un mouvement Accutron équipe notamment des instruments du programme spatial américain.'],
        ['2008','Acquisition par Citizen.'],
        ['2010','Precisionist : quartz haute fréquence.']
      ],
      movements:[
        ['1930s–1950s','10AK / 10BM et familles mécaniques','≈1930s','≈1950s','Mouvements mécaniques suisses utilisés dans de nombreuses Bulova américaines.'],
        ['1960–1977','Accutron 214','1960','≈1977','Diapason 360 Hz, couronne de réglage au dos sur les premières générations.'],
        ['1965–1970s','Accutron 218','≈1965','≈1970s','Évolution plus polyvalente du 214, avec variantes date et jour-date.'],
        ['1970s–1990s','Quartz Bulova / Citizen / fournisseurs','≈1970s','≈1990s','Transition vers le quartz après le diapason.'],
        ['2010–auj.','Precisionist / UHF','2010','actuel','Quartz haute fréquence à seconde visuellement plus fluide et précision accrue.']
      ],
      source:'https://www.bulova.com/global/about-us'
    },
    {
      key:'hamilton', name:'Hamilton', country:'États-Unis puis Suisse', founded:'1892',
      intro:"Hamilton relie deux histoires : la grande horlogerie industrielle américaine — chemins de fer, militaire, montre électrique — puis l’intégration à l’industrie suisse et au Swatch Group.",
      ownership:"Après le déplacement progressif de la production vers la Suisse et plusieurs restructurations, Hamilton est aujourd’hui une marque du Swatch Group.",
      milestones:[
        ['1892','Fondation à Lancaster, Pennsylvanie.'],
        ['Début XXe','Réputation de précision dans l’horlogerie ferroviaire américaine.'],
        ['1957','Ventura : première montre électrique commercialisée.'],
        ['1969','Participation au Calibre 11 avec Buren, Breitling, Heuer et Dubois Dépraz.'],
        ['1970s','Fin progressive de la production américaine.'],
        ['1980s','Intégration dans le groupe devenu Swatch Group.']
      ],
      movements:[
        ['1940–1969','992B','1940','≈1969','Mouvement de poche ferroviaire emblématique, 21 rubis.'],
        ['1957–1959','500 Electric','1957','≈1959','Premier mouvement de montre électrique Hamilton, techniquement audacieux mais délicat.'],
        ['1961–1969','505 Electric','1961','≈1969','Évolution plus fiable du 500.'],
        ['1960s','Buren micro-rotor 1xxx','≈1957','≈1960s','Micro-rotor issu de Buren, société contrôlée par Hamilton à partir de 1966.'],
        ['1969–1970s','Calibre 11 / 12','1969','≈1970s','Chronographe automatique modulaire à micro-rotor Buren.'],
        ['1980s–2010s','ETA 2824 / 2892 / 7750','≈1980s','≈2010s','Bases suisses communes au groupe.'],
        ['2010s–auj.','H-10 / H-21 / H-31','≈2014','actuel','Évolutions ETA spécifiques Hamilton, réserve accrue selon familles.']
      ],
      source:'https://www.hamiltonwatch.com/en-int/company/hamilton-watches-history'
    },
    {
      key:'orient', name:'Orient', country:'Japon', founded:'1950',
      intro:"Orient est l’un des exemples les plus intéressants de continuité mécanique japonaise : la marque a conservé une forte identité de mouvements automatiques maison, notamment autour de la famille 46 née en 1971.",
      ownership:"Orient Watch a fusionné avec Seiko Epson Corporation en 2017. Orient et Orient Star sont aujourd’hui exploitées par Seiko Epson ; cela ne signifie pas qu’Orient est une gamme de Seiko Watch.",
      milestones:[
        ['1950','Tama Keiki reprend la production de montres ; naissance de la société qui devient Orient Watch.'],
        ['1951','Orient Star.'],
        ['1964','Olympia Calendar Diver, première plongeuse Orient.'],
        ['1971','Naissance de la série de calibres 46.'],
        ['1996','Orient Star introduit l’indicateur de réserve de marche.'],
        ['2017','Fusion d’Orient Watch avec Seiko Epson.']
      ],
      movements:[
        ['1950s–1960s','Familles anciennes T / N / 67','≈1950s','≈1960s','Générations antérieures à la série 46 ; nomenclature plus morcelée et documentation moins homogène.',[
          ['T / N series','Familles manuelles et automatiques des premières décennies Orient.'],
          ['67 series','Automatiques de la fin des années 1960, transition vers l’architecture 46.']
        ]],
        ['1971–auj.','46 series','1971','actuel / dérivés','Architecture automatique extrêmement durable, véritable colonne vertébrale mécanique d’Orient.',[
          ['46940 / 46941','Jour-date, automatiques, variantes très répandues dans les années 1970–90.','≈1970s','≈2000s'],
          ['46943','Jour-date, 21 600 A/h, sans remontage manuel ni stop-seconde ; extrêmement fréquent sur les Orient automatiques classiques.','≈1970s','2016','46 series première génération','F6922'],
          ['46944 / 46945','Variantes proches selon affichage/calendrier et gamme.']
        ]],
        ['1990s–2010s','46 avec réserve de marche','≈1996','≈2010s','Évolutions de la famille 46, notamment dans Orient Star.',[
          ['46R / 46N','Dérivés intégrant selon références indicateur de réserve de marche ou autres fonctions.']
        ]],
        ['2010s–auj.','F6 series','≈2014–2016','actuel','Évolution moderne de la lignée Orient : remontage manuel et stop-seconde deviennent standards.',[
          ['F6722','Date, 22 rubis, >40 h ; remontage manuel + stop-seconde. Documenté sur des modèles commercialisés en 2019 et toujours utilisé ensuite.','≤2019','actuel','46 series / dérivés','actuel'],
          ['F6922','Jour-date, 22 rubis, >40 h ; très courant dans les Orient Sports modernes.','2016','actuel','46943','actuel'],
          ['F6T22 / F6N43','Variantes avec réserve de marche ou fonctions supplémentaires selon gammes.']
        ]],
        ['2017–auj.','F7 / 46-F7','2017','actuel','Famille Orient Star plus haut de gamme, finitions et précision améliorées.',[
          ['F7F / F7M / F7R','Variantes Orient Star, plusieurs complications et niveaux de finition selon références.']
        ]]
      ],
      source:'https://orient-watch.com/en/about_orient/'
    },
    {
      key:'casio', name:'Casio', country:'Japon', founded:'1946 / montres depuis 1974',
      intro:"Casio aborde la montre comme un objet électronique utile. Son histoire horlogère est moins celle de calibres mécaniques que de modules numériques : calendrier automatique, calculatrice, capteurs, radio-pilotage, solaire et résistance aux chocs.",
      ownership:"Casio Computer Co., Ltd. reste un groupe japonais indépendant de l’horlogerie mécanique traditionnelle.",
      milestones:[
        ['1974','Casiotron : première montre Casio, calendrier automatique numérique.'],
        ['1983','DW-5000C : première G-Shock.'],
        ['1989','Première G-Shock analogique-numérique AW-500.'],
        ['1994','Premiers développements Pro Trek avec capteurs multiples.'],
        ['2000s','Déploiement de Tough Solar et du radio-pilotage Multiband.'],
        ['2010s–auj.','GPS, Bluetooth et synchronisation smartphone.']
      ],
      movements:[
        ['1974–1970s','Modules Casiotron QW','1974','≈1970s','Premiers modules LCD Casio avec gestion automatique du calendrier.'],
        ['1983–1980s','Module 240 — DW-5000C','1983','≈1980s','Module de la première G-Shock.'],
        ['1990s–auj.','Modules G-Shock 1xxx–5xxx','≈1990s','actuel','Familles numériques et ana-digi extrêmement nombreuses ; la référence de module est plus utile que la notion de calibre.'],
        ['2000s–auj.','Tough Solar / Multiband modules','≈2000s','actuel','Modules solaires rechargeables et synchronisation radio.'],
        ['2010s–auj.','Bluetooth / GPS modules','≈2010s','actuel','Synchronisation connectée et fonctions de navigation/temps mondial.']
      ],
      source:'https://www.casio.com/fr/watches/50th/'
    },
    {
      key:'cartier', name:'Cartier', country:'France / Suisse', founded:'1847',
      intro:"Chez Cartier, l’histoire du design est au moins aussi importante que celle du mouvement. Santos et Tank ont contribué à définir la montre-bracelet moderne et l’intégration visuelle du boîtier au bracelet.",
      ownership:"Cartier appartient au groupe Richemont. Historiquement, la maison a utilisé de nombreux mouvements de fournisseurs prestigieux avant de développer davantage de calibres maison au XXIe siècle.",
      milestones:[
        ['1847','Louis-François Cartier reprend l’atelier de son maître à Paris.'],
        ['1904','Santos conçue pour Alberto Santos-Dumont ; l’une des premières montres-bracelets modernes.'],
        ['1917','Création de la Tank.'],
        ['1970s','Développement de Must de Cartier, forte diffusion du quartz.'],
        ['1990s','Cartier entre dans le groupe Vendôme, futur Richemont.'],
        ['2010','1904 MC : mouvement automatique moderne de manufacture.']
      ],
      movements:[
        ['1900s–1930s','Ébauches Jaeger / LeCoultre / European Watch & Clock','≈1900s','≈1930s','Cartier fait largement appel à des spécialistes suisses pour ses mouvements de forme.'],
        ['1970s–1990s','ETA / Ebel / Piaget / quartz suisses','≈1970s','≈1990s','Grande diversité de fournisseurs selon les collections et niveaux de gamme.'],
        ['2000s','049 / ETA 2892-A2','≈2000s','≈2010s','Automatique utilisé dans plusieurs références avant l’expansion des calibres maison.'],
        ['2010–auj.','1904 MC','2010','actuel','Automatique de manufacture, double barillet selon variantes.'],
        ['2015–auj.','1847 MC','2015','actuel','Automatique compact et robuste, largement utilisé dans Santos et autres collections.'],
        ['2010s–auj.','1917 MC / 962x MC','≈2010s','actuel','Familles manuelles et squelettes de manufacture selon collections.']
      ],
      source:'https://www.cartier.com/'
    }
  ];

  // V6.23 — Frise des calibres Seiko.
  // "Gamme d'origine" = positionnement relatif dans la production Seiko de l'époque.
  // "Intérêt actuel" = indice éditorial Folio (rareté, importance historique, demande collectionneur),
  // pas une cote monétaire en temps réel.
  const SEIKO_CALIBER_TIMELINE = [
    {name:'6602', start:1961, end:1968, tier:2, interest:2, family:'66xx · Suwa', specs:'Manuel · 18 000 A/h', note:'Calibre simple et robuste de la première moitié des années 1960. Important historiquement, mais pas une famille de prestige.'},
    {name:'6619', start:1963, end:1968, tier:2, interest:2, family:'66xx · Suwa', specs:'Automatique · jour-date · 21 rubis', note:'Automatique populaire et fiable. Bon repère avant les 61xx, mais positionnement plutôt courant.'},
    {name:'6206', start:1963, end:1968, tier:3, interest:3, family:'62xx · Suwa', specs:'Automatique · jour-date', note:'Seikomatic Weekdater / Business. Plus ambitieux que les Sportsmatic courants et typique du milieu de gamme Seiko des années 1960.'},
    {name:'6218', start:1964, end:1968, tier:4, interest:4, family:'62xx · Suwa', specs:'Automatique · jour-date · nombreuses versions très rubis', note:'Version supérieure des Weekdater. Construction et positionnement nettement au-dessus des automatiques de grande diffusion.'},
    {name:'6217', start:1964, end:1969, tier:3, interest:5, family:'62xx · Suwa', specs:'Automatique · date · 17 rubis', note:'Techniquement pas le plus luxueux de la famille, mais extrêmement recherché aujourd’hui grâce à la 62MAS et à son importance dans l’histoire des plongeuses Seiko.'},
    {name:'8305', start:1963, end:1968, tier:4, interest:4, family:'83xx · Suwa', specs:'Automatique · date · 30 rubis selon versions', note:'Seikomatic Slimdate / Seikomatic-R. Architecture plus fine et plus ambitieuse que les mouvements utilitaires contemporains.'},
    {name:'8306', start:1965, end:1969, tier:4, interest:4, family:'83xx · Suwa', specs:'Automatique + remontage manuel · jour-date · 30 rubis', note:'Seikomatic-R / Business-A. Mouvement soigné avec remontage manuel et mécanisme automatique intégré : clairement au-dessus d’un 7009 en positionnement historique.'},
    {name:'8346', start:1966, end:1969, tier:4, interest:4, family:'83xx · Suwa', specs:'Automatique · jour-date · 27 rubis', note:'Variante rare de la lignée Seikomatic-R / Business-A. Aujourd’hui intéressante surtout pour sa rareté et son contexte de production court.'},
    {name:'6106', start:1967, end:1977, tier:3, interest:3, family:'61xx · Suwa', specs:'Automatique · jour-date · stop-seconde selon versions', note:'61xx plus équipé que le 6119 : quickset et stop-seconde sur les variantes concernées. Positionnement supérieur au mouvement populaire 6119.'},
    {name:'6119', start:1966, end:1977, tier:2, interest:2, family:'61xx · Suwa', specs:'Automatique · jour-date · 21 rubis', note:'Très diffusé dans les Seiko 5 et 5 Sports. Solide et historique, mais conçu comme un bon mouvement de grande série.'},
    {name:'6145 / 6146', start:1967, end:1975, tier:5, interest:5, family:'61GS · Suwa', specs:'Hi-Beat 36 000 A/h · Grand Seiko', note:'Autre univers que les 6106/6119 : versions haute fréquence destinées à Grand Seiko. Très haut de gamme à l’époque et très recherchées aujourd’hui.'},
    {name:'5606', start:1968, end:1976, tier:3, interest:3, family:'56xx · Suwa', specs:'Automatique · jour-date · 21 600 A/h', note:'Lord Matic : milieu/haut de gamme civil, plus fin et plus sophistiqué qu’un 7009. Attention au correcteur de calendrier souvent fragile aujourd’hui.'},
    {name:'5625 / 5626', start:1968, end:1975, tier:4, interest:4, family:'56KS · Suwa', specs:'Automatique · 28 800 A/h · 25 rubis', note:'King Seiko / Chronometer. Même grande architecture que les 56xx mais réglage, fréquence et positionnement nettement supérieurs.'},
    {name:'7005', start:1969, end:1979, tier:2, interest:2, family:'70xx · Daini', specs:'Automatique · date · 17 rubis', note:'Famille de grande diffusion, simple et robuste. Base technique importante de la lignée Daini économique.'},
    {name:'7006', start:1970, end:1981, tier:3, interest:2, family:'70xx · Daini', specs:'Automatique · jour-date · 17/19/21 rubis', note:'Plus ancien et généralement plus soigné que le 7009, avec plusieurs niveaux de rubis. On peut le placer un cran au-dessus du 7009 en construction/positionnement, sans en faire un mouvement haut de gamme.'},
    {name:'7019', start:1969, end:1979, tier:3, interest:3, family:'70xx · Daini', specs:'Automatique · jour-date · 21 rubis', note:'Souvent rencontré dans les Actus et certaines lignes mieux positionnées. Plus valorisant qu’un 7009 standard, sans atteindre les 56xx/King Seiko.'},
    {name:'6139', start:1969, end:1979, tier:4, interest:5, family:'61xx chrono · Suwa', specs:'Chronographe automatique · roue à colonnes · embrayage vertical', note:'Importance historique majeure. La demande actuelle vient autant de l’architecture que des références emblématiques comme la Pogue.'},
    {name:'6138', start:1970, end:1979, tier:4, interest:5, family:'61xx chrono · Suwa', specs:'Chronographe automatique · 2 compteurs', note:'Chronographe intégré plus complexe que le 6139 grâce au compteur d’heures. Très recherché aujourd’hui.'},
    {name:'7016', start:1971, end:1982, tier:4, interest:4, family:'70xx chrono · Daini', specs:'Chronographe automatique flyback selon variantes', note:'Famille Daini techniquement sophistiquée, compacte et aujourd’hui recherchée, notamment pour ses chronographes à architecture atypique.'},
    {name:'6306', start:1976, end:1982, tier:3, interest:5, family:'63xx · Suwa', specs:'Automatique · jour-date · 21 rubis · stop-seconde', note:'Version japonaise plus équipée que le 6309 : quatre rubis supplémentaires et stop-seconde. Rare et nettement plus recherchée aujourd’hui.'},
    {name:'6309', start:1976, end:1988, tier:2, interest:4, family:'63xx · Suwa', specs:'Automatique · jour-date · 17 rubis', note:'Mouvement de grande diffusion très robuste. La forte demande actuelle vient surtout des Turtle et de leur statut de classique, pas d’un positionnement haut de gamme d’origine.'},
    {name:'7009', start:1976, end:1996, tier:2, interest:1, family:'70xx · Daini', specs:'Automatique · jour-date · 17 rubis · 21 600 A/h', note:'Optimisé pour la fabrication de masse pendant la crise du quartz. Extrêmement fiable et utile pour la réparation, mais plus économique dans sa conception que le 7006.'},
    {name:'7002', start:1988, end:1997, tier:2, interest:3, family:'70xx · Daini', specs:'Automatique · date · 17 rubis', note:'Dérivé tardif très connu dans les plongeuses. Intérêt collectionneur supérieur à son positionnement initial grâce aux références de plongée.'},
    {name:'7S26', start:1996, end:2000, tier:1, interest:2, family:'7Sxx', specs:'Automatique · jour-date · 21 rubis', note:'Début d’une très longue génération économique Seiko 5 / SKX. Ici la frise s’arrête en 2000 ; le calibre continuera bien après.'}
  ];

  const SEIKO_TIER_LABELS = ['','Essentiel / économique','Courant','Supérieur','Premium','Haute horlogerie'];
  const SEIKO_INTEREST_LABELS = ['','Faible','Courant','Recherché','Très recherché','Iconique / collection'];
  const SEIKO_TIMELINE_MIN = 1960;
  const SEIKO_TIMELINE_MAX = 2000;

  function seikoTimelineHtml() {
    const ticks = [];
    for (let y = SEIKO_TIMELINE_MIN; y <= SEIKO_TIMELINE_MAX; y += 5) ticks.push(y);
    const range = SEIKO_TIMELINE_MAX - SEIKO_TIMELINE_MIN;

    const labels = SEIKO_CALIBER_TIMELINE.map(c => `
      <button class="seiko-fixed-label interest-${c.interest}" type="button" data-seiko-row="${esc(c.name)}">
        <strong>${esc(c.name)}</strong>
        <b class="seiko-row-stars" aria-label="${c.interest} étoiles sur 5">${'★'.repeat(c.interest)}${'☆'.repeat(5-c.interest)}</b>
        <span>${esc(c.family)}</span>
      </button>`).join('');

    const rows = SEIKO_CALIBER_TIMELINE.map(c => {
      const start = Math.max(SEIKO_TIMELINE_MIN, c.start);
      const end = Math.min(SEIKO_TIMELINE_MAX, c.end);
      const left = ((start - SEIKO_TIMELINE_MIN) / range) * 100;
      const width = Math.max(1.8, ((end - start) / range) * 100);
      return `
        <details class="seiko-scroll-row interest-${c.interest}" data-seiko-details="${esc(c.name)}">
          <summary>
            <div class="seiko-cal-track" aria-label="${esc(c.name)} : ${c.start} à ${c.end}">
              <i class="seiko-cal-span tier-${c.tier}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%"></i>
            </div>
            <div class="seiko-cal-years">${c.start}–${c.end >= SEIKO_TIMELINE_MAX ? '2000+' : c.end}</div>
          </summary>
          <div class="seiko-cal-detail">
            <div class="seiko-cal-summary">
              <span><small>Début de fabrication</small><strong>${c.start}</strong></span>
              <span><small>Fin de fabrication</small><strong>${c.end >= SEIKO_TIMELINE_MAX ? '2000+' : c.end}</strong></span>
              <span><small>Famille</small><strong>${esc(c.family)}</strong></span>
            </div>
            <div class="seiko-cal-ratings">
              <span class="tier-${c.tier}"><small>Gamme à l’époque</small><b>${c.tier}/5 · ${esc(SEIKO_TIER_LABELS[c.tier])}</b></span>
              <span class="interest-${c.interest}"><small>Valeur de collection aujourd’hui</small><b class="seiko-stars" aria-label="${c.interest} étoiles sur 5">${'★'.repeat(c.interest)}${'☆'.repeat(5-c.interest)}</b><em>${esc(SEIKO_INTEREST_LABELS[c.interest])}</em></span>
            </div>
            <p><strong>${esc(c.specs)}</strong> — ${esc(c.note)}</p>
          </div>
        </details>`;
    }).join('');

    return `
      <section class="brand-section seiko-caliber-section">
        <div class="brand-section-kicker">Lecture comparative</div>
        <h2>Frise des calibres Seiko</h2>
        <p class="brand-section-intro">La barre indique la période d’utilisation repère. Sa hauteur de gamme est codée indépendamment de l’intérêt collectionneur actuel. La note en étoiles est volontairement relative : elle synthétise rareté, importance historique, demande et désirabilité collectionneur. Elle ne correspond pas directement au prix d’une montre précise et ne remplace pas une cote de marché en temps réel.</p>
        <div class="seiko-cal-legend">
          <span><i class="legend-tier"></i> Positionnement à l’époque : 1 → 5</span>
          <span><i class="legend-interest"></i> ★ à ★★★★★ : valeur de collection actuelle</span>
          <span>Appuie sur une ligne pour le détail.</span>
        </div>

        <div class="seiko-sticky-axis-shell" aria-hidden="true">
          <div class="seiko-sticky-axis-label">Calibre</div>
          <div class="seiko-sticky-axis-viewport">
            <div class="seiko-sticky-axis-inner">
              <div class="seiko-axis-track">${ticks.map(y => `<span style="left:${((y-SEIKO_TIMELINE_MIN)/range)*100}%">${y}</span>`).join('')}</div>
              <div></div>
            </div>
          </div>
        </div>

        <div class="seiko-split-timeline">
          <div class="seiko-fixed-column">
            <div class="seiko-fixed-head">Calibre</div>
            ${labels}
          </div>

          <div class="seiko-scroll-column">
            <div class="seiko-scroll-inner">
              <div class="seiko-scroll-axis">
                <div class="seiko-axis-track">${ticks.map(y => `<span style="left:${((y-SEIKO_TIMELINE_MIN)/range)*100}%">${y}</span>`).join('')}</div>
                <div></div>
              </div>
              <div class="seiko-scroll-rows">${rows}</div>
            </div>
          </div>
        </div>

        <div class="seiko-comparison-note">
          <strong>Exemple : 7006 vs 7009</strong>
          <p>Le <b>7006</b> est ici placé un cran au-dessus du <b>7009</b> en gamme d’origine : il appartient à une génération antérieure, existe avec davantage de rubis selon les versions et sa construction est moins poussée vers l’économie de fabrication. Le 7009 est plus récent et très robuste, mais il a été optimisé pour la grande série pendant l’ère du quartz.</p>
        </div>
      </section>`;
  }


  function setupSeikoTimelineBindings() {
    const labels = Array.from(document.querySelectorAll('.seiko-fixed-label'));
    const rows = Array.from(document.querySelectorAll('.seiko-scroll-row'));
    const scroller = document.querySelector('.seiko-scroll-column');
    const stickyInner = document.querySelector('.seiko-sticky-axis-inner');
    if (!labels.length || !rows.length) return;

    if (scroller && stickyInner) {
      const syncStickyAxis = () => {
        stickyInner.style.transform = `translateX(-${scroller.scrollLeft}px)`;
      };
      scroller.addEventListener('scroll', syncStickyAxis, { passive:true });
      syncStickyAxis();
    }

    labels.forEach(label => {
      label.addEventListener('click', () => {
        const name = label.dataset.seikoRow;
        const row = rows.find(r => r.dataset.seikoDetails === name);
        if (!row) return;
        row.open = !row.open;
        row.scrollIntoView({ block: 'nearest' });
      });
    });

    rows.forEach(row => {
      row.addEventListener('toggle', () => {
        const name = row.dataset.seikoDetails;
        const label = labels.find(l => l.dataset.seikoRow === name);
        if (label) label.classList.toggle('open', row.open);
      });
    });
  }

  const SEIKO_1950_1970_STEPS = [
    {
      year:'1950–55', tone:'foundation', tag:'RECONSTRUCTION',
      title:'Rattraper puis dépasser',
      points:[
        'Après-guerre : reconstruction de l’outil industriel et montée rapide en qualité.',
        'Objectif : ne plus seulement imiter les standards suisses, mais développer des architectures maison.',
        'La précision devient le fil rouge de toute la décennie.'
      ]
    },
    {
      year:'1956', tone:'mechanical', tag:'MARVEL',
      title:'Le Marvel change de niveau',
      points:[
        'Premier grand mouvement Seiko conçu de façon réellement originale.',
        'Plus grand, plus précis, plus moderne : il sert de base à la montée en gamme.',
        'Il ouvre la voie au Crown, puis à Grand Seiko.'
      ]
    },
    {
      year:'1959', tone:'factory', tag:'SUWA / DAINI',
      title:'Deux pôles qui se stimulent',
      points:[
        'Suwa Seikosha devient une entité indépendante en 1959.',
        'Daini Seikosha et Suwa développent leurs propres mouvements et solutions.',
        'La concurrence technique interne devient un moteur : Suwa portera Grand Seiko, Daini King Seiko.'
      ]
    },
    {
      year:'1959–60', tone:'automatic', tag:'AUTOMATIQUE',
      title:'Gyro Marvel puis Sportsmatic',
      points:[
        '1959 : Gyro Marvel, première automatique Seiko de série.',
        'Le remontage automatique devient progressivement un produit de masse.',
        'Sportsmatic prépare la montre quotidienne, robuste et facile à porter.'
      ]
    },
    {
      year:'1960', tone:'premium', tag:'GRAND SEIKO',
      title:'Défier la Suisse sur la précision',
      points:[
        'Première Grand Seiko.',
        'Ambition explicite : atteindre les meilleurs standards chronométriques mondiaux.',
        'Seiko ne veut plus être seulement “bon pour le Japon” : la référence devient internationale.'
      ]
    },
    {
      year:'1961', tone:'factory', tag:'KING SEIKO',
      title:'Daini répond à Suwa',
      points:[
        'King Seiko apparaît chez Daini.',
        'Très haute qualité et précision, mais avec un positionnement plus accessible que Grand Seiko.',
        'La rivalité Suwa / Daini accélère les progrès de finition, de réglage et d’architecture.'
      ]
    },
    {
      year:'1963', tone:'five', tag:'SPORTSMATIC 5',
      title:'Naissance de la Seiko 5',
      points:[
        'Première automatique japonaise réunissant jour + date dans un même guichet.',
        'Le “5” désigne cinq promesses : automatique, étanchéité, jour-date à 3 h, couronne encastrée à 4 h, boîtier/bracelet robustes.',
        'Le concept vise une montre moderne, pratique, jeune et produite à grande échelle.'
      ]
    },
    {
      year:'1963', tone:'quartz', tag:'QUARTZ',
      title:'Le quartz existe déjà chez Seiko',
      points:[
        'Seiko travaille le quartz avant la montre-bracelet : horloges puis Crystal Chronometer portable.',
        'Le défi n’est plus la précision, mais la miniaturisation et l’autonomie.',
        'La rupture de 1969 se prépare donc plusieurs années à l’avance.'
      ]
    },
    {
      year:'1964', tone:'world', tag:'TOKYO 1964',
      title:'Les Jeux olympiques changent l’image de Seiko',
      points:[
        'Seiko devient chronométreur officiel des Jeux de Tokyo.',
        'Vitrine mondiale pour sa précision et ses instruments de mesure du temps.',
        'La notoriété internationale de Sportsmatic 5 explose ensuite à l’export.'
      ]
    },
    {
      year:'1964–68', tone:'precision', tag:'SUISSE',
      title:'La course face aux Suisses',
      points:[
        'Seiko engage Suwa et Daini dans les concours d’observatoire en Suisse.',
        'Débuts difficiles, puis progression rapide par les matériaux, l’usinage et le réglage.',
        '1967 : 2e et 3e places à Neuchâtel. 1968 : résultats de premier plan à Genève.'
      ]
    },
    {
      year:'1965', tone:'tool', tag:'PLONGÉE',
      title:'La montre-outil devient stratégique',
      points:[
        'Première plongeuse japonaise : la 62MAS, automatique et étanche à 150 m.',
        'Seiko élargit son image : précision oui, mais aussi robustesse et usage professionnel.',
        'Cette branche donnera ensuite les 6105, 6306/6309 puis une grande lignée Prospex.'
      ]
    },
    {
      year:'1967–68', tone:'design', tag:'STYLE SEIKO',
      title:'Le design devient une identité',
      points:[
        'Grand Seiko et King Seiko imposent des boîtiers plus nets, facettés et graphiques.',
        'Le “Grammar of Design” formalise une esthétique immédiatement reconnaissable.',
        '1968 : Seiko 5 Sports renforce étanchéité, verre, lume et couleurs pour une clientèle plus jeune.'
      ]
    },
    {
      year:'1969', tone:'chrono', tag:'6139',
      title:'Chronographe automatique : autre révolution',
      points:[
        'Calibre 6139 : l’un des premiers chronographes automatiques au monde.',
        'Roue à colonnes + embrayage vertical : architecture extrêmement moderne.',
        'Seiko montre qu’il peut encore pousser très loin la mécanique au moment où le quartz arrive.'
      ]
    },
    {
      year:'25.12.1969', tone:'quartz', tag:'ASTRON',
      title:'Astron : Seiko provoque la révolution quartz',
      points:[
        'Première montre-bracelet à quartz commercialisée au monde.',
        'Environ ±5 s/mois : changement d’échelle face à la précision mécanique.',
        'Important : Seiko ne “répond” pas au quartz — il fait partie des acteurs qui déclenchent la rupture.'
      ]
    },
    {
      year:'1970', tone:'turn', tag:'BASCULE',
      title:'Deux mondes coexistent',
      points:[
        'La mécanique reste très forte : 61GS, 45KS/GS, 56xx, 6139…',
        'Mais le quartz ouvre une nouvelle logique industrielle et technologique.',
        'À partir des années 1970, Seiko va mener les deux fronts : mécanique accessible + électronique de pointe.'
      ]
    }
  ];

  function seiko1950to1970Html() {
    return `
      <details class="seiko-info-bubble seiko-story-bubble">
        <summary>
          <div class="seiko-bubble-symbol seiko-story-symbol">50<br>70</div>
          <div class="seiko-bubble-summary">
            <small>Repères rapides · histoire</small>
            <strong>1950 → 1970 : vingt ans qui transforment Seiko</strong>
            <span>Suwa / Daini, Sportsmatic, Seiko 5, Suisse, chronographe et révolution quartz.</span>
          </div>
          <div class="seiko-bubble-chevron">⌄</div>
        </summary>
        <div class="seiko-bubble-body seiko-story-wrap">
          <section class="brand-section seiko-story-section">
        <div class="brand-section-kicker">Repères rapides</div>
        <div class="seiko-story-title-row">
          <div>
            <h2>1950 → 1970 : vingt ans qui transforment Seiko</h2>
            <p>Les étapes essentielles pour comprendre le passage d’un fabricant japonais en reconstruction à un acteur mondial capable de rivaliser avec la Suisse — puis de bouleverser l’industrie avec le quartz.</p>
          </div>
          <div class="seiko-story-range">1950<br><span>→</span><br>1970</div>
        </div>

        <div class="seiko-story-callouts">
          <div><small>FIL ROUGE</small><strong>Précision</strong><span>Du Marvel aux concours suisses.</span></div>
          <div><small>MOTEUR INTERNE</small><strong>Suwa ↔ Daini</strong><span>Deux équipes, deux cultures, une compétition technique.</span></div>
          <div><small>BASCULE</small><strong>Mécanique → Quartz</strong><span>Sans abandonner la mécanique.</span></div>
        </div>

        <div class="seiko-story-flow">
          ${SEIKO_1950_1970_STEPS.map((s,i) => `
            <article class="seiko-story-step tone-${s.tone}">
              <div class="seiko-story-rail">
                <span class="seiko-story-dot"></span>
                ${i < SEIKO_1950_1970_STEPS.length - 1 ? '<i></i>' : ''}
              </div>
              <div class="seiko-story-date">${esc(s.year)}</div>
              <div class="seiko-story-card">
                <div class="seiko-story-tag">${esc(s.tag)}</div>
                <h3>${esc(s.title)}</h3>
                <ul>${s.points.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
              </div>
            </article>`).join('')}
        </div>

        <div class="seiko-story-five">
          <div class="seiko-story-five-mark">5</div>
          <div>
            <small>POURQUOI “SEIKO 5” ?</small>
            <strong>Une promesse produit, pas un numéro de calibre.</strong>
            <div class="seiko-five-grid">
              <span><b>1</b> Automatique</span>
              <span><b>2</b> Étanche</span>
              <span><b>3</b> Jour + date à 3 h</span>
              <span><b>4</b> Couronne à 4 h</span>
              <span><b>5</b> Boîtier / bracelet robustes</span>
            </div>
          </div>
        </div>

        <div class="seiko-story-source">Repères historiques : Seiko Museum Ginza · Seiko Heritage · archives King Seiko.</div>
          </section>
        </div>
      </details>`;
  }


  const SPORTSMATIC_FAMILY_TIMELINE = [
    {
      name:'Sportsmatic', years:'1962–1968', start:1962, end:1968, tone:'base',
      calibres:'325 / 6601',
      feature:'Trois aiguilles',
      detail:'La branche la plus simple : automatique sans calendrier. Elle installe Sportsmatic comme gamme automatique accessible du début des années 1960.'
    },
    {
      name:'Sportsmatic Calendar', years:'1962–≈1968', start:1962, end:1968, tone:'calendar',
      calibres:'790 / 820 / 7625',
      feature:'Date seule',
      detail:'Ajoute la date à la formule Sportsmatic. Le nom « Calendar 820 » apparaît sur plusieurs références avant que la gamme ne soit progressivement simplifiée.'
    },
    {
      name:'Sportsmatic SilverWave', years:'1963–1964', start:1963, end:1964, tone:'tool',
      calibres:'famille Sportsmatic',
      feature:'Sport / étanchéité renforcée',
      detail:'Branche plus sportive et aujourd’hui nettement plus rare. Certaines références reçoivent une couronne vissée et un positionnement plus orienté usage aquatique.'
    },
    {
      name:'Sportsmatic 5', years:'1963–≈1967', start:1963, end:1967, tone:'five',
      calibres:'410 / 6606 / 6619',
      feature:'Jour + date · automatique',
      detail:'La Seiko 5 d’origine. Le 410 inaugure le jour-date, puis les 6606/6619 prennent le relais. Le 6619 apporte notamment une correction rapide de la date par pression sur la couronne.'
    },
    {
      name:'Sportsmatic Deluxe', years:'≈1964–1967', start:1964, end:1967, tone:'deluxe',
      calibres:'7605',
      feature:'Date seule · finition supérieure',
      detail:'Version plus soignée de la Sportsmatic classique : boîtier mieux fini et présentation plus ambitieuse, tout en restant sur une complication date seule.'
    },
    {
      name:'5 Sportsmatic Deluxe', years:'≈1964–1967', start:1964, end:1967, tone:'premium',
      calibres:'7606 / 7619',
      feature:'Jour + date · poussoir dédié',
      detail:'Sommet de la famille Sportsmatic 5 : boîtier acier, finition plus poussée et poussoir séparé pour corriger la date. Une vraie montée en gamme par rapport aux 5 Sportsmatic standard.'
    }
  ];

  function sportsmaticTimelineHtml() {
    const min=1962, max=1968, range=max-min;
    return `
      <section class="brand-section sportsmatic-section">
        <div class="brand-section-kicker">Famille Sportsmatic</div>
        <div class="sportsmatic-head">
          <div>
            <h2>Sportsmatic : les branches de 1962 à 1968</h2>
            <p>Les modèles coexistent souvent. La frise montre donc des branches parallèles plutôt qu’une succession stricte.</p>
          </div>
          <div class="sportsmatic-badge">1962<br><span>→</span><br>1968</div>
        </div>

        <div class="sportsmatic-axis">
          <div></div>
          <div class="sportsmatic-axis-track">
            ${[1962,1963,1964,1965,1966,1967,1968].map(y=>`<span style="left:${((y-min)/range)*100}%">${y}</span>`).join('')}
          </div>
        </div>

        <div class="sportsmatic-rows">
          ${SPORTSMATIC_FAMILY_TIMELINE.map(m => {
            const left=((m.start-min)/range)*100;
            const width=Math.max(2,((m.end-m.start)/range)*100);
            return `
              <details class="sportsmatic-row tone-${m.tone}">
                <summary>
                  <div class="sportsmatic-name">
                    <strong>${esc(m.name)}</strong>
                    <span>${esc(m.feature)}</span>
                  </div>
                  <div class="sportsmatic-track">
                    <i style="left:${left}%;width:${width}%"></i>
                  </div>
                </summary>
                <div class="sportsmatic-detail">
                  <div class="sportsmatic-meta">
                    <span><small>Période</small><b>${esc(m.years)}</b></span>
                    <span><small>Calibre(s)</small><b>${esc(m.calibres)}</b></span>
                  </div>
                  <p>${esc(m.detail)}</p>
                </div>
              </details>`;
          }).join('')}
        </div>

        <div class="sportsmatic-note">
          <strong>Repère rapide</strong>
          <span>Sportsmatic = automatique accessible · Calendar = date · “5” = jour-date + concept Seiko 5 · Deluxe = finition et présentation supérieures.</span>
        </div>
      </section>`;
  }


  const SEIKO_FACTORIES = [
    {
      key:'daini', name:'Daini Seikosha', place:'Kameido · Tokyo', born:'1937',
      intro:'Le pôle tokyoïte. Daini naît de la séparation du département montre de Seikosha et développe une culture très forte de précision, de finesse et de design.',
      facts:[
        '1937 · devient un fabricant indépendant.',
        'Usine historique à Kameido, dans l’est de Tokyo.',
        'Usine détruite pendant la guerre puis reconstruite.',
        'King Seiko naît ici en 1961.',
        'Daini développe aussi de nombreuses familles 44xx, 45xx, 52xx, 70xx.'
      ],
      timeline:[
        ['1950s','Super / lignes manuelles','Relance et montée en précision après-guerre.'],
        ['1961','King Seiko','Première King Seiko, manuelle 25 rubis.'],
        ['1964–68','44KS / 45KS','Montée en fréquence et précision ; identité Daini très affirmée.'],
        ['1969–70s','70xx / 701x','Familles automatiques et chronographes Daini.'],
        ['1971→','LM Special 52xx','Branche Lord Matic Special produite par Daini.']
      ]
    },
    {
      key:'suwa', name:'Suwa Seikosha', place:'Suwa · Nagano', born:'1942 / 1959',
      intro:'Le pôle de Nagano. Issu de Daiwa Kogyo, créé en 1942 comme base éloignée de Daini, il prend le nom Suwa Seikosha en 1959 et devient un centre majeur d’ingénierie.',
      facts:[
        '1942 · création de Daiwa Kogyo à Suwa.',
        '1959 · devient Suwa Seikosha.',
        'Grand Seiko naît côté Suwa en 1960.',
        'Sportsmatic, Seikomatic, 61xx, 56xx et 6139 sont liés à ce pôle.',
        'Objectif : précision de très haut niveau, jusqu’aux concours suisses.'
      ],
      timeline:[
        ['1956','Marvel','Première architecture Seiko véritablement originale.'],
        ['1959','Gyro Marvel','Première automatique Seiko de série.'],
        ['1960','Grand Seiko','La précision devient un objectif international.'],
        ['1962–68','Sportsmatic / Seikomatic','Automatique grand public et milieu de gamme.'],
        ['1967–75','61xx / 56xx','Grande génération automatique, de la LM à Grand Seiko.'],
        ['1969','6139 / Astron','Chronographe automatique et révolution quartz la même année.']
      ]
    }
  ];

  const SEIKO_ICONIC_RANGES = [
    {
      key:'skyliner', title:'Skyliner', period:'≈1963–1973', era:'Années 60 → début 70',
      subtitle:'La montre habillée manuelle, fine et discrète.',
      intro:'La Skyliner occupe une place différente de Sportsmatic : elle reste volontairement manuelle et habillée. C’est une branche de milieu de gamme, simple, élégante et relativement peu diffusée.',
      generations:[
        ['1963–66','1re génération','402 / 956 puis 6220 / 6222','Heure seule ou date · logo moderniste · boîtiers Jxxxx puis 62xx.'],
        ['1965–67','Transition','6220 / 6222','Nouveaux boîtiers et logo cursif ; style qui se rapproche de GS / KS.'],
        ['1968–73','2e génération','6100 / 6102','Nouvelle famille 61xx · heure seule ou date · design plus moderne.']
      ],
      note:'À retenir : Skyliner = manuelle habillée. Elle n’est pas la “version inférieure” d’une Sportsmatic ; elle répond simplement à un autre usage.'
    },
    {
      key:'kingseiko', title:'King Seiko', period:'1961–1975', era:'Haute précision mécanique',
      logoImage:'https://parkersjewellers.co.uk/cdn/shop/files/6501154b.jpg?v=1755189169&width=1366',
      subtitle:'La réponse Daini à la montée en gamme de Seiko.',
      intro:'King Seiko naît à Kameido chez Daini en 1961. Elle vise une très haute qualité de mouvement et de finition, avec un prix plus accessible que Grand Seiko.',
      generations:[
        ['1961','1st King Seiko','54xx manuel','25 rubis · lignes nettes · boîtier élancé.'],
        ['1965','KSK','44xx','Stop-seconde · design anguleux devenu emblématique.'],
        ['1968–70','44KS / 45KS','44xx / 45xx','Haute précision ; 45KS passe à 36 000 A/h.'],
        ['1968–75','56KS','5621 / 5625 / 5626','Automatique 28 800 A/h · date ou jour-date selon versions.'],
        ['1970s','Vanac / variantes','56KS','Design plus spectaculaire : facettes, couleurs et bracelets intégrés.']
      ],
      note:'À retenir : King Seiko et Grand Seiko sont deux voies parallèles de la quête de précision, issues de deux pôles industriels différents.'
    },
    {
      key:'lordmatic', title:'Lord Matic', period:'1968–1977', era:'Fin 60 → années 70',
      subtitle:'Le milieu / haut de gamme automatique du quotidien.',
      intro:'Lord Matic prend le relais d’une partie des Seikomatic. Plus fine et plus moderne, elle utilise principalement les 56xx de Suwa ; une branche LM Special apparaît ensuite chez Daini avec les 52xx.',
      generations:[
        ['1968→','Lord Matic','5601','Heure seule · rare.'],
        ['1968–75','Lord Matic Date','5605','Date seule · stop-seconde + remontage manuel.'],
        ['1968–77','Lord Matic Day-Date','5606','Jour-date · version la plus répandue.'],
        ['1971–75','LM Special','5206 / 5216','Branche Daini · 28 800 A/h · styles plus colorés et audacieux.'],
        ['Début 70s','LM “funky”','56xx','Cadrans colorés, verres facettés et boîtiers plus expérimentaux.']
      ],
      note:'À retenir : LM se place nettement au-dessus d’une Seiko 5 courante, mais sous King Seiko / Grand Seiko.'
    },
    {
      key:'dolce', title:'Dolce', period:'1980 →', era:'Époque quartz · plus tardive',
      logoImage:'https://i.etsystatic.com/65614789/r/il/a9c9ee/8031711538/il_1080xN.8031711538_3054.jpg',
      subtitle:'La montre habillée ultra-fine de l’ère quartz.',
      intro:'Dolce appartient à une autre époque : elle apparaît en 1980 avec Exceline. Elle transpose la montre habillée Seiko vers le quartz fin, précis et haut de gamme, particulièrement pour le marché japonais.',
      generations:[
        ['1980–82','Premières Dolce','59xx / 60xx','Quartz analogique très fin · boîtiers sobres et habillés.'],
        ['1982–85','Dolce premium','77xx / 95xx','Saphir, or ou matériaux durs selon références ; certaines versions haute précision.'],
        ['Milieu 80s','Expérimentations','73xx / 77xx','Tungstène, céramique, formes géométriques et ultra-fines.'],
        ['1990s','Dolce mature','5E / 8N…','Ligne habillée durable : finesse, quartz et finition premium.']
      ],
      note:'À retenir : Dolce n’est pas la continuité directe de Sportsmatic ou Skyliner. C’est la réinterprétation, à l’ère quartz, de la montre habillée élégante et fine.'
    }
  ];

  function seikoFactoryBubblesHtml() {
    return `
      <section class="seiko-library-group">
        <div class="seiko-library-head">
          <div class="brand-section-kicker">Deux cultures industrielles</div>
          <h2>Les deux usines</h2>
          <p>Comprendre Seiko devient beaucoup plus simple quand on sait quelle équipe développe quoi.</p>
        </div>
        <div class="seiko-bubble-stack">
          ${SEIKO_FACTORIES.map(f => `
            <details class="seiko-info-bubble factory-bubble">
              <summary>
                <div class="seiko-bubble-symbol factory-symbol">${seikoFactoryMarkSvg(f.key)}</div>
                <div class="seiko-bubble-summary">
                  <small>${esc(f.place)} · ${esc(f.born)}</small>
                  <strong>${esc(f.name)}</strong>
                  <span>${esc(f.intro)}</span>
                </div>
                <div class="seiko-bubble-chevron">⌄</div>
              </summary>
              <div class="seiko-bubble-body">
                <div class="seiko-factory-facts">${f.facts.map(x=>`<span>• ${esc(x)}</span>`).join('')}</div>
                <div class="seiko-mini-timeline">
                  ${f.timeline.map(x=>`<div><b>${esc(x[0])}</b><strong>${esc(x[1])}</strong><span>${esc(x[2])}</span></div>`).join('')}
                </div>
              </div>
            </details>`).join('')}
        </div>
      </section>`;
  }

  function seikoRangeBubbleHtml(r) {
    return `
      <details class="seiko-info-bubble range-bubble range-${r.key}">
        <summary>
          <div class="seiko-bubble-symbol range-logo-symbol">${r.logoImage ? `<img src="${r.logoImage}" alt="Logo ${esc(r.title)}" loading="lazy" referrerpolicy="no-referrer">` : '⌚'}</div>
          <div class="seiko-bubble-summary">
            <small>${esc(r.era)} · ${esc(r.period)}</small>
            <strong>${esc(r.title)}</strong>
            <span>${esc(r.subtitle)}</span>
          </div>
          <div class="seiko-bubble-chevron">⌄</div>
        </summary>
        <div class="seiko-bubble-body">
          <p class="seiko-range-intro">${esc(r.intro)}</p>
          <div class="seiko-range-timeline">
            ${r.generations.map(g=>`
              <div class="seiko-range-row">
                <div class="seiko-range-year">${esc(g[0])}</div>
                <div class="seiko-range-main"><strong>${esc(g[1])}</strong><small>${esc(g[2])}</small><span>${esc(g[3])}</span></div>
              </div>`).join('')}
          </div>
          <div class="seiko-range-note">${esc(r.note)}</div>
        </div>
      </details>`;
  }

  function seikoIconicRangesHtml() {
    return `
      <section class="seiko-library-group">
        <div class="seiko-library-head">
          <div class="brand-section-kicker">Gammes iconiques</div>
          <h2>Les grandes familles à connaître</h2>
          <p>Chaque bulle suit une gamme précise. Ouvre uniquement celle dont tu as besoin.</p>
        </div>
        <div class="seiko-bubble-stack">
          <details class="seiko-info-bubble range-bubble range-sportsmatic">
            <summary>
              <div class="seiko-bubble-symbol range-logo-symbol sportsmatic-authentic-logo"><img src="https://by.seiko-design.com/140th/images/topic22_06_sp.jpg" alt="Seiko Sportsmatic 5 de 1963" loading="lazy" referrerpolicy="no-referrer"></div>
              <div class="seiko-bubble-summary">
                <small>Automatique · ≈1962–1968</small>
                <strong>Sportsmatic</strong>
                <span>Automatique accessible, Calendar, Deluxe, Sportsmatic 5…</span>
              </div>
              <div class="seiko-bubble-chevron">⌄</div>
            </summary>
            <div class="seiko-bubble-body embedded-sportsmatic">${sportsmaticTimelineHtml()}</div>
          </details>
          ${SEIKO_ICONIC_RANGES.map(seikoRangeBubbleHtml).join('')}
        </div>
      </section>`;
  }


  const SEIKO_LOGO_EVOLUTION = [
    {
      year:'1950', title:'Seiko Super',
      image:'https://by.seiko-design.com/140th/images/topic10_01_sp.jpg',
      note:'Logo SEIKO très espacé, accompagné du grand “S” appliqué : une signature typique du début des années 1950.'
    },
    {
      year:'1958', title:'Seiko Marvel',
      image:'https://img14.shop-pro.jp/PA01143/192/product/184220446.jpg?cmsp_timestamp=20241226161903',
      note:'Le grand S subsiste encore sur certaines références, tandis que le mot SEIKO gagne en présence et en régularité.'
    },
    {
      year:'1963', title:'Sportsmatic',
      image:'https://assets.catawiki.com/image/cw_normal/plain/assets/catawiki/assets/2022/11/25/b/5/3/b5392506-717c-43f7-92e3-54c4e23558b4.jpg',
      note:'Les signatures de gamme prennent une grande importance : “Sportsmatic”, “Skyliner”, “Seikomatic”… cohabitent avec SEIKO.'
    },
    {
      year:'1970', title:'SEIKO moderne',
      image:'https://shop.r10s.jp/used-tokyo-no-1/cabinet/racoon_31/a0684933-1.jpg',
      note:'Le mot SEIKO devient plus massif, géométrique et immédiatement identifiable : on se rapproche fortement de l’identité actuelle.'
    }
  ];

  function seikoFactoryMarkSvg(key) {
    const src = key === 'daini' ? 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAKIAAABeAQAAAACI2fLUAAABlklEQVR42r2VP07DMBTGPycRdKjUjh0AdUNiKieg4iQ5AkeIxAU4QudOHMHdOrKydYyYMlSojdo8htipn/0NLOAlzk/PX5z31wjStcnA1t9TqX5v21F6onRL6ZJR5Q/j346TA/FOPWIKq2koIf3q8CTDst62pXeo9S+7QxUkUHA3k8x0adxa6rOa0pV2dK8rGfJTotvSWNSUriJqpJclui2NcU1pLNvrGhDdM82dPaUfcUIhi/JjoGeak/s0dzKgobbzflcp6o9aRb1rdop61zSKetccQu90aV6/PQZFci8iX+s1MLEF8FAB+C7xaQaDIncHn+9Yrt82tLImw2+8XGoIOI78tcIOU7jnlap5v50p6i9WItR12HS6c1VeVqX40suSDlMG9SYisvMFaBPbnPaom5hOARfx2NZYRrOk9zUAxmC6C9onLaM57akF2Ndm1LbU3aj3jon62RDIRGHnZSPdOaF2qAIV4+sDm04jMi/EuUbT7lJcAT3lbOJsx4zaRToZwm14s1cw22nDbN/p1Fv+5+QN1w80Iav392GvDgAAAABJRU5ErkJggg==' : 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHEAAABmAQAAAADU1kNeAAAB20lEQVR42q2UP67TQBCHvx2HxEgBuUSiMTegpKBwwQE4AhcAIWqKfTfgCFyBGiG54AApKShcUKS0kAvzFHsodna9WdCrnoson2e88+8365T8uRGun/vin+++eABUVb8/q8GpqvodwEuA/ebvAZ5s/Cb9BG6K82vA+Y3nLXCyH7m2N0W+bcYj0N9RzwBVzn1h9ykcAmiWsgDrFg4BLkCX8ZwdKZbOkPFg7yL39g2AU3BY0DDPhdRTkBDu0e2nq/o+PJgSn8F5viUeYA9tF7mHGppTZA8NHCdjDdXJYrzG6sIBOpoIOKiqz/r7J/iPVoCnAyRVDidA6Czpjt/FfLQDyfV8AlmBnQ14Kua5lPP1m14Ig016if2Wu/Q+IK60+3/9L6SJCu8zAbZIUk60V541ft2B6myrA6gXOMTccaYHTfNHgBcxh33gA30QYW35fB5CTo3xa+AcVk4AHp9DOt7YfYQ+6kxVddQLUKV5Hh/+srYHlrm1tgZ2fVxj69/zuOEu5L3sQgn5feSyflfxr7HGKWf+dcZrXEHjKa6g8Rj1KVvzfcZd3Pj/329LDJ/Z64ynwn9MN4KkcG3G3bW/FvFuC54LPuX6CXsRBprun6df3/4Ay7pS4NX93vfx+QsMAI6ptvZVXwAAAABJRU5ErkJggg==';
    const label = key === 'daini' ? 'Marque Daini Seikosha' : 'Marque Suwa Seikosha';
    return `<img class="factory-mark-img" src="${src}" alt="${label}">`;
  }

  function seikoLogoEvolutionHtml() {
    return `
      <details class="seiko-info-bubble seiko-logo-bubble">
        <summary>
          <div class="seiko-bubble-symbol seiko-wordmark-symbol">SEIKO</div>
          <div class="seiko-bubble-summary">
            <small>Repères visuels · années 1950 → 1970</small>
            <strong>Évolution des logos Seiko</strong>
            <span>Quelques signatures de cadran pour reconnaître rapidement les époques.</span>
          </div>
          <div class="seiko-bubble-chevron">⌄</div>
        </summary>
        <div class="seiko-bubble-body">
          <p class="seiko-logo-note">Il n’existe pas une bascule unique d’un logo à un autre : plusieurs graphismes et signatures de gamme ont coexisté selon les références. Cette frise sert donc de repère visuel, pas de règle absolue de datation.</p>
          <div class="seiko-logo-evolution">
            ${SEIKO_LOGO_EVOLUTION.map(x=>`
              <article class="seiko-logo-era">
                <div class="seiko-logo-photo"><img src="${x.image}" alt="${esc(x.title)} — logo Seiko" loading="lazy" referrerpolicy="no-referrer"></div>
                <div class="seiko-logo-copy">
                  <small>${esc(x.year)}</small>
                  <strong>${esc(x.title)}</strong>
                  <span>${esc(x.note)}</span>
                </div>
              </article>`).join('')}
          </div>
        </div>
      </details>`;
  }


  function renderBrands() {
    els.subtitle.textContent = 'Marques';
    els.fab.classList.add('hidden');
    let html = `
      <section class="brands-intro">
        <div class="history-eyebrow">Bibliothèque horlogère</div>
        <h1>Marques</h1>
        <p>Histoire des grandes maisons, innovations, rachats et surtout évolution de leurs mouvements. Les dates de fin indiquées comme « ≈ » sont des repères documentaires : une utilisation tardive peut exister selon les marchés, stocks et références.</p>
      </section>
      <div class="brands-grid">`;
    for (const b of BRAND_GUIDES) {
      html += `
        <button class="brand-card" data-brand-key="${b.key}">
          <div class="brand-card-country">${esc(b.country)}</div>
          <strong>${esc(b.name)}</strong>
          <span>${esc(b.intro)}</span>
          <div class="brand-card-foot"><em>${esc(b.founded)}</em><b>›</b></div>
        </button>`;
    }
    html += `</div>`;
    els.main.innerHTML = html;
    bindCommon();
  }

  function renderBrand(key) {
    const b = BRAND_GUIDES.find(x => x.key === key);
    if (!b) return setView('brands');
    els.subtitle.textContent = b.name;
    els.fab.classList.add('hidden');
    const eras = [...new Set(b.movements.map(m => m[0]))];
    let html = `
      <article class="brand-detail">
        <header class="brand-hero">
          <div class="history-eyebrow">${esc(b.country)} · depuis ${esc(b.founded)}</div>
          <h1>${esc(b.name)}</h1>
          <p>${esc(b.intro)}</p>
        </header>

        <section class="brand-section brand-ownership">
          <div class="brand-section-kicker">Structure & rachats</div>
          <h2>La maison aujourd’hui</h2>
          <p>${esc(b.ownership)}</p>
        </section>

        <section class="brand-section">
          <div class="brand-section-kicker">Histoire & innovations</div>
          <h2>Les grandes étapes</h2>
          <div class="brand-timeline">
            ${b.milestones.map(m => `<div class="brand-timeline-row"><strong>${esc(m[0])}</strong><span>${esc(m[1])}</span></div>`).join('')}
          </div>
        </section>

        ${b.key === 'seiko' ? seiko1950to1970Html() : ''}

        ${b.key === 'seiko' ? seikoLogoEvolutionHtml() : ''}

        ${b.key === 'seiko' ? seikoFactoryBubblesHtml() : ''}

        ${b.key === 'seiko' ? seikoIconicRangesHtml() : ''}

        ${b.key === 'seiko' ? `
          <details class="seiko-info-bubble seiko-calibers-bubble">
            <summary>
              <div class="seiko-bubble-symbol">61</div>
              <div class="seiko-bubble-summary">
                <small>Technique · chronologie</small>
                <strong>Frise des calibres Seiko</strong>
                <span>Périodes, niveau de gamme et intérêt collectionneur.</span>
              </div>
              <div class="seiko-bubble-chevron">⌄</div>
            </summary>
            <div class="seiko-bubble-body seiko-calibers-wrap">${seikoTimelineHtml()}</div>
          </details>` : ''}

        <details class="seiko-info-bubble seiko-movements-bubble">
          <summary>
            <div class="seiko-bubble-symbol">⚙</div>
            <div class="seiko-bubble-summary">
              <small>Technique · familles</small>
              <strong>Mouvements classés par époque</strong>
              <span>Les grandes familles de calibres et leurs variantes.</span>
            </div>
            <div class="seiko-bubble-chevron">⌄</div>
          </summary>
          <div class="seiko-bubble-body seiko-movements-wrap">
        <section class="brand-section brand-movements-section">
          <div class="brand-section-kicker">Technique</div>
          <h2>Mouvements classés par époque</h2>
          <p class="brand-section-intro">Le but n’est pas de lister chaque référence produite, mais de suivre les familles qui permettent de comprendre l’évolution technique de la marque. « Dernière utilisation » désigne la dernière période d’emploi généralement documentée, pas nécessairement le dernier exemplaire assemblé.</p>
          <div class="brand-movement-list">
            ${b.movements.map(m => `
              <article class="brand-movement-card">
                <div class="brand-movement-era">${esc(m[0])}</div>
                <h3>${esc(m[1])}</h3>
                <div class="brand-movement-dates">
                  <span><small>Création / apparition</small><strong>${esc(m[2])}</strong></span>
                  <span><small>Dernière utilisation repère</small><strong>${esc(m[3])}</strong></span>
                </div>
                <p>${esc(m[4])}</p>
                ${Array.isArray(m[5]) && m[5].length ? `
                  <div class="brand-subfamilies">
                    <div class="brand-subfamilies-title">Sous-familles & variantes</div>
                    ${m[5].map(sf => `
                      <div class="brand-subfamily-row">
                        <div class="brand-subfamily-main">
                          <strong>${esc(sf[0])}</strong>
                          <span>${esc(sf[1])}</span>
                        </div>
                        ${sf[2] || sf[3] ? `
                          <div class="brand-subfamily-dates">
                            ${sf[2] ? `<span><small>Apparition</small><b>${esc(sf[2])}</b></span>` : ''}
                            ${sf[3] ? `<span><small>Dernière utilisation</small><b>${esc(sf[3])}</b></span>` : ''}
                          </div>` : ''}
                        ${sf[4] || sf[5] ? `
                          <div class="brand-lineage">
                            ${sf[4] ? `<span><small>Succède à</small><b>${esc(sf[4])}</b></span>` : ''}
                            ${sf[5] ? `<span><small>Remplacé par</small><b>${esc(sf[5])}</b></span>` : ''}
                          </div>` : ''}
                      </div>`).join('')}
                  </div>` : ''}
              </article>`).join('')}
          </div>
        </section>
          </div>
        </details>

        <a class="brand-source" href="${b.source}" target="_blank" rel="noopener noreferrer">Source patrimoniale principale ↗</a>
      </article>`;
    els.main.innerHTML = html;
    bindCommon();
    if (b.key === 'seiko') setupSeikoTimelineBindings();
  }

  function historyEraCard(era) {
    return `
      <article id="era-${era.key}" class="history-era-card">
        <div class="history-era-photo-wrap">
          <img class="history-era-photo" src="${era.image}" alt="${esc(era.photoLabel)}" loading="lazy" referrerpolicy="no-referrer">
          <div class="history-era-photo-fallback" aria-hidden="true">⌚</div>
        </div>
        <div class="history-era-content">
          <div class="history-era-kicker">${esc(era.label)}</div>
          <h2>${esc(era.title)}</h2>
          <p>${esc(era.intro)}</p>
          <div class="history-subtitle">À reconnaître</div>
          <div class="history-tags">${era.recognize.map(x => `<span>${esc(x)}</span>`).join('')}</div>
          <div class="history-subtitle">Exemples repères</div>
          <div class="history-examples">${era.examples.map(x => `<span>• ${esc(x)}</span>`).join('')}</div>
          <button class="history-more-btn" data-history-more="${era.key}">En savoir plus <span>›</span></button>
          <a class="history-credit" href="${era.source}" target="_blank" rel="noopener noreferrer">Photo : ${esc(era.credit)} · Wikimedia Commons ↗</a>
        </div>
      </article>`;
  }

  function historyDetailCard(item, index, eraKey) {
    const source = commonsSource(item.file);
    const expert = historyExpertFor(item, eraKey);
    return `
      <article class="history-detail-card expert">
        <div class="history-detail-image-wrap">
          <img class="history-detail-image" src="${commonsFile(item.file)}" alt="${esc(item.name)}" loading="lazy" referrerpolicy="no-referrer">
          <div class="history-detail-image-fallback" aria-hidden="true">⌚</div>
          <span class="history-detail-number">${String(index + 1).padStart(2,'0')}</span>
        </div>
        <div class="history-detail-copy">
          <div class="history-detail-period">${esc(item.period || '')}</div>
          <h2>${esc(item.name)}</h2>
          ${item.note ? `<p class="history-detail-note">${esc(item.note)}</p>` : ''}

          <div class="history-expert-verdict">
            <div class="history-expert-kicker">Lecture d’horloger</div>
            <p>${esc(expert.verdict)}</p>
          </div>

          <div class="history-expert-observations">
            ${expert.observations.map(([label, text]) => `
              <div class="history-expert-row">
                <div class="history-expert-label">${esc(label)}</div>
                <p>${esc(text)}</p>
              </div>`).join('')}
          </div>

          <div class="history-chronology-title">Position dans la chronologie</div>
          <div class="history-analysis-block previous">
            <div class="history-analysis-label">← Héritage de la période précédente</div>
            <p>${esc(expert.heritage)}</p>
          </div>
          <div class="history-analysis-block current">
            <div class="history-analysis-label">● Ce qui appartient réellement à l’époque</div>
            <p>${esc(expert.typical)}</p>
          </div>
          <div class="history-analysis-block next">
            <div class="history-analysis-label">Ce qui annonce la suite →</div>
            <p>${esc(expert.next)}</p>
          </div>

          <div class="history-expert-caution">
            <strong>Pour dater plus précisément</strong>
            <p>${esc(expert.caution)}</p>
          </div>

          <a class="history-credit" href="${source}" target="_blank" rel="noopener noreferrer">Source photo · Wikimedia Commons ↗</a>
        </div>
      </article>`;
  }

  function setupHistoryMobilePhotoBubble() {
    // Nettoie l'écouteur de la page précédente si l'utilisateur change de vue.
    if (window.__folioHistoryBubbleCleanup) {
      window.__folioHistoryBubbleCleanup();
      window.__folioHistoryBubbleCleanup = null;
    }

    const cards = Array.from(document.querySelectorAll('.history-detail-card.expert'));
    if (!cards.length) return;

    const bubble = document.createElement('div');
    bubble.className = 'history-mobile-photo-bubble';
    bubble.setAttribute('aria-hidden', 'true');
    bubble.innerHTML = '<img alt=""><span class="bubble-number"></span>';
    document.body.appendChild(bubble);

    const bubbleImg = bubble.querySelector('img');
    const bubbleNumber = bubble.querySelector('.bubble-number');
    let currentCard = null;
    let raf = 0;

    function update() {
      raf = 0;
      if (window.innerWidth >= 800 || state.view.type !== 'history-era') {
        bubble.classList.remove('visible');
        currentCard = null;
        return;
      }

      // La topbar fait environ 78 px. Dès que le début d'une fiche passe dessous,
      // sa photo prend la place dans la bulle. La fiche suivante la remplace naturellement.
      const triggerY = Math.max(82, 78 + (window.visualViewport?.offsetTop || 0));
      let active = null;
      for (const card of cards) {
        const rect = card.getBoundingClientRect();
        if (rect.top <= triggerY && rect.bottom > triggerY + 8) active = card;
      }

      if (!active) {
        bubble.classList.remove('visible');
        currentCard = null;
        return;
      }

      if (active !== currentCard) {
        const sourceImg = active.querySelector('.history-detail-image');
        const num = active.querySelector('.history-detail-number')?.textContent || '';
        if (sourceImg?.src) {
          bubbleImg.src = sourceImg.src;
          bubbleImg.alt = sourceImg.alt || '';
          bubbleNumber.textContent = num;
          currentCard = active;
        }
      }
      bubble.classList.add('visible');
    }

    function requestUpdate() {
      if (!raf) raf = requestAnimationFrame(update);
    }

    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', requestUpdate, { passive: true });
    window.visualViewport?.addEventListener('resize', requestUpdate, { passive: true });
    window.visualViewport?.addEventListener('scroll', requestUpdate, { passive: true });
    update();

    window.__folioHistoryBubbleCleanup = () => {
      window.removeEventListener('scroll', requestUpdate);
      window.removeEventListener('resize', requestUpdate);
      window.visualViewport?.removeEventListener('resize', requestUpdate);
      window.visualViewport?.removeEventListener('scroll', requestUpdate);
      if (raf) cancelAnimationFrame(raf);
      bubble.remove();
    };
  }

  function renderHistoryEraDetail(eraKey) {
    const era = HISTORY_ERAS.find(x => x.key === eraKey);
    if (!era) return setView('history');
    const items = HISTORY_ERA_DETAILS[eraKey] || [];
    els.subtitle.textContent = `Histoire · ${era.label}`;
    els.fab.classList.add('hidden');
    els.main.innerHTML = `
      <section class="history-detail-hero">
        <div class="history-eyebrow">FOLIO · HISTOIRE · ${esc(era.label)}</div>
        <h1>${esc(era.title)}</h1>
        <p>${esc(era.intro)}</p>
        <div class="history-tags">${era.recognize.map(x => `<span>${esc(x)}</span>`).join('')}</div>
        <div class="history-expert-banner"><strong>Niveau expert</strong><span>Ici, aucun détail n’est daté isolément : on distingue les survivances de la décennie précédente, les codes réellement dominants et les signes encore minoritaires qui annoncent la suivante.</span></div><div class="history-detail-count">${items.length} montres à analyser</div>
      </section>
      <section class="history-detail-grid">
        ${items.map((item, index) => historyDetailCard(item, index, eraKey)).join('')}
      </section>
      <section class="history-sources history-detail-sources">
        <strong>Comment lire ces exemples</strong>
        <p>Ces fiches sont conçues comme des lectures morphologiques et techniques. Un détail isolé ne date jamais une montre : petite seconde, cornes, diamètre, index ou type de verre peuvent survivre longtemps. La datation devient solide quand plusieurs indices convergent et qu’ils sont confirmés par la référence de boîte et le calibre.</p>
        <p class="history-online-note">Les photographies sont chargées depuis Wikimedia Commons et peuvent nécessiter une connexion Internet.</p>
      </section>`;
    bindCommon();
    document.querySelectorAll('.history-detail-image').forEach(img => {
      img.addEventListener('error', () => img.classList.add('image-error'));
    });
    setupHistoryMobilePhotoBubble();
  }

  function renderHistory() {
    els.subtitle.textContent = 'Histoire de l’horlogerie';
    els.fab.classList.add('hidden');
    const eraNav = HISTORY_ERAS.map(era => `
      <button class="history-era-pill" data-era-target="${era.key}">
        <span class="history-pill-image"><img src="${era.image}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>
        <span>${esc(era.label)}</span>
      </button>`).join('');

    const timeline = HISTORY_TIMELINE.map(([date, text]) => `
      <div class="history-timeline-row">
        <div class="history-timeline-date">${esc(date)}</div>
        <div class="history-timeline-dot" aria-hidden="true"></div>
        <div class="history-timeline-text">${esc(text)}</div>
      </div>`).join('');

    els.main.innerHTML = `
      <section class="history-intro">
        <div class="history-eyebrow">FOLIO · HISTOIRE</div>
        <h1>Une petite histoire de la montre</h1>
        <p>Des premières montres portatives au quartz, puis aux montres connectées : des repères simples pour situer un style, une technologie et une époque. Les frontières entre décennies restent naturellement progressives.</p>
      </section>

      <section class="history-era-nav-wrap">
        <div class="history-nav-title">Grandes époques</div>
        <div class="history-era-nav">${eraNav}</div>
      </section>

      <section class="history-era-list">
        ${HISTORY_ERAS.map(historyEraCard).join('')}
      </section>

      <section class="history-timeline-section">
        <div class="history-section-head">
          <div class="history-eyebrow">REPÈRES</div>
          <h2>De l’invention aux grands courants</h2>
        </div>
        <div class="history-timeline">${timeline}</div>
      </section>

      <section class="history-sources">
        <strong>Sources historiques principales</strong>
        <p>Breguet (1810), Patek Philippe (1868), Cartier (1904), Rolex (Oyster 1926 / rotor Perpetual 1931), Seiko (Astron 1969 / LCD 1973) et Swatch Group (Swatch 1983). Les photographies d’époque illustratives proviennent de Wikimedia Commons sous les licences indiquées.</p>
        <p class="history-online-note">Les images d’exemple sont chargées depuis Wikimedia Commons lorsqu’une connexion Internet est disponible.</p>
      </section>`;

    bindCommon();
    document.querySelectorAll('[data-era-target]').forEach(btn => btn.addEventListener('click', () => {
      document.getElementById(`era-${btn.dataset.eraTarget}`)?.scrollIntoView({ behavior:'smooth', block:'start' });
    }));
    document.querySelectorAll('[data-history-more]').forEach(btn => btn.addEventListener('click', () => setView('history-era', btn.dataset.historyMore)));
    document.querySelectorAll('.history-era-photo, .history-pill-image img').forEach(img => {
      img.addEventListener('error', () => img.classList.add('image-error'));
    });
  }

  function renderFolder(folderId) {
    const folder = state.folders.find(f => f.id === folderId);
    if (!folder) return setView('home');
    if (isExpenseFolder(folder)) return setView('expenses');
    const sort=getFolderSort(folderId);
    const watches = folderWatches(folderId,sort);
    const manual=sort.mode==='manual';
    const repair = isRepairFolder(folder);
    els.subtitle.textContent = folder.name;
    els.fab.setAttribute('aria-label', repair ? 'Ajouter une réparation' : 'Ajouter un objet');
    const t = totals(watches);
    let html = repair
      ? summaryHtml(t, folder.name, { buy:'Coût total', sell:'Réparations', profit:'Bénéfice' })
      : summaryHtml(t, folder.name);
    html += `<div class="section-head"><div class="section-title">${watches.length} ${repair ? `réparation${watches.length > 1 ? 's' : ''}` : `objet${watches.length > 1 ? 's' : ''}`}</div><button class="text-btn" data-action="folder-menu">Gérer</button></div>`;
    html += folderSortHtml(folder);
    if (!watches.length) {
      html += repair
        ? `<div class="empty"><span class="big">🔧</span>Aucune réparation pour le moment.<br>Appuie sur ＋ pour en ajouter une.</div>`
        : `<div class="empty"><span class="big">⌚</span>Aucun objet dans ce dossier.<br>Appuie sur ＋ pour en ajouter un.</div>`;
    } else {
      if(manual)html += `<div class="watch-order-hint">Glisse ${repair ? 'une ligne' : 'un objet'} pour changer sa place. Sur téléphone : appui prolongé puis déplace-${repair ? 'la' : 'le'}.</div>`;
      html += `<div class="watch-grid ${repair ? 'repair-list' : ''} ${manual?'':'is-auto-sort'}" data-watch-grid>${watches.map(w => repair ? repairCardHtml(w,manual) : watchCardHtml(w,manual)).join('')}</div>`;
    }
    els.main.innerHTML = html;
    bindCommon();
    bindFolderSort(folderId);
    if(manual)bindWatchSorting(folderId);
  }

  function repairCardHtml(w,manual=true) {
    const p = watchProfit(w);
    return `
      <div class="watch-card repair-row" data-watch-id="${w.id}" draggable="${manual?'true':'false'}" role="button" tabindex="0" aria-label="Ouvrir ${esc(w.name || 'Sans nom')}">
        ${manual?'<div class="watch-drag-handle" aria-hidden="true">≡</div>':''}
        <div class="repair-row-name">${esc(w.name || 'Sans nom')}</div>
        <div class="repair-row-money">
          <div><span>Coût total</span><strong>${euro(totalCost(w))}</strong></div>
          <div><span>Réparation</span><strong>${num(w.sellPrice) === null ? '—' : euro(w.sellPrice)}</strong></div>
          <div><span>Bénéf.</span><strong class="${profitClass(p)}">${euro(p)}</strong></div>
        </div>
      </div>`;
  }

  function watchCardHtml(w,manual=true) {
    const p = watchProfit(w);
    const first = orderedWatchPhotos(w)[0];
    const photo = first?.blob ? `<img class="watch-photo" draggable="false" src="${blobUrl(first.blob)}" alt="${esc(w.name)}"${focusAttrs(first.focus)}>` : `<div class="photo-placeholder">⌚</div>`;
    return `
      <div class="watch-card" data-watch-id="${w.id}" draggable="${manual?'true':'false'}" role="button" tabindex="0" aria-label="Ouvrir ${esc(w.name || 'Sans nom')}">
        ${manual?'<div class="watch-drag-handle" aria-hidden="true">≡</div>':''}
        ${photo}
        <div class="watch-body">
          <div class="watch-name">${esc(w.name || 'Sans nom')}</div>
          ${workshopBadge(w)}
          <div class="watch-money">
            <div><span>Coût total</span><strong>${euro(totalCost(w))}</strong></div>
            <div><span>Vente</span><strong>${num(w.sellPrice) === null ? '—' : euro(w.sellPrice)}</strong></div>
            <div><span>Bénéf.</span><strong class="${p === null ? '' : profitClass(p)}">${p === null ? '—' : euro(p)}</strong></div>
          </div>
        </div>
      </div>`;
  }

  async function persistWatchOrder(folderId, orderedIds) {
    if(getFolderSort(folderId).mode!=='manual')return false;
    if(state.syncBusy || state.workshopSaving){toast('Synchronisation en cours. Réessaie dans quelques instants.');return false;}
    const now = Date.now();
    const byId = new Map(state.watches.filter(w => w.folderId === folderId).map(w => [w.id, w]));
    const changed = [];
    for (let i = 0; i < orderedIds.length; i++) {
      const w = byId.get(orderedIds[i]);
      if (!w || w.order===i) continue;
      const next = { ...w, order: i, updatedAt: now + i, pendingSync: w.pendingSync==='full'||w.pendingSync===true?'full':'meta' };
      await WatchDB.put('watches', next);
      changed.push(next);
    }
    await loadData();
    if (FolioCloud.isSignedIn() && changed.length) syncNow({silent:true});
    return true;
  }

  async function moveWatchInFolder(folderId, fromId, toId) {
    if (!fromId || !toId || fromId === toId || getFolderSort(folderId).mode!=='manual') return false;
    const ids = folderWatches(folderId,{mode:'manual',direction:'asc'}).map(w => w.id);
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0) return false;
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    return await persistWatchOrder(folderId, ids);
  }

  function bindWatchSorting(folderId) {
    const root = document.querySelector('[data-watch-grid]');
    if (!root) return;
    let draggedId = null;

    root.querySelectorAll('.watch-card').forEach(card => {
      card.addEventListener('dragstart', e => {
        draggedId = card.dataset.watchId;
        state.suppressWatchClickUntil = Date.now() + 600;
        card.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', draggedId); } catch (_) {}
        }
      });
      card.addEventListener('dragover', e => {
        e.preventDefault();
        if (draggedId && draggedId !== card.dataset.watchId) card.classList.add('drag-target');
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      });
      card.addEventListener('dragleave', () => card.classList.remove('drag-target'));
      card.addEventListener('drop', async e => {
        e.preventDefault();
        e.stopPropagation();
        const fromId = draggedId || e.dataTransfer?.getData('text/plain');
        const toId = card.dataset.watchId;
        state.suppressWatchClickUntil = Date.now() + 700;
        const saved=await moveWatchInFolder(folderId, fromId, toId);
        if(state.view.type==='folder'&&state.view.id===folderId)render();
        if(saved)toast('Ordre enregistré');
      });
      card.addEventListener('dragend', () => {
        draggedId = null;
        root.querySelectorAll('.watch-card').forEach(el => el.classList.remove('is-dragging','drag-target'));
      });
    });

    let pressTimer = null;
    let sortingCard = null;
    let pointerId = null;
    let orderChanged = false;

    const stopSort = () => {
      clearTimeout(pressTimer);
      pressTimer = null;
      sortingCard?.classList.remove('is-touch-sorting');
      sortingCard = null;
      pointerId = null;
      root.classList.remove('is-sorting');
    };

    root.querySelectorAll('.watch-card').forEach(card => {
      card.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse') return;
        pointerId = e.pointerId;
        orderChanged = false;
        pressTimer = setTimeout(() => {
          sortingCard = card;
          sortingCard.classList.add('is-touch-sorting');
          root.classList.add('is-sorting');
          state.suppressWatchClickUntil = Date.now() + 1200;
          try { card.setPointerCapture(pointerId); } catch (_) {}
          if (navigator.vibrate) navigator.vibrate(20);
        }, 300);
      });

      card.addEventListener('pointermove', e => {
        if (!sortingCard || e.pointerId !== pointerId) return;
        e.preventDefault();
        const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.watch-card');
        if (!target || !root.contains(target) || target === sortingCard) return;
        const cards = [...root.querySelectorAll('.watch-card')];
        const from = cards.indexOf(sortingCard);
        const to = cards.indexOf(target);
        if (from < 0 || to < 0) return;
        if (from < to) target.after(sortingCard);
        else target.before(sortingCard);
        orderChanged = true;
      });

      ['pointerup','pointercancel'].forEach(type => card.addEventListener(type, async e => {
        if (e.pointerId !== pointerId) return;
        const changed = orderChanged && !!sortingCard;
        const ids = changed ? [...root.querySelectorAll('.watch-card')].map(el => el.dataset.watchId) : [];
        if (!sortingCard) clearTimeout(pressTimer);
        stopSort();
        if (changed) {
          state.suppressWatchClickUntil = Date.now() + 800;
          const saved=await persistWatchOrder(folderId, ids);
          if(state.view.type==='folder'&&state.view.id===folderId)render();
          if(saved)toast('Ordre enregistré');
        }
      }));
    });
  }


  function studyCategory(w) {
    const folder = state.folders.find(f => f.id === w.folderId);
    if (!folder) return null;
    const name = normalizeFolderName(folder.name);
    if (isSoldFolder(folder)) return 'sold';
    if (['en vente','a vendre','a vendre / en vente','vente'].includes(name)) return 'sale';
    if (['perso','personnel','collection','ma collection'].includes(name)) return 'collection';
    return null;
  }

  function studyWatchesInOrder() {
    return [...state.watches]
      .filter(w => studyHasContent(w.study) && studyCategory(w) && state.studyFilters[studyCategory(w)])
      .sort((a,b) => (Number(a.order)||0)-(Number(b.order)||0) || (Number(a.createdAt)||0)-(Number(b.createdAt)||0));
  }

  function soldWatchesInOrder() {
    const folder = state.folders.find(isSoldFolder);
    if (!folder) return [];
    return [...state.watches]
      .filter(w => w.folderId === folder.id)
      .sort((a,b) => {
        const ao = Number(a.order), bo = Number(b.order);
        if (Number.isFinite(ao) && Number.isFinite(bo) && ao !== bo) return ao - bo;
        return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
      });
  }

  function studyHasContent(study) {
    if (!study || typeof study !== 'object') return false;
    return ['history','overview','special','identification','dating','case','dial','hands','movement','caseback','interventions','bracelet','coherence','conclusion']
      .some(k => String(study[k] || '').trim());
  }

  function renderStudies() {
    els.subtitle.textContent = 'Études de montres';
    els.fab.classList.add('hidden');
    const watches = studyWatchesInOrder();
    const filters = state.studyFilters;
    let html = `
      <section class="study-page-head">
        <div class="history-eyebrow">Archives horlogères</div>
        <h1>Études de montres</h1>
        <p>Chaque fiche regroupe les photos, les données déjà connues et une analyse organisée : identification, datation, boîtier, cadran, mouvement, fond de boîte, cohérence et contexte historique.</p>
      </section>
      <div class="study-filter-bar" role="group" aria-label="Filtrer les études par dossier">
        <label><input type="checkbox" data-study-filter="sale" ${filters.sale ? 'checked' : ''}> À vendre</label>
        <label><input type="checkbox" data-study-filter="sold" ${filters.sold ? 'checked' : ''}> Vendus</label>
        <label><input type="checkbox" data-study-filter="collection" ${filters.collection ? 'checked' : ''}> Collection</label>
      </div>`;
    if (!watches.length) {
      html += `<div class="empty"><span class="big">⌕</span>Aucune étude dans les catégories sélectionnées.</div>`;
    } else {
      html += `<div class="study-list">`;
      watches.forEach((w, i) => {
        const cover = orderedWatchPhotos(w)[0];
        const first = blobUrl(cover?.blob);
        const done = studyHasContent(w.study);
        html += `
          <button class="study-card" data-study-id="${w.id}">
            <div class="study-card-index">${String(i+1).padStart(2,'0')}</div>
            <div class="study-card-photo">${first ? `<img src="${first}" alt="${esc(w.name)}"${focusAttrs(cover?.focus)}>` : '<span>⌚</span>'}</div>
            <div class="study-card-copy">
              <strong>${esc(w.name || 'Sans nom')}</strong>
              <span>${done ? 'Étude renseignée' : 'Étude à compléter'}</span>
              ${w.description ? `<small>${esc(w.description.slice(0,150))}${w.description.length>150?'…':''}</small>` : ''}
            </div>
            <div class="study-card-arrow">›</div>
          </button>`;
      });
      html += `</div>`;
    }
    els.main.innerHTML = html;
    bindCommon();
  }

  function studySection(title, text, tone='default') {
    const raw = String(text || '').trim();
    if (!raw) return '';
    const sentences = raw.split(/(?<=[.!?])\s+/).filter(Boolean);
    const take = Math.min(2, sentences.length);
    const summary = sentences.slice(0, take).join(' ');
    const rest = sentences.slice(take).join(' ');
    const body = esc(rest || '')
      .replace(/\b(CERTAIN|TRÈS PROBABLE|PROBABLE|HYPOTHÈSE|NON DÉMONTRÉ|À VÉRIFIER)\b/g, '<span class="study-certainty-tag">$1</span>')
      .replace(/\b(18\s?000|6601B|6601|699990|4601651|41 h 29 min|37 mm|17 rubis|2,5 Hz)\b/g, '<strong class="study-key">$1</strong>');
    return `
      <section class="study-analysis-section tone-${tone}">
        <div class="study-section-head">
          <h3>${esc(title)}</h3>
          <p class="study-section-summary">${esc(summary)}</p>
        </div>
        ${rest ? `<div class="study-section-body">${body}</div>` : ''}
      </section>`;
  }

  function renderStudy(watchId) {
    const w = state.watches.find(x => x.id === watchId);
    if (!w) return setView('studies');
    if (!studyHasContent(w.study) || !studyCategory(w)) return setView('studies');
    els.subtitle.textContent = 'Étude';
    els.fab.classList.add('hidden');
    const photos = orderedWatchPhotos(w);
    const urls = photos.map(p=>blobUrl(p.blob)).filter(Boolean);
    const st = (w.study && typeof w.study === 'object') ? w.study : {};
    const done = studyHasContent(st);
    let html = `<article class="watch-study-detail">`;
    if (urls.length) {
      html += `<div class="study-photo-stage"><img id="studyHeroPhoto" src="${urls[0]}" alt="${esc(w.name)}"${focusAttrs(photos[0].focus)}></div>`;
      if (urls.length > 1) html += `<div class="study-photo-strip">${urls.map((u,i)=>`<img class="study-thumb ${i===0?'active':''}" data-study-photo-index="${i}" src="${u}" alt="Photo ${i+1}"${focusAttrs(photos[i].focus)}>`).join('')}</div>`;
    } else {
      html += `<div class="study-photo-stage study-photo-empty">⌚</div>`;
    }
    html += `
      <header class="study-detail-head">
        <div class="history-eyebrow">Étude horlogère</div>
        <h1>${esc(w.name || 'Sans nom')}</h1>
        <div class="study-confidence">Niveau de certitude global : <strong>${esc(st.certainty || 'à établir')}</strong></div>
      </header>`;

    if (!done) {
      html += `<div class="study-empty-analysis"><strong>Étude à compléter</strong><span>La montre est bien intégrée à la rubrique. L’analyse experte peut maintenant être renseignée à partir des photos, du mouvement, des références et des numéros visibles.</span></div>`;
    }

    html += `<div class="study-analysis">`;
    html += studySection('Contexte historique & stylistique', st.history, 'history');
    html += studySection('En bref — ce qui caractérise cette montre', st.overview, 'overview');
    html += studySection('Ce qui rend cet exemplaire particulier', st.special, 'special');
    html += studySection('Identification', st.identification, 'identity');
    html += studySection('Datation estimée', st.dating, 'dating');
    html += studySection('Boîtier & proportions', st.case);
    html += studySection('Cadran, index & typographie', st.dial);
    html += studySection('Aiguilles, seconde & verre', st.hands);
    html += studySection('Mouvement', st.movement, 'movement');
    html += studySection('Fond de boîte, références & numéros', st.caseback);
    html += studySection('Intervention & contrôles', st.interventions, 'controls');
    html += studySection('Bracelet & boucle', st.bracelet);
    html += studySection('Cohérence de l’ensemble', st.coherence);
    html += studySection('Conclusion', st.conclusion, 'conclusion');
    html += `</div>`;

    if (w.description) {
      html += `
        <section class="study-known-data">
          <div class="study-known-kicker">Archive Folio</div>
          <h3>Données déjà connues</h3>
          <p>${esc(w.description)}</p>
        </section>`;
    }

    html += `
      <div class="study-actions"><button class="btn secondary" data-action="edit-study">${done ? 'Modifier l’étude' : 'Renseigner l’étude'}</button></div>
    </article>`;

    els.main.innerHTML = html;
    bindCommon();
    setTimeout(() => {
      document.querySelectorAll('.study-thumb').forEach((el,i)=>el.addEventListener('click',()=>{
        const hero=document.getElementById('studyHeroPhoto'); if(hero){hero.src=urls[i];setFocusAttrs(hero,photos[i].focus);}
        document.querySelectorAll('.study-thumb').forEach(x=>x.classList.remove('active')); el.classList.add('active');
      }));
    },0);
  }

  function showStudyForm(watchId) {
    const w = state.watches.find(x => x.id === watchId);
    if (!w) return;
    const st = (w.study && typeof w.study === 'object') ? w.study : {};
    const fields = [
      ['history','Contexte historique & stylistique','Replace la montre dans son époque : héritages de la période précédente, traits réellement contemporains et éléments annonçant la suivante.'],
      ['overview','En bref — ce qui caractérise cette montre','Résumé éditorial et valorisant : ce qui la rend intéressante, ce qui est typique de son époque, ce qui est hérité ou en avance, sans exagération commerciale.'],
      ['special','Ce qui rend cet exemplaire particulier','Détails spécifiques et documentables de CET exemplaire : variante, typographie, marquage de transition, référence particulière, calibre réemployé ou détail de production intéressant. Laisser vide s’il n’y a rien de réellement spécifique.'],
      ['identification','Identification','Marque, modèle/gamme probable, référence, marché, éléments certains et hypothèses.'],
      ['dating','Datation estimée','Fourchette la plus précise possible et arguments de datation.'],
      ['case','Boîtier et proportions','Forme, diamètre, matière, lunette, cornes, couronne, architecture et indices chronologiques.'],
      ['dial','Cadran, index et typographie','Finition, logo, index, minuterie, date/jour, lume, signatures stylistiques.'],
      ['hands','Aiguilles, seconde et verre','Type d’aiguilles, petite/grande seconde, longueur, lume, plexi/minéral et cohérence.'],
      ['movement','Mouvement','Calibre, famille, remontage, rubis, fréquence, période de production, particularités techniques et innovations.'],
      ['caseback','Fond de boîte, références et numéros','Références, numéros de série, codes fabricant et ce qu’ils permettent de dater.'],
      ['interventions','Intervention & contrôles','Travaux réellement effectués, nettoyage, lubrification, réglages, pièces remplacées, quickset, passage jour/date, mesures timegrapher, réserve de marche et essais.'],
      ['bracelet','Bracelet et boucle','Origine probable, matière, boucle, endlinks et cohérence chronologique.'],
      ['coherence','Cohérence de l’ensemble','Compatibilité boîtier/cadran/mouvement/fond, remplacements ou assemblage éventuel.'],
      ['conclusion','Conclusion','Synthèse, datation retenue, intérêt horloger et points restant à vérifier.']
    ];    openSheet(`
      <h2 class="sheet-title">Étude · ${esc(w.name || '')}</h2>
      <form id="studyForm" class="form study-form">
        <div class="field"><label>Niveau de certitude</label><select id="studyCertainty">
          ${['','Certain','Très probable','Probable','Hypothèse'].map(v=>`<option value="${v}" ${String(st.certainty||'')===v?'selected':''}>${v||'À établir'}</option>`).join('')}
        </select></div>
        ${fields.map(([key,label,ph])=>`<div class="field"><label>${label}</label><textarea id="study_${key}" placeholder="${esc(ph)}">${esc(st[key]||'')}</textarea></div>`).join('')}
        <div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button class="btn primary">Enregistrer l’étude</button></div>
      </form>`);
    els.sheetContent.querySelector('[data-close]').addEventListener('click', closeSheet);
    els.sheetContent.querySelector('#studyForm').addEventListener('submit', async e => {
      e.preventDefault();
      const nextStudy = { certainty: els.sheetContent.querySelector('#studyCertainty').value };
      fields.forEach(([key]) => { nextStudy[key] = els.sheetContent.querySelector(`#study_${key}`).value.trim(); });
      const current = await WatchDB.get('watches', w.id);
      if (!current) return alert('Cette montre n’est plus disponible localement. Resynchronise Folio.');
      const full = current.pendingSync === 'full' || current.pendingSync === true;
      const next = { ...current, study: { ...(current.study || {}), ...nextStudy }, updatedAt: Date.now(), pendingSync: full ? 'full' : 'meta' };
      await WatchDB.put('watches', next);
      await loadData();
      closeSheet();
      setView('study', next.id);
      toast('Étude enregistrée');
      syncItemRecord(next, { full, quiet:true }).then(loadData).catch(console.error);
    });
  }


  function atelierDate(iso) {
    const d = new Date(iso);
    return Number.isFinite(d.getTime()) ? d.toLocaleDateString('fr-FR', {day:'2-digit',month:'short',year:'numeric'}) + ' · ' + d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'}) : 'Date non renseignée';
  }

  function atelierMeasurementsHtml(m = {}) {
    const blocks = [];
    for (const [pos, values] of Object.entries(m.positions || {})) {
      if (!values || typeof values !== 'object') continue;
      const bits = [];
      if (typeof values.rate === 'number') bits.push((values.rate>0?'+':'') + values.rate + ' s/j');
      if (typeof values.amplitude === 'number') bits.push(values.amplitude + '°');
      if (typeof values.beat_error === 'number') bits.push(values.beat_error.toLocaleString('fr-FR') + ' ms BE');
      if (bits.length) blocks.push('<div class="atelier-measure"><span>'+esc(pos)+'</span><strong>'+esc(bits.join(' · '))+'</strong></div>');
    }
    if (typeof m.lift_angle === 'number') blocks.push('<div class="atelier-measure"><span>Angle de levée</span><strong>'+esc(m.lift_angle)+'°</strong></div>');
    if (typeof m.rdm_hours === 'number') blocks.push('<div class="atelier-measure"><span>Réserve de marche</span><strong>'+esc(m.rdm_hours.toLocaleString('fr-FR'))+' h</strong></div>');
    return blocks.length ? '<div class="atelier-measures">'+blocks.join('')+'</div>' : '';
  }

  const isWorkshopSummaryOnly = e => typeof e.measurements?.completed_work_summary === 'string' &&
    !e.notes && !e.status && !Object.keys(e.measurements).some(k=>k!=='completed_work_summary');

  function workshopCurrent(w) {
    const events=workshopEvents(w);
    const latest=new Map();
    let summary='', summaryAt=null, lastPositionAt=0;
    for(const e of events) {
      const m=e.measurements||{};
      if(typeof m.completed_work_summary==='string'){summary=m.completed_work_summary;summaryAt=e.occurredAt;}
      for(const [pos,v] of Object.entries(m.positions||{})){
        if(!v || !['rate','amplitude','beat_error'].some(k=>Number.isFinite(v[k]))) continue;
        latest.set(pos,{values:v,date:e.occurredAt,phase:e.phase,angle:Number.isFinite(m.lift_angle)?m.lift_angle:null});
        if(pos!=='Position non précisée')lastPositionAt=Math.max(lastPositionAt,Date.parse(e.occurredAt)||0);
      }
    }
    const unknown=latest.get('Position non précisée');
    if(unknown && (Date.parse(unknown.date)||0)<lastPositionAt)latest.delete('Position non précisée');
    return {latest,summary,summaryAt};
  }

  function workshopCurrentHtml(w) {
    const {latest,summary}=workshopCurrent(w);
    const order=['CH','CB','Couronne haut','Couronne bas','Couronne gauche','Couronne droite','Position non précisée'];
    const measures=[...latest.entries()].sort((a,b)=>(order.indexOf(a[0])+1||99)-(order.indexOf(b[0])+1||99));
    return '<div class="atelier-current" style="border-top:1px solid var(--line);margin-top:20px;padding-top:16px"><div class="atelier-heading"><h2>État actuel</h2><button type="button" class="text-btn" data-action="workshop-summary">Modifier</button></div>'+
      '<h3 style="font-size:13px;margin:0 0 6px">Derniers relevés timegrapher</h3>'+
      (measures.length?'<div class="atelier-measures">'+measures.map(([pos,m])=>{
        const v=m.values; const bits=[];
        if(Number.isFinite(v.rate))bits.push((v.rate>0?'+':'')+v.rate+' s/j');
        if(Number.isFinite(v.amplitude))bits.push(v.amplitude+'°');
        if(Number.isFinite(v.beat_error))bits.push(v.beat_error.toLocaleString('fr-FR')+' ms BE');
        return '<div class="atelier-measure"><span>'+esc(pos)+'</span><strong>'+esc(bits.join(' · '))+'</strong><span>'+esc(atelierDate(m.date))+(m.phase==='reception'?' · Réception':'')+(m.angle!==null?' · LA '+esc(m.angle)+'°':'')+'</span></div>';
      }).join('')+'</div><p class="atelier-event-meta">Derniers relevés disponibles par position, pas nécessairement réalisés après les derniers travaux.</p>':'<div class="atelier-empty">Aucun relevé chiffré enregistré.</div>')+
      '<h3 style="font-size:13px;margin:16px 0 6px">Nettoyages et réparations effectués</h3>'+
      (summary.trim()?'<div class="atelier-notes">'+esc(summary)+'</div>':'<div class="atelier-empty">Aucun travail confirmé dans la synthèse.</div>')+'</div>';
  }

  function showWorkshopSummaryForm(watchId) {
    const w=state.watches.find(x=>x.id===watchId);
    if(!w)return;
    const {summary}=workshopCurrent(w);
    openSheet('<h2 class="sheet-title">État actuel</h2><form id="workshopSummaryForm" class="form"><div class="field"><label for="workshopSummaryText">Travaux réellement effectués (synthèse cumulée)</label><textarea id="workshopSummaryText" placeholder="Nettoyage, huilage, réglages et pièces effectivement remplacées…">'+esc(summary)+'</textarea></div><div class="login-note">Les derniers relevés timegrapher sont récupérés automatiquement du carnet. Ne noter ici aucun essai infructueux ni intervention envisagée.</div><div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button type="submit" class="btn primary">Enregistrer</button></div></form>');
    const q=s=>els.sheetContent.querySelector(s);
    q('[data-close]').addEventListener('click',closeSheet);
    q('#workshopSummaryForm').addEventListener('submit',async e=>{
      e.preventDefault();
      if(state.syncBusy||state.workshopSaving)return alert('Synchronisation en cours. Réessaie dans quelques instants.');
      state.workshopSaving=true;
      try{
        const current=await WatchDB.get('watches',watchId);
        if(!current)return alert('Cette fiche n’est plus disponible.');
        const value=q('#workshopSummaryText').value.trim();
        const iso=new Date().toISOString();
        const event={id:newUuid(),phase:'intervention',status:null,notes:'',measurements:{completed_work_summary:value},occurredAt:iso,createdAt:iso,source:'manual',pending:true};
        await WatchDB.put('watches',{...current,workshopEvents:[...workshopEvents(current),event]});
        await loadData();closeSheet();render();toast('État actuel enregistré');
      }catch(err){console.error(err);alert('Impossible d’enregistrer la synthèse.');return;}
      finally{state.workshopSaving=false;}
      if(FolioCloud.isSignedIn())syncNow({silent:true});
    });
  }

  function workshopHtml(w) {
    const events = workshopEvents(w).filter(e=>!isWorkshopSummaryOnly(e));
    const sections = Object.entries(WORKSHOP_PHASES).map(([phase,label]) => {
      const entries = events.filter(e=>e.phase===phase);
      if (!entries.length && phase==='status') return '';
      return '<div class="atelier-phase"><h3>'+esc(label)+'</h3>'+ (entries.length ? entries.map(e => {
        const stateLabel = WORKSHOP_STATES[e.status]?.[0];
        return '<article class="atelier-event"><div class="atelier-event-meta">'+esc(atelierDate(e.occurredAt))+' · '+(e.source==='chatgpt'?'ChatGPT':'Atelier')+(e.pending?' · À synchroniser':'')+'</div>'+
          (stateLabel ? '<div class="atelier-event-state">'+esc(stateLabel)+'</div>':'')+
          (e.notes ? '<div class="atelier-notes">'+esc(e.notes)+'</div>' : '')+
          atelierMeasurementsHtml(e.measurements || {})+'</article>';
      }).join('') : '<div class="atelier-empty">À renseigner</div>') + '</div>';
    }).join('');
    return '<section class="atelier-section"><details class="atelier-history"'+(state.workshopExpanded?' open':'')+'><summary class="atelier-history-toggle"><span class="atelier-history-title">Carnet d’atelier</span>'+workshopBadge(w)+'<span class="atelier-history-chevron" aria-hidden="true"></span></summary>'+
      '<div class="atelier-history-body"><div class="atelier-timeline">'+sections+'</div><button class="btn secondary atelier-add" data-action="workshop-add">＋ Ajouter un suivi</button></div></details>'+workshopCurrentHtml(w)+'</section>';
  }

  function showWorkshopForm(watchId) {
    const w = state.watches.find(x=>x.id===watchId);
    if (!w) return;
    const existing = workshopEvents(w);
    const defaultPhase = existing.some(e=>e.phase==='reception') ? 'intervention' : 'reception';
    const localNow = new Date(Date.now() - new Date().getTimezoneOffset()*60000).toISOString().slice(0,16);
    const numberField = (id, label, min='', max='', step='0.1') => '<div class="field"><label for="'+id+'">'+esc(label)+'</label><input id="'+id+'" type="number" inputmode="decimal" step="'+step+'" '+(min!==''?'min="'+min+'" ':'')+(max!==''?'max="'+max+'" ':'')+'placeholder="—"></div>';
    const positions = ['CH','CB','Couronne haut','Couronne bas','Couronne gauche','Couronne droite'];
    const positionFields = positions.map((p,i)=>'<div class="atelier-position"><strong>'+esc(p)+'</strong><div class="atelier-measure-fields">'+numberField('atelierRate'+i,'Marche (s/j)')+numberField('atelierAmp'+i,'Amplitude (°)',0,360)+numberField('atelierBE'+i,'BE (ms)',0,20)+'</div></div>').join('');
    openSheet('<h2 class="sheet-title">Carnet d’atelier</h2><form id="atelierForm" class="form"><div class="field"><label>Phase</label><select id="atelierPhase">'+Object.entries(WORKSHOP_PHASES).map(([k,v])=>'<option value="'+k+'" '+(k===defaultPhase?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></div>'+
      '<div class="field"><label>État après ce suivi</label><select id="atelierStatus"><option value="">Inchangé</option>'+Object.entries(WORKSHOP_STATES).filter(([k])=>k!=='unrecorded').map(([k,v])=>'<option value="'+k+'">'+esc(v[0])+'</option>').join('')+'</select></div>'+
      '<div class="login-note">L’état affiché sur la fiche suit son dossier. Ce suivi conserve le constat technique dans le journal. La validation « Prête à vendre » déplace une montre de À réparer vers À vendre. Un nouveau problème peut la ramener à l’atelier.</div>'+
      '<div class="field"><label>Date et heure</label><input id="atelierDate" type="datetime-local" value="'+localNow+'" required></div>'+
      '<div class="field"><label>Constat, travaux ou contrôles</label><textarea id="atelierNotes" placeholder="Problème observé, travail effectué, résultat des essais…"></textarea></div>'+
      '<div class="field"><label for="atelierCompletedWork">Synthèse des travaux effectués (cumulée)</label><textarea id="atelierCompletedWork" placeholder="Uniquement les travaux réellement effectués…">'+esc(workshopCurrent(w).summary)+'</textarea></div>'+
      '<details class="atelier-details" open><summary>Mesures timegrapher</summary>'+positionFields+'</details>'+
      '<div class="money-grid">'+numberField('atelierLA','Angle de levée (°)',0,90)+numberField('atelierRdm','Réserve de marche (h)',0,1000)+'</div>'+
      '<div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button type="submit" class="btn primary">Ajouter au journal</button></div></form>');
    const q = s=>els.sheetContent.querySelector(s);
    q('[data-close]').addEventListener('click',closeSheet);
    q('#atelierForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const phase = q('#atelierPhase').value;
      const status = q('#atelierStatus').value || null;
      const occurredAt = new Date(q('#atelierDate').value);
      if (!Number.isFinite(occurredAt.getTime())) return alert('Indique une date valable.');
      const notes = q('#atelierNotes').value.trim();
      const measurements = {};
      const completedWork=q('#atelierCompletedWork').value.trim();
      if(completedWork!==workshopCurrent(w).summary)measurements.completed_work_summary=completedWork;
      const values = {};
      for (let i=0;i<positions.length;i++) {
        const v={};
        for (const [field,key] of [['Rate','rate'],['Amp','amplitude'],['BE','beat_error']]) {
          const n=num(q('#atelier'+field+i).value);
          if (n!==null && Number.isFinite(n)) v[key]=n;
        }
        if (Object.keys(v).length) values[positions[i]]=v;
      }
      if (Object.keys(values).length) measurements.positions=values;
      for (const [id,key] of [['atelierLA','lift_angle'],['atelierRdm','rdm_hours']]) {
        const n=num(q('#'+id).value);
        if (n!==null && Number.isFinite(n)) measurements[key]=n;
      }
      if (!status && !notes && !Object.keys(measurements).length) return alert('Ajoute un constat, une mesure ou un nouvel état.');
      if (state.syncBusy || state.workshopSaving) return alert('Une synchronisation est en cours. Réessaie dans quelques instants : ton texte est conservé.');
      state.workshopSaving = true;
      try {
        const current = await WatchDB.get('watches',watchId);
        if (!current) return alert('Cette fiche n’est plus disponible. Resynchronise Folio.');
        const event = {id:newUuid(),phase,status,notes,measurements,occurredAt:occurredAt.toISOString(),createdAt:new Date().toISOString(),source:'manual',pending:true};
        const next=applyWorkshopEvent(current,event);
        await WatchDB.put('watches',next);
        await loadData(); closeSheet(); render();
        toast(next.folderId!==current.folderId ? 'Suivi ajouté · déplacée dans « '+state.folders.find(f=>f.id===next.folderId)?.name+' »' : 'Suivi ajouté au carnet d’atelier');
      } catch (err) { console.error(err); alert('Impossible d’enregistrer ce suivi.'); return; }
      finally { state.workshopSaving = false; }
      if (FolioCloud.isSignedIn()) syncNow({silent:true});
    });
  }

  // One explicit next step per watch, based only on its current folder.
  const WORKFLOW_NEXT = {
    repair: { next:'ready', label:'Réparer', action:'mark-repaired' },
    ready: { next:'listed', label:'Mise en vente', action:'mark-listed' },
    listed: { next:'sold', label:'Vendu', action:'mark-sold' }
  };
  function workflowTransition(folder) {
    const step=WORKFLOW_NEXT[folderStage(folder)];
    const target=step && stageFolder(step.next);
    return target ? {...step,target} : null;
  }
  function commercialActions(w, folder) {
    const step=workflowTransition(folder);
    return step ? `<div class="workflow-actions"><button type="button" class="btn primary" data-action="${step.action}" title="Déplacer dans ${esc(step.target.name)}">${step.label} <span aria-hidden="true">→</span></button></div>` : '';
  }
  function workflowMoveRecord(current, step, price=null) {
    const sold=step.next==='sold';
    if (sold ? (price===null || !Number.isFinite(price) || price<0) : num(current.sellPrice)!==null) return null;
    const now=Date.now();
    const next={...current,folderId:step.target.id,order:topOrderForFolder(step.target.id,current.id),updatedAt:Math.max(now,(Number(current.updatedAt)||0)+1),pendingSync:current.pendingSync==='full' || current.pendingSync===true ? 'full':'meta'};
    if(sold) next.sellPrice=price;
    // This is a deliberate classification, even if the folders have different
    // accounting flags. Record readiness without inventing repairs or measures.
    if(step.next==='ready') {
      const iso=new Date(now).toISOString();
      next.workshopEvents=[...workshopEvents(current),{id:newUuid(),phase:'status',status:'ready',notes:'Classée dans « '+step.target.name+' » via le bouton Réparer.',measurements:{},occurredAt:iso,createdAt:iso,source:'manual',pending:true}];
    }
    return next;
  }
  async function moveWorkflowWatch(w, step, price=null) {
    if (state.syncBusy || state.workshopSaving) {alert('Une synchronisation ou une modification est en cours. Réessaie dans quelques instants.');return false;}
    state.workshopSaving=true;
    try {
      const current=await WatchDB.get('watches',w.id);
      const currentStep=workflowTransition(state.folders.find(f=>f.id===current?.folderId));
      if(!current || current.folderId!==w.folderId || current.updatedAt!==w.updatedAt || currentStep?.action!==step.action || currentStep.target.id!==step.target.id) {
        alert('La fiche ou son dossier a changé. Rouvre la fiche et réessaie.');return false;
      }
      const next=workflowMoveRecord(current,currentStep,price);
      if(!next){alert(step.next==='sold'?'Indique le prix de vente réel.':'Un prix de vente réel est déjà renseigné. Vérifie-le avant de déplacer cette montre.');return false;}
      await WatchDB.put('watches',next);
      await loadData();
      if(step.next==='sold') closeSheet();
      render();
      toast('Montre déplacée dans « '+step.target.name+' »');
    } catch(err) {console.error(err);alert('Impossible de déplacer cette montre.');return false;}
    finally {state.workshopSaving=false;}
    if(FolioCloud.isSignedIn()) syncNow({silent:true});
    return true;
  }
  function showCommercialMove(watchId, action) {
    const w=state.watches.find(x=>x.id===watchId);
    const step=w && workflowTransition(state.folders.find(f=>f.id===w.folderId));
    if(!step || step.action!==action) return;
    if(step.next!=='sold') return moveWorkflowWatch(w,step);
    // A real sale still requires its actual price, for the ledger and profit.
    openSheet(`<h2 class="sheet-title">Enregistrer la vente</h2><form id="commercialMoveForm" class="form"><p>${esc(w.name)} · Déplacer dans « ${esc(step.target.name)} ».</p><div class="field"><label for="realSalePrice">Prix de vente réel (€)</label><input id="realSalePrice" type="number" step="0.01" min="0" inputmode="decimal" value="${num(w.sellPrice)===null?'':esc(w.sellPrice)}" required></div><div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button type="submit" class="btn primary">Confirmer la vente</button></div></form>`);
    const q=s=>els.sheetContent.querySelector(s);
    q('[data-close]').addEventListener('click',closeSheet);
    q('#commercialMoveForm').addEventListener('submit',async e=>{
      e.preventDefault();
      const price=num(q('#realSalePrice').value);
      if(price===null || !Number.isFinite(price) || price<0) return alert('Indique le prix de vente réel.');
      const button=e.currentTarget.querySelector('[type="submit"]');
      button.disabled=true;
      try {await moveWorkflowWatch(w,step,price);}
      finally {button.disabled=false;}
    });
  }

  function openPhotoFocusEditor(blob, initial, onSave) {
    if (!(blob instanceof Blob) || document.querySelector('.photo-focus-dialog')) return;
    let point=photoFocus(initial), dragging=null;
    const url=URL.createObjectURL(blob);
    const dialog=document.createElement('dialog');
    dialog.className='photo-focus-dialog';
    dialog.setAttribute('aria-label','Recentrer la photo');
    dialog.innerHTML=`<div class="focus-editor-head"><div><h2>Recentrer la photo</h2><p>Déplace le point sur le détail que tu veux mettre au centre de la vignette.</p></div><button type="button" class="focus-close" aria-label="Annuler">×</button></div>
      <div class="focus-editor-layout">
        <div class="focus-original-wrap"><div class="focus-original" tabindex="0" role="group" aria-label="Point de centrage. Déplace-le avec les flèches.">
          <img class="focus-source" src="${url}" alt="Photo originale" draggable="false"><div class="focus-crop-guide" aria-hidden="true"></div><div class="focus-point" aria-hidden="true"><span></span></div>
        </div></div>
        <div class="focus-result"><span>Aperçu dans le menu</span><div class="focus-result-square"><img src="${url}" alt="Aperçu du recadrage" draggable="false"></div></div>
      </div>
      <div class="focus-editor-actions"><button type="button" class="btn secondary" data-focus-reset>Réinitialiser</button><button type="button" class="btn primary" data-focus-save>Appliquer</button></div>`;
    document.body.appendChild(dialog);
    const q=s=>dialog.querySelector(s);
    const stage=q('.focus-original'),image=q('.focus-source'),guide=q('.focus-crop-guide'),dot=q('.focus-point'),preview=q('.focus-result-square img'),apply=q('[data-focus-save]');
    function update(){
      if(!image.naturalWidth || !image.naturalHeight)return;
      const g=focusGeometry(image.naturalWidth,image.naturalHeight,1,point);
      guide.style.left=g.left*100+'%';guide.style.top=g.top*100+'%';guide.style.width=g.width*100+'%';guide.style.height=g.height*100+'%';
      dot.style.left=point.x*100+'%';dot.style.top=point.y*100+'%';
      preview.style.objectPosition=g.positionX+'% '+g.positionY+'%';
      apply.disabled=false;
    }
    function fromPointer(e){
      const r=image.getBoundingClientRect();if(!r.width||!r.height)return;
      point=photoFocus({x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height});update();
    }
    apply.disabled=true;
    image.addEventListener('load',update);
    image.addEventListener('error',()=>{q('.focus-original-wrap').textContent='Cette image ne peut pas être affichée.';apply.disabled=true;});
    stage.addEventListener('pointerdown',e=>{if(e.button!==0 && e.pointerType==='mouse')return;e.preventDefault();dragging=e.pointerId;stage.setPointerCapture(e.pointerId);fromPointer(e);});
    stage.addEventListener('pointermove',e=>{if(dragging===e.pointerId)fromPointer(e);});
    const stop=e=>{if(dragging===e.pointerId)dragging=null;};
    stage.addEventListener('pointerup',stop);stage.addEventListener('pointercancel',stop);stage.addEventListener('lostpointercapture',stop);
    stage.addEventListener('keydown',e=>{const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!delta)return;e.preventDefault();const step=e.shiftKey ? .05 : .01;point=photoFocus({x:point.x+delta[0]*step,y:point.y+delta[1]*step});update();});
    q('.focus-close').addEventListener('click',()=>dialog.close());
    q('[data-focus-reset]').addEventListener('click',()=>{point=photoFocus();update();});
    apply.addEventListener('click',async()=>{apply.disabled=true;try{const result=await onSave(photoFocus(point));if(result!==false)dialog.close();else apply.disabled=false;}catch(err){console.error(err);alert('Impossible d’enregistrer le centrage.');apply.disabled=false;}});
    dialog.addEventListener('close',()=>{URL.revokeObjectURL(url);dialog.remove();},{once:true});
    dialog.showModal();update();
  }

  function showDetailPhotoFocus(watchId) {
    const w=state.watches.find(x=>x.id===watchId);
    if(!w)return;
    const photos=orderedWatchPhotos(w);
    const selected=photos.find(p=>p.index===state.detailPhotoIndex)||photos[0];
    if(!selected)return;
    openPhotoFocusEditor(selected.blob,selected.focus,async point=>{
      if(state.syncBusy || state.workshopSaving){alert('Synchronisation en cours. Réessaie dans quelques instants.');return false;}
      state.workshopSaving=true;
      try{
        const current=await WatchDB.get('watches',watchId);
        if(!current){alert('La fiche n’est plus disponible.');return false;}
        const index=selected.photoId ? (current.photoIds || []).indexOf(selected.photoId) : current.updatedAt===w.updatedAt ? selected.index : -1;
        if(index<0 || !current.photos?.[index]){alert('Cette photo a changé. Ferme l’éditeur et ouvre de nouveau la fiche.');return false;}
        if(sameFocus(current.photoFocuses?.[index],point))return true;
        const id=current.photoIds?.[index], full=current.pendingSync==='full'||current.pendingSync===true;
        if(!id && !full && FolioCloud.isSignedIn()){alert('Synchronise Folio avant d’ajuster cette photo.');return false;}
        const focuses=current.photos.map((_,i)=>photoFocus(current.photoFocuses?.[i]));
        focuses[index]=photoFocus(point);
        const edits={...(current.photoFocusEdits || {})};
        if(id && !full)edits[id]=point;
        const next={...current,photoFocuses:focuses,photoFocusEdits:edits,pendingSync:!id && !full ? 'full' : current.pendingSync};
        await WatchDB.put('watches',next);
        state.detailPhotoIndex=index;
        await loadData();render();toast('Centrage enregistré');
      }finally{state.workshopSaving=false;}
      if(FolioCloud.isSignedIn())syncNow({silent:true});
      return true;
    });
  }

  function costBreakdownHtml(w, repair=false) {
    const lines=extraCostLines(w);
    return `<section class="cost-breakdown" aria-label="Détail du coût">
      <div class="cost-breakdown-title">Détail du coût <button type="button" class="text-btn" data-action="edit-watch">Modifier</button></div>
      <div class="cost-breakdown-line"><span>${repair?'Coût de base':'Prix d’achat'}</span><strong>${num(w.buyPrice)===null?'—':euro(w.buyPrice)}</strong></div>
      ${lines.map(line=>`<div class="cost-breakdown-line"><span>${esc(line.label)}</span><strong>${euro(line.amount)}</strong></div>`).join('')}
      <div class="cost-breakdown-line cost-sum"><span>Frais supplémentaires</span><strong>${euro(feeTotal(w))}</strong></div>
      <div class="cost-breakdown-line total"><span>Coût total</span><strong>${euro(totalCost(w))}</strong></div>
    </section>`;
  }

  function renderWatch(watchId) {
    const w = state.watches.find(x => x.id === watchId);
    if (!w) return setView('home');
    const folder = state.folders.find(f => f.id === w.folderId);
    if (isExpenseFolder(folder)) return setView('expenses');
    const repair = isRepairFolder(folder);
    els.subtitle.textContent = folder?.name || 'Objet';
    els.fab.classList.add('hidden');
    const p = watchProfit(w);
    let html = '';

    if (!repair) {
      const photos = orderedWatchPhotos(w, folder);
      const urls = photos.map(p=>blobUrl(p.blob));
      const active=Math.max(0,photos.findIndex(p=>p.index===state.detailPhotoIndex));
      if (urls.length) {
        html += `<div class="detail-hero"><img id="heroPhoto" src="${urls[active]}" alt="${esc(w.name)}"${focusAttrs(photos[active].focus)}><span class="detail-photo-kind" id="heroPhotoKind">${photoKindLabel(photos[active].kind)}</span><button type="button" class="photo-focus-quick" data-action="focus-photo" aria-label="Recentrer cette photo"><span aria-hidden="true">⌖</span> Recentrer</button></div>`;
      } else {
        html += `<div class="detail-hero"><div class="photo-placeholder">⌚</div></div>`;
      }
      html += detailPhotoGalleries(photos,urls,active);

      html += `
        <h1 class="detail-title">${esc(w.name || 'Sans nom')}</h1>
        <div class="detail-folder">${esc(folder?.name || 'Sans dossier')}</div>
        ${(w.listingTitle || num(w.askingPrice) !== null) ? `<div class="detail-folder"><strong>Annonce :</strong> ${w.listingTitle ? esc(w.listingTitle) : '—'}${num(w.askingPrice) !== null ? ` · <strong>Prix demandé :</strong> ${euro(w.askingPrice)}` : ''}</div>` : ''}
        <div class="detail-stats">
          <div class="detail-stat"><span>Coût total</span><strong>${euro(totalCost(w))}</strong></div>
          <div class="detail-stat"><span>Vente</span><strong>${num(w.sellPrice) === null ? '—' : euro(w.sellPrice)}</strong></div>
          <div class="detail-stat"><span>Bénéfice</span><strong class="${p === null ? '' : profitClass(p)}">${p === null ? '—' : euro(p)}</strong></div>
        </div>
        ${costBreakdownHtml(w)}
        ${w.description ? `<div class="detail-description">${esc(w.description)}</div>` : ''}`;


    } else {
      html += `
        <div class="repair-detail-icon">🔧</div>
        <h1 class="detail-title">${esc(w.name || 'Sans nom')}</h1>
        <div class="detail-folder">Réparation</div>
        <div class="detail-stats">
          <div class="detail-stat"><span>Coût total</span><strong>${euro(totalCost(w))}</strong></div>
          <div class="detail-stat"><span>Prix réparation</span><strong>${num(w.sellPrice) === null ? '—' : euro(w.sellPrice)}</strong></div>
          <div class="detail-stat"><span>Bénéfice</span><strong class="${profitClass(p)}">${euro(p)}</strong></div>
        </div>${costBreakdownHtml(w,true)}`;
    }

    if (!repair) html += workshopHtml(w);
    html += `
      <div class="detail-actions">
        <button class="btn secondary" data-action="edit-watch">Modifier</button>
        <button class="btn danger" data-action="delete-watch">Supprimer</button>
      </div>`;
    if (!repair) html += commercialActions(w,folder);
    els.main.innerHTML = html;
    const history=els.main.querySelector('.atelier-history');
    if(history)history.addEventListener('toggle',()=>{if(history.isConnected&&state.view.type==='watch'&&state.view.id===watchId)state.workshopExpanded=history.open;});
    if (!repair) {
      const photos=orderedWatchPhotos(w,folder);
      const hero=els.main.querySelector('#heroPhoto');
      const badge=els.main.querySelector('#heroPhotoKind');
      const thumbs=els.main.querySelectorAll('[data-photo-index]');
      thumbs.forEach(btn=>btn.addEventListener('click',()=>{
        const photo=photos[Number(btn.dataset.photoIndex)];
        if(!photo || !hero)return;
        hero.src=btn.querySelector('img').src;
        setFocusAttrs(hero,photo.focus);
        state.detailPhotoIndex=photo.index;
        if(badge)badge.textContent=photoKindLabel(photo.kind);
        thumbs.forEach(el=>{el.classList.toggle('active',el===btn);el.setAttribute('aria-pressed',String(el===btn));});
      }));
    }
    bindCommon();
  }

  async function setFolderIncludedInTotals(folderId, checked, { rerender=true } = {}) {
    const folder = state.folders.find(f => f.id === folderId);
    if (!folder) return;
    const next = {
      ...folder,
      includeInTotals: !!checked,
      updatedAt: Date.now(),
      pendingSync: true
    };
    await WatchDB.put('folders', next);
    await loadData();
    if (rerender) render();
    syncFolderRecord(next, { quiet:true });
  }

  function bindCommon() {
    bindFocusedImages(els.main);
    document.querySelectorAll('[data-action="focus-photo"]').forEach(el=>el.addEventListener('click',()=>showDetailPhotoFocus(state.view.id)));
    document.querySelectorAll('[data-folder-id]').forEach(el => el.addEventListener('click', () => {
      if(Date.now()<state.suppressFolderClickUntil || state.folderDragActive || state.folderOrderSaving)return;
      setView('folder', el.dataset.folderId);
    }));
    document.querySelectorAll('[data-folder-appearance]').forEach(el=>el.addEventListener('click',()=>showFolderAppearance(el.dataset.folderAppearance)));
    document.querySelectorAll('[data-folder-total-toggle]').forEach(el => el.addEventListener('change', async e => {
      e.stopPropagation();
      await setFolderIncludedInTotals(el.dataset.folderTotalToggle, el.checked);
      toast(el.checked ? 'Dossier inclus dans les totaux' : 'Dossier exclu des totaux');
    }));
    document.querySelectorAll('[data-watch-id]').forEach(el => {
      el.addEventListener('click', () => {
        if (Date.now() < state.suppressWatchClickUntil) return;
        setView('watch', el.dataset.watchId);
      });
      el.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setView('watch', el.dataset.watchId);
        }
      });
    });
    document.querySelectorAll('[data-action="new-folder"]').forEach(el => el.addEventListener('click', showNewFolder));
    document.querySelectorAll('[data-action="new-watch"]').forEach(el => el.addEventListener('click',()=>showWatchForm()));
    document.querySelectorAll('[data-action="open-messages"]').forEach(el => el.addEventListener('click', () => setView('messages')));
    document.querySelectorAll('[data-action="open-brands"]').forEach(el => el.addEventListener('click', () => setView('brands')));
    document.querySelectorAll('[data-brand-key]').forEach(el => el.addEventListener('click', () => setView('brand', el.dataset.brandKey)));
    document.querySelectorAll('[data-action="open-studies"]').forEach(el => el.addEventListener('click', () => setView('studies')));
    document.querySelectorAll('[data-study-filter]').forEach(el => el.addEventListener('change', () => { state.studyFilters[el.dataset.studyFilter] = el.checked; renderStudies(); }));
    document.querySelectorAll('[data-study-id]').forEach(el => el.addEventListener('click', () => setView('study', el.dataset.studyId)));
    document.querySelectorAll('[data-action="edit-study"]').forEach(el => el.addEventListener('click', () => showStudyForm(state.view.id)));
    document.querySelectorAll('[data-action="open-history"]').forEach(el => el.addEventListener('click', () => setView('history')));
    document.querySelectorAll('[data-action="folder-menu"]').forEach(el => el.addEventListener('click', showFolderMenu));
    document.querySelectorAll('[data-action="workshop-add"]').forEach(el => el.addEventListener('click', () => showWorkshopForm(state.view.id)));
    document.querySelectorAll('[data-action="workshop-summary"]').forEach(el=>el.addEventListener('click',()=>showWorkshopSummaryForm(state.view.id)));
    document.querySelectorAll('[data-action="mark-repaired"], [data-action="mark-listed"], [data-action="mark-sold"]').forEach(el => el.addEventListener('click', () => showCommercialMove(state.view.id,el.dataset.action)));
    document.querySelectorAll('[data-action="edit-watch"]').forEach(el => el.addEventListener('click', () => showWatchForm(state.view.id)));
    document.querySelectorAll('[data-action="delete-watch"]').forEach(el => el.addEventListener('click', deleteCurrentWatch));
    document.querySelectorAll('[data-action="open-expenses"]').forEach(el=>el.addEventListener('click',()=>setView('expenses')));
    document.querySelectorAll('[data-action="new-expense"]').forEach(el=>el.addEventListener('click',()=>showExpenseForm()));
    document.querySelectorAll('[data-expense-id]').forEach(el=>el.addEventListener('click',()=>showExpenseForm(el.dataset.expenseId)));
    document.getElementById('extraExpensesForm')?.addEventListener('submit',async e=>{
      e.preventDefault();
      const raw=document.getElementById('miscExpensesInput').value;
      const value=num(raw);
      if(value===null || !Number.isFinite(value) || value<0)return alert('Renseigne un montant positif ou nul.');
      if(state.expenseSaving || state.syncBusy || state.syncStatus==='syncing')return toast('Synchronisation en cours. Réessaie dans quelques instants.');
      if(cents(value)===cents(state.miscExpenses))return toast('Montant déjà enregistré');
      state.expenseSaving=true;
      try{
        await saveLocalSettings({miscExpenses:cents(value)/100,updatedAt:Date.now(),pendingSync:true});
        render();toast('Achat en plus enregistré');
      }catch(err){console.error(err);alert('Impossible d’enregistrer le montant. Réessaie.');return;}
      finally{state.expenseSaving=false;}
      if(FolioCloud.isSignedIn())syncNow({silent:true});
    });
  }

  function openSheet(html) {
    if(state.themePreviewActive){state.themePreviewActive=false;applyTheme(state.theme);}
    els.sheetContent.innerHTML = html;
    els.sheet.classList.remove('hidden');
    els.sheetBackdrop.classList.remove('hidden');
    els.sheet.setAttribute('aria-hidden', 'false');
  }

  function closeSheet() {
    if(state.expensePreviewUrl){URL.revokeObjectURL(state.expensePreviewUrl);state.expensePreviewUrl=null;}
    if(state.themePreviewActive){state.themePreviewActive=false;applyTheme(state.theme);}
    els.sheet.classList.add('hidden');
    els.sheetBackdrop.classList.add('hidden');
    els.sheet.setAttribute('aria-hidden', 'true');
    els.sheetContent.innerHTML = '';
    state.editingWatchId = null;
    state.draftPhotos = [];
  }

  async function makeFolderThumbnail(file) {
    if(!file || !/^image\/(jpeg|png|webp|gif|avif|bmp|heic|heif|x-ms-bmp)$/.test(file.type))throw new Error('Choisis une image JPG, PNG ou WebP.');
    if(file.size>35*1024*1024)throw new Error('Image trop volumineuse (35 Mo maximum).');
    const url=URL.createObjectURL(file);
    try {
      const img=new Image();
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Cette image ne peut pas être ouverte. Essaie un JPG ou un PNG.'));img.src=url;});
      const w=img.naturalWidth,h=img.naturalHeight;
      if(!w||!h)throw new Error('Image invalide.');
      const scale=Math.min(1,192/Math.max(w,h));
      const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
      const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      let result=canvas.toDataURL('image/jpeg',.84);
      if(result.length>65536)result=canvas.toDataURL('image/jpeg',.6);
      if(!normalizeFolderAppearance({image:result})?.image)throw new Error('Impossible de préparer cette vignette.');
      return result;
    }finally{URL.revokeObjectURL(url);}
  }
  async function persistFolderAppearance(id,draft,baseUpdatedAt=0) {
    if(state.syncBusy || state.folderOrderSaving || state.folderAppearanceSaving || state.syncStatus==='syncing'){
      toast('Synchronisation en cours. Réessaie dans quelques instants.');return false;
    }
    state.folderAppearanceSaving=true;
    try{
      const latest=await WatchDB.get('folders',id);
      if(!latest){toast('Ce dossier n’existe plus.');return false;}
      const before=normalizeFolderAppearance(latest.appearance);
      if((before?.updatedAt||0)!==baseUpdatedAt){toast('L’apparence a changé sur un autre appareil. Ferme et rouvre ce réglage.');return false;}
      const next=normalizeFolderAppearance(draft)||{color:null,image:null,updatedAt:0};
      if(next.color===(before?.color||null)&&next.image===(before?.image||null))return true;
      await WatchDB.put('folders',{...latest,appearance:{...next,updatedAt:Math.max(Date.now(),baseUpdatedAt+1)},folderAppearancePending:true});
      await loadData();
      return true;
    }catch(err){console.error(err);toast('Impossible d’enregistrer l’apparence.');return false;}
    finally{state.folderAppearanceSaving=false;}
  }
  function showFolderAppearance(folderId) {
    if(state.folderDragActive || state.folderOrderSaving)return;
    const folder=state.folders.find(f=>f.id===folderId);
    if(!folder)return;
    const initial=normalizeFolderAppearance(folder.appearance)||{image:null,color:null,updatedAt:0};
    let draft={...initial},reading=false,request=0;
    openSheet(`
      <h2 class="sheet-title">Personnaliser le dossier</h2>
      <form class="form" id="folderAppearanceForm">
        <div class="folder-appearance-preview" data-appearance-preview style="--preview-accent:${folderAccent(folder)}">
          <span class="folder-avatar" data-preview-avatar>${folderAvatarHtml(folder)}</span>
          <div><strong>${esc(folder.name)}</strong><small>Aperçu du dossier</small></div>
        </div>
        <div class="field"><label>Image du dossier</label>
          <input type="file" id="folderImageFile" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/bmp,image/heic,image/heif" hidden>
          <div class="appearance-actions"><button type="button" class="btn secondary" data-upload-image>Choisir une image</button><button type="button" class="btn secondary" data-remove-image>Retirer</button></div>
          <small class="appearance-hint">Ta photo sera réduite en vignette pour garder Folio léger.</small>
        </div>
        <div class="field"><label for="folderAccentPicker">Couleur du liseré</label>
          <div class="appearance-color-row"><input type="color" id="folderAccentPicker" value="${folderAccent(folder)}"><span data-color-value>${folderAccent(folder).toUpperCase()}</span><button type="button" class="text-btn" data-reset-color>Par défaut</button></div>
        </div>
        <p class="appearance-error" role="status" data-appearance-error hidden></p>
        <div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button type="submit" class="btn primary">Enregistrer</button></div>
      </form>`);
    const form=els.sheetContent.querySelector('#folderAppearanceForm');
    const fileInput=form.querySelector('#folderImageFile'),colorInput=form.querySelector('#folderAccentPicker');
    const submit=form.querySelector('[type=submit]'),error=form.querySelector('[data-appearance-error]');
    const remove=form.querySelector('[data-remove-image]');
    function renderPreview(){
      const decorated={...folder,appearance:draft};
      const color=folderAccent(decorated);
      form.querySelector('[data-preview-avatar]').innerHTML=folderAvatarHtml(decorated);
      form.querySelector('[data-appearance-preview]').style.setProperty('--preview-accent',color);
      form.querySelector('[data-color-value]').textContent=color.toUpperCase();
      colorInput.value=color;
      remove.disabled=!draft.image;
    }
    form.querySelector('[data-close]').addEventListener('click',closeSheet);
    form.querySelector('[data-upload-image]').addEventListener('click',()=>fileInput.click());
    remove.addEventListener('click',()=>{request++;reading=false;submit.disabled=false;draft.image=null;fileInput.value='';error.hidden=true;renderPreview();});
    form.querySelector('[data-reset-color]').addEventListener('click',()=>{draft.color=null;renderPreview();});
    colorInput.addEventListener('input',()=>{draft.color=colorInput.value;renderPreview();});
    fileInput.addEventListener('change',async()=>{
      const file=fileInput.files?.[0];if(!file)return;
      const ticket=++request;reading=true;submit.disabled=true;error.hidden=true;
      try{const image=await makeFolderThumbnail(file);if(ticket!==request||!form.isConnected)return;draft.image=image;renderPreview();}
      catch(err){if(ticket===request&&form.isConnected){error.textContent=err.message;error.hidden=false;}}
      finally{if(ticket===request){reading=false;submit.disabled=false;fileInput.value='';}}
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(reading)return;submit.disabled=true;
      if(!await persistFolderAppearance(folderId,draft,initial.updatedAt)){submit.disabled=false;return;}
      if(form.isConnected)closeSheet();render();toast('Apparence enregistrée');
      if(FolioCloud.isSignedIn())syncNow({silent:true});
    });
    renderPreview();
  }

  function showNewFolder() {
    openSheet(`
      <h2 class="sheet-title">Nouveau dossier</h2>
      <form id="folderForm" class="form">
        <div class="field"><label>Nom du dossier</label><input id="folderName" maxlength="50" placeholder="Ex. À réparer" autofocus required></div>
        <div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button class="btn primary">Créer</button></div>
      </form>`);
    els.sheetContent.querySelector('[data-close]').addEventListener('click', closeSheet);
    els.sheetContent.querySelector('#folderForm').addEventListener('submit', async e => {
      e.preventDefault();
      const name = els.sheetContent.querySelector('#folderName').value.trim();
      if (!name) return;
      if (isExpenseFolder({name})) return alert('Ce nom est réservé à l’historique des frais divers.');
      if (state.folders.some(f=>normalizeFolderName(f.name)===normalizeFolderName(name) || (folderStage(f) && folderStage(f)===folderStage({name})))) return alert('Ce dossier existe déjà.');
      const now = Date.now();
      const folder = { id: newUuid(), name, order: state.folders.length, includeInTotals: true, createdAt: now, updatedAt: now, pendingSync: true };
      await WatchDB.put('folders', folder);
      await loadData(); closeSheet(); render(); toast('Dossier créé');
      syncFolderRecord(folder, { quiet:true });
    });
  }

  function showFolderMenu() {
    const folder = state.folders.find(f => f.id === state.view.id);
    if (!folder) return;
    const repair = isRepairFolder(folder);
    const managed=!!folderStage(folder);
    openSheet(`
      <h2 class="sheet-title">${esc(folder.name)}</h2>
      <div class="sheet-list">
        <button type="button" class="sheet-action" data-act="appearance"><strong>Personnaliser l’apparence</strong><small>Image du dossier et couleur du liseré</small></button>
        <label class="sheet-toggle">
          <div><strong>Inclure dans les totaux généraux</strong><small>${repair ? 'Coûts, recettes de réparation, bénéfice et trésorerie de l’accueil.' : 'Achat, recette, bénéfice et trésorerie de l’accueil.'}</small></div>
          <input type="checkbox" data-act="include-totals" ${folder.includeInTotals === false ? '' : 'checked'}>
        </label>
        ${repair ? '<div class="system-folder-note">Dossier spécial Folio : affichage en liste, sans photos.</div>' : managed ? '<div class="system-folder-note">Dossier lié au cycle de vie des montres.</div>' : `
          <button class="sheet-action" data-act="rename">Renommer le dossier</button>
          <button class="sheet-action danger" data-act="delete">Supprimer le dossier</button>
        `}
      </div>`);
    els.sheetContent.querySelector('[data-act="appearance"]').addEventListener('click',()=>showFolderAppearance(folder.id));
    els.sheetContent.querySelector('[data-act="include-totals"]').addEventListener('change', async e => {
      await setFolderIncludedInTotals(folder.id, e.target.checked, { rerender:true });
      toast(e.target.checked ? 'Dossier inclus dans les totaux' : 'Dossier exclu des totaux');
    });
    if (!repair && !managed) {
      els.sheetContent.querySelector('[data-act="rename"]').addEventListener('click', () => showRenameFolder(folder));
      els.sheetContent.querySelector('[data-act="delete"]').addEventListener('click', () => deleteFolder(folder));
    }
  }

  function showRenameFolder(folder) {
    openSheet(`
      <h2 class="sheet-title">Renommer</h2>
      <form id="renameFolderForm" class="form">
        <div class="field"><label>Nom du dossier</label><input id="renameFolderName" maxlength="50" value="${esc(folder.name)}" required></div>
        <div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button class="btn primary">Enregistrer</button></div>
      </form>`);
    els.sheetContent.querySelector('[data-close]').addEventListener('click', closeSheet);
    els.sheetContent.querySelector('#renameFolderForm').addEventListener('submit', async e => {
      e.preventDefault();
      const name = els.sheetContent.querySelector('#renameFolderName').value.trim();
      if (!name) return;
      if (isExpenseFolder({name})) return alert('Ce nom est réservé à l’historique des frais divers.');
      if (state.folders.some(f=>f.id!==folder.id && (normalizeFolderName(f.name)===normalizeFolderName(name) || (folderStage(f) && folderStage(f)===folderStage({name}))))) return alert('Ce dossier existe déjà.');
      const next = { ...folder, name, updatedAt: Date.now(), pendingSync: true };
      await WatchDB.put('folders', next);
      await loadData(); closeSheet(); render(); toast('Dossier renommé');
      syncFolderRecord(next, { quiet:true });
    });
  }

  async function deleteFolder(folder) {
    const watches = state.watches.filter(w => w.folderId === folder.id);
    if (watches.length) {
      alert('Ce dossier contient des objets. Déplace-les ou supprime-les avant de supprimer le dossier.');
      return;
    }
    if (!confirm(`Supprimer le dossier « ${folder.name} » ?`)) return;
    await WatchDB.del('folders', folder.id);
    if (FolioCloud.isSignedIn()) {
      try { await FolioCloud.deleteFolder(folder.id); setSyncStatus('synced'); }
      catch (err) { console.error(err); await enqueueDelete('delete-folder', folder.id); setSyncStatus('error', err.message); }
    } else {
      await enqueueDelete('delete-folder', folder.id);
    }
    await loadData(); closeSheet(); setView('home'); toast('Dossier supprimé');
  }

  function renderMiscExpenses() {
    const entries=expenseItems().sort((a,b)=>(Number(b.createdAt)||0)-(Number(a.createdAt)||0));
    const detailed=entries.reduce((n,w)=>n+cents(w.buyPrice),0)/100;
    els.subtitle.textContent='Frais divers';
    els.fab.setAttribute('aria-label','Ajouter un achat');
    const cards=entries.map(w=>{
      const photo=w.photos?.[0] instanceof Blob?blobUrl(w.photos[0]):null;
      const date=Number(w.createdAt)?new Date(w.createdAt).toLocaleDateString('fr-FR'):'';
      return `<button type="button" class="expense-card" data-expense-id="${esc(w.id)}">
        ${photo?`<img class="expense-thumb" src="${photo}" alt="" loading="lazy">`:'<div class="expense-thumb expense-no-photo" aria-hidden="true">◇</div>'}
        <span class="expense-card-info"><strong>${esc(w.name||'Sans nom')}</strong>${date?`<small>Ajouté le ${esc(date)}</small>`:''}</span>
        <strong class="expense-card-price">${euro(w.buyPrice)}</strong><span class="expense-chevron" aria-hidden="true">›</span>
      </button>`;
    }).join('');
    els.main.innerHTML=`
      <section class="summary expense-summary">
        <div class="summary-title">Total des frais divers</div>
        <div class="expense-total metric-value">${euro(miscExpenseTotal())}</div>
        <div class="expense-summary-breakdown"><span>Achats détaillés <strong>${euro(detailed)}</strong></span><span>Achat en plus <strong>${euro(state.miscExpenses)}</strong></span></div>
      </section>
      <section class="expense-extra">
        <form id="extraExpensesForm">
          <label for="miscExpensesInput">Achat en plus</label>
          <p>Montant des anciens achats dont tu n’as plus le détail.</p>
          <div class="expense-extra-input"><input id="miscExpensesInput" type="number" min="0" step="0.01" inputmode="decimal" required value="${esc(String(Number(state.miscExpenses)||0))}" aria-label="Achat en plus, montant en euros"><span>€</span><button type="submit" class="btn primary">Enregistrer</button></div>
        </form>
      </section>
      <div class="section-head"><div class="section-title">Historique des achats <small class="expense-count">${entries.length}</small></div><button type="button" class="text-btn" data-action="new-expense">＋ Achat</button></div>
      ${cards?`<div class="expense-list">${cards}</div>`:'<div class="empty">Aucun achat détaillé pour le moment.</div>'}`;
    bindCommon();
  }

  async function ensureExpenseFolder() {
    const folders=await WatchDB.getAll('folders');
    const existing=folders.find(isExpenseFolder);
    if(existing)return existing;
    const now=Date.now();
    const folder={id:newUuid(),name:EXPENSE_FOLDER_NAME,order:folders.length,includeInTotals:false,createdAt:now,updatedAt:now,pendingSync:true};
    await WatchDB.put('folders',folder);
    return folder;
  }

  function buildExpenseRecord(old,folderId,name,price,photo,photoChanged,now=Date.now()) {
    const replace=!old||photoChanged;
    return {
      ...(old||{}),id:old?.id||newUuid(),folderId,name,description:'',listingTitle:'',buyPrice:cents(price)/100,fees:0,extraCosts:[],sellPrice:null,askingPrice:null,
      photos:replace?(photo?[photo]:[]):(old.photos||[]),
      photoKinds:replace?(photo?['purchase']:[]):(old.photoKinds||[]),
      photoFocuses:replace?(photo?[photoFocus()]:[]):(old.photoFocuses||[]),
      photoIds:replace?(photo?[null]:[]):(old.photoIds||[]),
      photoFocusEdits:replace?{}:(old.photoFocusEdits||{}),
      photoSyncIncomplete:replace?false:!!old?.photoSyncIncomplete,
      createdAt:old?.createdAt||now,updatedAt:Math.max(now,(Number(old?.updatedAt)||0)+1),order:old?.order??topOrderForFolder(folderId),
      pendingSync:replace||old?.pendingSync==='full'||old?.pendingSync===true?'full':'meta'
    };
  }

  function showExpenseForm(id=null) {
    const base=id?expenseItems().find(w=>w.id===id):null;
    if(id&&!base)return toast('Cet achat n’existe plus.');
    let photo=base?.photos?.[0]||null,photoChanged=false;
    openSheet(`
      <h2 class="sheet-title">${base?'Modifier l’achat':'Ajouter un achat'}</h2>
      <form class="form" id="expenseForm">
        <div class="field"><label for="expenseName">Nom du produit</label><input id="expenseName" required maxlength="200" value="${esc(base?.name||'')}" placeholder="Ex. Huile, brucelles, outils…"></div>
        <div class="field"><label for="expensePrice">Prix d’achat (€)</label><input id="expensePrice" type="number" inputmode="decimal" min="0" step="0.01" required value="${esc(base?.buyPrice??'')}" placeholder="0,00"></div>
        <div class="field"><label>Photo (facultative)</label>
          <div id="expensePhotoPreview" class="expense-photo-preview" aria-label="Glisse une photo ici"></div>
          <input type="file" id="expensePhotoInput" accept="image/*" hidden>
          <div class="expense-photo-actions"><button type="button" class="btn secondary" data-expense-photo>Choisir une photo</button><button type="button" class="text-btn" data-expense-remove-photo>Retirer</button></div>
        </div>
        <div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button class="btn primary" type="submit">${base?'Enregistrer':'Ajouter'}</button></div>
        ${base?'<button type="button" class="expense-delete" data-expense-delete>Supprimer cet achat</button>':''}
      </form>`);
    const q=s=>els.sheetContent.querySelector(s), form=q('#expenseForm');
    const dropZone=q('#expensePhotoPreview');
    const preview=()=>{
      if(state.expensePreviewUrl)URL.revokeObjectURL(state.expensePreviewUrl);
      state.expensePreviewUrl=photo instanceof Blob?URL.createObjectURL(photo):null;
      dropZone.innerHTML=state.expensePreviewUrl?`<img src="${state.expensePreviewUrl}" alt="Photo du produit" draggable="false"><span class="expense-drop-hint">Glisse une photo ici pour la remplacer</span>`:'<span class="expense-drop-hint">Glisse une photo ici</span>';
      q('[data-expense-remove-photo]').hidden=!photo;
      q('[data-expense-photo]').textContent=photo?'Changer la photo':'Choisir une photo';
    };
    q('[data-close]').addEventListener('click',closeSheet);
    q('[data-expense-photo]').addEventListener('click',()=>q('#expensePhotoInput').click());
    // Both the file picker and a dropped local file use identical validation.
    const addPhoto=files=>{
      if(!files?.length||state.expenseSaving)return;
      if(files.length>1)return alert('Ajoute une seule photo par achat.');
      const file=files[0];
      if(!file.type?.startsWith('image/')&&!/\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(file.name||''))return alert('Choisis un fichier image.');
      if(file.size>35*1024*1024)return alert('La photo est trop volumineuse (35 Mo maximum).');
      photo=file;photoChanged=true;preview();
    };
    q('#expensePhotoInput').addEventListener('change',e=>{
      const files=Array.from(e.target.files||[]);e.target.value='';
      addPhoto(files);
    });
    let dragDepth=0;
    const isFileDrag=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
    const clearDrag=()=>{dragDepth=0;dropZone.classList.remove('is-drag-over');};
    dropZone.addEventListener('dragenter',e=>{
      e.preventDefault();e.stopPropagation();
      if(isFileDrag(e)){dragDepth++;dropZone.classList.add('is-drag-over');}
    });
    dropZone.addEventListener('dragover',e=>{
      e.preventDefault();e.stopPropagation();
      if(!e.dataTransfer)return;
      e.dataTransfer.dropEffect=isFileDrag(e)&&!state.expenseSaving?'copy':'none';
    });
    dropZone.addEventListener('dragleave',e=>{
      e.preventDefault();e.stopPropagation();
      dragDepth=Math.max(0,dragDepth-1);
      if(!dragDepth)clearDrag();
    });
    dropZone.addEventListener('drop',e=>{
      e.preventDefault();e.stopPropagation();clearDrag();
      if(e.dataTransfer?.files?.length)addPhoto(e.dataTransfer.files);
      else if(e.dataTransfer&&!state.expenseSaving)toast('Glisse un fichier image depuis ton ordinateur.');
    });
    q('[data-expense-remove-photo]').addEventListener('click',()=>{photo=null;photoChanged=true;preview();});
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const name=q('#expenseName').value.trim(), price=num(q('#expensePrice').value);
      if(!name||price===null||!Number.isFinite(price)||price<0)return alert('Renseigne le nom et un prix positif ou nul.');
      if(state.expenseSaving||state.syncBusy||state.syncStatus==='syncing')return toast('Synchronisation en cours. Réessaie dans quelques instants.');
      state.expenseSaving=true;
      const submit=form.querySelector('button[type="submit"]');submit.disabled=true;
      try{
        const old=id?await WatchDB.get('watches',id):null;
        if(id&&(!old||old.updatedAt!==base.updatedAt||old.folderId!==base.folderId))return alert('Cet achat a changé. Ferme et rouvre la fiche avant de le modifier.');
        if(old?.photoSyncIncomplete&&photoChanged&&!confirm('La photo d’origine n’a pas été entièrement téléchargée. La remplacer quand même ?'))return;
        const folder=old?await WatchDB.get('folders',old.folderId):await ensureExpenseFolder();
        if(!isExpenseFolder(folder))return alert('Impossible de retrouver l’historique des achats.');
        const record=buildExpenseRecord(old,folder.id,name,price,photo,photoChanged);
        await WatchDB.put('watches',record);
        await loadData();
        closeSheet();render();toast(old?'Achat modifié':'Achat ajouté');
      }catch(err){console.error(err);alert('Impossible d’enregistrer cet achat. Réessaie.');return;}
      finally{state.expenseSaving=false;submit.disabled=false;}
      if(FolioCloud.isSignedIn())syncNow({silent:true});
    });
    q('[data-expense-delete]')?.addEventListener('click',async ()=>{
      if(state.expenseSaving||state.syncBusy||state.syncStatus==='syncing')return toast('Synchronisation en cours. Réessaie dans quelques instants.');
      if(!confirm(`Supprimer l’achat « ${base.name} » ? Son montant sera retiré des frais divers.`))return;
      state.expenseSaving=true;
      try{
        const current=await WatchDB.get('watches',id);
        if(!current||current.updatedAt!==base.updatedAt||current.folderId!==base.folderId)return alert('Cet achat a changé. Ferme et rouvre la fiche.');
        await enqueueDelete('delete-item',id);
        await WatchDB.del('watches',id);
        await loadData();
        closeSheet();render();toast('Achat supprimé');
      }catch(err){console.error(err);alert('Impossible de supprimer cet achat. Réessaie.');return;}
      finally{state.expenseSaving=false;}
      if(FolioCloud.isSignedIn())syncNow({silent:true});
    });
    preview();
  }

  function showWatchForm(watchId=null) {
    const existing = watchId ? state.watches.find(x => x.id === watchId) : null;
    const targetFolder = existing
      ? state.folders.find(f => f.id === existing.folderId)
      : (state.view.type === 'folder' ? state.folders.find(f => f.id === state.view.id) : null);

    if (state.view.type==='expenses' || isExpenseFolder(targetFolder)) return showExpenseForm(watchId);
    if (isRepairFolder(targetFolder)) return showRepairForm(watchId);
    return showStandardWatchForm(watchId);
  }

  function extraCostRowHtml(line={},i=0) {
    return `<div class="extra-cost-row" data-extra-cost>
      <input type="text" data-cost-label aria-label="Motif du frais" placeholder="Ex. Bracelet, pièce récupérée…" value="${esc(line.label||'')}">
      <input type="number" step="0.01" inputmode="decimal" data-cost-amount aria-label="Montant en euros, positif ou négatif" placeholder="0 €" value="${esc(line.amount??'')}">
      <button type="button" class="expense-sign" data-toggle-cost-sign aria-label="Inverser le signe du montant" title="Inverser le signe du montant">±</button>
      <button type="button" class="expense-remove" data-remove-cost aria-label="Supprimer ce frais">×</button>
    </div>`;
  }
  // An explicit sign button also works with mobile keyboards that omit the minus key.
  function toggleExtraCostSign(input) {
    const raw=String(input.value??'').trim();
    const value=num(raw);
    if(value===null||!Number.isFinite(value)){input.value='-0';input.focus();return;}
    input.value=value===0?(raw.startsWith('-')?'0':'-0'):String(-value);
  }
  function extraCostsFields(w) {
    return `<section class="extra-cost-fields" aria-label="Frais supplémentaires">
      <div class="extra-cost-head"><strong>Frais supplémentaires</strong><button type="button" class="text-btn" data-add-cost>＋ Ajouter un frais</button></div>
      <p class="extra-cost-hint">Montant négatif (±) : pièce récupérée, remboursement ou autre crédit.</p>
      <div class="extra-cost-list" data-extra-cost-list>${extraCostLines(w).map(extraCostRowHtml).join('')}</div>
      <div class="extra-cost-total"><span>Total des frais</span><strong data-extra-cost-total>0 €</strong></div>
      <div class="extra-cost-total total"><span>Coût total</span><strong data-full-cost>0 €</strong></div>
    </section>`;
  }
  function readExtraCosts(root,{validate=false}={}) {
    const lines=[];
    for(const row of root.querySelectorAll('[data-extra-cost]')){
      const label=row.querySelector('[data-cost-label]').value.trim();
      const input=row.querySelector('[data-cost-amount]');
      const value=num(input.value);
      if(!label && value===null)continue;
      if(value===null || !Number.isFinite(value) || (!label && validate)){
        if(validate){alert('Indique le motif et un montant valide pour chaque frais, ou supprime la ligne vide.');(label?input:row.querySelector('[data-cost-label]')).focus();return null;}
        continue;
      }
      lines.push({label:label||'Frais non détaillés',amount:cents(value)/100});
    }
    return lines;
  }
  function bindExtraCostEditor(root,update) {
    const list=root.querySelector('[data-extra-cost-list]');
    root.querySelector('[data-add-cost]').addEventListener('click',()=>{
      list.insertAdjacentHTML('beforeend',extraCostRowHtml());
      list.lastElementChild.querySelector('[data-cost-label]').focus();
      update();
    });
    list.addEventListener('input',update);
    list.addEventListener('click',e=>{
      const sign=e.target.closest('[data-toggle-cost-sign]');
      if(sign){toggleExtraCostSign(sign.closest('[data-extra-cost]').querySelector('[data-cost-amount]'));update();return;}
      const btn=e.target.closest('[data-remove-cost]');
      if(!btn)return;
      btn.closest('[data-extra-cost]').remove();update();
    });
  }
  function updateExtraCostTotals(root,base) {
    const fees=sumExtraCosts(readExtraCosts(root));
    root.querySelector('[data-extra-cost-total]').textContent=euro(fees);
    root.querySelector('[data-full-cost]').textContent=euro((cents(base)+cents(fees))/100);
    return fees;
  }

  function showRepairForm(watchId=null) {
    const repairFolder = state.folders.find(isRepairFolder);
    if (!repairFolder) {
      ensureRepairFolder().then(() => loadData()).then(() => showRepairForm(watchId));
      return;
    }

    const w = watchId ? state.watches.find(x => x.id === watchId) : null;
    state.editingWatchId = w?.id || null;
    state.draftPhotos = [];
    openSheet(`
      <h2 class="sheet-title">${w ? 'Modifier la réparation' : 'Ajouter une réparation'}</h2>
      <form id="repairForm" class="form">
        <div class="field"><label>Nom / modèle de la montre</label><input id="repairName" value="${esc(w?.name || '')}" placeholder="Ex. Seiko 5 7009" autofocus required></div>
        <div class="money-grid">
          <div class="field"><label>Coût éventuel (€)</label><input id="repairCost" inputmode="decimal" type="number" step="0.01" min="0" value="${w?.buyPrice ?? ''}" placeholder="0"></div>
          <div class="field"><label>Prix de la réparation (€)</label><input id="repairPrice" inputmode="decimal" type="number" step="0.01" min="0" value="${w?.sellPrice ?? ''}" placeholder="Laisser vide si pas encore facturée"></div>
        </div>
        ${extraCostsFields(w)}
        <div class="profit-preview"><span>Bénéfice calculé</span><strong id="repairProfitPreview">—</strong></div>
        <div class="repair-form-note">Sans prix de réparation, le coût éventuel est compté comme un bénéfice négatif.</div>
        <div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button class="btn primary">${w ? 'Enregistrer' : 'Ajouter'}</button></div>
      </form>`);

    const q = sel => els.sheetContent.querySelector(sel);
    q('[data-close]').addEventListener('click', closeSheet);

    const update = () => {
      const cost = num(q('#repairCost').value) || 0;
      const price = num(q('#repairPrice').value) || 0;
      const fees=updateExtraCostTotals(els.sheetContent,cost);
      const profit=(cents(price)-cents(cost)-cents(fees))/100;
      const out = q('#repairProfitPreview');
      out.textContent = euro(profit);
      out.className = profitClass(profit);
    };
    bindExtraCostEditor(els.sheetContent,update);
    q('#repairCost').addEventListener('input', update);
    q('#repairPrice').addEventListener('input', update);
    update();

    q('#repairForm').addEventListener('submit', async e => {
      e.preventDefault();
      const editingId = state.editingWatchId;
      const isEditing = !!editingId;
      const old = isEditing ? await WatchDB.get('watches', editingId) : null;
      if (isEditing && !old) {
        alert('Cette réparation a été actualisée pendant la modification. Resynchronise Folio puis réessaie.');
        return;
      }

      if(state.syncBusy)return alert('Une synchronisation est en cours. Réessaie dans quelques instants.');
      if(old && old.updatedAt!==w?.updatedAt)return alert('La réparation a changé. Ferme et rouvre la fiche.');
      const extraCosts=readExtraCosts(els.sheetContent,{validate:true});
      if(extraCosts===null)return;
      const data = {
        ...(old || {}),
        id: old ? old.id : newUuid(),
        name: q('#repairName').value.trim(),
        listingTitle: old?.listingTitle || '',
        askingPrice: old?.askingPrice ?? null,
        folderId: repairFolder.id,
        description: old?.description || '',
        buyPrice: num(q('#repairCost').value),
        fees: sumExtraCosts(extraCosts),
        extraCosts,
        sellPrice: num(q('#repairPrice').value),
        photos: old?.photos || [],
        order: old?.order ?? topOrderForFolder(repairFolder.id, old?.id || null),
        createdAt: old?.createdAt || Date.now(),
        updatedAt: Date.now(),
        pendingSync: !old || old.pendingSync==='full' || old.pendingSync===true ? 'full' : 'meta'
      };
      await WatchDB.put('watches', data);
      await loadData();
      closeSheet();
      setView('watch', data.id);
      toast(old ? 'Réparation modifiée' : 'Réparation ajoutée');
      if (FolioCloud.isSignedIn()) syncNow({silent:true});
    });
  }

  function showStandardWatchForm(watchId=null) {
    if (!watchFolders().length) { showNewFolder(); return; }
    const w = watchId ? state.watches.find(x => x.id === watchId) : null;
    state.editingWatchId = w?.id || null;
    state.draftPhotos = w?.photos ? [...w.photos] : [];
    state.draftPhotoKinds = state.draftPhotos.map((_,i)=>photoKind(w?.photoKinds?.[i]));
    state.draftPhotoFocuses=state.draftPhotos.map((_,i)=>photoFocus(w?.photoFocuses?.[i]));
    state.draftPhotoIds=state.draftPhotos.map((_,i)=>w?.photoIds?.[i] || null);
    state.draftFocusDirty=false;
    state.draftFocusTouched=new Set();
    state.draftPhotosDirty = false;
    state.draftBaseUpdatedAt = w?.updatedAt ?? null;
    state.draftBaseCosts=JSON.stringify(extraCostLines(w));
    const folderId = w?.folderId || (state.view.type === 'folder' ? state.view.id : (stageFolder('repair') || watchFolders()[0]).id);
    state.draftBaseFolderId = w?.folderId || null;
    openSheet(`
      <h2 class="sheet-title">${w ? 'Modifier l’objet' : 'Ajouter un objet'}</h2>
      <form id="watchForm" class="form">
        <div class="field"><label>Nom / modèle</label><input id="watchName" value="${esc(w?.name || '')}" placeholder="Ex. Seiko Lord Matic" required></div>
        <div class="field"><label>Titre de l’annonce</label><input id="listingTitle" value="${esc(w?.listingTitle ?? w?.name ?? '')}" placeholder="Ex. Seiko automatique vintage – cadran bleu"></div>
        <div class="field"><label>Prix demandé (€)</label><input id="askingPrice" inputmode="decimal" type="number" step="0.01" min="0" value="${w?.askingPrice ?? ''}" placeholder="Ex. 120"></div>
        <div class="field"><label>Dossier</label><select id="watchFolder">${watchFolders().filter(f => !isRepairFolder(f)).map(f=>`<option value="${f.id}" ${f.id===folderId?'selected':''}>${esc(f.name)}</option>`).join('')}</select></div>
        ${draftPhotoGalleryFields()}
        <div class="field"><label>Description</label><textarea id="watchDescription" placeholder="État, référence, calibre, mesures, notes…">${esc(w?.description || '')}</textarea></div>
        <div class="field"><label>Prix d'achat (€)</label><input id="buyPrice" inputmode="decimal" type="number" step="0.01" min="0" value="${w?.buyPrice ?? ''}"></div>
        ${extraCostsFields(w)}
        <div class="field"><label>Prix de vente (€)</label><input id="sellPrice" inputmode="decimal" type="number" step="0.01" min="0" value="${w?.sellPrice ?? ''}" placeholder="Laisser vide si non vendue"></div>
        <div class="profit-preview"><span>Bénéfice calculé</span><strong id="profitPreview">—</strong></div>
        <div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button class="btn primary">${w ? 'Enregistrer' : 'Ajouter'}</button></div>
      </form>`);

    const q = s => els.sheetContent.querySelector(s);
    q('[data-close]').addEventListener('click', closeSheet);
    q('#watchFolder').addEventListener('change',renderPhotoPreview);
    const addImageFiles = (files,kind) => {
      const images = [...files].filter(f => {
        if (!f) return false;
        if (f.type?.startsWith('image/')) return true;
        return /\.(jpe?g|png|webp|gif|heic|heif|avif)$/i.test(f.name || '');
      });
      if (!images.length) return;
      state.draftPhotos.push(...images);
      state.draftPhotoKinds.push(...images.map(()=>photoKind(kind)));
      state.draftPhotoFocuses.push(...images.map(()=>photoFocus()));
      state.draftPhotoIds.push(...images.map(()=>null));
      state.draftPhotosDirty = true;
      renderPhotoPreview();
    };

    for (const kind of ['purchase','sale']) {
      const input=q('#'+kind+'Photos');
      q(`[data-add-photos="${kind}"]`).addEventListener('click',()=>input.click());
      input.addEventListener('change',e=>{addImageFiles(e.target.files || [],kind);e.target.value='';});
    }

    const isFileDrag = e => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
    for (const kind of ['purchase','sale']) {
      const dropZone=q(`[data-photo-gallery="${kind}"]`);
      ['dragenter','dragover'].forEach(type=>dropZone.addEventListener(type,e=>{
        if(!isFileDrag(e))return;
        e.preventDefault();
        e.dataTransfer.dropEffect='copy';
        dropZone.classList.add('drag-over');
      }));
      dropZone.addEventListener('dragleave',e=>{
        if(isFileDrag(e) && !dropZone.contains(e.relatedTarget))dropZone.classList.remove('drag-over');
      });
      dropZone.addEventListener('drop',e=>{
        if(!e.dataTransfer?.files?.length)return;
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        addImageFiles(e.dataTransfer.files,kind);
      });
    }

    bindExtraCostEditor(els.sheetContent,updateProfitPreview);
    ['#buyPrice','#sellPrice'].forEach(s => q(s).addEventListener('input', updateProfitPreview));
    q('#watchForm').addEventListener('submit', saveWatchForm);
    renderPhotoPreview();
    updateProfitPreview();
  }

  function photoIndexAfterMove(index,from,to) {
    if(index===from)return to;
    if(from<to && index>from && index<=to)return index-1;
    if(from>to && index>=to && index<from)return index+1;
    return index;
  }

  function moveDraftPhoto(from, to) {
    from = Number(from); to = Number(to);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from === to) return;
    if (from < 0 || to < 0 || from >= state.draftPhotos.length || to >= state.draftPhotos.length) return;
    const [photo] = state.draftPhotos.splice(from, 1);
    const [kind] = state.draftPhotoKinds.splice(from,1);
    const [focus]=state.draftPhotoFocuses.splice(from,1);
    const [photoId]=state.draftPhotoIds.splice(from,1);
    state.draftPhotos.splice(to, 0, photo);
    state.draftPhotoKinds.splice(to,0,photoKind(kind));
    state.draftPhotoFocuses.splice(to,0,photoFocus(focus));
    state.draftPhotoIds.splice(to,0,photoId || null);
    state.draftPhotosDirty = true;
  }

  function renderPhotoPreview() {
    const root = els.sheetContent.querySelector('#photoPreview');
    if (!root) return;
    const old = root.querySelectorAll('img[data-preview-url]');
    old.forEach(img => URL.revokeObjectURL(img.dataset.previewUrl));
    const folder = state.folders.find(f => f.id === els.sheetContent.querySelector('#watchFolder')?.value);
    const lead = orderedWatchPhotos({photos:state.draftPhotos,photoKinds:state.draftPhotoKinds},folder)[0]?.index;
    const previewCard = ({blob,index:i}) => {
      const url = URL.createObjectURL(blob);
      return `<div class="preview-item" draggable="true" data-photo-item="${i}" aria-label="Photo ${i+1}${i===lead?', principale':''}">
        <div class="preview-photo-frame"><img src="${url}" data-preview-url="${url}" alt="Photo ${i+1}" draggable="false"${focusAttrs(state.draftPhotoFocuses[i])}>
        <button type="button" class="remove-photo" data-remove-photo="${i}" aria-label="Supprimer la photo ${i+1}">×</button>
        <div class="photo-drag-handle" aria-hidden="true">≡</div>
        ${i===lead?'<div class="primary-photo-label">Principale</div>':''}</div>
        <button type="button" class="focus-preview-btn" data-focus-draft="${i}" draggable="false" aria-label="Recentrer la photo ${i+1}">⌖ Recentrer</button>
        <select class="atelier-photo-kind" aria-label="Catégorie photo ${i+1}" data-kind-photo="${i}">${['purchase','sale'].map(k=>`<option value="${k}" ${photoKind(state.draftPhotoKinds[i])===k?'selected':''}>${photoKindLabel(k)}</option>`).join('')}</select>
      </div>`;
    };
    const groups=photoGalleryGroups(state.draftPhotos.map((blob,index)=>({blob,index,kind:state.draftPhotoKinds[index]})));
    for (const section of root.querySelectorAll('[data-photo-gallery]')) {
      const group=groups.find(g=>g.kind===section.dataset.photoGallery);
      const photos=group?.photos || [];
      section.querySelector('[data-photo-count]').textContent=String(photos.length);
      section.querySelector('[data-photo-empty]').hidden=!!photos.length;
      section.querySelector('[data-photo-grid]').innerHTML=photos.map(previewCard).join('');
    }

    bindFocusedImages(root);
    root.querySelectorAll('[data-focus-draft]').forEach(btn=>btn.addEventListener('click',e=>{e.stopPropagation();const i=Number(btn.dataset.focusDraft);openPhotoFocusEditor(state.draftPhotos[i],state.draftPhotoFocuses[i],p=>{state.draftPhotoFocuses[i]=p;state.draftFocusTouched.add(i);state.draftFocusDirty=true;renderPhotoPreview();});}));
    root.querySelectorAll('[data-remove-photo]').forEach(btn => btn.addEventListener('click', e => {
      e.stopPropagation();
      const index = Number(btn.dataset.removePhoto);
      if (state.draftPhotoKinds[index]==='purchase' && !confirm('Retirer cette photo d’achat ? Elle sera supprimée de la fiche à l’enregistrement.')) return;
      state.draftPhotos.splice(index, 1);
      state.draftPhotoKinds.splice(index,1);
      state.draftPhotoFocuses.splice(index,1);
      state.draftPhotoIds.splice(index,1);
      state.draftPhotosDirty = true;
      renderPhotoPreview();
    }));

    root.querySelectorAll('[data-kind-photo]').forEach(select => select.addEventListener('change',()=>{ state.draftPhotoKinds[Number(select.dataset.kindPhoto)]=photoKind(select.value); state.draftPhotosDirty=true; renderPhotoPreview(); }));

    // Ordinateur : la vignette entière reste déplaçable avec le glisser-déposer natif.
    let draggedIndex = null;
    root.querySelectorAll('.preview-item').forEach(item => {
      item.addEventListener('dragstart', e => {
        draggedIndex = Number(item.dataset.photoItem);
        item.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', String(draggedIndex)); } catch (_) {}
        }
      });
      item.addEventListener('dragover', e => {
        // L'import de fichiers reste géré par sa galerie; le tri reste dans sa catégorie.
        if (Array.from(e.dataTransfer?.types || []).includes('Files') || draggedIndex===null ||
            photoKind(state.draftPhotoKinds[draggedIndex])!==photoKind(state.draftPhotoKinds[Number(item.dataset.photoItem)])) return;
        e.preventDefault();
        e.stopPropagation();
        item.classList.add('drag-target');
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      });
      item.addEventListener('dragleave', () => item.classList.remove('drag-target'));
      item.addEventListener('drop', e => {
        // Un fichier venant du Finder doit être traité par la zone d’ajout parente.
        if (e.dataTransfer?.files?.length) return;
        e.preventDefault();
        e.stopPropagation();
        const to = Number(item.dataset.photoItem);
        const fromText = e.dataTransfer?.getData('text/plain');
        const from = draggedIndex ?? (fromText === '' ? NaN : Number(fromText));
        if (!Number.isInteger(from) || photoKind(state.draftPhotoKinds[from])!==photoKind(state.draftPhotoKinds[to])) return;
        moveDraftPhoto(from, to);
        renderPhotoPreview();
      });
      item.addEventListener('dragend', () => {
        draggedIndex = null;
        root.querySelectorAll('.preview-item').forEach(el => el.classList.remove('is-dragging','drag-target'));
      });
    });

    // Téléphone + ordinateur : la poignée ≡ utilise Pointer Events.
    // Elle démarre immédiatement le déplacement, sans appui prolongé : cela évite
    // que le navigateur interprète le geste comme un scroll avant que Folio ne
    // puisse prendre la main.
    let pointerDrag = null;

    const reindexPreviewItems = (from,to) => {
      root.querySelectorAll('.preview-item').forEach(el=>{
        const index=photoIndexAfterMove(Number(el.dataset.photoItem),from,to);
        el.dataset.photoItem=String(index);
        const remove=el.querySelector('[data-remove-photo]');if(remove)remove.dataset.removePhoto=String(index);
        const kind=el.querySelector('[data-kind-photo]');if(kind)kind.dataset.kindPhoto=String(index);
        const focus=el.querySelector('[data-focus-draft]');if(focus)focus.dataset.focusDraft=String(index);
      });
    };

    const finishPointerDrag = (e, handle) => {
      if (!pointerDrag || (e && e.pointerId !== pointerDrag.pointerId)) return;
      const current = pointerDrag;
      pointerDrag = null;
      try { handle.releasePointerCapture(current.pointerId); } catch (_) {}
      current.item.classList.remove('is-touch-sorting');
      root.classList.remove('is-sorting');
      if (current.changed) renderPhotoPreview();
    };

    root.querySelectorAll('.preview-item').forEach(item => {
      const handle = item.querySelector('.photo-drag-handle');
      if (!handle) return;

      handle.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();

        pointerDrag = {
          pointerId: e.pointerId,
          item,
          index: Number(item.dataset.photoItem),
          changed: false
        };
        item.classList.add('is-touch-sorting');
        root.classList.add('is-sorting');
        try { handle.setPointerCapture(e.pointerId); } catch (_) {}
        if (e.pointerType !== 'mouse' && navigator.vibrate) navigator.vibrate(15);
      });

      handle.addEventListener('pointermove', e => {
        if (!pointerDrag || e.pointerId !== pointerDrag.pointerId) return;
        e.preventDefault();

        const underPointer = document.elementFromPoint(e.clientX, e.clientY);
        const target = underPointer?.closest?.('.preview-item');
        if (!target || !root.contains(target) || target === pointerDrag.item || target.parentElement!==pointerDrag.item.parentElement) return;

        const targetIndex = Number(target.dataset.photoItem);
        if (!Number.isInteger(targetIndex) || targetIndex === pointerDrag.index) return;

        moveDraftPhoto(pointerDrag.index, targetIndex);
        if (pointerDrag.index < targetIndex) target.after(pointerDrag.item);
        else target.before(pointerDrag.item);
        reindexPreviewItems(pointerDrag.index,targetIndex);
        pointerDrag.index = targetIndex;
        pointerDrag.changed = true;
      });

      handle.addEventListener('pointerup', e => finishPointerDrag(e, handle));
      handle.addEventListener('pointercancel', e => finishPointerDrag(e, handle));
      handle.addEventListener('lostpointercapture', e => {
        if (pointerDrag && e.pointerId === pointerDrag.pointerId) finishPointerDrag(null, handle);
      });
    });
  }

  function updateProfitPreview() {
    const q = s => els.sheetContent.querySelector(s);
    const buy = num(q('#buyPrice')?.value) || 0;
    const fees = updateExtraCostTotals(els.sheetContent,buy);
    const sell = num(q('#sellPrice')?.value);
    const out = q('#profitPreview');
    if (!out) return;
    if (sell === null) { out.textContent = '—'; out.className=''; return; }
    const p = (cents(sell)-cents(buy)-cents(fees))/100;
    out.textContent = euro(p);
    out.className = profitClass(p);
  }

  async function saveWatchForm(e) {
    e.preventDefault();
    const q = s => els.sheetContent.querySelector(s);

    // En mode modification, une fiche existante doit TOUJOURS conserver son identifiant.
    // On relit directement IndexedDB plutôt que de dépendre uniquement de state.watches,
    // qui peut être rafraîchi en arrière-plan par une synchronisation pendant que le
    // formulaire est ouvert. Si la fiche n'est plus trouvée, on bloque l'enregistrement
    // au lieu de créer silencieusement un nouvel objet (ce qui provoquait un doublon).
    const editingId = state.editingWatchId;
    const isEditing = !!editingId;
    const old = isEditing ? await WatchDB.get('watches', editingId) : null;
    if (isEditing && !old) {
      alert('Cette fiche a été actualisée pendant la modification. Ferme cette fenêtre, resynchronise Folio puis réessaie. Aucune copie n’a été créée.');
      return;
    }

    if (state.syncBusy) return alert('Une synchronisation est en cours. Réessaie dans quelques instants.');
    if (old && old.folderId !== state.draftBaseFolderId) return alert('Le dossier de cette montre a changé depuis l’ouverture. Ferme et rouvre la fiche.');
    if (old && (state.draftPhotosDirty || state.draftFocusDirty) && (old.updatedAt !== state.draftBaseUpdatedAt || (state.draftFocusDirty && !state.draftPhotosDirty && old.photoIds?.some((id,i)=>id!==state.draftPhotoIds[i])))) {
      alert('Cette fiche a été synchronisée depuis l’ouverture. Ferme et rouvre la fiche avant de modifier ses photos, afin de ne pas perdre de nouvelles données.');
      return;
    }
    const extraCosts=readExtraCosts(els.sheetContent,{validate:true});
    if(extraCosts===null)return;
    if(old && JSON.stringify(extraCostLines(old))!==state.draftBaseCosts) return alert('Les frais de cette fiche ont changé depuis l’ouverture. Ferme et rouvre la fiche.');
    const destinationFolderId = q('#watchFolder').value;
    const movedToAnotherFolder = !!old && old.folderId !== destinationFolderId;
    const destination=state.folders.find(f=>f.id===destinationFolderId);
    if(!destination || isExpenseFolder(destination))return alert('Choisis un dossier de montres valide.');
    const stage=folderStage(destination);
    const sellPrice=num(q('#sellPrice').value);
    if (stage==='sold' && sellPrice===null) return alert('Renseigne le prix de vente réel pour classer cette montre dans Vendus.');
    if (['repair','ready','listed'].includes(stage) && sellPrice!==null) return alert('Le prix de vente réel doit rester vide tant que la montre n’est pas vendue. Pour le prix de l’annonce, utilise Prix demandé.');
    const previousStatus=old ? workshopStatus(old) : 'unrecorded';
    const targetStatus=stage==='repair' ? 'to_repair' : ['ready','listed'].includes(stage) ? 'ready' : null;
    const changeStatus=(movedToAnotherFolder || !old) && targetStatus && previousStatus!==targetStatus;
    if (changeStatus && old && targetStatus==='ready' && !confirm('Classer cette montre comme prête à vendre ? Cela ne renseigne aucune mesure technique.')) return;
    const stageEvent=changeStatus ? {id:newUuid(),phase:'status',status:targetStatus,notes:'Classement manuel dans « '+destination.name+' ».',measurements:{},occurredAt:new Date().toISOString(),createdAt:new Date().toISOString(),source:'manual',pending:true} : null;
    let photosChanged = !old || state.draftPhotosDirty || old.pendingSync === 'full' || old.pendingSync === true;
    const edits={...(old?.photoFocusEdits || {})};
    if(old && state.draftFocusDirty && !photosChanged){
      for(let i=0;i<state.draftPhotoFocuses.length;i++){
        if(!state.draftFocusTouched.has(i) || sameFocus(state.draftPhotoFocuses[i],old.photoFocuses?.[i]))continue;
        const id=state.draftPhotoIds[i];
        if(id && id===old.photoIds?.[i])edits[id]=photoFocus(state.draftPhotoFocuses[i]);
        else if(FolioCloud.isSignedIn())return alert('Synchronise la fiche et rouvre-la avant de recentrer cette photo.');
        else photosChanged=true;
      }
    }
    const data = {
      ...(old || {}),
      id: old ? old.id : newUuid(),
      name: q('#watchName').value.trim(),
      listingTitle: q('#listingTitle').value.trim(),
      askingPrice: num(q('#askingPrice').value),
      folderId: destinationFolderId,
      description: q('#watchDescription').value.trim(),
      buyPrice: num(q('#buyPrice').value),
      fees: sumExtraCosts(extraCosts),
      extraCosts,
      sellPrice,
      photos: !old || state.draftPhotosDirty ? [...state.draftPhotos] : old.photos || [],
      photoKinds: !old || state.draftPhotosDirty ? [...state.draftPhotoKinds] : old.photoKinds || [],
      photoFocuses: !old || state.draftPhotosDirty ? state.draftPhotoFocuses.map(photoFocus) : state.draftFocusDirty ? state.draftPhotoFocuses.map((p,i)=>state.draftFocusTouched.has(i)?photoFocus(p):photoFocus(old.photoFocuses?.[i])) : old.photoFocuses || [],
      photoIds: !old || state.draftPhotosDirty ? [...state.draftPhotoIds] : old.photoIds || [],
      photoFocusEdits:edits,
      photoSyncIncomplete:state.draftPhotosDirty?false:!!old?.photoSyncIncomplete,
      workshopEvents: [...workshopEvents(old), ...(stageEvent ? [stageEvent] : [])],
      order: old && old.folderId === destinationFolderId ? old.order : topOrderForFolder(destinationFolderId, old?.id || null),
      createdAt: old?.createdAt || Date.now(),
      updatedAt: Date.now(),
      pendingSync: photosChanged ? 'full' : 'meta'
    };
    await WatchDB.put('watches', data);
    await loadData();
    const id = data.id;
    closeSheet();
    if (movedToAnotherFolder || state.draftPhotosDirty) state.detailPhotoIndex=null;
    setView('watch', id);
    toast(old ? (movedToAnotherFolder ? 'Objet déplacé' : 'Objet modifié') : 'Objet ajouté');
    if (FolioCloud.isSignedIn()) syncNow({silent:true});
  }

  async function deleteCurrentWatch() {
    const w = state.watches.find(x => x.id === state.view.id);
    if (!w) return;
    if (!confirm(`Supprimer « ${w.name || 'cet objet'} » ?`)) return;
    const folderId = w.folderId;
    await WatchDB.del('watches', w.id);
    if (FolioCloud.isSignedIn()) {
      try { await FolioCloud.deleteItem(w.id); setSyncStatus('synced'); }
      catch (err) { console.error(err); await enqueueDelete('delete-item', w.id); setSyncStatus('error', err.message); }
    } else {
      await enqueueDelete('delete-item', w.id);
    }
    await loadData();
    setView('folder', folderId);
    toast('Objet supprimé');
  }

  function showThemeEditor(){
    const initial=normalizeTheme(state.theme)||{...DEFAULT_THEME,updatedAt:0};
    let draft={...initial};
    openSheet(`
      <h2 class="sheet-title">Couleurs de Folio</h2>
      <form class="form" id="themeForm">
        <div class="theme-preview" aria-label="Aperçu de la palette">
          <small class="theme-preview-caption">Aperçu</small>
          <div class="theme-preview-summary"><div>Bénéfice réalisé<br><strong>120 €</strong></div><div>Trésorerie<br><strong>−40 €</strong></div></div>
          <div class="theme-preview-folder"><span></span><strong>Dossier</strong><small>5 objets</small></div>
        </div>
        <div class="theme-fields">${Object.entries(THEME_LABELS).map(([k,label])=>`
          <label class="theme-field" for="theme-${k}"><span>${label}</span><input id="theme-${k}" type="color" data-theme-key="${k}" value="${draft[k]}"><code data-theme-hex="${k}">${draft[k].toUpperCase()}</code></label>`).join('')}</div>
        <button type="button" class="text-btn theme-reset" data-theme-reset>Rétablir les couleurs d’origine</button>
        <div class="form-actions"><button type="button" class="btn secondary" data-close>Annuler</button><button type="submit" class="btn primary">Enregistrer</button></div>
      </form>`);
    state.themePreviewActive=true;
    const form=els.sheetContent.querySelector('#themeForm');
    const syncPreview=()=>{
      applyTheme(draft);
      form.querySelectorAll('[data-theme-key]').forEach(input=>{const key=input.dataset.themeKey;input.value=draft[key];form.querySelector('[data-theme-hex="'+key+'"]').textContent=draft[key].toUpperCase();});
    };
    form.querySelectorAll('[data-theme-key]').forEach(input=>input.addEventListener('input',()=>{draft[input.dataset.themeKey]=input.value;syncPreview();}));
    form.querySelector('[data-theme-reset]').addEventListener('click',()=>{draft={...DEFAULT_THEME,updatedAt:initial.updatedAt};syncPreview();});
    form.querySelector('[data-close]').addEventListener('click',closeSheet);
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      if(state.syncBusy||state.themeSaving||state.syncStatus==='syncing'){toast('Synchronisation en cours. Réessaie dans quelques instants.');return;}
      const submit=form.querySelector('[type=submit]');submit.disabled=true;state.themeSaving=true;
      try{
        const latest=await WatchDB.get('settings','theme');
        if((latest?.palette?.updatedAt||0)!==initial.updatedAt){toast('La palette a changé. Ferme et rouvre les réglages.');return;}
        await saveThemeLocal({...draft,updatedAt:Math.max(Date.now(),initial.updatedAt+1)});
        closeSheet();render();toast('Couleurs enregistrées');
      }catch(err){console.error(err);toast('Impossible d’enregistrer les couleurs.');return;}
      finally{state.themeSaving=false;submit.disabled=false;}
      if(FolioCloud.isSignedIn())syncNow({silent:true});
    });
    syncPreview();
  }

  function showMainMenu() {
    const connected = FolioCloud.isSignedIn();
    openSheet(`
      <h2 class="sheet-title">Menu</h2>
      <div class="sheet-list">
        <button class="sheet-action" data-menu="sync"><strong>${connected ? 'Synchroniser Folio' : 'Activer la synchronisation'}</strong><small>${connected ? 'Récupère les changements faits sur le Mac ou le téléphone.' : 'Connecte cette installation à ta bibliothèque privée.'}</small></button>
        <button class="sheet-action" data-menu="theme"><strong>Couleurs de Folio</strong><small>Fond, couleur principale, secondaire et déficits</small></button>
        <button class="sheet-action" data-menu="folder-images"><strong>${state.folderImagesVisible?'Masquer':'Afficher'} les images des dossiers</strong><small>Présentation de l’accueil sur cet appareil</small></button>
        <button class="sheet-action" data-menu="export"><strong>Sauvegarde et exports</strong><small>Copie complète, archive consultable hors ligne, tableau CSV.</small></button>
        <button class="sheet-action" data-menu="import">Importer sur cet appareil</button>
        <button class="sheet-action" data-menu="new-folder">Créer un dossier</button>
      </div>
      <div style="font-size:12px;color:var(--muted);line-height:1.5;margin-top:14px;">
        Les données restent sur ton appareil et sont synchronisées avec ton espace privé lorsque tu es connecté. Les exports sont des copies indépendantes à conserver sur ton ordinateur.
      </div>`);
    els.sheetContent.querySelector('[data-menu="sync"]').addEventListener('click', showSyncMenu);
    els.sheetContent.querySelector('[data-menu="theme"]').addEventListener('click',showThemeEditor);
    els.sheetContent.querySelector('[data-menu="folder-images"]').addEventListener('click',()=>{
      setFolderImagesVisible(!state.folderImagesVisible);
      closeSheet();
    });
    els.sheetContent.querySelector('[data-menu="export"]').addEventListener('click', showExportMenu);
    els.sheetContent.querySelector('[data-menu="import"]').addEventListener('click', () => { closeSheet(); els.backupFile.click(); });
    els.sheetContent.querySelector('[data-menu="new-folder"]').addEventListener('click', showNewFolder);
  }

  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = reject;
      r.readAsDataURL(blob);
    });
  }

  function dataURLToBlob(dataURL) {
    if (dataURL instanceof Blob) return dataURL;
    if (typeof dataURL !== 'string' || !dataURL.startsWith('data:')) return null;
    const [meta, data] = dataURL.split(',');
    const mime = /data:(.*?);base64/.exec(meta)?.[1] || 'application/octet-stream';
    const bin = atob(data); const arr = new Uint8Array(bin.length);
    for (let i=0;i<bin.length;i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], {type:mime});
  }

  function safeStamp() {
    return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  }

  function archiveRows(items,folders) {
    const byId=new Map(folders.map(f=>[f.id,f]));
    return items.map(w=>{
      const f=byId.get(w.folderId);
      const createdAt=Number(w.createdAt)||0;
      const date=createdAt?new Date(createdAt).toLocaleDateString('fr-FR'):'—';
      return {id:w.id,folderId:w.folderId,folder:isExpenseFolder(f)?'Frais divers':f?.name||'Sans dossier',name:w.name||'Sans nom',createdAt,date,
        miscExpense:isExpenseFolder(f),
        included:folderIncludedInTotals(f),buy:num(w.buyPrice),fees:feeTotal(w),lines:extraCostLines(w),cost:totalCost(w),asking:num(w.askingPrice),sell:num(w.sellPrice),
        profit:watchProfit(w,f),status:watchFolderState(w,f).label,
        description:w.description||'',listingTitle:w.listingTitle||''};
    });
  }

  function archiveSummary(rows,misc) {
    const included=rows.filter(r=>r.included);
    const sum=key=>included.reduce((n,r)=>n+cents(r[key]),0)/100;
    const cost=sum('cost'),sell=sum('sell');
    misc=(cents(misc)+rows.filter(r=>r.miscExpense).reduce((n,r)=>n+cents(r.buy),0))/100;
    return {cost,sell,fees:sum('fees'),buy:sum('buy'),profit:sum('profit'),misc,treasury:(cents(sell)-cents(cost)-cents(misc))/100};
  }

  function exportWarnings(watches=state.watches) {
    const count=watches.filter(w=>w.photoSyncIncomplete).length;
    return [
      ...(count?[count+' fiche'+(count>1?'s':'')+' avec des photos dont le téléchargement est incomplet.']:[]),
      ...(state.syncStatus==='error'?['La dernière synchronisation a échoué. Cette copie contient les données présentes sur cet appareil.']:[])
    ];
  }

  async function buildBackupPayload() {
    // Snapshot the data and settings before starting asynchronous photo encoding.
    const watches=[...state.watches], folders=state.folders.map(f=>({...f}));
    const settings={miscExpenses:Number(state.miscExpenses)||0,updatedAt:Number(state.miscExpensesUpdatedAt)||Date.now(),
      folderSortPreferences:folders.map(f=>[f.id,getFolderSort(f.id)]),theme:normalizeTheme(state.theme)};
    const exportedAt=new Date().toISOString(),warnings=exportWarnings(watches);
    const items = [];
    for (const w of watches) {
      const photos = [];
      for (const p of (w.photos || [])) photos.push(await blobToDataURL(p));
      items.push({ ...w, fees:feeTotal(w),extraCosts:extraCostLines(w),photos });
    }
    return { format:'folio-backup',version:7,app:'Folio',exportedAt,settings,folders,items,warnings };
  }

  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type:mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function downloadPayload(payload, filename) {
    downloadFile(JSON.stringify(payload),filename,'application/json');
  }

  function showExportMenu() {
    const connected=FolioCloud.isSignedIn();
    const warning=exportWarnings().join(' ');
    const count=state.watches.length;
    openSheet(`
      <h2 class="sheet-title">Sauvegarde et exports</h2>
      <p class="login-note">${count} fiche${count>1?'s':''} sur cet appareil. Conserve les fichiers dans un dossier privé de ton ordinateur.</p>
      ${warning?`<p class="export-warning">${esc(warning)}</p>`:''}
      <div class="sheet-list export-options">
        ${connected?`<button class="sheet-action" data-export="sync"><strong>Synchroniser avant la sauvegarde</strong><small>Récupérer les derniers changements de tes autres appareils.</small></button>`:''}
        <button class="sheet-action import-primary" data-export="archive"><strong>Archive complète · HTML</strong><small>Catalogue filtrable et fiches avec photos, historique et frais. S’ouvre sans internet dans un navigateur. Contient aussi la sauvegarde réimportable.</small></button>
        <button class="sheet-action" data-export="backup"><strong>Sauvegarde · .folio</strong><small>Toutes les données et photos locales, à réimporter dans Folio en cas de besoin.</small></button>
        <button class="sheet-action" data-export="csv"><strong>Tableau comptable · CSV</strong><small>Total général et une ligne compacte par montre : achat, frais, coût total, vente et bénéfice. Excel et Numbers.</small></button>
        <button class="sheet-action" data-export="csv-detailed"><strong>Tableau détaillé · CSV</strong><small>Ajoute les motifs des frais, les descriptions et les titres d’annonces. Les textes longs peuvent agrandir les lignes.</small></button>
        <button class="sheet-action" data-export="back">Retour au menu</button>
      </div>
      <p class="login-note">Les exports sont des instantanés, pas une synchronisation permanente. Aucun fichier n’est envoyé sur un service externe.</p>`);
    const root=els.sheetContent;
    root.querySelector('[data-export="back"]').addEventListener('click',showMainMenu);
    root.querySelector('[data-export="sync"]')?.addEventListener('click',async()=>{
      if(state.syncBusy)return toast('Synchronisation déjà en cours.');
      root.querySelectorAll('[data-export]').forEach(b=>b.disabled=true);
      const ok=await syncNow({silent:true});
      if(ok)toast('Folio synchronisé');
      showExportMenu();
    });
    for(const kind of ['archive','backup','csv','csv-detailed'])root.querySelector('[data-export="'+kind+'"]').addEventListener('click',async()=>{
      if(state.syncBusy||state.workshopSaving||state.folderOrderSaving)return alert('Attends la fin de la synchronisation ou de la modification.');
      const warnings=exportWarnings();
      if(warnings.length&&!confirm(warnings.join(' ')+' Exporter quand même les données locales ?'))return;
      root.querySelectorAll('[data-export]').forEach(b=>b.disabled=true);
      try {
        if(kind==='backup')await exportBackup();
        else if(kind==='archive')await exportOfflineArchive();
        else exportCsv(kind==='csv-detailed');
      } catch(err){console.error(err);alert('Impossible de créer cet export Folio.');}
      finally{root.querySelectorAll('[data-export]').forEach(b=>b.disabled=false);}
    });
  }

  async function exportBackup({ close = true, prefix = 'Folio' } = {}) {
    try {
      const payload = await buildBackupPayload();
      downloadPayload(payload, `${prefix}-${safeStamp()}.folio`);
      if (close) closeSheet();
      toast('Sauvegarde Folio exportée');
      return true;
    } catch (err) {
      console.error(err);
      alert('Impossible de créer la sauvegarde Folio.');
      return false;
    }
  }

  async function exportOfflineArchive() {
    const payload=await buildBackupPayload();
    const rows=archiveRows(payload.items,payload.folders);
    const filename='Folio-'+safeStamp();
    const summary=archiveSummary(rows,payload.settings.miscExpenses);
    const report={filename,payload,rows,summary,
      photoCount:payload.items.reduce((n,w)=>n+(w.photos?.length||0),0),csv:FolioExport.csv(rows,{summary}),csvDetailed:FolioExport.csv(rows,{detailed:true,summary})};
    downloadFile(FolioExport.offlineHtml(report),filename+'.html','text/html;charset=utf-8');
    closeSheet();toast('Archive Folio hors ligne exportée');
  }

  function exportCsv(detailed=false) {
    const rows=archiveRows(state.watches,state.folders);
    const summary=archiveSummary(rows,state.miscExpenses);
    downloadFile(FolioExport.csv(rows,{detailed,summary}),'Folio-'+(detailed?'detail-':'tableau-')+safeStamp()+'.csv','text/csv;charset=utf-8');
    closeSheet();toast('Tableau Folio exporté');
  }

  function normalizeImportedBackup(data) {
    const items = Array.isArray(data?.items) ? data.items : data?.watches;
    if (!data || !Array.isArray(data.folders) || !Array.isArray(items)) throw new Error('Format incorrect');
    return {
      version: Number(data.version) || 1,
      exportedAt: data.exportedAt || null,
      warnings:Array.isArray(data.warnings)?data.warnings.filter(w=>typeof w==='string'):[],
      settings: data.settings && typeof data.settings === 'object' ? {
        miscExpenses: Math.max(0, Number(data.settings.miscExpenses) || 0),
        updatedAt: Number(data.settings.updatedAt) || 0,
        theme:normalizeTheme(data.settings.theme),
        folderSortPreferences:Array.isArray(data.settings.folderSortPreferences)?data.settings.folderSortPreferences.filter(pair=>Array.isArray(pair)&&typeof pair[0]==='string').map(([id,pref])=>[id,normalizeFolderSort(pref)]):[]
      } : null,
      folders: data.folders
        .filter(f => f && f.id && typeof f.name === 'string')
        .map(f => ({ ...f, includeInTotals: f.includeInTotals !== false, ...(Object.hasOwn(f,'appearance') ? {appearance:normalizeFolderAppearance(f.appearance),folderAppearancePending:!!normalizeFolderAppearance(f.appearance)} : {folderAppearancePending:false}) })),
      items: items.filter(w => w && w.id)
    };
  }

  async function hydrateImportedItem(w, folderIdMap = new Map()) {
    const typed = (w.photos || []).map((p,i)=>({blob:dataURLToBlob(p),kind:photoKind(w.photoKinds?.[i]),focus:photoFocus(w.photoFocuses?.[i])})).filter(p=>p.blob);
    const photos = typed.map(p=>p.blob);
    return {
      ...w,
      fees:feeTotal(w),
      extraCosts:extraCostLines(w),
      photoKinds:typed.map(p=>p.kind),
      photoFocuses:typed.map(p=>p.focus),
      photoIds:[],photoFocusEdits:{},
      workshopEvents: workshopEvents(w).map(e => ({...e, pending:true})),
      folderId: folderIdMap.get(w.folderId) || w.folderId,
      photos,
      createdAt: Number(w.createdAt) || Date.now(),
      updatedAt: Number(w.updatedAt) || Number(w.createdAt) || Date.now()
    };
  }

  function showImportChoice(data, filename) {
    const dateText = data.exportedAt ? new Date(data.exportedAt).toLocaleString('fr-FR') : 'date inconnue';
    const localIds = new Set(state.watches.map(w => w.id));
    const newCount = data.items.filter(w => !localIds.has(w.id)).length;
    openSheet(`
      <h2 class="sheet-title">Importer Folio</h2>
      <div class="import-summary">
        <strong>${esc(filename || 'Sauvegarde Folio')}</strong>
        <span>${data.folders.length} dossier${data.folders.length > 1 ? 's' : ''} · ${data.items.length} objet${data.items.length > 1 ? 's' : ''}</span>
        <span>${newCount} nouvel${newCount > 1 ? 's' : ''} objet${newCount > 1 ? 's' : ''} absent${newCount > 1 ? 's' : ''} de cet appareil</span>
        <span>Sauvegarde : ${esc(dateText)}</span>
      </div>
      ${data.warnings?.length?`<p class="export-warning">${esc(data.warnings.join(' '))}</p>`:''}
      <div class="sheet-list">
        <button class="sheet-action import-primary" data-import="new-only"><strong>Nouveaux uniquement</strong><small>Ajoute seulement les objets absents. Aucun objet déjà présent n’est modifié.</small></button>
        <button class="sheet-action" data-import="merge"><strong>Fusionner</strong><small>Ajoute les nouveaux objets et met à jour les objets existants si la sauvegarde est plus récente.</small></button>
        <button class="sheet-action danger" data-import="replace"><strong>Remplacer la collection</strong><small>Une sauvegarde de sécurité de cet appareil sera exportée avant le remplacement.</small></button>
        <button class="sheet-action" data-import="cancel">Annuler</button>
      </div>`);
    els.sheetContent.querySelector('[data-import="new-only"]').addEventListener('click', () => importNewOnly(data));
    els.sheetContent.querySelector('[data-import="merge"]').addEventListener('click', () => mergeBackup(data));
    els.sheetContent.querySelector('[data-import="replace"]').addEventListener('click', () => replaceBackup(data));
    els.sheetContent.querySelector('[data-import="cancel"]').addEventListener('click', closeSheet);
  }

  async function importNewOnly(data) {
    try {
      const localFolders = await WatchDB.getAll('folders');
      const localItems = await WatchDB.getAll('watches');
      const localIds = new Set(localItems.map(w => w.id));
      const newItems = data.items.filter(w => !localIds.has(w.id));

      if (!newItems.length) {
        closeSheet();
        toast('Aucun nouvel objet à importer');
        return;
      }

      const neededFolderIds = new Set(newItems.map(w => w.folderId).filter(Boolean));
      const foldersById = new Map(localFolders.map(f => [f.id, f]));
      const foldersByName = new Map(localFolders.map(f => [String(f.name).trim().toLocaleLowerCase('fr'), f]));
      const incomingFoldersById = new Map(data.folders.map(f => [f.id, f]));
      const folderIdMap = new Map();
      let addedFolders = 0;

      for (const incomingId of neededFolderIds) {
        const incoming = incomingFoldersById.get(incomingId);
        if (!incoming) continue;
        const sameId = foldersById.get(incoming.id);
        const sameName = foldersByName.get(String(incoming.name).trim().toLocaleLowerCase('fr'));
        if (sameId) {
          folderIdMap.set(incoming.id, sameId.id);
        } else if (sameName) {
          folderIdMap.set(incoming.id, sameName.id);
        } else {
          const next = {
            ...incoming,
            createdAt: Number(incoming.createdAt) || Date.now(),
            updatedAt: Number(incoming.updatedAt) || Number(incoming.createdAt) || Date.now()
          };
          await WatchDB.put('folders', next);
          folderIdMap.set(incoming.id, next.id);
          foldersById.set(next.id, next);
          foldersByName.set(String(next.name).trim().toLocaleLowerCase('fr'), next);
          addedFolders++;
        }
      }

      // Dans un dossier déjà présent, les nouveaux objets sont ajoutés à la fin
      // afin de ne pas modifier l’ordre des fiches existantes.
      const nextOrderByFolder = new Map();
      for (const f of localFolders) {
        const existing = localItems.filter(w => w.folderId === f.id);
        const maxOrder = existing.map(w => Number(w.order)).filter(Number.isFinite);
        nextOrderByFolder.set(f.id, maxOrder.length ? Math.max(...maxOrder) + 1 : existing.length);
      }

      let addedItems = 0;
      for (const incoming of newItems) {
        const next = await hydrateImportedItem(incoming, folderIdMap);
        if (!next.folderId || !foldersById.has(next.folderId)) continue;
        const existingFolderWasLocal = localFolders.some(f => f.id === next.folderId);
        if (existingFolderWasLocal) {
          const order = nextOrderByFolder.get(next.folderId) ?? 0;
          next.order = order;
          nextOrderByFolder.set(next.folderId, order + 1);
        }
        await WatchDB.put('watches', next);
        addedItems++;
      }

      await loadData();
      closeSheet();
      setView('home');
      toast(`${addedItems} nouvel${addedItems > 1 ? 's' : ''} objet${addedItems > 1 ? 's' : ''} importé${addedItems > 1 ? 's' : ''}`);
      syncImportedLibrary();
    } catch (err) {
      console.error(err);
      alert('Impossible d’importer uniquement les nouveaux objets.');
    }
  }

  async function mergeBackup(data) {
    try {
      const localFolders = await WatchDB.getAll('folders');
      const localItems = await WatchDB.getAll('watches');
      const foldersById = new Map(localFolders.map(f => [f.id, f]));
      const foldersByName = new Map(localFolders.map(f => [String(f.name).trim().toLocaleLowerCase('fr'), f]));
      const folderIdMap = new Map();
      let addedFolders = 0, updatedFolders = 0, addedItems = 0, updatedItems = 0;

      for (const incoming of data.folders) {
        const sameId = foldersById.get(incoming.id);
        const key = String(incoming.name).trim().toLocaleLowerCase('fr');
        const sameName = foldersByName.get(key);
        if (sameId) {
          folderIdMap.set(incoming.id, sameId.id);
          const localTime = Number(sameId.updatedAt) || Number(sameId.createdAt) || 0;
          const incomingTime = Number(incoming.updatedAt) || Number(incoming.createdAt) || 0;
          const savedAppearance=normalizeFolderAppearance(sameId.appearance);
          const incomingAppearance=normalizeFolderAppearance(incoming.appearance);
          const takeAppearance=!!incomingAppearance && incomingAppearance.updatedAt>(savedAppearance?.updatedAt||0);
          if (incomingTime > localTime || takeAppearance) {
            const next = { ...(incomingTime>localTime ? {...sameId,...incoming,updatedAt:incomingTime||Date.now()} : sameId),appearance:takeAppearance?incomingAppearance:savedAppearance,folderAppearancePending:takeAppearance||!!sameId.folderAppearancePending };
            await WatchDB.put('folders', next);
            foldersById.set(next.id, next);
            foldersByName.set(String(next.name).trim().toLocaleLowerCase('fr'), next);
            updatedFolders++;
          }
        } else if (sameName) {
          folderIdMap.set(incoming.id, sameName.id);
        } else {
          const next = { ...incoming, createdAt: Number(incoming.createdAt) || Date.now(), updatedAt: Number(incoming.updatedAt) || Number(incoming.createdAt) || Date.now() };
          await WatchDB.put('folders', next);
          folderIdMap.set(incoming.id, next.id);
          foldersById.set(next.id, next);
          foldersByName.set(key, next);
          addedFolders++;
        }
      }

      const itemsById = new Map(localItems.map(w => [w.id, w]));
      for (const incoming of data.items) {
        const next = await hydrateImportedItem(incoming, folderIdMap);
        const local = itemsById.get(next.id);
        if (!local) {
          await WatchDB.put('watches', next);
          itemsById.set(next.id, next);
          addedItems++;
          continue;
        }
        const localTime = Number(local.updatedAt) || Number(local.createdAt) || 0;
        const incomingTime = Number(next.updatedAt) || Number(next.createdAt) || 0;
        if (incomingTime > localTime) {
          await WatchDB.put('watches', next);
          itemsById.set(next.id, next);
          updatedItems++;
        }
      }

      if (data.settings) {
        const localSettings = await WatchDB.get('settings', 'main');
        const localTime = Number(localSettings?.updatedAt) || 0;
        const incomingTime = Number(data.settings.updatedAt) || 0;
        if (!localSettings || incomingTime > localTime) {
          await saveLocalSettings({ miscExpenses: data.settings.miscExpenses, updatedAt: incomingTime || Date.now(), pendingSync: true });
        }
        const importedTheme=normalizeTheme(data.settings.theme);
        const currentTheme=await WatchDB.get('settings','theme');
        if(importedTheme && importedTheme.updatedAt>(currentTheme?.palette?.updatedAt||0))await saveThemeLocal(importedTheme);
      }
      await loadData();
      closeSheet();
      setView('home');
      toast(`Fusion terminée · ${addedItems} ajouté${addedItems > 1 ? 's' : ''}, ${updatedItems} mis à jour`);
      syncImportedLibrary();
    } catch (err) {
      console.error(err);
      alert('Impossible de fusionner cette sauvegarde.');
    }
  }

  async function replaceBackup(data) {
    try {
      const hasLocalData = state.folders.length || state.watches.length;
      if (hasLocalData) {
        const ok = await exportBackup({ close: false, prefix: 'Folio-securite-avant-import' });
        if (!ok) return;
      }

      await WatchDB.clear('watches');
      await WatchDB.clear('folders');
      const oldTheme=await WatchDB.get('settings','theme');
      await WatchDB.clear('settings');
      if(data.settings?.theme)await saveThemeLocal(data.settings.theme);
      else if(oldTheme)await WatchDB.put('settings',oldTheme);
      const folderIds = new Set();
      for (const f of data.folders) {
        const next = { ...f, createdAt: Number(f.createdAt) || Date.now(), updatedAt: Number(f.updatedAt) || Number(f.createdAt) || Date.now() };
        await WatchDB.put('folders', next);
        folderIds.add(next.id);
      }
      for(const [id,pref] of data.settings?.folderSortPreferences||[])if(folderIds.has(id))setFolderSort(id,pref);
      for (const w of data.items) {
        const next = await hydrateImportedItem(w);
        if (folderIds.has(next.folderId)) await WatchDB.put('watches', next);
      }
      await saveLocalSettings({
        miscExpenses: data.settings?.miscExpenses || 0,
        updatedAt: data.settings?.updatedAt || Date.now(),
        pendingSync: true
      });

      await loadData();
      closeSheet();
      setView('home');
      toast('Collection remplacée');
      syncImportedLibrary();
    } catch (err) {
      console.error(err);
      alert('Impossible de remplacer la collection. Les données locales n’ont pas été modifiées volontairement après l’erreur.');
    }
  }

  async function importBackup(file) {
    try {
      const data = normalizeImportedBackup(JSON.parse(await file.text()));
      showImportChoice(data, file.name);
    } catch (err) {
      console.error(err);
      alert('Ce fichier n’est pas une sauvegarde Folio valide.');
    }
  }

  function toast(message) {
    document.querySelector('.toast')?.remove();
    const el = document.createElement('div'); el.className='toast'; el.textContent=message; document.body.appendChild(el);
    setTimeout(()=>el.remove(), 2200);
  }

  function navigateBack() {
    if (state.view.type === 'watch') {
      returnFromWatch();
    } else if (state.view.type === 'brand') {
      setView('brands');
    } else if (state.view.type === 'brands') {
      setView('home');
    } else if (state.view.type === 'study') {
      setView('studies');
    } else if (state.view.type === 'studies') {
      setView('home');
    } else if (state.view.type === 'message-thread') {
      setView('messages');
    } else if (state.view.type === 'history-era') {
      setView('history');
    } else if (state.view.type!=='home') setView('home');
  }

  els.backBtn.addEventListener('click', navigateBack);
  initBrowserNavigation();
  els.menuBtn.addEventListener('click', showMainMenu);
  els.syncBadge?.addEventListener('click', refreshFromBadge);
  els.fab.addEventListener('click', () => showWatchForm());
  els.sheetBackdrop.addEventListener('click', closeSheet);
  els.backupFile.addEventListener('change', e => {
    const f = e.target.files?.[0];
    if (f) importBackup(f);
    e.target.value='';
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(console.error));
  }

  setFolderImagesVisible(readFolderImagesVisible(),false);

  (async () => {
    await WatchDB.open();
    await normalizeLocalIds();
    await loadData();

    const restored = await FolioCloud.restoreSession();
    if (restored) {
      setSyncStatus('syncing');
      if (!state.folders.length) await initDefaults();
      await loadData();
      render();
      await syncNow({ silent:true });
    } else {
      if (!state.folders.length) await initDefaults();
      await ensureRepairFolder({ sync:false });
      await ensureWorkshopFolder({ sync:false });
      await ensureReadyFolder({ sync:false });
      await loadData();
      setSyncStatus('local');
      render();
      setTimeout(() => showLoginSheet(), 350);
    }
  })();

  window.addEventListener('resize',()=>{bindFocusedImages(els.main);bindFocusedImages(els.sheetContent);});
  // Refresh only on opening/resuming, on user request, or after a local save.
  // Never poll, and do not refresh in the middle of an editor or a drag.
  function canRefreshLibrary() {
    return els.sheet.classList.contains('hidden') &&
      !document.activeElement?.matches?.('input, textarea, select, [contenteditable="true"]') &&
      !state.syncBusy && state.syncStatus !== 'syncing' && !state.workshopSaving &&
      !state.folderDragActive && !state.folderOrderSaving &&
      !state.folderAppearanceSaving && !state.themeSaving && !state.expenseSaving;
  }

  async function refreshFromBadge() {
    if (!FolioCloud.isSignedIn()) return showLoginSheet();
    if (state.syncBusy || state.syncStatus === 'syncing') return;
    if (!navigator.onLine) return toast('Hors connexion · actualisation indisponible');
    if (!canRefreshLibrary()) return toast('Termine tes modifications avant d’actualiser');
    await syncNow({ silent:false });
  }

  function refreshOnForeground() {
    if (document.visibilityState !== 'visible' || !navigator.onLine ||
        !FolioCloud.isSignedIn() || !canRefreshLibrary()) return;
    return syncNow({ silent:true });
  }

  // A return of the network may be the first chance to send an offline edit.
  window.addEventListener('online', () => {
    if (state.syncStatus === 'error') refreshOnForeground();
  });
  document.addEventListener('visibilitychange', refreshOnForeground);
})();

