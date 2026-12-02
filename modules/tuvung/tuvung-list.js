import {
  LEVEL_CONFIG,
  clampLevel,
  calcNextReviewAt,
  isLeech,
  renderLevelOptions,
  renderLevelBadge,
  renderWrongBadge,
  getReviewTimeStatus,
  escapeHTML,
  createId
} from '../../js/srs.js';
import {
  openCrudModal,
  closeCrudModal,
  openQuickViewModal,
  closeQuickViewModal,
  openConfirmModal,
  openQuickLevelMenu,
  showToast
} from '../../js/ui.js';
import {
  getVocabList,
  saveVocabList,
  syncBidirectionalLinks
} from './tuvung-data.js';
import { VocabIO } from './tuvung-io.js';
import { TuVungReadingModule } from './tuvung-reading.js';

export const TuVungListModule = {
  title: 'Từ vựng / Danh sách',
  searchQuery: '',
  levelFilter: 'all', // 'all', 'due', 'leech', hoặc '0'..'9'
  expandedIds: new Set(),
  selectedIds: new Set(),
  qvHistoryStack: [],
  qvCurrentId: null,
  highlightTimer: null,

  mount(container, navigateTo) {
    this.container = container;
    this.navigateTo = navigateTo;
    this.render();
  },

  unmount() {
    clearTimeout(this.highlightTimer);
  },

  openQuickView(vocabId, isChained = false) {
    const allList = getVocabList();
    if (!allList.some((x) => x.id === vocabId)) {
      showToast('Từ được liên kết không còn trong danh sách!');
      return;
    }

    if (isChained && this.qvCurrentId && this.qvCurrentId !== vocabId) {
      this.qvHistoryStack.push(this.qvCurrentId);
    } else if (!isChained) {
      this.qvHistoryStack = [];
    }

    this.renderQuickView(vocabId);
  },

  renderQuickView(vocabId) {
    const allList = getVocabList();
    const vocabMap = new Map(allList.map((x) => [x.id, x]));
    const item = vocabMap.get(vocabId);

    if (!item) {
      closeQuickViewModal();
      return;
    }

    this.qvCurrentId = vocabId;
    const timeStatus = getReviewTimeStatus(item);
    const synLinked = (item.synonymIds || [])
      .map((id) => vocabMap.get(id))
      .filter(Boolean);
    const antLinked = (item.antonymIds || [])
      .map((id) => vocabMap.get(id))
      .filter(Boolean);

    const renderQvChips = (arr, type) =>
      arr
        .map(
          (target) => `
        <button type="button" class="vocab-link-chip ${type}" data-qv-chain-id="${target.id}">
          <span>🔗 ${escapeHTML(target.kanji || target.reading)}</span>
          ${target.kanji && target.reading ? `<span class="chip-sub">(${escapeHTML(target.reading)})</span>` : ''}
        </button>
      `
        )
        .join('');

    const bodyHtml = `
      ${
        this.qvHistoryStack.length > 0
          ? `
        <div>
          <span class="qv-trail">
            🧭 Đang xem dây chuyền (${this.qvHistoryStack.length + 1} bước)
          </span>
        </div>
      `
          : ''
      }

      <div class="qv-hero">
        <div class="qv-top-row">
          <div>
            ${
              item.kanji
                ? `<span class="qv-kanji">${escapeHTML(item.kanji)}</span>${item.reading ? `<span class="qv-reading">${escapeHTML(item.reading)}</span>` : ''}`
                : `<span class="qv-kanji">${escapeHTML(item.reading)}</span>`
            }
            ${item.pos ? `<div class="vocab-pos" style="margin-top: 4px;">${escapeHTML(item.pos)}</div>` : ''}
          </div>
          <div>${renderLevelBadge(item.level)}</div>
        </div>

        <div class="vocab-meaning" style="margin-top: 10px; font-weight: 600;">
          ${escapeHTML(item.meaning)}
        </div>

        <div class="study-meta-row">
          <span class="review-timer ${timeStatus.cls}">${timeStatus.text}</span>
          ${renderWrongBadge(item)}
        </div>
      </div>

      ${
        item.extra
          ? `
        <div class="detail-box extra">
          <div class="detail-title">💡 Mở rộng</div>
          <div class="multiline-text">${escapeHTML(item.extra)}</div>
        </div>
      `
          : ''
      }

      ${
        synLinked.length > 0 || item.synonyms
          ? `
        <div class="detail-box syn">
          <div class="detail-title">≈ Đồng nghĩa</div>
          ${synLinked.length > 0 ? `<div class="link-chip-row">${renderQvChips(synLinked, 'syn')}</div>` : ''}
          ${item.synonyms ? `<div class="multiline-text">${escapeHTML(item.synonyms)}</div>` : ''}
        </div>
      `
          : ''
      }

      ${
        antLinked.length > 0 || item.antonyms
          ? `
        <div class="detail-box ant">
          <div class="detail-title">⇄ Trái nghĩa</div>
          ${antLinked.length > 0 ? `<div class="link-chip-row">${renderQvChips(antLinked, 'ant')}</div>` : ''}
          ${item.antonyms ? `<div class="multiline-text">${escapeHTML(item.antonyms)}</div>` : ''}
        </div>
      `
          : ''
      }
    `;

    openQuickViewModal({
      title: '🔗 Xem nhanh từ liên kết',
      bodyHtml,
      showBack: this.qvHistoryStack.length > 0,
      onBack: () => {
        if (this.qvHistoryStack.length === 0) return;
        const prevId = this.qvHistoryStack.pop();
        this.renderQuickView(prevId);
      },
      onJump: () => {
        const targetId = this.qvCurrentId;
        closeQuickViewModal();
        if (targetId) this.jumpToCard(targetId);
      },
      onClose: () => {
        this.qvHistoryStack = [];
        this.qvCurrentId = null;
      },
      afterRender: (bodyEl) => {
        bodyEl.querySelectorAll('[data-qv-chain-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.openQuickView(btn.dataset.qvChainId, true);
          });
        });
      }
    });
  },

  jumpToCard(targetId) {
    if (!this.container) return;

    let targetEl = this.container.querySelector(`.study-card[data-id="${targetId}"]`);
    if (!targetEl && (this.searchQuery || this.levelFilter !== 'all')) {
      this.searchQuery = '';
      this.levelFilter = 'all';
    }

    this.expandedIds.add(targetId);
    this.render();

    targetEl = this.container.querySelector(`.study-card[data-id="${targetId}"]`);
    if (!targetEl) {
      showToast('Không tìm thấy thẻ mục tiêu trong danh sách!');
      return;
    }

    targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    targetEl.classList.remove('highlight-pulse');
    void targetEl.offsetWidth;
    targetEl.classList.add('highlight-pulse');

    clearTimeout(this.highlightTimer);
    this.highlightTimer = setTimeout(() => {
      targetEl.classList.remove('highlight-pulse');
    }, 2400);
  },

  openFormModal(editItem = null) {
    const isEdit = Boolean(editItem);
    const allVocab = getVocabList();
    const vocabMap = new Map(allVocab.map((x) => [x.id, x]));

    const item = editItem || {
      id: null,
      kanji: '',
      reading: '',
      pos: '',
      meaning: '',
      extra: '',
      synonyms: '',
      synonymIds: [],
      antonyms: '',
      antonymIds: [],
      level: 0,
      nextReviewAt: Date.now(),
      correctCount: 0,
      wrongCount: 0
    };

    const selectedSynIds = [...(item.synonymIds || [])].filter((id) => vocabMap.has(id));
    const selectedAntIds = [...(item.antonymIds || [])].filter((id) => vocabMap.has(id));

    openCrudModal({
      title: isEdit ? '✏️ Chỉnh sửa từ vựng' : '➕ Thêm từ vựng mới',
      bodyHtml: `
        <div class="form-row-2">
          <div class="form-field">
            <label class="form-label">
              <span>Kanji</span>
              <span class="form-hint">Không bắt buộc</span>
            </label>
            <input class="form-input" name="kanji" placeholder="VD: 感覚 (để trống nếu chỉ có Kana)" value="${escapeHTML(item.kanji)}">
          </div>
          <div class="form-field">
            <label class="form-label">
              <span>Cách đọc (Kana)</span>
              <span class="form-hint">Dùng cho luyện đọc</span>
            </label>
            <input class="form-input" name="reading" placeholder="VD: かんかく" value="${escapeHTML(item.reading)}">
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-field">
            <label class="form-label">Loại từ</label>
            <input class="form-input" name="pos" placeholder="VD: Danh từ / Động từ nhóm 3" value="${escapeHTML(item.pos)}">
          </div>
          <div class="form-field">
            <label class="form-label">
              <span>Cấp độ (Lv)</span>
              <span class="form-hint">Mặc định Lv 0</span>
            </label>
            <select class="form-select" name="level">
              ${renderLevelOptions(item.level)}
            </select>
          </div>
        </div>

        ${
          isEdit && (item.wrongCount || 0) > 0
            ? `
          <div class="quiz-option-row" style="margin: 0;">
            <span>📊 Đã ghi nhận sai <strong>${item.wrongCount} lần</strong> (đúng ${item.correctCount || 0} lần)</span>
            <label class="quiz-checkbox-label" style="margin-left: auto;">
              <input type="checkbox" name="resetWrong" value="1">
              <span>Đặt lại số lần sai về 0</span>
            </label>
          </div>
        `
            : ''
        }

        <div class="form-field">
          <label class="form-label">
            <span>Ý nghĩa *</span>
            <span class="form-hint">Nhấn Enter để xuống dòng</span>
          </label>
          <textarea class="form-textarea" name="meaning" required placeholder="VD: Cảm giác (qua các giác quan), độ nhạy bén">${escapeHTML(item.meaning)}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>💡 Mở rộng (mẹo nhớ, cụm từ, ghi chú)</span>
            <span class="form-hint">Enter xuống dòng • Thu gọn trên thẻ</span>
          </label>
          <textarea class="form-textarea" name="extra" placeholder="Nhập cụm từ mở rộng hoặc mẹo nhớ nhanh...">${escapeHTML(item.extra)}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>≈ Đồng nghĩa</span>
            <span class="form-hint">Liên kết từ trong kho &amp;/hoặc gõ ghi chú tự do</span>
          </label>
          <div class="link-picker-box syn" data-picker="syn">
            <div class="link-chip-row" id="picker-chips-syn"></div>
            <div class="picker-search-wrap">
              <input
                type="text"
                class="picker-search-input"
                id="picker-input-syn"
                placeholder="🔍 Tìm từ trong danh sách để liên kết đồng nghĩa..."
                autocomplete="off"
              >
              <div class="picker-dropdown" id="picker-dropdown-syn"></div>
            </div>
            <textarea class="form-textarea" style="min-height: 58px;" name="synonyms" placeholder="Ghi chú đồng nghĩa tự do (Enter xuống dòng)...">${escapeHTML(item.synonyms)}</textarea>
          </div>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>⇄ Trái nghĩa</span>
            <span class="form-hint">Liên kết từ trong kho &amp;/hoặc gõ ghi chú tự do</span>
          </label>
          <div class="link-picker-box ant" data-picker="ant">
            <div class="link-chip-row" id="picker-chips-ant"></div>
            <div class="picker-search-wrap">
              <input
                type="text"
                class="picker-search-input"
                id="picker-input-ant"
                placeholder="🔍 Tìm từ trong danh sách để liên kết trái nghĩa..."
                autocomplete="off"
              >
              <div class="picker-dropdown" id="picker-dropdown-ant"></div>
            </div>
            <textarea class="form-textarea" style="min-height: 58px;" name="antonyms" placeholder="Ghi chú trái nghĩa tự do (Enter xuống dòng)...">${escapeHTML(item.antonyms)}</textarea>
          </div>
        </div>

        <div class="bidirectional-switch-box">
          <div class="switch-info">
            <span class="switch-title">🔁 Tự động liên kết 2 chiều</span>
            <span class="switch-desc">Mặc định tắt (1 chiều). Bật để các từ được chọn tự động gắn ngược lại từ này.</span>
          </div>
          <label class="toggle-switch" title="Bật/tắt liên kết 2 chiều">
            <input type="checkbox" name="bidirectional" value="1">
            <span class="toggle-slider"></span>
          </label>
        </div>
      `,
      afterRender: (bodyEl) => {
        const setupPicker = (type, idList) => {
          const chipsWrap = bodyEl.querySelector(`#picker-chips-${type}`);
          const inputEl = bodyEl.querySelector(`#picker-input-${type}`);
          const dropdownEl = bodyEl.querySelector(`#picker-dropdown-${type}`);

          const renderChips = () => {
            if (idList.length === 0) {
              chipsWrap.innerHTML = '';
              chipsWrap.style.display = 'none';
              return;
            }
            chipsWrap.style.display = 'flex';
            chipsWrap.innerHTML = idList
              .map((id) => {
                const target = vocabMap.get(id);
                if (!target) return '';
                return `
                  <span class="vocab-link-chip ${type}">
                    <span>🔗 ${escapeHTML(target.kanji || target.reading)}</span>
                    ${target.kanji && target.reading ? `<span class="chip-sub">(${escapeHTML(target.reading)})</span>` : ''}
                    <button type="button" class="chip-remove" data-remove-id="${id}" title="Gỡ liên kết">×</button>
                  </span>
                `;
              })
              .join('');

            chipsWrap.querySelectorAll('[data-remove-id]').forEach((btn) => {
              btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const idx = idList.indexOf(btn.dataset.removeId);
                if (idx !== -1) idList.splice(idx, 1);
                renderChips();
                if (dropdownEl.classList.contains('open')) renderDropdown();
              });
            });
          };

          const renderDropdown = () => {
            const q = inputEl.value.trim().toLowerCase();
            const candidates = allVocab.filter((v) => {
              if (v.id === item.id) return false;
              if (idList.includes(v.id)) return false;
              if (!q) return true;
              return [v.kanji, v.reading, v.meaning]
                .join(' ')
                .toLowerCase()
                .includes(q);
            });

            if (candidates.length === 0) {
              dropdownEl.innerHTML = `<div class="picker-empty">Không tìm thấy từ phù hợp trong danh sách</div>`;
            } else {
              dropdownEl.innerHTML = candidates
                .slice(0, 12)
                .map(
                  (v) => `
                  <button type="button" class="picker-option" data-pick-id="${v.id}">
                    <span>
                      <span class="picker-option-main">${escapeHTML(v.kanji || v.reading)}</span>
                      ${v.kanji && v.reading ? `<span class="picker-option-reading">${escapeHTML(v.reading)}</span>` : ''}
                    </span>
                    <span class="picker-option-meaning">${escapeHTML(v.meaning)}</span>
                  </button>
                `
                )
                .join('');

              dropdownEl.querySelectorAll('[data-pick-id]').forEach((optBtn) => {
                optBtn.addEventListener('click', (e) => {
                  e.preventDefault();
                  const chosenId = optBtn.dataset.pickId;
                  if (!idList.includes(chosenId)) {
                    idList.push(chosenId);
                  }
                  inputEl.value = '';
                  renderChips();
                  dropdownEl.classList.remove('open');
                });
              });
            }

            dropdownEl.classList.add('open');
          };

          inputEl.addEventListener('focus', renderDropdown);
          inputEl.addEventListener('input', renderDropdown);
          renderChips();
        };

        setupPicker('syn', selectedSynIds);
        setupPicker('ant', selectedAntIds);

        bodyEl.addEventListener('click', (e) => {
          if (!e.target.closest('.picker-search-wrap')) {
            bodyEl.querySelectorAll('.picker-dropdown.open').forEach((dd) => {
              dd.classList.remove('open');
            });
          }
        });
      },
      onSubmit: (formData) => {
        const kanji = formData.get('kanji').trim();
        const reading = formData.get('reading').trim();
        const meaning = formData.get('meaning').trim();

        if (!kanji && !reading) {
          showToast('⚠️ Hãy nhập ít nhất Kanji hoặc Cách đọc!');
          return;
        }
        if (!meaning) return;

        const newLevel = clampLevel(formData.get('level'));
        const levelChanged = !isEdit || clampLevel(item.level) !== newLevel;
        const nextReviewAt = levelChanged
          ? calcNextReviewAt(newLevel)
          : item.nextReviewAt;
        const resetWrong = formData.get('resetWrong') === '1';
        const isBidirectional = formData.get('bidirectional') === '1';

        let list = getVocabList();
        const payload = {
          id: isEdit ? item.id : createId('tv'),
          kanji,
          reading,
          pos: formData.get('pos').trim(),
          meaning,
          extra: formData.get('extra').trim(),
          synonyms: formData.get('synonyms').trim(),
          synonymIds: [...selectedSynIds],
          antonyms: formData.get('antonyms').trim(),
          antonymIds: [...selectedAntIds],
          level: newLevel,
          nextReviewAt,
          correctCount: isEdit ? item.correctCount || 0 : 0,
          wrongCount: isEdit ? (resetWrong ? 0 : item.wrongCount || 0) : 0
        };

        if (isEdit) {
          const idx = list.findIndex((x) => x.id === item.id);
          if (idx !== -1) list[idx] = payload;
        } else {
          // Từ mới thêm trực tiếp trên web xếp xuống cuối danh sách (d, c, b, a -> e -> j)
          list.push(payload);
        }

        if (isBidirectional && (selectedSynIds.length > 0 || selectedAntIds.length > 0)) {
          list = syncBidirectionalLinks(list, payload.id, selectedSynIds, selectedAntIds);
        }

        saveVocabList(list);
        closeCrudModal();

        if (isEdit) {
          showToast(
            resetWrong
              ? 'Đã cập nhật & đặt lại số lần sai!'
              : isBidirectional
                ? 'Đã cập nhật từ vựng (đồng bộ liên kết 2 chiều)!'
                : 'Đã cập nhật từ vựng!'
          );
        } else {
          showToast(
            isBidirectional
              ? 'Đã thêm từ vựng mới vào cuối danh sách (liên kết 2 chiều)!'
              : 'Đã thêm từ vựng mới vào cuối danh sách!'
          );
        }

        this.render();
      }
    });
  },

  render() {
    const allItems = getVocabList();
    const vocabMap = new Map(allItems.map((x) => [x.id, x]));

    // Tự dọn các ID đã bị xóa khỏi danh sách đang chọn
    for (const id of [...this.selectedIds]) {
      if (!vocabMap.has(id)) this.selectedIds.delete(id);
    }

    const q = this.searchQuery.trim().toLowerCase();
    const leechCount = allItems.filter((i) => isLeech(i)).length;

    const filtered = allItems.filter((item) => {
      const lv = clampLevel(item.level);
      if (this.levelFilter === 'due' && !getReviewTimeStatus(item).isDue) return false;
      if (this.levelFilter === 'leech' && !isLeech(item)) return false;
      if (
        !['all', 'due', 'leech'].includes(this.levelFilter) &&
        String(lv) !== this.levelFilter
      ) {
        return false;
      }
      if (!q) return true;

      const linkedWordsText = [
        ...(item.synonymIds || []),
        ...(item.antonymIds || [])
      ]
        .map((id) => vocabMap.get(id))
        .filter(Boolean)
        .map((v) => `${v.kanji} ${v.reading}`)
        .join(' ');

      return [
        item.kanji,
        item.reading,
        item.pos,
        item.meaning,
        item.extra,
        item.synonyms,
        item.antonyms,
        linkedWordsText
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    const hasAnyDetails = (i) =>
      Boolean(
        i.extra ||
          i.synonyms ||
          i.antonyms ||
          (i.synonymIds && i.synonymIds.length > 0) ||
          (i.antonymIds && i.antonymIds.length > 0)
      );

    const expandableItems = filtered.filter(hasAnyDetails);
    const allExpanded =
      expandableItems.length > 0 &&
      expandableItems.every((i) => this.expandedIds.has(i.id));

    // Cách A: Chọn tất cả / Bỏ chọn chỉ tác động lên các từ đang hiển thị (filtered)
    const allVisibleSelected =
      filtered.length > 0 && filtered.every((i) => this.selectedIds.has(i.id));

    const renderLinkChips = (ids = [], type) => {
      const linked = ids.map((id) => vocabMap.get(id)).filter(Boolean);
      if (linked.length === 0) return '';
      return `
        <div class="link-chip-row">
          ${linked
            .map(
              (target) => `
            <button type="button" class="vocab-link-chip ${type}" data-qv-open-id="${target.id}" title="Bấm để xem nhanh từ này">
              <span>🔗 ${escapeHTML(target.kanji || target.reading)}</span>
              ${target.kanji && target.reading ? `<span class="chip-sub">(${escapeHTML(target.reading)})</span>` : ''}
            </button>
          `
            )
            .join('')}
        </div>
      `;
    };

    const cardsHtml =
      filtered.length === 0
        ? `<div class="shell-card empty-state">Chưa có từ vựng nào${allItems.length > 0 ? ' khớp bộ lọc hiện tại' : ''}. Hãy bấm <strong>➕ Thêm từ vựng</strong> hoặc <strong>📥 Nhập file</strong> nhé!</div>`
        : filtered
            .map((item) => {
              const hasSyn = Boolean(
                item.synonyms || (item.synonymIds && item.synonymIds.length > 0)
              );
              const hasAnt = Boolean(
                item.antonyms || (item.antonymIds && item.antonymIds.length > 0)
              );
              const tags = [];
              if (item.extra) tags.push('💡 Mở rộng');
              if (hasSyn) tags.push('≈ Đồng nghĩa');
              if (hasAnt) tags.push('⇄ Trái nghĩa');

              const hasDetails = tags.length > 0;
              const isExpanded = this.expandedIds.has(item.id);
              const isChecked = this.selectedIds.has(item.id);
              const timeStatus = getReviewTimeStatus(item);
              const leechFlag = isLeech(item);
              const lv = clampLevel(item.level);
              const lvText = lv === 9 ? 'Lv 9 ★' : `Lv ${lv}`;

              const headHtml = item.kanji
                ? `<span class="vocab-kanji">${escapeHTML(item.kanji)}</span>
                   ${item.reading ? `<span class="vocab-reading">${escapeHTML(item.reading)}</span>` : ''}`
                : `<span class="vocab-kanji">${escapeHTML(item.reading)}</span>`;

              return `
                <article class="study-card ${isExpanded ? 'expanded' : ''} ${leechFlag ? 'is-leech-card' : ''}" data-id="${item.id}">
                  <div class="study-card-main">
                    <label class="item-check-label" title="Chọn từ này">
                      <input type="checkbox" class="item-checkbox" data-check-id="${item.id}" ${isChecked ? 'checked' : ''}>
                    </label>

                    <div class="study-card-body">
                      <div class="vocab-head">${headHtml}</div>
                      ${item.pos ? `<div class="vocab-pos">${escapeHTML(item.pos)}</div>` : ''}
                      <div class="vocab-meaning">${escapeHTML(item.meaning)}</div>

                      <div class="study-meta-row">
                        <span class="review-timer ${timeStatus.cls}">${timeStatus.text}</span>
                        ${renderWrongBadge(item)}
                        ${
                          hasDetails
                            ? `
                          <button type="button" class="expand-toggle-btn" data-expand-id="${item.id}">
                            <span>${tags.join(' · ')}</span>
                            <span class="arrow">▾</span>
                          </button>
                        `
                            : ''
                        }
                      </div>
                    </div>

                    <div class="study-card-right">
                      <button
                        type="button"
                        class="level-pill level-pill-btn lv-${lv}"
                        data-quick-lv-id="${item.id}"
                        aria-haspopup="listbox"
                        aria-expanded="false"
                        title="Bấm để đổi nhanh cấp độ (${LEVEL_CONFIG[lv].label})"
                      >
                        <span>${lvText}</span>
                        <span class="lv-btn-caret" aria-hidden="true">▾</span>
                      </button>
                      <div class="card-crud-actions">
                        <button type="button" class="icon-btn" title="Sửa" data-edit-id="${item.id}">✏️</button>
                        <button type="button" class="icon-btn danger" title="Xóa" data-delete-id="${item.id}">🗑️</button>
                      </div>
                    </div>
                  </div>

                  ${
                    hasDetails
                      ? `
                    <div class="study-card-drawer">
                      ${
                        item.extra
                          ? `
                        <div class="detail-box extra ${!hasSyn && !hasAnt ? 'full-span' : ''}">
                          <div class="detail-title">💡 Mở rộng</div>
                          <div class="multiline-text">${escapeHTML(item.extra)}</div>
                        </div>
                      `
                          : ''
                      }
                      ${
                        hasSyn
                          ? `
                        <div class="detail-box syn">
                          <div class="detail-title">≈ Đồng nghĩa</div>
                          ${renderLinkChips(item.synonymIds, 'syn')}
                          ${item.synonyms ? `<div class="multiline-text">${escapeHTML(item.synonyms)}</div>` : ''}
                        </div>
                      `
                          : ''
                      }
                      ${
                        hasAnt
                          ? `
                        <div class="detail-box ant">
                          <div class="detail-title">⇄ Trái nghĩa</div>
                          ${renderLinkChips(item.antonymIds, 'ant')}
                          ${item.antonyms ? `<div class="multiline-text">${escapeHTML(item.antonyms)}</div>` : ''}
                        </div>
                      `
                          : ''
                      }
                    </div>
                  `
                      : ''
                  }
                </article>
              `;
            })
            .join('');

    const filterChipsHtml = [
      `<button type="button" class="level-filter-chip ${this.levelFilter === 'all' ? 'active' : ''}" data-lv-filter="all">Tất cả (${allItems.length})</button>`,
      `<button type="button" class="level-filter-chip ${this.levelFilter === 'due' ? 'active' : ''}" data-lv-filter="due">🔥 Đến giờ ôn</button>`,
      `<button type="button" class="level-filter-chip leech-chip ${this.levelFilter === 'leech' ? 'active' : ''}" data-lv-filter="leech">⚠️ Hay sai (${leechCount})</button>`,
      ...LEVEL_CONFIG.map((c) => {
        const count = allItems.filter((i) => clampLevel(i.level) === c.lv).length;
        if (count === 0 && this.levelFilter !== String(c.lv)) return '';
        const label = c.lv === 9 ? `Lv 9 ★ (${count})` : `Lv ${c.lv} (${count})`;
        return `<button type="button" class="level-filter-chip ${this.levelFilter === String(c.lv) ? 'active' : ''}" data-lv-filter="${c.lv}">${label}</button>`;
      })
    ].join('');

    const selectedKanjiCount = allItems.filter(
      (i) =>
        this.selectedIds.has(i.id) &&
        (i.kanji || '').trim() &&
        (i.reading || '').trim()
    ).length;

    this.container.innerHTML = `
      <div id="view-tuvung-list">
        <div class="list-toolbar">
          <div class="list-search-wrap">
            <span class="list-search-icon">🔍</span>
            <input
              type="text"
              class="list-search-input"
              id="tv-search-input"
              placeholder="Tìm theo Kanji, cách đọc, nghĩa, đồng nghĩa..."
              value="${escapeHTML(this.searchQuery)}"
            >
          </div>
          <div class="list-toolbar-actions">
            ${
              filtered.length > 0
                ? `
              <button type="button" class="shell-secondary-btn" id="tv-select-all">
                ${allVisibleSelected ? `☐ Bỏ chọn (${filtered.length})` : `☑️ Chọn tất cả (${filtered.length})`}
              </button>
            `
                : ''
            }
            ${
              selectedKanjiCount > 0
                ? `
              <button type="button" class="shell-secondary-btn" id="tv-practice-selected">
                ⌨️ Luyện đọc (${selectedKanjiCount})
              </button>
            `
                : ''
            }
            ${
              this.selectedIds.size > 0
                ? `
              <button type="button" class="shell-danger-btn" id="tv-bulk-delete">
                🗑️ Xóa (${this.selectedIds.size})
              </button>
            `
                : ''
            }
            ${
              expandableItems.length > 0
                ? `
              <button type="button" class="shell-secondary-btn" id="tv-toggle-all">
                ${allExpanded ? '▴ Thu gọn' : '▾ Mở chi tiết'}
              </button>
            `
                : ''
            }
            <button type="button" class="shell-secondary-btn" id="tv-import-btn">📥 Nhập file</button>
            <button type="button" class="shell-secondary-btn" id="tv-export-btn">📤 Xuất file</button>
            <button type="button" class="shell-action-btn" id="tv-add-btn">➕ Thêm từ vựng</button>
          </div>
        </div>

        <div class="level-legend">${filterChipsHtml}</div>
        <div class="item-list">${cardsHtml}</div>
      </div>
    `;

    // --- Gắn sự kiện tương tác ---
    const searchInput = this.container.querySelector('#tv-search-input');
    searchInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      this.render();
      const newInput = this.container.querySelector('#tv-search-input');
      newInput.focus();
      newInput.setSelectionRange(pos, pos);
    });

    this.container.querySelectorAll('[data-lv-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.levelFilter = btn.dataset.lvFilter;
        this.render();
      });
    });

    const selectAllBtn = this.container.querySelector('#tv-select-all');
    if (selectAllBtn) {
      selectAllBtn.addEventListener('click', () => {
        if (allVisibleSelected) {
          filtered.forEach((i) => this.selectedIds.delete(i.id));
        } else {
          filtered.forEach((i) => this.selectedIds.add(i.id));
        }
        this.render();
      });
    }

    this.container.querySelector('#tv-import-btn').addEventListener('click', () => {
      VocabIO.openImportModal(() => this.render());
    });

    this.container.querySelector('#tv-export-btn').addEventListener('click', () => {
      VocabIO.openExportModal(this.selectedIds);
    });

    this.container.querySelector('#tv-add-btn').addEventListener('click', () => {
      this.openFormModal(null);
    });

    const practiceSelectedBtn = this.container.querySelector('#tv-practice-selected');
    if (practiceSelectedBtn) {
      practiceSelectedBtn.addEventListener('click', () => {
        const chosen = getVocabList().filter(
          (i) =>
            this.selectedIds.has(i.id) &&
            (i.kanji || '').trim() &&
            (i.reading || '').trim()
        );
        TuVungReadingModule.startSession(chosen, {
          updateSRS: false,
          modeLabel: 'Luyện các từ đã chọn'
        });
        this.navigateTo('tuvung-reading');
      });
    }

    const toggleAllBtn = this.container.querySelector('#tv-toggle-all');
    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', () => {
        if (allExpanded) expandableItems.forEach((i) => this.expandedIds.delete(i.id));
        else expandableItems.forEach((i) => this.expandedIds.add(i.id));
        this.render();
      });
    }

    const bulkBtn = this.container.querySelector('#tv-bulk-delete');
    if (bulkBtn) {
      bulkBtn.addEventListener('click', () => {
        openConfirmModal(
          `Bạn có chắc muốn xóa ${this.selectedIds.size} từ vựng đã chọn không? (Các liên kết trỏ tới từ bị xóa sẽ tự động dọn sạch)`,
          () => {
            const remain = getVocabList().filter(
              (item) => !this.selectedIds.has(item.id)
            );
            this.selectedIds.clear();
            saveVocabList(remain);
            showToast('Đã xóa các từ vựng đã chọn!');
            this.render();
          }
        );
      });
    }

    this.container.querySelectorAll('[data-check-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.checkId;
        if (cb.checked) this.selectedIds.add(id);
        else this.selectedIds.delete(id);
        this.render();
      });
    });

    this.container.querySelectorAll('[data-expand-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.expandId;
        if (this.expandedIds.has(id)) this.expandedIds.delete(id);
        else this.expandedIds.add(id);
        this.render();
      });
    });

    this.container.querySelectorAll('[data-qv-open-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openQuickView(btn.dataset.qvOpenId, false);
      });
    });

    this.container.querySelectorAll('[data-quick-lv-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.dataset.quickLvId;
        const found = getVocabList().find((x) => x.id === id);
        if (!found) return;

        openQuickLevelMenu(btn, found.level, (newLv) => {
          const latestList = getVocabList();
          const idx = latestList.findIndex((x) => x.id === id);
          if (idx === -1) return;

          latestList[idx] = {
            ...latestList[idx],
            level: newLv,
            nextReviewAt: calcNextReviewAt(newLv)
          };

          saveVocabList(latestList);
          const name = latestList[idx].kanji || latestList[idx].reading;
          const lvLabel = newLv === 9 ? 'Lv 9 ★ (Đã thuộc)' : `Lv ${newLv}`;
          showToast(`✨ Đã đổi "${name}" sang ${lvLabel}`);
          this.render();
        });
      });
    });

    this.container.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = getVocabList().find((x) => x.id === btn.dataset.editId);
        if (found) this.openFormModal(found);
      });
    });

    this.container.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteId;
        const found = getVocabList().find((x) => x.id === id);
        if (!found) return;
        const name = found.kanji || found.reading;
        openConfirmModal(`Bạn có chắc muốn xóa từ "${name}" không?`, () => {
          const remain = getVocabList().filter((x) => x.id !== id);
          this.selectedIds.delete(id);
          this.expandedIds.delete(id);
          saveVocabList(remain);
          showToast(`Đã xóa từ "${name}"`);
          this.render();
        });
      });
    });
  }
};
