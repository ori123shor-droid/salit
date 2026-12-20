(function (global) {
  const Salit = (global.Salit = global.Salit || {});

  const USER_KEY = 'salit_user_v1';
  const HOUSEHOLD_KEY = 'salit_household_code_v1';
  const FIREBASE_CFG_KEY = 'salit_firebase_cfg_v1';
  const DATA_PREFIX = 'salit_data_v1_';
  const ACTIVE_LIST_KEY = 'salit_active_list_v1';

  const MEMBER_COLORS = [
    '#0F9D68', '#2563EB', '#D97706', '#9333EA', '#E11D48', '#0891B2', '#4F46E5'
  ];

  const listeners = new Set();
  let broadcastChannel = null;
  let fbApp = null;
  let fbDb = null;
  let fbUnsub = null;
  let fbMod = null;
  let syncStatus = 'local'; // 'local' | 'syncing' | 'cloud' | 'error'
  let isApplyingRemote = false;

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function generateHouseholdCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'SL-';
    for (let i = 0; i < 4; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function pickColor(seed) {
    let hash = 0;
    const s = String(seed || 'u');
    for (let i = 0; i < s.length; i++) {
      hash = (hash * 31 + s.charCodeAt(i)) | 0;
    }
    return MEMBER_COLORS[Math.abs(hash) % MEMBER_COLORS.length];
  }

  function createDefaultData(user) {
    const superId = 'list_super';
    const pharmaId = 'list_pharma';
    const members = {};
    if (user && user.name) {
      members[user.id] = { name: user.name, color: user.color, lastSeenAt: Date.now() };
    }
    return {
      version: 1,
      updatedAt: Date.now(),
      lists: [
        { id: superId, name: 'סופר', icon: '🛒', createdAt: Date.now() },
        { id: pharmaId, name: 'פארם', icon: '💊', createdAt: Date.now() + 1 }
      ],
      items: [],
      coupons: [],
      history: {},
      categoryOverrides: {},
      members
    };
  }

  function loadUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    const id = uid('u');
    return { id, name: '', color: pickColor(id) };
  }

  function saveUser(user) {
    try {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    } catch {}
  }

  function loadHouseholdCode() {
    try {
      const existing = localStorage.getItem(HOUSEHOLD_KEY);
      if (existing) return existing;
    } catch {}
    const code = generateHouseholdCode();
    saveHouseholdCode(code);
    return code;
  }

  function saveHouseholdCode(code) {
    try {
      localStorage.setItem(HOUSEHOLD_KEY, code);
    } catch {}
  }

  function loadFirebaseConfig() {
    try {
      const raw = localStorage.getItem(FIREBASE_CFG_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveFirebaseConfig(cfg) {
    try {
      if (cfg) localStorage.setItem(FIREBASE_CFG_KEY, JSON.stringify(cfg));
      else localStorage.removeItem(FIREBASE_CFG_KEY);
    } catch {}
  }

  function loadLocalData(code, user) {
    try {
      const raw = localStorage.getItem(DATA_PREFIX + code);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.lists) && parsed.lists.length) {
          return {
            ...createDefaultData(user),
            ...parsed
          };
        }
      }
    } catch {}
    return createDefaultData(user);
  }

  function saveLocalData(code, data) {
    try {
      localStorage.setItem(DATA_PREFIX + code, JSON.stringify(data));
    } catch {}
  }

  // Parse flexible pasted firebaseConfig (JSON or JS snippet copied straight from Firebase console)
  function parseFirebaseConfigInput(rawText) {
    const str = String(rawText || '').trim();
    if (!str) return null;
    // Try direct JSON first
    try {
      const obj = JSON.parse(str);
      if (obj && obj.apiKey && obj.projectId) return obj;
    } catch {}

    // Extract key: "value" pairs from JS object snippet
    const keys = ['apiKey', 'authDomain', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'];
    const result = {};
    keys.forEach((k) => {
      const re = new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"']+)["']`);
      const m = str.match(re);
      if (m) result[k] = m[1].trim();
    });

    if (result.apiKey && result.projectId) {
      return result;
    }
    return null;
  }

  // State container
  let currentUser = loadUser();
  let householdCode = loadHouseholdCode();
  let firebaseConfig = loadFirebaseConfig();
  let data = loadLocalData(householdCode, currentUser);
  let activeListId = (() => {
    try {
      const saved = localStorage.getItem(ACTIVE_LIST_KEY);
      if (saved && data.lists.some((l) => l.id === saved)) return saved;
    } catch {}
    return data.lists[0].id;
  })();

  function notify() {
    listeners.forEach((fn) => {
      try {
        fn(getSnapshot());
      } catch (err) {
        console.error('Store listener error:', err);
      }
    });
  }

  function getSnapshot() {
    return {
      user: currentUser,
      householdCode,
      syncStatus,
      hasCloudConfig: Boolean(firebaseConfig),
      activeListId,
      data
    };
  }

  function commit(skipCloudPush) {
    data.updatedAt = Date.now();
    if (currentUser.name) {
      data.members = data.members || {};
      data.members[currentUser.id] = {
        name: currentUser.name,
        color: currentUser.color,
        lastSeenAt: Date.now()
      };
    }

    saveLocalData(householdCode, data);

    // Sync across tabs in same browser
    if (broadcastChannel && !isApplyingRemote) {
      try {
        broadcastChannel.postMessage({ type: 'SYNC_DATA', householdCode, data });
      } catch {}
    }

    // Push to Firebase Firestore if connected
    if (!skipCloudPush && !isApplyingRemote && fbDb && fbMod) {
      pushToCloud();
    }

    notify();
  }

  async function pushToCloud() {
    if (!fbDb || !fbMod) return;
    try {
      const docRef = fbMod.doc(fbDb, 'households', householdCode);
      await fbMod.setDoc(docRef, data, { merge: false });
      if (syncStatus !== 'cloud') {
        syncStatus = 'cloud';
        notify();
      }
    } catch (err) {
      console.error('Firestore push failed:', err);
      syncStatus = 'error';
      notify();
    }
  }

  async function connectFirebase(cfg) {
    if (!cfg || !cfg.apiKey || !cfg.projectId) {
      throw new Error('הגדרות Firebase אינן תקינות (חסר apiKey או projectId)');
    }

    if (global.location.protocol === 'file:') {
      throw new Error('סנכרון ענן פעיל כשמריצים דרך שרת מקומי (serve.ps1) או מהאינטרנט (HTTPS)');
    }

    syncStatus = 'syncing';
    notify();

    try {
      const appMod = await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js');
      const fsMod = await import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js');
      fbMod = fsMod;

      // Disconnect previous listener if any
      if (fbUnsub) {
        fbUnsub();
        fbUnsub = null;
      }

      const appName = 'salit_' + cfg.projectId;
      const existing = appMod.getApps().find((a) => a.name === appName);
      fbApp = existing || appMod.initializeApp(cfg, appName);
      fbDb = fsMod.getFirestore(fbApp);

      firebaseConfig = cfg;
      saveFirebaseConfig(cfg);

      subscribeCloudHousehold(householdCode);
      return true;
    } catch (err) {
      console.error('Firebase connection failed:', err);
      syncStatus = 'error';
      notify();
      throw new Error('לא הצלחנו להתחבר ל-Firebase. בדקו את ההגדרות ואת חיבור האינטרנט.');
    }
  }

  function subscribeCloudHousehold(code) {
    if (!fbDb || !fbMod) return;
    if (fbUnsub) {
      fbUnsub();
      fbUnsub = null;
    }

    syncStatus = 'syncing';
    notify();

    const docRef = fbMod.doc(fbDb, 'households', code);
    fbUnsub = fbMod.onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          const remote = snap.data();
          if (remote && Array.isArray(remote.lists) && remote.lists.length) {
            isApplyingRemote = true;
            data = { ...createDefaultData(currentUser), ...remote };
            if (!data.lists.some((l) => l.id === activeListId)) {
              activeListId = data.lists[0].id;
            }
            saveLocalData(code, data);
            syncStatus = 'cloud';
            isApplyingRemote = false;
            notify();
          }
        } else {
          // Initialize cloud household with current local data
          syncStatus = 'cloud';
          pushToCloud();
          notify();
        }
      },
      (err) => {
        console.error('Firestore snapshot error:', err);
        syncStatus = 'error';
        notify();
      }
    );
  }

  function disconnectFirebase() {
    if (fbUnsub) {
      fbUnsub();
      fbUnsub = null;
    }
    fbDb = null;
    fbApp = null;
    firebaseConfig = null;
    saveFirebaseConfig(null);
    syncStatus = 'local';
    notify();
  }

  // Handle invite link parameters (?join=SL-XXXX or #join=SL-XXXX&fb=BASE64)
  function parseInviteFromUrl() {
    const hash = (global.location.hash || '').replace(/^#/, '');
    const search = (global.location.search || '').replace(/^\?/, '');
    const params = new URLSearchParams(hash || search);

    const joinCode = params.get('join');
    const fbEncoded = params.get('fb');
    let parsedFb = null;

    if (fbEncoded) {
      try {
        const json = decodeURIComponent(escape(atob(fbEncoded)));
        parsedFb = JSON.parse(json);
      } catch {
        try {
          parsedFb = JSON.parse(atob(fbEncoded));
        } catch {}
      }
    }

    return {
      joinCode: joinCode ? joinCode.trim().toUpperCase() : null,
      fbConfig: parsedFb
    };
  }

  function buildInviteUrl() {
    const base = global.location.origin === 'null'
      ? global.location.href.split('#')[0].split('?')[0]
      : global.location.origin + global.location.pathname;

    const params = new URLSearchParams();
    params.set('join', householdCode);
    if (firebaseConfig) {
      try {
        const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(firebaseConfig))));
        params.set('fb', encoded);
      } catch {}
    }
    return `${base}#${params.toString()}`;
  }

  // Initialization
  function init() {
    // Cross-tab BroadcastChannel
    if ('BroadcastChannel' in global) {
      broadcastChannel = new BroadcastChannel('salit-sync');
      broadcastChannel.onmessage = (ev) => {
        if (ev.data && ev.data.type === 'SYNC_DATA' && ev.data.householdCode === householdCode) {
          isApplyingRemote = true;
          data = ev.data.data;
          if (!data.lists.some((l) => l.id === activeListId) && data.lists.length) {
            activeListId = data.lists[0].id;
          }
          isApplyingRemote = false;
          notify();
        }
      };
    }

    // Check URL invite params
    const invite = parseInviteFromUrl();
    if (invite.fbConfig && invite.fbConfig.apiKey && invite.fbConfig.projectId) {
      firebaseConfig = invite.fbConfig;
      saveFirebaseConfig(firebaseConfig);
    }
    if (invite.joinCode && invite.joinCode !== householdCode) {
      householdCode = invite.joinCode;
      saveHouseholdCode(householdCode);
      data = loadLocalData(householdCode, currentUser);
      activeListId = data.lists[0].id;
    }

    // Clean hash after reading so reloads stay tidy
    if (invite.joinCode && global.history && global.history.replaceState) {
      try {
        global.history.replaceState(null, '', global.location.pathname + global.location.search);
      } catch {}
    }

    // Auto-connect Firebase if configured
    if (firebaseConfig && global.location.protocol !== 'file:') {
      connectFirebase(firebaseConfig).catch(() => {});
    }

    return invite;
  }

  // Actions
  function setUserName(name) {
    const clean = String(name || '').trim();
    if (!clean) return;
    currentUser = { ...currentUser, name: clean };
    saveUser(currentUser);
    commit();
  }

  function joinHousehold(rawCode) {
    const clean = String(rawCode || '').trim().toUpperCase();
    if (clean.length < 3) return false;
    householdCode = clean;
    saveHouseholdCode(householdCode);
    data = loadLocalData(householdCode, currentUser);
    activeListId = data.lists[0].id;
    try {
      localStorage.setItem(ACTIVE_LIST_KEY, activeListId);
    } catch {}

    if (fbDb && fbMod) {
      subscribeCloudHousehold(householdCode);
    } else {
      notify();
    }
    return true;
  }

  function setActiveList(listId) {
    if (!data.lists.some((l) => l.id === listId)) return;
    activeListId = listId;
    try {
      localStorage.setItem(ACTIVE_LIST_KEY, listId);
    } catch {}
    notify();
  }

  function addList(name, icon) {
    const clean = String(name || '').trim();
    if (!clean) return null;
    const newList = {
      id: uid('list'),
      name: clean,
      icon: icon || '🛒',
      createdAt: Date.now()
    };
    data.lists.push(newList);
    activeListId = newList.id;
    commit();
    return newList;
  }

  function updateList(listId, name, icon) {
    const list = data.lists.find((l) => l.id === listId);
    if (!list) return;
    list.name = String(name || list.name).trim();
    list.icon = icon || list.icon;
    commit();
  }

  function deleteList(listId) {
    if (data.lists.length <= 1) return false;
    data.lists = data.lists.filter((l) => l.id !== listId);
    data.items = data.items.filter((i) => i.listId !== listId);
    if (activeListId === listId) {
      activeListId = data.lists[0].id;
    }
    commit();
    return true;
  }

  function recordHistory(item) {
    const norm = Salit.categories.normalizeHe(item.name);
    if (!norm) return;
    data.history = data.history || {};
    const prev = data.history[norm];
    data.history[norm] = {
      name: item.name,
      category: item.category,
      count: (prev ? prev.count : 0) + 1,
      lastUsedAt: Date.now(),
      defaultUnit: item.unit || (prev ? prev.defaultUnit : '')
    };
  }

  function addItems(parsedItems, targetListId) {
    const listId = targetListId || activeListId;
    const added = [];
    const merged = [];

    (parsedItems || []).forEach((p) => {
      if (!p || !p.name) return;
      const norm = Salit.categories.normalizeHe(p.name);
      // Merge with existing unchecked item in same list if same normalized name & unit
      const existing = data.items.find(
        (it) =>
          it.listId === listId &&
          !it.checked &&
          Salit.categories.normalizeHe(it.name) === norm &&
          (it.unit || '') === (p.unit || '')
      );

      if (existing) {
        existing.quantity = Math.round(((Number(existing.quantity) || 1) + (Number(p.quantity) || 1)) * 100) / 100;
        if (p.note && !existing.note) existing.note = p.note;
        existing.updatedAt = Date.now();
        merged.push(existing);
        recordHistory(existing);
      } else {
        const newItem = {
          id: uid('item'),
          listId,
          name: p.name.trim(),
          quantity: Number(p.quantity) > 0 ? Number(p.quantity) : 1,
          unit: p.unit || '',
          note: p.note || '',
          category: p.category || Salit.categories.categorize(p.name, data.categoryOverrides),
          checked: false,
          missing: false,
          addedBy: currentUser.name || 'אני',
          addedByColor: currentUser.color,
          createdAt: Date.now(),
          updatedAt: Date.now()
        };
        data.items.unshift(newItem);
        added.push(newItem);
        recordHistory(newItem);
      }
    });

    if (added.length || merged.length) {
      commit();
    }
    return { added, merged };
  }

  function toggleItem(itemId) {
    const item = data.items.find((i) => i.id === itemId);
    if (!item) return null;
    item.checked = !item.checked;
    if (item.checked) {
      item.missing = false;
    }
    item.updatedAt = Date.now();
    commit();
    return item;
  }

  function toggleMissing(itemId) {
    const item = data.items.find((i) => i.id === itemId);
    if (!item) return null;
    item.missing = !item.missing;
    if (item.missing) {
      item.checked = false;
    }
    item.updatedAt = Date.now();
    commit();
    return item;
  }

  function restoreMissingItems(listId) {
    const target = listId || activeListId;
    let count = 0;
    data.items.forEach((i) => {
      if (i.listId === target && i.missing) {
        i.missing = false;
        i.updatedAt = Date.now();
        count++;
      }
    });
    if (count > 0) commit();
    return count;
  }

  // Coupons actions
  function buildCouponEntity(couponObj) {
    return {
      id: uid('cpn'),
      store: String(couponObj.store || 'קופון כללי').trim(),
      summary: String(couponObj.summary || 'קופון שמור').trim(),
      code: String(couponObj.code || '').trim(),
      cvv: String(couponObj.cvv || '').trim(),
      expiry: String(couponObj.expiry || '').trim(),
      link: String(couponObj.link || '').trim(),
      rawText: String(couponObj.rawText || '').trim(),
      used: false,
      addedBy: currentUser.name || 'אני',
      addedByColor: currentUser.color,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };
  }

  function addCoupon(couponObj) {
    data.coupons = data.coupons || [];
    const coupon = buildCouponEntity(couponObj);
    data.coupons.unshift(coupon);
    commit();
    return coupon;
  }

  function addCoupons(couponList) {
    data.coupons = data.coupons || [];
    const created = [];
    // Keep original order by iterating in reverse when unshifting
    for (let i = (couponList || []).length - 1; i >= 0; i--) {
      const c = buildCouponEntity(couponList[i]);
      data.coupons.unshift(c);
      created.unshift(c);
    }
    if (created.length) commit();
    return created;
  }

  function toggleCouponUsed(couponId) {
    data.coupons = data.coupons || [];
    const c = data.coupons.find((x) => x.id === couponId);
    if (!c) return null;
    c.used = !c.used;
    c.updatedAt = Date.now();
    commit();
    return c;
  }

  function deleteCoupon(couponId) {
    data.coupons = data.coupons || [];
    const idx = data.coupons.findIndex((x) => x.id === couponId);
    if (idx === -1) return null;
    const [removed] = data.coupons.splice(idx, 1);
    commit();
    return removed;
  }

  function restoreCoupon(couponObj) {
    if (!couponObj) return;
    data.coupons = data.coupons || [];
    if (!data.coupons.some((x) => x.id === couponObj.id)) {
      data.coupons.unshift(couponObj);
      commit();
    }
  }

  function updateItem(itemId, updates) {
    const item = data.items.find((i) => i.id === itemId);
    if (!item) return null;

    const oldCategory = item.category;
    Object.assign(item, updates, { updatedAt: Date.now() });

    // Remember user category choice for this item in the future!
    if (updates.category && updates.category !== oldCategory) {
      const norm = Salit.categories.normalizeHe(item.name);
      data.categoryOverrides = data.categoryOverrides || {};
      data.categoryOverrides[norm] = updates.category;
    }

    recordHistory(item);
    commit();
    return item;
  }

  function deleteItem(itemId) {
    const idx = data.items.findIndex((i) => i.id === itemId);
    if (idx === -1) return null;
    const [removed] = data.items.splice(idx, 1);
    commit();
    return removed;
  }

  function restoreItems(itemsToRestore) {
    if (!itemsToRestore || !itemsToRestore.length) return;
    itemsToRestore.forEach((it) => {
      if (!data.items.some((x) => x.id === it.id)) {
        data.items.unshift(it);
      }
    });
    commit();
  }

  function clearCheckedItems(listId) {
    const target = listId || activeListId;
    const removed = data.items.filter((i) => i.listId === target && i.checked);
    if (!removed.length) return [];
    data.items = data.items.filter((i) => !(i.listId === target && i.checked));
    commit();
    return removed;
  }

  function loadDemoData() {
    const sample = Salit.parser.parseFreeText(
      '2 חלב 3%, קוטג\' (5% תנובה), תבנית ביצים, 1.5 ק"ג עגבניות, מלפפונים, 3 אבוקדו, לחם מחמצת, 2 חבילות פסטה, שמן זית, נייר טואלט, סבון כלים',
      data.categoryOverrides
    );
    addItems(sample, activeListId);
  }

  function exportJson() {
    return JSON.stringify({ householdCode, exportedAt: new Date().toISOString(), data }, null, 2);
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  Salit.store = {
    init,
    subscribe,
    getSnapshot,
    setUserName,
    joinHousehold,
    setActiveList,
    addList,
    updateList,
    deleteList,
    addItems,
    toggleItem,
    toggleMissing,
    restoreMissingItems,
    updateItem,
    deleteItem,
    restoreItems,
    clearCheckedItems,
    addCoupon,
    addCoupons,
    toggleCouponUsed,
    deleteCoupon,
    restoreCoupon,
    loadDemoData,
    exportJson,
    connectFirebase,
    disconnectFirebase,
    parseFirebaseConfigInput,
    buildInviteUrl
  };
})(window);
