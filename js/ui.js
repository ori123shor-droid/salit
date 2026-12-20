(function (global) {
  const Salit = (global.Salit = global.Salit || {});

  const LIST_EMOJIS = ['🛒', '💊', '🌿', '🏠', '🎉', '🥖', '🥩', '👶', '🐾', '✈️', '🧰', '🎁'];

  const collapsedCategories = new Set();

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, actionLabel, onAction) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = `<span>${esc(message)}</span>`;

    if (actionLabel && typeof onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = actionLabel;
      btn.addEventListener('click', () => {
        onAction();
        el.remove();
      });
      el.appendChild(btn);
    }

    container.appendChild(el);
    setTimeout(() => {
      if (el.parentNode) el.remove();
    }, actionLabel ? 5000 : 2800);
  }

  function renderSyncStatus(snapshot) {
    const pill = document.getElementById('syncStatusBtn');
    const label = document.getElementById('syncLabel');
    const tag = document.getElementById('cloudStatusTag');
    const hint = document.getElementById('shareHintText');
    const disconnectBtn = document.getElementById('disconnectCloudBtn');

    pill.classList.remove('cloud', 'syncing');

    if (snapshot.syncStatus === 'cloud') {
      pill.classList.add('cloud');
      label.textContent = 'מסונכרן בענן';
      if (tag) {
        tag.className = 'status-tag cloud';
        tag.textContent = '🟢 סנכרון חי בענן';
      }
      if (hint) {
        hint.textContent = 'קישור ההזמנה כולל את הגדרת הענן — בני הבית רק לוחצים על הקישור ומסתנכרנים מיידית!';
      }
      if (disconnectBtn) disconnectBtn.classList.remove('hidden');
    } else if (snapshot.syncStatus === 'syncing') {
      pill.classList.add('syncing');
      label.textContent = 'מתחבר...';
      if (tag) {
        tag.className = 'status-tag local';
        tag.textContent = '⏳ מתחבר לענן...';
      }
    } else if (snapshot.syncStatus === 'error') {
      label.textContent = 'שגיאת ענן';
      if (tag) {
        tag.className = 'status-tag local';
        tag.textContent = '⚠️ שגיאת חיבור לענן';
      }
      if (disconnectBtn) disconnectBtn.classList.remove('hidden');
    } else {
      label.textContent = 'מצב מקומי';
      if (tag) {
        tag.className = 'status-tag local';
        tag.textContent = 'מצב מקומי';
      }
      if (hint) {
        hint.textContent = 'כרגע הרשימה נשמרת במכשיר זה (ומסתנכרנת בין טאבים). לסנכרון חי בין טלפונים שונים, פתחו למטה "הגדרת סנכרון חי בענן".';
      }
      if (disconnectBtn) disconnectBtn.classList.add('hidden');
    }
  }

  function renderListsBar(snapshot) {
    const bar = document.getElementById('listsBar');
    if (!bar) return;

    const { data, activeListId } = snapshot;
    const html = data.lists
      .map((list) => {
        const remaining = data.items.filter((i) => i.listId === list.id && !i.checked && !i.missing).length;
        const isActive = list.id === activeListId;
        return `
          <button
            type="button"
            class="list-pill ${isActive ? 'active' : ''}"
            data-list-id="${esc(list.id)}"
            role="tab"
            aria-selected="${isActive}"
          >
            <span>${esc(list.icon)}</span>
            <span>${esc(list.name)}</span>
            ${remaining > 0 ? `<span class="pill-count">${remaining}</span>` : ''}
            ${isActive ? `<span class="edit-list-trigger" data-edit-list="${esc(list.id)}" title="ערוך רשימה">✎</span>` : ''}
          </button>
        `;
      })
      .join('');

    bar.innerHTML =
      html +
      `<button type="button" class="list-pill add-list-pill" id="addListBtn">+ רשימה</button>`;
  }

  function renderItemRow(item, showAuthor) {
    const qtyLabel = Salit.parser.formatQuantity(item.quantity, item.unit);
    const hasSubLine = Boolean(item.note || (showAuthor && item.addedBy));

    return `
      <div class="item-row ${item.checked ? 'checked' : ''} ${item.missing ? 'missing' : ''}" data-item-id="${esc(item.id)}">
        <button
          type="button"
          class="item-check"
          data-toggle-item="${esc(item.id)}"
          aria-label="${item.checked ? 'בטל סימון' : 'סמן כנקנה'}"
          aria-pressed="${item.checked}"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
        </button>
        <div class="item-body" data-edit-item="${esc(item.id)}">
          <div class="item-main-line">
            <span class="item-name">${esc(item.name)}</span>
            ${qtyLabel ? `<span class="item-qty-badge">${esc(qtyLabel)}</span>` : ''}
            ${item.missing ? `<span class="missing-badge">⚠️ חסר</span>` : ''}
          </div>
          ${hasSubLine ? `
            <div class="item-sub-line">
              ${item.note ? `<span class="item-note">${esc(item.note)}</span>` : ''}
              ${showAuthor && item.addedBy ? `
                <span class="item-author">
                  <span class="author-dot" style="background:${esc(item.addedByColor || '#0F9D68')}"></span>
                  ${esc(item.addedBy)}
                </span>
              ` : ''}
            </div>
          ` : ''}
        </div>
        <div class="item-actions">
          <button
            type="button"
            class="missing-toggle-btn ${item.missing ? 'active' : ''}"
            data-toggle-missing="${esc(item.id)}"
            title="${item.missing ? 'הסר סימון חסר' : 'סמן כחסר בסופר'}"
            aria-pressed="${Boolean(item.missing)}"
          >
            ${item.missing ? 'חסר ✕' : 'חסר'}
          </button>
          <button type="button" class="mini-icon-btn delete" data-delete-item="${esc(item.id)}" title="מחק פריט" aria-label="מחק פריט">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  function renderActiveList(snapshot, uiState) {
    const container = document.getElementById('itemsContainer');
    const progressText = document.getElementById('progressText');
    const progressFill = document.getElementById('progressFill');
    const clearCheckedBtn = document.getElementById('clearCheckedBtn');
    const remainingBadge = document.getElementById('activeRemainingBadge');

    const items = snapshot.data.items.filter((i) => i.listId === snapshot.activeListId);
    const total = items.length;
    const checkedItems = items.filter((i) => i.checked);
    const missingItems = items.filter((i) => !i.checked && i.missing);
    const uncheckedItems = items.filter((i) => !i.checked && !i.missing);

    remainingBadge.textContent = String(uncheckedItems.length);

    if (total === 0) {
      progressText.textContent = 'הרשימה ריקה — התחילו להוסיף למטה';
      progressFill.style.width = '0%';
      clearCheckedBtn.classList.add('hidden');
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🛒</div>
          <h3>הרשימה מוכנה לפעולה!</h3>
          <p>כתבו בשורה למטה כמה פריטים בבת אחת כמו בצ'אט, הכתיבו בקול, או לחצו על "מתכון" למעלה.</p>
          <div class="quick-examples">
            <button type="button" class="example-chip" data-quick-sample="2 חלב, קוטג', תבנית ביצים, לחם פרוס">+ בסיסיים לבית</button>
            <button type="button" class="example-chip" data-quick-sample="1.5 ק&quot;ג עגבניות, מלפפונים, בצל, 3 אבוקדו, כוסברה">+ ירקות לסלט</button>
            <button type="button" class="example-chip" data-open-demo="1">✨ טען רשימה מלאה לדוגמה</button>
          </div>
        </div>
      `;
      return;
    }

    const pct = Math.round((checkedItems.length / total) * 100);
    const missingSuffix = missingItems.length > 0 ? ` • חסר: ${missingItems.length}` : '';
    if (uncheckedItems.length === 0 && missingItems.length === 0) {
      progressText.textContent = `🎉 כל ${total} הפריטים בעגלה!`;
    } else if (uncheckedItems.length === 0 && missingItems.length > 0) {
      progressText.textContent = `בעגלה: ${checkedItems.length} מתוך ${total}${missingSuffix}`;
    } else {
      progressText.textContent = `בעגלה: ${checkedItems.length} מתוך ${total} (נשארו ${uncheckedItems.length})${missingSuffix}`;
    }
    progressFill.style.width = `${pct}%`;
    clearCheckedBtn.classList.toggle('hidden', checkedItems.length === 0);

    const memberCount = Object.keys(snapshot.data.members || {}).length;
    const showAuthor = memberCount > 0;

    const visibleItems = uiState.hideChecked ? [...uncheckedItems, ...missingItems] : items;
    if (visibleItems.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">✅</div>
          <h3>סיימתם את הקנייה!</h3>
          <p>כל הפריטים סומנו בעגלה. אפשר ללחוץ על "נקה מסומנים" כדי לפנות את הרשימה.</p>
        </div>
      `;
      return;
    }

    const renderMissingCard = () => {
      if (missingItems.length === 0) return '';
      const isMissingCollapsed = collapsedCategories.has('__missing__');
      return `
        <section class="category-card missing-card ${isMissingCollapsed ? 'collapsed' : ''}" data-category-card="__missing__">
          <div class="category-header" data-toggle-cat="__missing__" role="button" tabindex="0">
            <span class="category-title">
              <span class="category-emoji">⚠️</span>
              <span>חסר בסופר</span>
            </span>
            <span class="category-meta">
              <button type="button" class="restore-missing-btn" data-restore-missing="1">החזר לרשימה</button>
              <span>${missingItems.length}</span>
              <span class="category-chevron">▾</span>
            </span>
          </div>
          <div class="category-items">
            ${missingItems.map((it) => renderItemRow(it, showAuthor)).join('')}
          </div>
        </section>
      `;
    };

    if (!uiState.groupByCategory) {
      let html = '';
      if (uncheckedItems.length) {
        html += `<div class="category-card"><div class="category-items">${uncheckedItems.map((it) => renderItemRow(it, showAuthor)).join('')}</div></div>`;
      }
      html += renderMissingCard();
      if (!uiState.hideChecked && checkedItems.length) {
        html += `<div class="checked-divider"><span>בעגלה (${checkedItems.length})</span></div>`;
        html += `<div class="category-card"><div class="category-items">${checkedItems.map((it) => renderItemRow(it, showAuthor)).join('')}</div></div>`;
      }
      container.innerHTML = html;
      return;
    }

    // Group active unchecked items by supermarket department
    const groups = new Map();
    uncheckedItems.forEach((item) => {
      const catId = item.category || 'other';
      if (!groups.has(catId)) groups.set(catId, []);
      groups.get(catId).push(item);
    });

    let html = '';
    Salit.categories.LIST.forEach((cat) => {
      const catItems = groups.get(cat.id);
      if (!catItems || !catItems.length) return;
      const isCollapsed = collapsedCategories.has(cat.id);
      html += `
        <section class="category-card ${isCollapsed ? 'collapsed' : ''}" data-category-card="${esc(cat.id)}">
          <button type="button" class="category-header" data-toggle-cat="${esc(cat.id)}">
            <span class="category-title">
              <span class="category-emoji">${cat.emoji}</span>
              <span>${esc(cat.name)}</span>
            </span>
            <span class="category-meta">
              <span>${catItems.length}</span>
              <span class="category-chevron">▾</span>
            </span>
          </button>
          <div class="category-items">
            ${catItems.map((it) => renderItemRow(it, showAuthor)).join('')}
          </div>
        </section>
      `;
    });

    html += renderMissingCard();

    if (!uiState.hideChecked && checkedItems.length > 0) {
      const isCheckedCollapsed = collapsedCategories.has('__checked__');
      html += `
        <section class="category-card ${isCheckedCollapsed ? 'collapsed' : ''}" data-category-card="__checked__">
          <button type="button" class="category-header" data-toggle-cat="__checked__">
            <span class="category-title">
              <span class="category-emoji">✅</span>
              <span>כבר בעגלה</span>
            </span>
            <span class="category-meta">
              <span>${checkedItems.length}</span>
              <span class="category-chevron">▾</span>
            </span>
          </button>
          <div class="category-items">
            ${checkedItems.map((it) => renderItemRow(it, showAuthor)).join('')}
          </div>
        </section>
      `;
    }

    container.innerHTML = html;
  }

  function renderFrequentView(snapshot, query) {
    const container = document.getElementById('frequentContainer');
    if (!container) return;

    const q = Salit.categories.normalizeHe(query || '');
    const activeNames = new Set(
      snapshot.data.items
        .filter((i) => i.listId === snapshot.activeListId && !i.checked)
        .map((i) => Salit.categories.normalizeHe(i.name))
    );

    const historyArr = Object.values(snapshot.data.history || {})
      .sort((a, b) => b.count - a.count || b.lastUsedAt - a.lastUsedAt)
      .filter((h) => !q || Salit.categories.normalizeHe(h.name).includes(q));

    const historyNorms = new Set(historyArr.map((h) => Salit.categories.normalizeHe(h.name)));

    const starterArr = Salit.categories.STARTER_FREQUENT.filter((s) => {
      const norm = Salit.categories.normalizeHe(s.name);
      if (historyNorms.has(norm)) return false;
      return !q || norm.includes(q);
    });

    let html = '';

    if (historyArr.length > 0) {
      html += `
        <div class="frequent-section">
          <h3>⭐ המוצרים הקבועים שלכם (הקישו להוספה מהירה)</h3>
          <div class="frequent-chips">
            ${historyArr
              .slice(0, 36)
              .map((h) => {
                const inList = activeNames.has(Salit.categories.normalizeHe(h.name));
                const cat = Salit.categories.getCategoryById(h.category);
                return `
                  <button type="button" class="freq-chip ${inList ? 'in-list' : ''}" data-freq-add="${esc(h.name)}" data-freq-cat="${esc(h.category)}" data-freq-unit="${esc(h.defaultUnit || '')}">
                    <span>${cat.emoji}</span>
                    <span>${esc(h.name)}</span>
                    <span class="freq-badge">${inList ? '✓ ברשימה' : `×${h.count}`}</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (starterArr.length > 0) {
      html += `
        <div class="frequent-section">
          <h3>🛒 מוצרים נפוצים בישראל</h3>
          <div class="frequent-chips">
            ${starterArr
              .map((s) => {
                const inList = activeNames.has(Salit.categories.normalizeHe(s.name));
                const cat = Salit.categories.getCategoryById(s.category);
                return `
                  <button type="button" class="freq-chip ${inList ? 'in-list' : ''}" data-freq-add="${esc(s.name)}" data-freq-cat="${esc(s.category)}">
                    <span>${cat.emoji}</span>
                    <span>${esc(s.name)}</span>
                    ${inList ? '<span class="freq-badge">✓ ברשימה</span>' : ''}
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
    }

    if (!html) {
      html = `
        <div class="empty-state">
          <div class="empty-icon">🔍</div>
          <h3>לא נמצא מוצר תואם</h3>
          <p>אפשר פשוט להוסיף "${esc(query)}" ישירות בשורה למטה.</p>
        </div>
      `;
    }

    container.innerHTML = html;
  }

  function renderCouponPreviewList(drafts) {
    const header = document.getElementById('couponPreviewHeader');
    const listEl = document.getElementById('couponPreviewList');
    const saveBtn = document.getElementById('saveCouponBtn');
    if (!listEl) return;

    const count = drafts.length;
    header.textContent =
      count === 1
        ? '✅ זוהה קופון אחד (אפשר לערוך לפני שמירה):'
        : `✅ זוהו ${count} קופונים נפרדים (אפשר לערוך לפני שמירה):`;
    saveBtn.textContent =
      count === 1
        ? 'שמור קופון לרשימה המשותפת'
        : `שמור ${count} קופונים לרשימה המשותפת`;
    saveBtn.disabled = count === 0;

    listEl.innerHTML = drafts
      .map(
        (d, idx) => `
          <div class="coupon-preview-item" data-draft-idx="${idx}">
            <div class="coupon-preview-item-head">
              <span>🎟️ קופון ${count > 1 ? `#${idx + 1}` : ''}</span>
              ${count > 1 ? `<button type="button" class="link-btn danger-text" data-remove-draft="${idx}">הסר ✕</button>` : ''}
            </div>
            <div class="form-row">
              <div class="form-group compact flex-1">
                <label>חנות / רשת</label>
                <input type="text" data-draft-field="store" value="${esc(d.store)}" placeholder="קרפור, שופרסל..." />
              </div>
              <div class="form-group compact flex-1">
                <label>תוקף</label>
                <input type="text" dir="ltr" data-draft-field="expiry" value="${esc(d.expiry)}" placeholder="12/31" />
              </div>
            </div>
            <div class="form-group compact">
              <label>ההטבה / שווי</label>
              <input type="text" data-draft-field="summary" value="${esc(d.summary)}" placeholder="תו קנייה בשווי 240 ₪" />
            </div>
            <div class="form-row">
              <div class="form-group compact flex-1">
                <label>קוד קופון</label>
                <input type="text" dir="ltr" data-draft-field="code" value="${esc(d.code)}" placeholder="9376-7601-..." />
              </div>
              <div class="form-group compact" style="width: 110px;">
                <label>CVV</label>
                <input type="text" dir="ltr" data-draft-field="cvv" value="${esc(d.cvv || '')}" placeholder="200" />
              </div>
            </div>
          </div>
        `
      )
      .join('');
  }

  function renderCouponCard(c) {
    const exp = Salit.coupons.getExpiryStatus(c.expiry);
    const isExpired = exp.state === 'expired' && !c.used;
    const safeLink = /^https?:\/\//i.test(c.link || '') ? c.link : '';

    return `
      <article class="coupon-card ${c.used ? 'used' : ''} ${isExpired ? 'expired' : ''}">
        <div class="coupon-card-top">
          <span class="coupon-store-pill">🏪 ${esc(c.store)}</span>
          ${exp.label ? `<span class="coupon-expiry-pill ${exp.state === 'soon' ? 'soon' : exp.state === 'expired' ? 'expired' : ''}">📅 ${esc(exp.label)}</span>` : ''}
        </div>
        <div class="coupon-summary">${esc(c.summary)}</div>
        ${c.code ? `
          <div class="coupon-code-bar">
            <span class="coupon-code-val">${esc(c.code)}</span>
            <button type="button" class="copy-code-btn" data-copy-coupon-code="${esc(c.code)}">העתק קוד</button>
          </div>
        ` : ''}
        ${c.cvv ? `
          <div class="coupon-meta-strip">
            <button type="button" class="coupon-cvv-pill" data-copy-coupon-code="${esc(c.cvv)}" title="לחץ להעתקת CVV">CVV: ${esc(c.cvv)}</button>
            ${c.expiry ? `<span class="coupon-expiry-pill">תוקף כרטיס: ${esc(c.expiry)}</span>` : ''}
          </div>
        ` : ''}
        <div class="coupon-card-footer">
          <span class="item-author">
            <span class="author-dot" style="background:${esc(c.addedByColor || '#0F9D68')}"></span>
            ${esc(c.addedBy || 'אני')}
          </span>
          <div class="coupon-footer-actions">
            ${safeLink ? `<a class="chip-btn" href="${esc(safeLink)}" target="_blank" rel="noopener">פתח קישור 🔗</a>` : ''}
            <button type="button" class="chip-btn ${c.used ? 'active' : ''}" data-toggle-coupon-used="${esc(c.id)}">
              ${c.used ? 'החזר לפעיל' : 'סמן כמומש ✓'}
            </button>
            <button type="button" class="mini-icon-btn delete" data-delete-coupon="${esc(c.id)}" title="מחק קופון" aria-label="מחק קופון">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function renderCouponsView(snapshot) {
    const container = document.getElementById('couponsContainer');
    const badge = document.getElementById('activeCouponsBadge');
    const coupons = snapshot.data.coupons || [];
    const active = coupons.filter((c) => !c.used);
    const used = coupons.filter((c) => c.used);

    if (badge) {
      badge.textContent = String(active.length);
      badge.classList.toggle('hidden', active.length === 0);
    }

    if (!container) return;

    if (coupons.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🎟️</div>
          <h3>עדיין אין קופונים שמורים</h3>
          <p>הדביקו למעלה הודעת SMS או וואטסאפ של קופון — האפליקציה תסנן רק את החלק החשוב ותשתף עם כל בני הבית לקופה.</p>
        </div>
      `;
      return;
    }

    let html = '';
    if (active.length) {
      html += active.map(renderCouponCard).join('');
    }
    if (used.length) {
      html += `<div class="checked-divider"><span>קופונים שמומשו (${used.length})</span></div>`;
      html += used.map(renderCouponCard).join('');
    }
    container.innerHTML = html;
  }

  function renderParsePreview(parsedItems) {
    const preview = document.getElementById('parsePreview');
    if (!preview) return;
    if (!parsedItems || parsedItems.length <= 1) {
      preview.classList.add('hidden');
      preview.innerHTML = '';
      return;
    }

    preview.classList.remove('hidden');
    preview.innerHTML = parsedItems
      .map((item) => {
        const cat = Salit.categories.getCategoryById(item.category);
        const qty = Salit.parser.formatQuantity(item.quantity, item.unit);
        return `<span class="preview-chip">${cat.emoji} ${esc(item.name)}${qty ? ' ' + esc(qty) : ''}</span>`;
      })
      .join('');
  }

  function renderCategoryGrid(selectedId) {
    const grid = document.getElementById('editCategoryGrid');
    if (!grid) return;
    grid.innerHTML = Salit.categories.LIST.map(
      (c) => `
        <button type="button" class="cat-option ${c.id === selectedId ? 'selected' : ''}" data-pick-cat="${c.id}">
          <span>${c.emoji}</span>
          <span>${esc(c.name)}</span>
        </button>
      `
    ).join('');
  }

  function renderEmojiPicker(selectedEmoji) {
    const picker = document.getElementById('listIconPicker');
    if (!picker) return;
    picker.innerHTML = LIST_EMOJIS.map(
      (e) => `<button type="button" class="emoji-option ${e === selectedEmoji ? 'selected' : ''}" data-pick-emoji="${e}">${e}</button>`
    ).join('');
  }

  function renderShareModal(snapshot) {
    document.getElementById('profileNameInput').value = snapshot.user.name || '';
    document.getElementById('householdCodeDisplay').textContent = snapshot.householdCode;

    const membersEl = document.getElementById('membersList');
    const members = Object.values(snapshot.data.members || {});
    if (members.length) {
      membersEl.innerHTML = members
        .map(
          (m) => `
            <span class="member-pill">
              <span class="author-dot" style="background:${esc(m.color || '#0F9D68')}"></span>
              ${esc(m.name)}
            </span>
          `
        )
        .join('');
    } else {
      membersEl.innerHTML = '<span class="hint-text">הזמינו בני בית כדי לראות אותם כאן</span>';
    }
  }

  function renderRecipeReview(ingredients) {
    const listEl = document.getElementById('recipeIngredientsList');
    const summaryEl = document.getElementById('recipeSummaryText');
    const confirmBtn = document.getElementById('confirmRecipeAddBtn');

    const selectedCount = ingredients.filter((i) => i.selected).length;
    summaryEl.textContent = `זוהו ${ingredients.length} מצרכים`;
    confirmBtn.textContent = selectedCount > 0 ? `הוסף ${selectedCount} מצרכים לרשימה` : 'בחר לפחות מצרך אחד';
    confirmBtn.disabled = selectedCount === 0;

    listEl.innerHTML = ingredients
      .map((item, idx) => {
        const cat = Salit.categories.getCategoryById(item.category);
        const qty = Salit.parser.formatQuantity(item.quantity, item.unit);
        return `
          <label class="recipe-item">
            <input type="checkbox" data-recipe-idx="${idx}" ${item.selected ? 'checked' : ''} />
            <div class="recipe-item-info">
              <span class="recipe-item-title">${cat.emoji} ${esc(item.name)} ${qty ? `(${esc(qty)})` : ''}</span>
              <span class="recipe-item-meta">
                <span>${esc(cat.name)}</span>
                ${item.isStaple ? '<span>• מוצר בסיס במזווה</span>' : ''}
              </span>
            </div>
            ${item.alreadyInCart ? '<span class="already-badge">כבר בעגלה</span>' : item.alreadyInList ? '<span class="already-badge">כבר ברשימה</span>' : ''}
          </label>
        `;
      })
      .join('');
  }

  function toggleCategoryCollapse(catId) {
    if (collapsedCategories.has(catId)) collapsedCategories.delete(catId);
    else collapsedCategories.add(catId);
  }

  function openModal(modalId) {
    const backdrop = document.getElementById('modalBackdrop');
    document.querySelectorAll('.modal-sheet').forEach((m) => m.classList.add('hidden'));
    const modal = document.getElementById(modalId);
    if (!modal) return;
    backdrop.classList.remove('hidden');
    modal.classList.remove('hidden');
  }

  function closeAllModals() {
    document.getElementById('modalBackdrop').classList.add('hidden');
    document.querySelectorAll('.modal-sheet').forEach((m) => m.classList.add('hidden'));
  }

  Salit.ui = {
    esc,
    showToast,
    renderSyncStatus,
    renderListsBar,
    renderActiveList,
    renderFrequentView,
    renderCouponsView,
    renderCouponPreviewList,
    renderParsePreview,
    renderCategoryGrid,
    renderEmojiPicker,
    renderShareModal,
    renderRecipeReview,
    toggleCategoryCollapse,
    openModal,
    closeAllModals
  };
})(window);
