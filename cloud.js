const FolioCloud = (() => {
  'use strict';

  const SUPABASE_URL = 'https://busesheskvlgpuewlskj.supabase.co';
  const PUBLISHABLE_KEY = 'sb_publishable_H1S2zvSN61JJ1nzl8-jOww_8JuynSJP';
  const BUCKET = 'folio-photos';
  const SESSION_KEY = 'folio-supabase-session-v1';

  let session = null;
  let refreshPromise = null;

  const encodePath = path => String(path).split('/').map(encodeURIComponent).join('/');

  function saveSession(next) {
    session = next || null;
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  }

  function loadStoredSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.access_token || !parsed?.refresh_token) return null;
      return parsed;
    } catch (_) {
      return null;
    }
  }

  function sessionFromAuthPayload(data, fallbackRefreshToken = null) {
    const expiresIn = Number(data?.expires_in) || 3600;
    return {
      access_token: data.access_token,
      refresh_token: data.refresh_token || fallbackRefreshToken,
      expires_at: Date.now() + Math.max(30, expiresIn - 30) * 1000,
      user: data.user || session?.user || null
    };
  }

  async function authFetch(path, options = {}) {
    const headers = new Headers(options.headers || {});
    headers.set('apikey', PUBLISHABLE_KEY);
    if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData) && !(options.body instanceof Blob)) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(`${SUPABASE_URL}${path}`, { ...options, headers });
  }

  async function signIn(email, password) {
    const response = await authFetch('/auth/v1/token?grant_type=password', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.msg || data?.error_description || data?.message || 'Connexion impossible');
    saveSession(sessionFromAuthPayload(data));
    return session;
  }

  async function refreshSession() {
    if (refreshPromise) return refreshPromise;
    if (!session?.refresh_token) throw new Error('Session expirée');
    refreshPromise = (async () => {
      const response = await authFetch('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST',
        body: JSON.stringify({ refresh_token: session.refresh_token })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        saveSession(null);
        throw new Error(data?.msg || data?.error_description || data?.message || 'Session expirée');
      }
      saveSession(sessionFromAuthPayload(data, session?.refresh_token));
      return session;
    })();
    try { return await refreshPromise; }
    finally { refreshPromise = null; }
  }

  async function getUser() {
    if (!session?.access_token) return null;
    const response = await authFetch('/auth/v1/user', {
      headers: { Authorization: `Bearer ${session.access_token}` }
    });
    if (response.status === 401) {
      await refreshSession();
      return getUser();
    }
    if (!response.ok) return null;
    const user = await response.json();
    session.user = user;
    saveSession(session);
    return user;
  }

  async function restoreSession() {
    session = loadStoredSession();
    if (!session) return null;
    try {
      if (!session.expires_at || Date.now() >= session.expires_at) await refreshSession();
      const user = await getUser();
      if (!user) {
        saveSession(null);
        return null;
      }
      return session;
    } catch (_) {
      saveSession(null);
      return null;
    }
  }

  async function signOut() {
    if (session?.access_token) {
      try {
        await authFetch('/auth/v1/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}` }
        });
      } catch (_) {}
    }
    saveSession(null);
  }

  async function apiFetch(path, options = {}, retry = true) {
    if (!session?.access_token) throw new Error('Non connecté');
    if (session.expires_at && Date.now() >= session.expires_at) await refreshSession();

    const headers = new Headers(options.headers || {});
    headers.set('apikey', PUBLISHABLE_KEY);
    headers.set('Authorization', `Bearer ${session.access_token}`);
    if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData) && !(options.body instanceof Blob)) {
      headers.set('Content-Type', 'application/json');
    }

    let response;
    try {
      response = await fetch(`${SUPABASE_URL}${path}`, { ...options, headers });
    } catch (err) {
      throw new Error('Connexion réseau indisponible');
    }

    if (response.status === 401 && retry) {
      await refreshSession();
      return apiFetch(path, options, false);
    }
    return response;
  }

  async function jsonRequest(path, options = {}) {
    const response = await apiFetch(path, options);
    const text = await response.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); }
      catch (_) { data = text; }
    }
    if (!response.ok) {
      const message = data?.message || data?.msg || data?.error || data?.hint || `Erreur ${response.status}`;
      throw new Error(message);
    }
    return data;
  }

  function requireUserId() {
    const id = session?.user?.id;
    if (!id) throw new Error('Utilisateur introuvable');
    return id;
  }

  function toIso(value, fallback = Date.now()) {
    const n = Number(value);
    return new Date(Number.isFinite(n) ? n : fallback).toISOString();
  }

  function folderPayload(folder) {
    return {
      id: folder.id,
      user_id: requireUserId(),
      name: folder.name || '',
      sort_order: Number.isFinite(Number(folder.order)) ? Number(folder.order) : 0,
      include_in_totals: folder.includeInTotals !== false,
      created_at: toIso(folder.createdAt),
      updated_at: toIso(folder.updatedAt || folder.createdAt)
    };
  }

  function itemPayload(item) {
    return {
      id: item.id,
      user_id: requireUserId(),
      folder_id: item.folderId || null,
      name: item.name || '',
      listing_title: item.listingTitle || '',
      asking_price: item.askingPrice === '' || item.askingPrice === null || item.askingPrice === undefined ? null : Number(item.askingPrice),
      description: item.description || '',
      study_json: item.study && typeof item.study === 'object' ? item.study : null,
      purchase_price: item.buyPrice === '' || item.buyPrice === null || item.buyPrice === undefined ? null : Number(item.buyPrice),
      sale_price: item.sellPrice === '' || item.sellPrice === null || item.sellPrice === undefined ? null : Number(item.sellPrice),
      fees: item.fees === '' || item.fees === null || item.fees === undefined ? 0 : Number(item.fees),
      ...(Array.isArray(item.extraCosts) ? {extra_costs:item.extraCosts} : {}),
      sort_order: Number.isFinite(Number(item.order)) ? Number(item.order) : 0,
      created_at: toIso(item.createdAt),
      updated_at: toIso(item.updatedAt || item.createdAt)
    };
  }

  function settingsPayload(settings) {
    return {
      user_id: requireUserId(),
      misc_expenses: settings?.miscExpenses === '' || settings?.miscExpenses === null || settings?.miscExpenses === undefined ? 0 : Number(settings.miscExpenses),
      updated_at: toIso(settings?.updatedAt || Date.now())
    };
  }

  async function upsertFolder(folder) {
    await jsonRequest('/rest/v1/folio_folders?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([folderPayload(folder)])
    });
  }

  async function updateFolderOrder(folderId,order) {
    if(!Number.isInteger(order))throw new Error('Ordre invalide.');
    const rows=await jsonRequest('/rest/v1/folio_folders?select=id&id=eq.'+encodeURIComponent(folderId)+'&user_id=eq.'+encodeURIComponent(requireUserId()),{
      method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({sort_order:order})
    });
    return Array.isArray(rows)&&rows.length===1;
  }

  async function updateFolderAppearance(folderId,appearance) {
    const rows=await jsonRequest('/rest/v1/folio_folders?select=id&id=eq.'+encodeURIComponent(folderId)+'&user_id=eq.'+encodeURIComponent(requireUserId()),{
      method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({appearance})
    });
    return Array.isArray(rows)&&rows.length===1;
  }

  async function upsertItem(item) {
    await jsonRequest('/rest/v1/folio_items?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([itemPayload(item)])
    });
  }

  async function upsertSettings(settings) {
    await jsonRequest('/rest/v1/folio_settings?on_conflict=user_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify([settingsPayload(settings)])
    });
  }

  async function updateTheme(theme) {
    const userId=requireUserId();
    const path='/rest/v1/folio_settings?select=user_id&user_id=eq.'+encodeURIComponent(userId);
    const patch=()=>jsonRequest(path,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({theme})});
    let rows=await patch();
    if(Array.isArray(rows)&&rows.length===1)return true;
    // A brand-new account may not have a settings row yet. Insert defaults only
    // if absent, never merge/overwrite accounting values on a concurrent insert.
    await jsonRequest('/rest/v1/folio_settings?on_conflict=user_id',{method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal,missing=default'},body:JSON.stringify([{user_id:userId,theme}])});
    rows=await patch();
    if(!Array.isArray(rows)||rows.length!==1)throw new Error('La palette n’a pas pu être synchronisée.');
    return true;
  }

  async function getPhotoRowsForItem(itemId) {
    return await jsonRequest(`/rest/v1/folio_photos?select=*&item_id=eq.${encodeURIComponent(itemId)}&order=sort_order.asc,created_at.asc`) || [];
  }

  function extensionForBlob(blob) {
    const type = String(blob?.type || '').toLowerCase();
    if (type.includes('png')) return 'png';
    if (type.includes('webp')) return 'webp';
    if (type.includes('gif')) return 'gif';
    if (type.includes('avif')) return 'avif';
    if (type.includes('heic')) return 'heic';
    if (type.includes('heif')) return 'heif';
    return 'jpg';
  }

  async function uploadBlob(path, blob) {
    const response = await apiFetch(`/storage/v1/object/${BUCKET}/${encodePath(path)}`, {
      method: 'POST',
      headers: {
        'Content-Type': blob.type || 'application/octet-stream'
      },
      body: blob
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data?.message || data?.error || `Impossible d’envoyer une photo (${response.status})`);
    }
  }

  async function removeStoragePaths(paths) {
    const clean = [...new Set((paths || []).filter(Boolean))];
    if (!clean.length) return;
    const response = await apiFetch(`/storage/v1/object/${BUCKET}`, {
      method: 'DELETE',
      body: JSON.stringify({ prefixes: clean })
    });
    if (!response.ok) {
      // Le nettoyage d’anciens fichiers ne doit pas bloquer une fiche déjà enregistrée.
      console.warn('Folio: nettoyage Storage incomplet', await response.text().catch(() => ''));
    }
  }

  const focusValue=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v)) ? .5 : Math.max(0,Math.min(1,Number(v)));
  async function updatePhotoFocus(itemId,photoId,point) {
    const userId=requireUserId();
    const rows=await jsonRequest('/rest/v1/folio_photos?select=id&id=eq.'+encodeURIComponent(photoId)+'&item_id=eq.'+encodeURIComponent(itemId)+'&user_id=eq.'+encodeURIComponent(userId),{
      method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({focus_x:focusValue(point?.x),focus_y:focusValue(point?.y)})
    });
    return Array.isArray(rows)&&rows.length===1;
  }
  async function replaceItemPhotos(itemId, blobs, kinds = [], focuses = []) {
    const oldRows = await getPhotoRowsForItem(itemId);
    const userId = requireUserId();
    const uploaded = [];
    const rows = [];

    for (let i = 0; i < (blobs || []).length; i++) {
      const blob = blobs[i];
      if (!(blob instanceof Blob)) continue;
      const ext = extensionForBlob(blob);
      const fileId = crypto.randomUUID();
      const path = `${userId}/${itemId}/${String(i).padStart(3, '0')}-${fileId}.${ext}`;
      await uploadBlob(path, blob);
      uploaded.push(path);
      rows.push({
        id: crypto.randomUUID(),
        user_id: userId,
        item_id: itemId,
        storage_path: path,
        sort_order: i,
        photo_kind: kinds[i]==='purchase' ? 'purchase' : 'sale',
        focus_x:focusValue(focuses[i]?.x),focus_y:focusValue(focuses[i]?.y),
        created_at: new Date().toISOString()
      });
    }

    try {
      // Ne retire les anciennes photos qu’après avoir enregistré les nouvelles.
      if (rows.length) {
        await jsonRequest('/rest/v1/folio_photos', {
          method: 'POST',
          headers: { Prefer: 'return=minimal' },
          body: JSON.stringify(rows)
        });
      }
    } catch (err) {
      await removeStoragePaths(uploaded).catch(() => {});
      throw err;
    }

    if (oldRows.length) {
      const ids = oldRows.map(r => encodeURIComponent(r.id)).join(',');
      await jsonRequest(`/rest/v1/folio_photos?id=in.(${ids})`, { method: 'DELETE' });
    }
    await removeStoragePaths(oldRows.map(r => r.storage_path));
    return rows;
  }

  async function saveItemWithPhotos(item) {
    await upsertItem(item);
    return await replaceItemPhotos(item.id, item.photos || [], item.photoKinds || [], item.photoFocuses || []);
  }

  async function deleteItem(itemId) {
    const rows = await getPhotoRowsForItem(itemId);
    await jsonRequest(`/rest/v1/folio_items?id=eq.${encodeURIComponent(itemId)}`, { method: 'DELETE' });
    await removeStoragePaths(rows.map(r => r.storage_path));
  }

  async function deleteFolder(folderId) {
    await jsonRequest(`/rest/v1/folio_folders?id=eq.${encodeURIComponent(folderId)}`, { method: 'DELETE' });
  }

  async function fetchSettings() {
    try {
      const rows = await jsonRequest('/rest/v1/folio_settings?select=*&limit=1');
      return Array.isArray(rows) && rows.length ? rows[0] : null;
    } catch (err) {
      // Permet à Folio de continuer à fonctionner si la migration V6 n'a pas encore été exécutée.
      console.warn('Folio: paramètres cloud indisponibles', err);
      return null;
    }
  }

  async function appendWorkshopEvents(itemId, events) {
    if (!events?.length) return;
    const userId = requireUserId();
    const rows = events.map(e => ({
      id: e.id, item_id: itemId, user_id: userId,
      phase: e.phase, status: e.status || null, notes: e.notes || '',
      measurements: e.measurements || {}, occurred_at: e.occurredAt,
      source: e.source === 'chatgpt' ? 'chatgpt' : 'manual'
    }));
    await jsonRequest('/rest/v1/folio_workshop_events?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify(rows)
    });
  }

  async function fetchWorkshopEvents() {
    // Pagination explicite : un journal peut dépasser la limite de lignes REST.
    const all = [];
    for (let offset = 0; ; offset += 500) {
      const rows = await jsonRequest('/rest/v1/folio_workshop_events?select=*&order=occurred_at.asc,created_at.asc,id.asc&limit=500&offset=' + offset);
      all.push(...(rows || []));
      if (!rows || rows.length < 500) return all;
    }
  }

  async function fetchLibrary() {
    const [folders, items, photos, settings, workshopEvents] = await Promise.all([
      jsonRequest('/rest/v1/folio_folders?select=*&order=sort_order.asc,created_at.asc'),
      jsonRequest('/rest/v1/folio_items?select=*&order=folder_id.asc,sort_order.asc,created_at.asc'),
      jsonRequest('/rest/v1/folio_photos?select=*&order=item_id.asc,sort_order.asc,created_at.asc'),
      fetchSettings(),
      fetchWorkshopEvents()
    ]);
    return { folders: folders || [], items: items || [], photos: photos || [], settings, workshopEvents };
  }

  async function downloadPhoto(path) {
    const response = await apiFetch(`/storage/v1/object/authenticated/${BUCKET}/${encodePath(path)}`, { method: 'GET' });
    if (!response.ok) throw new Error(`Photo inaccessible (${response.status})`);
    return await response.blob();
  }

  return {
    restoreSession,
    signIn,
    signOut,
    isSignedIn: () => !!session?.access_token,
    getSession: () => session,
    getUser: () => session?.user || null,
    upsertFolder,
    updateFolderOrder,
    updateFolderAppearance,
    upsertItem,
    upsertSettings,
    updateTheme,
    saveItemWithPhotos,
    replaceItemPhotos,
    updatePhotoFocus,
    deleteItem,
    deleteFolder,
    fetchLibrary,
    appendWorkshopEvents,
    downloadPhoto,
    getPhotoRowsForItem,
    chat: (action, args = {}) => jsonRequest('/rest/v1/rpc/showcase_chat_owner_v1', {method:'POST',cache:'no-store',body:JSON.stringify({...args,p_action:action})})
  };
})();

