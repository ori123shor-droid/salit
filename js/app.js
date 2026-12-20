(function (global) {
  const Salit = (global.Salit = global.Salit || {});

  const THEME_KEY = 'salit_theme_v1';

  const uiState = {
    activeView: 'list', // 'list' | 'frequent'
    groupByCategory: true,
    hideChecked: false,
    frequentQuery: '',
    editSelectedCategory: 'other',
    listSelectedEmoji: '🛒',
    recipeExtracted: [],
    deferredInstallPrompt: null
  };

  function applyTheme(theme) {
    const html = document.documentElement;
    html.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0C1310' : '#0F9D68');
    }
    const sun = document.getElementById('themeIconSun');
    const moon = document.getElementById('themeIconMoon');
    if (sun && moon) {
      sun.classList.toggle('hidden', theme === 'dark');
      moon.classList.toggle('hidden', theme !== 'dark');
    }
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {}
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {}
    if (!saved) {
      saved = global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    applyTheme(saved);
  }

  function updateAiBadge() {
    const enabled = Salit.gemini.isEnabled();
    const badge = document.getElementById('aiModeBadge');
    const statusRow = document.getElementById('geminiStatusRow');
    const keyInput = document.getElementById('geminiKeyInput');
    if (badge) badge.classList.toggle('hidden', !enabled);
    if (statusRow) statusRow.classList.toggle('hidden', !enabled);
    if (keyInput && enabled && !keyInput.value) {
      keyInput.placeholder = 'מפתח שמור ופעיל (הזן מפתח חדש להחלפה)';
    }
  }

  function renderAll() {
    const snapshot = Salit.store.getSnapshot();
    Salit.ui.renderSyncStatus(snapshot);
    Salit.ui.renderListsBar(snapshot);
    Salit.ui.renderActiveList(snapshot, uiState);
    if (uiState.activeView === 'frequent') {
      Salit.ui.renderFrequentView(snapshot, uiState.frequentQuery);
    }
    // Keep share modal fresh if open
    if (!document.getElementById('shareModal').classList.contains('hidden')) {
      Salit.ui.renderShareModal(snapshot);
    }
  }

  async function handleSmartAdd(rawText) {
    const text = String(rawText || '').trim();
    if (!text) return;

    const snapshot = Salit.store.getSnapshot();
    const sendBtn = document.getElementById('sendBtn');
    const overrides = snapshot.data.categoryOverrides;

    let parsed = [];
    // Use Gemini AI if key configured AND message looks multi-part or conversational
    const shouldTryAI = Salit.gemini.isEnabled() && (text.length > 18 || /[,;\n]/.test(text));
    if (shouldTryAI) {
      sendBtn.disabled = true;
      try {
        parsed = await Salit.gemini.parseFreeTextAI(text, overrides);
      } catch (err) {
        console.warn('Gemini fallback to local parser:', err);
        parsed = Salit.parser.parseFreeText(text, overrides);
      } finally {
        sendBtn.disabled = false;
      }
    } else {
      parsed = Salit.parser.parseFreeText(text, overrides);
    }

    if (!parsed.length) return;

    const { added, merged } = Salit.store.addItems(parsed);
    const totalCount = added.length + merged.length;

    if (totalCount === 1) {
      const target = added[0] || merged[0];
      const cat = Salit.categories.getCategoryById(target.category);
      Salit.ui.showToast(
        merged.length
          ? `עודכנה כמות: ${target.name} (${Salit.parser.formatQuantity(target.quantity, target.unit) || '×' + target.quantity})`
          : `נוסף: ${cat.emoji} ${target.name}`
      );
    } else if (totalCount > 1) {
      Salit.ui.showToast(`נוספו ${totalCount} פריטים ומוינו אוטומטית לפי מחלקות ✨`);
    }

    // Switch back to list view if user added while on frequent tab
    if (uiState.activeView !== 'list') {
      switchView('list');
    }
  }

  function switchView(viewName) {
    uiState.activeView = viewName;
    const listView = document.getElementById('listView');
    const freqView = document.getElementById('frequentView');
    const tabList = document.getElementById('tabListBtn');
    const tabFreq = document.getElementById('tabFrequentBtn');

    const isList = viewName === 'list';
    listView.classList.toggle('hidden', !isList);
    freqView.classList.toggle('hidden', isList);
    tabList.classList.toggle('active', isList);
    tabFreq.classList.toggle('active', !isList);
    tabList.setAttribute('aria-selected', String(isList));
    tabFreq.setAttribute('aria-selected', String(!isList));

    if (!isList) {
      Salit.ui.renderFrequentView(Salit.store.getSnapshot(), uiState.frequentQuery);
    }
  }

  function openEditItemModal(itemId) {
    const snapshot = Salit.store.getSnapshot();
    const item = snapshot.data.items.find((i) => i.id === itemId);
    if (!item) return;

    document.getElementById('editItemId').value = item.id;
    document.getElementById('editItemName').value = item.name;
    document.getElementById('editItemQty').value = String(item.quantity || 1);
    document.getElementById('editItemUnit').value = item.unit || '';
    document.getElementById('editItemNote').value = item.note || '';
    uiState.editSelectedCategory = item.category || 'other';
    Salit.ui.renderCategoryGrid(uiState.editSelectedCategory);
    Salit.ui.openModal('editItemModal');
  }

  function openListModal(listId) {
    const snapshot = Salit.store.getSnapshot();
    const list = listId ? snapshot.data.lists.find((l) => l.id === listId) : null;

    document.getElementById('editListId').value = list ? list.id : '';
    document.getElementById('listModalTitle').textContent = list ? 'עריכת רשימה' : 'רשימה חדשה';
    document.getElementById('saveListBtn').textContent = list ? 'שמור שינויים' : 'צור רשימה';
    document.getElementById('listNameInput').value = list ? list.name : '';
    uiState.listSelectedEmoji = list ? list.icon : '🛒';
    Salit.ui.renderEmojiPicker(uiState.listSelectedEmoji);

    const delBtn = document.getElementById('deleteListBtn');
    delBtn.classList.toggle('hidden', !list || snapshot.data.lists.length <= 1);

    Salit.ui.openModal('listModal');
    setTimeout(() => document.getElementById('listNameInput').focus(), 100);
  }

  function bindEvents() {
    // Theme toggle
    document.getElementById('themeToggleBtn').addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    // View tabs
    document.getElementById('tabListBtn').addEventListener('click', () => switchView('list'));
    document.getElementById('tabFrequentBtn').addEventListener('click', () => switchView('frequent'));

    // Lists bar (delegation)
    document.getElementById('listsBar').addEventListener('click', (e) => {
      const editTrigger = e.target.closest('[data-edit-list]');
      if (editTrigger) {
        e.stopPropagation();
        openListModal(editTrigger.getAttribute('data-edit-list'));
        return;
      }
      if (e.target.closest('#addListBtn')) {
        openListModal(null);
        return;
      }
      const pill = e.target.closest('[data-list-id]');
      if (pill) {
        Salit.store.setActiveList(pill.getAttribute('data-list-id'));
      }
    });

    // List filter controls
    document.getElementById('toggleGroupBtn').addEventListener('click', (e) => {
      uiState.groupByCategory = !uiState.groupByCategory;
      e.currentTarget.classList.toggle('active', uiState.groupByCategory);
      renderAll();
    });

    document.getElementById('toggleHideCheckedBtn').addEventListener('click', (e) => {
      uiState.hideChecked = !uiState.hideChecked;
      e.currentTarget.classList.toggle('active', uiState.hideChecked);
      renderAll();
    });

    document.getElementById('clearCheckedBtn').addEventListener('click', () => {
      const removed = Salit.store.clearCheckedItems();
      if (removed.length) {
        Salit.ui.showToast(`נוקו ${removed.length} פריטים שסומנו`, 'בטל', () => {
          Salit.store.restoreItems(removed);
        });
      }
    });

    // Items container (delegation)
    document.getElementById('itemsContainer').addEventListener('click', (e) => {
      const catHeader = e.target.closest('[data-toggle-cat]');
      if (catHeader) {
        Salit.ui.toggleCategoryCollapse(catHeader.getAttribute('data-toggle-cat'));
        renderAll();
        return;
      }

      const checkBtn = e.target.closest('[data-toggle-item]');
      if (checkBtn) {
        Salit.store.toggleItem(checkBtn.getAttribute('data-toggle-item'));
        return;
      }

      const delBtn = e.target.closest('[data-delete-item]');
      if (delBtn) {
        const removed = Salit.store.deleteItem(delBtn.getAttribute('data-delete-item'));
        if (removed) {
          Salit.ui.showToast(`נמחק: ${removed.name}`, 'בטל', () => {
            Salit.store.restoreItems([removed]);
          });
        }
        return;
      }

      const editBody = e.target.closest('[data-edit-item]');
      if (editBody) {
        openEditItemModal(editBody.getAttribute('data-edit-item'));
        return;
      }

      const quickSample = e.target.closest('[data-quick-sample]');
      if (quickSample) {
        handleSmartAdd(quickSample.getAttribute('data-quick-sample'));
        return;
      }

      if (e.target.closest('[data-open-demo]')) {
        Salit.store.loadDemoData();
        Salit.ui.showToast('נטענה רשימה לדוגמה לפי מחלקות 🛒');
      }
    });

    // Frequent view search & 1-tap add
    document.getElementById('frequentSearchInput').addEventListener('input', (e) => {
      uiState.frequentQuery = e.target.value;
      Salit.ui.renderFrequentView(Salit.store.getSnapshot(), uiState.frequentQuery);
    });

    document.getElementById('frequentContainer').addEventListener('click', (e) => {
      const chip = e.target.closest('[data-freq-add]');
      if (!chip) return;
      const name = chip.getAttribute('data-freq-add');
      const category = chip.getAttribute('data-freq-cat') || 'other';
      const unit = chip.getAttribute('data-freq-unit') || '';
      const { merged } = Salit.store.addItems([{ name, quantity: 1, unit, note: '', category }]);
      Salit.ui.showToast(merged.length ? `הוגדלה כמות: ${name}` : `נוסף לרשימה: ${name}`);
      Salit.ui.renderFrequentView(Salit.store.getSnapshot(), uiState.frequentQuery);
    });

    // Smart Input Form (Chat-style)
    const smartInput = document.getElementById('smartInput');
    const smartForm = document.getElementById('smartAddForm');

    smartInput.addEventListener('input', () => {
      smartInput.style.height = 'auto';
      smartInput.style.height = Math.min(smartInput.scrollHeight, 110) + 'px';

      const val = smartInput.value.trim();
      if (val.length > 2) {
        const snapshot = Salit.store.getSnapshot();
        const preview = Salit.parser.parseFreeText(val, snapshot.data.categoryOverrides);
        Salit.ui.renderParsePreview(preview);
      } else {
        Salit.ui.renderParsePreview([]);
      }
    });

    smartInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        smartForm.requestSubmit();
      }
    });

    smartForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = smartInput.value.trim();
      if (!val) return;
      smartInput.value = '';
      smartInput.style.height = 'auto';
      Salit.ui.renderParsePreview([]);
      await handleSmartAdd(val);
    });

    // Voice Dictation
    const voiceBtn = document.getElementById('voiceBtn');
    const voiceBanner = document.getElementById('voiceBanner');
    const voiceTranscript = document.getElementById('voiceTranscript');
    const stopVoiceBtn = document.getElementById('stopVoiceBtn');

    voiceBtn.addEventListener('click', () => {
      if (Salit.voice.active()) {
        Salit.voice.stop();
        return;
      }
      Salit.voice.start({
        onStart: () => {
          voiceBtn.classList.add('recording');
          voiceBanner.classList.remove('hidden');
          voiceTranscript.textContent = 'אמרו למשל: "שני חלב, קוטג\', לחם ועגבניות"';
        },
        onInterim: (text) => {
          if (text) voiceTranscript.textContent = text;
        },
        onResult: (finalText) => {
          handleSmartAdd(finalText);
        },
        onError: (msg) => {
          Salit.ui.showToast(msg);
        },
        onEnd: () => {
          voiceBtn.classList.remove('recording');
          voiceBanner.classList.add('hidden');
        }
      });
    });

    stopVoiceBtn.addEventListener('click', () => Salit.voice.stop());

    // Modals close
    document.getElementById('modalBackdrop').addEventListener('click', () => {
      // Don't dismiss mandatory welcome if name empty
      if (!document.getElementById('welcomeModal').classList.contains('hidden')) return;
      Salit.ui.closeAllModals();
    });
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', Salit.ui.closeAllModals);
    });

    // Welcome modal save
    const welcomeInput = document.getElementById('welcomeNameInput');
    document.getElementById('welcomeSaveBtn').addEventListener('click', () => {
      const name = welcomeInput.value.trim() || 'אני';
      Salit.store.setUserName(name);
      Salit.ui.closeAllModals();
      Salit.ui.showToast(`היי ${name}! אפשר להתחיל להוסיף פריטים 🛒`);
    });
    welcomeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') document.getElementById('welcomeSaveBtn').click();
    });

    // Edit Item Modal events
    document.getElementById('qtyMinusBtn').addEventListener('click', () => {
      const inp = document.getElementById('editItemQty');
      const v = Math.max(0.5, (parseFloat(inp.value) || 1) - (parseFloat(inp.value) <= 1 ? 0.5 : 1));
      inp.value = String(v);
    });
    document.getElementById('qtyPlusBtn').addEventListener('click', () => {
      const inp = document.getElementById('editItemQty');
      const v = (parseFloat(inp.value) || 0) + 1;
      inp.value = String(v);
    });
    document.getElementById('editCategoryGrid').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-cat]');
      if (!btn) return;
      uiState.editSelectedCategory = btn.getAttribute('data-pick-cat');
      Salit.ui.renderCategoryGrid(uiState.editSelectedCategory);
    });
    document.getElementById('editItemForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('editItemId').value;
      const name = document.getElementById('editItemName').value.trim();
      const qty = parseFloat(document.getElementById('editItemQty').value) || 1;
      const unit = document.getElementById('editItemUnit').value;
      const note = document.getElementById('editItemNote').value.trim();
      if (!name) return;

      Salit.store.updateItem(id, {
        name,
        quantity: qty,
        unit,
        note,
        category: uiState.editSelectedCategory
      });
      Salit.ui.closeAllModals();
      Salit.ui.showToast('הפריט עודכן ✓');
    });
    document.getElementById('deleteItemBtn').addEventListener('click', () => {
      const id = document.getElementById('editItemId').value;
      const removed = Salit.store.deleteItem(id);
      Salit.ui.closeAllModals();
      if (removed) {
        Salit.ui.showToast(`נמחק: ${removed.name}`, 'בטל', () => Salit.store.restoreItems([removed]));
      }
    });

    // List Modal events
    document.getElementById('listIconPicker').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-emoji]');
      if (!btn) return;
      uiState.listSelectedEmoji = btn.getAttribute('data-pick-emoji');
      Salit.ui.renderEmojiPicker(uiState.listSelectedEmoji);
    });
    document.getElementById('listForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('editListId').value;
      const name = document.getElementById('listNameInput').value.trim();
      if (!name) return;
      if (id) {
        Salit.store.updateList(id, name, uiState.listSelectedEmoji);
        Salit.ui.showToast('הרשימה עודכנה ✓');
      } else {
        Salit.store.addList(name, uiState.listSelectedEmoji);
        Salit.ui.showToast(`נוצרה רשימה חדשה: ${uiState.listSelectedEmoji} ${name}`);
      }
      Salit.ui.closeAllModals();
    });
    document.getElementById('deleteListBtn').addEventListener('click', () => {
      const id = document.getElementById('editListId').value;
      if (Salit.store.deleteList(id)) {
        Salit.ui.closeAllModals();
        Salit.ui.showToast('הרשימה נמחקה');
      }
    });

    // Recipe Modal events
    document.getElementById('openRecipeBtn').addEventListener('click', () => {
      document.getElementById('recipeInputStep').classList.remove('hidden');
      document.getElementById('recipeReviewStep').classList.add('hidden');
      Salit.ui.openModal('recipeModal');
    });
    document.getElementById('fillSampleRecipeBtn').addEventListener('click', () => {
      document.getElementById('recipeTextarea').value = Salit.recipe.SAMPLE_RECIPE;
    });
    document.getElementById('extractRecipeBtn').addEventListener('click', async () => {
      const text = document.getElementById('recipeTextarea').value.trim();
      if (!text) {
        Salit.ui.showToast('הדביקו קודם טקסט של מתכון');
        return;
      }
      const btn = document.getElementById('extractRecipeBtn');
      const snapshot = Salit.store.getSnapshot();
      const activeItems = snapshot.data.items.filter((i) => i.listId === snapshot.activeListId);

      btn.disabled = true;
      btn.textContent = 'מנתח מתכון...';

      try {
        if (Salit.gemini.isEnabled()) {
          try {
            uiState.recipeExtracted = await Salit.gemini.extractRecipeAI(
              text,
              snapshot.data.categoryOverrides,
              activeItems
            );
          } catch {
            uiState.recipeExtracted = Salit.recipe.extractFromRecipeLocal(
              text,
              snapshot.data.categoryOverrides,
              activeItems
            );
          }
        } else {
          uiState.recipeExtracted = Salit.recipe.extractFromRecipeLocal(
            text,
            snapshot.data.categoryOverrides,
            activeItems
          );
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'חלץ מצרכים מהמתכון';
      }

      if (!uiState.recipeExtracted.length) {
        Salit.ui.showToast('לא הצלחנו לזהות מצרכים — נסו לשים כל מצרך בשורה נפרדת');
        return;
      }

      document.getElementById('recipeInputStep').classList.add('hidden');
      document.getElementById('recipeReviewStep').classList.remove('hidden');
      Salit.ui.renderRecipeReview(uiState.recipeExtracted);
    });
    document.getElementById('backToRecipeInputBtn').addEventListener('click', () => {
      document.getElementById('recipeInputStep').classList.remove('hidden');
      document.getElementById('recipeReviewStep').classList.add('hidden');
    });
    document.getElementById('recipeIngredientsList').addEventListener('change', (e) => {
      const cb = e.target.closest('[data-recipe-idx]');
      if (!cb) return;
      const idx = Number(cb.getAttribute('data-recipe-idx'));
      if (uiState.recipeExtracted[idx]) {
        uiState.recipeExtracted[idx].selected = cb.checked;
        Salit.ui.renderRecipeReview(uiState.recipeExtracted);
      }
    });
    document.getElementById('confirmRecipeAddBtn').addEventListener('click', () => {
      const selected = uiState.recipeExtracted.filter((i) => i.selected);
      if (!selected.length) return;
      Salit.store.addItems(selected);
      Salit.ui.closeAllModals();
      document.getElementById('recipeTextarea').value = '';
      switchView('list');
      Salit.ui.showToast(`נוספו ${selected.length} מצרכים מהמתכון לרשימה! 🍳`);
    });

    // Share & Household Modal events
    const openShare = () => {
      Salit.ui.renderShareModal(Salit.store.getSnapshot());
      Salit.ui.openModal('shareModal');
    };
    document.getElementById('openShareBtn').addEventListener('click', openShare);
    document.getElementById('syncStatusBtn').addEventListener('click', openShare);

    document.getElementById('saveProfileNameBtn').addEventListener('click', () => {
      const name = document.getElementById('profileNameInput').value.trim();
      if (!name) return;
      Salit.store.setUserName(name);
      Salit.ui.showToast('השם עודכן ✓');
    });

    document.getElementById('copyInviteLinkBtn').addEventListener('click', async () => {
      const url = Salit.store.buildInviteUrl();
      try {
        await navigator.clipboard.writeText(url);
        Salit.ui.showToast('קישור ההזמנה הועתק! שלחו אותו לבני הבית 🔗');
      } catch {
        prompt('העתיקו את קישור ההזמנה:', url);
      }
    });

    document.getElementById('whatsappInviteBtn').addEventListener('click', () => {
      const snap = Salit.store.getSnapshot();
      const url = Salit.store.buildInviteUrl();
      const msg = `היי! הצטרפו לרשימת הקניות המשותפת שלנו ב"סַלִּית" 🛒\nקוד הבית: ${snap.householdCode}\n${url}`;
      global.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
    });

    document.getElementById('joinHouseholdBtn').addEventListener('click', () => {
      const code = document.getElementById('joinCodeInput').value.trim();
      if (Salit.store.joinHousehold(code)) {
        document.getElementById('joinCodeInput').value = '';
        Salit.ui.renderShareModal(Salit.store.getSnapshot());
        Salit.ui.showToast(`הצטרפת לבית ${code.toUpperCase()}! 🏠`);
      } else {
        Salit.ui.showToast('נא להזין קוד בית תקין');
      }
    });

    document.getElementById('connectCloudBtn').addEventListener('click', async () => {
      const raw = document.getElementById('firebaseConfigInput').value;
      const cfg = Salit.store.parseFirebaseConfigInput(raw);
      if (!cfg) {
        Salit.ui.showToast('לא זוהה firebaseConfig תקין (ודאו שיש apiKey ו-projectId)');
        return;
      }
      const btn = document.getElementById('connectCloudBtn');
      btn.disabled = true;
      btn.textContent = 'מתחבר...';
      try {
        await Salit.store.connectFirebase(cfg);
        Salit.ui.showToast('סנכרון הענן חובר בהצלחה! ☁️🟢');
      } catch (err) {
        Salit.ui.showToast(err.message || 'שגיאה בחיבור לענן');
      } finally {
        btn.disabled = false;
        btn.textContent = 'חבר סנכרון ענן';
      }
    });

    document.getElementById('disconnectCloudBtn').addEventListener('click', () => {
      Salit.store.disconnectFirebase();
      Salit.ui.showToast('החיבור לענן נותק — חזרנו למצב מקומי');
    });

    // Settings Modal events
    document.getElementById('openSettingsBtn').addEventListener('click', () => {
      updateAiBadge();
      Salit.ui.openModal('settingsModal');
    });

    document.getElementById('saveGeminiKeyBtn').addEventListener('click', () => {
      const val = document.getElementById('geminiKeyInput').value.trim();
      if (!val) {
        Salit.ui.showToast('הזינו מפתח API תחילה');
        return;
      }
      Salit.gemini.setApiKey(val);
      document.getElementById('geminiKeyInput').value = '';
      updateAiBadge();
      Salit.ui.showToast('מפתח Gemini AI נשמר ומופעל ✨');
    });

    document.getElementById('clearGeminiKeyBtn').addEventListener('click', () => {
      Salit.gemini.setApiKey('');
      document.getElementById('geminiKeyInput').placeholder = 'AIzaSy...';
      updateAiBadge();
      Salit.ui.showToast('מפתח AI הוסר — עובדים עם המנוע העברי המובנה');
    });

    document.getElementById('exportDataBtn').addEventListener('click', () => {
      const json = Salit.store.exportJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `salit-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      Salit.ui.showToast('קובץ גיבוי הורד למכשיר 💾');
    });

    document.getElementById('loadDemoDataBtn').addEventListener('click', () => {
      Salit.store.loadDemoData();
      Salit.ui.closeAllModals();
      switchView('list');
      Salit.ui.showToast('נטענה רשימה לדוגמה 🛒');
    });

    // PWA Install handling
    global.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      uiState.deferredInstallPrompt = e;
      document.getElementById('installPwaBtn').classList.remove('hidden');
    });

    document.getElementById('installPwaBtn').addEventListener('click', async () => {
      if (!uiState.deferredInstallPrompt) return;
      uiState.deferredInstallPrompt.prompt();
      await uiState.deferredInstallPrompt.userChoice;
      uiState.deferredInstallPrompt = null;
      document.getElementById('installPwaBtn').classList.add('hidden');
    });

    // Detect iOS Safari to show friendly Add to Home Screen instructions
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isIos) {
      document.getElementById('installHintText').textContent =
        'באייפון (Safari): לחצו על כפתור השיתוף למטה (⬆️) ובחרו "הוסף למסך הבית".';
    }
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && global.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function bootstrap() {
    initTheme();
    const invite = Salit.store.init();
    Salit.store.subscribe(renderAll);
    bindEvents();
    updateAiBadge();
    renderAll();
    registerServiceWorker();

    // Ask for user name on first visit
    const snap = Salit.store.getSnapshot();
    if (!snap.user.name) {
      const joinInfo = document.getElementById('welcomeJoinInfo');
      if (invite.joinCode) {
        joinInfo.textContent = `🏠 הצטרפת לרשימה המשותפת של בית ${invite.joinCode}!`;
        joinInfo.classList.remove('hidden');
      }
      Salit.ui.openModal('welcomeModal');
      setTimeout(() => document.getElementById('welcomeNameInput').focus(), 120);
    } else if (invite.joinCode) {
      Salit.ui.showToast(`התחברת לבית המשותף ${invite.joinCode} 🏠`);
    }
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
