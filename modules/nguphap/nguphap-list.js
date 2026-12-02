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
  getGrammarList,
  saveGrammarList,
  syncGrammarBidirectionalLinks
} from './nguphap-data.js';
import { GrammarIO } from './nguphap-io.js';

export const NguPhapListModule = {
  title: 'Ngữ pháp / Danh sách',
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

  openQuickView(grammarId, isChained = false) {
    const allList = getGrammarList();
    if (!allList.some((x) => x.id === grammarId)) {
      showToast('Mẫu ngữ pháp được liên kết không còn trong danh sách!');
      return;
    }

    if (isChained && this.qvCurrentId && this.qvCurrentId !== grammarId) {
      this.qvHistoryStack.push(this.qvCurrentId);
    } else if (!isChained) {
      this.qvHistoryStack = [];
    }

    this.renderQuickView(grammarId);
  },

  renderQuickView(grammarId) {
    const allList = getGrammarList();
    const grammarMap = new Map(allList.map((x) => [x.id, x]));
    const item = grammarMap.get(grammarId);

    if (!item) {
      closeQuickViewModal();
      return;
    }

    this.qvCurrentId = grammarId;
    const timeStatus = getReviewTimeStatus(item);
    const distLinked = (item.distinctionIds || [])
      .map((id) => grammarMap.get(id))
      .filter(Boolean);
    const simLinked = (item.similarIds || [])
      .map((id) => grammarMap.get(id))
      .filter(Boolean);

    const renderQvChips = (arr, type) =>
      arr
        .map(
          (target) => `
        <button type="button" class="vocab-link-chip ${type}" data-qv-chain-id="${target.id}">
          <span>🔗 ${escapeHTML(target.pattern)}</span>
          ${target.group ? `<span class="chip-sub">(${escapeHTML(target.group)})</span>` : ''}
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
          <div style="min-width: 0; flex: 1;">
            <div class="vocab-head" style="margin-bottom: 6px;">
              <span class="qv-kanji">${escapeHTML(item.pattern)}</span>
              ${item.group ? `<span class="grammar-group-badge">${escapeHTML(item.group)}</span>` : ''}
            </div>
          </div>
          <div>${renderLevelBadge(item.level)}</div>
        </div>

        <div class="vocab-meaning grammar-meaning" style="margin-top: 4px;">
          ${escapeHTML(item.meaning)}
        </div>
        ${item.formation ? `<div class="grammar-formation">${escapeHTML(item.formation)}</div>` : ''}

        <div class="study-meta-row">
          <span class="review-timer ${timeStatus.cls}">${timeStatus.text}</span>
          ${renderWrongBadge(item)}
        </div>
      </div>

      ${
        item.notes
          ? `
        <div class="detail-box note">
          <div class="detail-title">📌 Chú thích thêm</div>
          <div class="multiline-text">${escapeHTML(item.notes)}</div>
        </div>
      `
          : ''
      }

      ${
        item.usage
          ? `
        <div class="detail-box extra">
          <div class="detail-title">💡 Cách dùng / Lưu ý</div>
          <div class="multiline-text">${escapeHTML(item.usage)}</div>
        </div>
      `
          : ''
      }

      ${
        item.examples
          ? `
        <div class="detail-box syn">
          <div class="detail-title">📖 Câu ví dụ</div>
          <div class="multiline-text">${escapeHTML(item.examples)}</div>
        </div>
      `
          : ''
      }

      ${
        distLinked.length > 0 || item.distinction
          ? `
        <div class="detail-box dist">
          <div class="detail-title">⚖️ Phân biệt</div>
          ${distLinked.length > 0 ? `<div class="link-chip-row">${renderQvChips(distLinked, 'dist')}</div>` : ''}
          ${item.distinction ? `<div class="multiline-text">${escapeHTML(item.distinction)}</div>` : ''}
        </div>
      `
          : ''
      }

      ${
        simLinked.length > 0 || item.similar
          ? `
        <div class="detail-box sim">
          <div class="detail-title">≈ Mẫu tương tự</div>
          ${simLinked.length > 0 ? `<div class="link-chip-row">${renderQvChips(simLinked, 'sim')}</div>` : ''}
          ${item.similar ? `<div class="multiline-text">${escapeHTML(item.similar)}</div>` : ''}
        </div>
      `
          : ''
      }
    `;

    openQuickViewModal({
      title: '🔗 Xem nhanh mẫu ngữ pháp',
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
      showToast('Không tìm thấy mẫu ngữ pháp mục tiêu trong danh sách!');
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
    const allGrammar = getGrammarList();
    const grammarMap = new Map(allGrammar.map((x) => [x.id, x]));

    const item = editItem || {
      id: null,
      pattern: '',
      group: '',
      meaning: '',
      formation: '',
      notes: '',
      usage: '',
      examples: '',
      distinction: '',
      distinctionIds: [],
      similar: '',
      similarIds: [],
      level: 0,
      nextReviewAt: Date.now(),
      correctCount: 0,
      wrongCount: 0
    };

    const selectedDistIds = [...(item.distinctionIds || [])].filter((id) =>
      grammarMap.has(id)
    );
    const selectedSimIds = [...(item.similarIds || [])].filter((id) =>
      grammarMap.has(id)
    );

    openCrudModal({
      title: isEdit ? '✏️ Chỉnh sửa mẫu ngữ pháp' : '➕ Thêm mẫu ngữ pháp mới',
      bodyHtml: `
        <div class="form-row-2">
          <div class="form-field">
            <label class="form-label">Mẫu ngữ pháp *</label>
            <input
              class="form-input"
              name="pattern"
              required
              placeholder="VD: ～おきに / ～わけにはいかない"
              value="${escapeHTML(item.pattern)}"
            >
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

        <div class="form-field">
          <label class="form-label">Nhóm / Chủ đề học</label>
          <input
            class="form-input"
            name="group"
            placeholder="VD: N2 · Nhóm chỉ thời gian, khoảng cách và tần suất..."
            value="${escapeHTML(item.group)}"
          >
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
          <textarea
            class="form-textarea"
            name="meaning"
            required
            placeholder="Nhập ý nghĩa của mẫu ngữ pháp..."
          >${escapeHTML(item.meaning)}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>Cách chia / Cấu trúc</span>
            <span class="form-hint">Enter xuống dòng • Dùng cho bài Ôn tập nối</span>
          </label>
          <textarea
            class="form-textarea"
            style="min-height: 64px;"
            name="formation"
            placeholder="VD: N (số lượng / thời gian / khoảng cách) ＋ おきに ＋ V"
          >${escapeHTML(item.formation)}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>📌 Chú thích thêm</span>
            <span class="form-hint">Enter xuống dòng • Thu gọn trên thẻ</span>
          </label>
          <textarea
            class="form-textarea"
            name="notes"
            placeholder="Giải thích chi tiết cấu trúc, ngoại lệ chia thể..."
          >${escapeHTML(item.notes || '')}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>💡 Cách dùng / Ngữ cảnh / Lưu ý</span>
            <span class="form-hint">Enter xuống dòng • Thu gọn trên thẻ</span>
          </label>
          <textarea
            class="form-textarea"
            name="usage"
            placeholder="Ghi chú sắc thái, ngữ cảnh sử dụng..."
          >${escapeHTML(item.usage)}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>📖 Câu ví dụ</span>
            <span class="form-hint">Enter xuống dòng • Thu gọn trên thẻ</span>
          </label>
          <textarea
            class="form-textarea"
            name="examples"
            placeholder="Nhập các câu ví dụ tiếng Nhật và dịch nghĩa..."
          >${escapeHTML(item.examples)}</textarea>
        </div>

        <!-- BỘ CHỌN LIÊN KẾT PHÂN BIỆT -->
        <div class="form-field">
          <label class="form-label">
            <span>⚖️ Phân biệt</span>
            <span class="form-hint">Gắn chip 🔗 tới mẫu hay nhầm &amp;/hoặc ghi chú so sánh</span>
          </label>
          <div class="link-picker-box dist" data-picker="dist">
            <div class="link-chip-row" id="picker-chips-dist"></div>
            <div class="picker-search-wrap">
              <input
                type="text"
                class="picker-search-input"
                id="picker-input-dist"
                placeholder="🔍 Tìm mẫu ngữ pháp trong kho để liên kết phân biệt..."
                autocomplete="off"
              >
              <div class="picker-dropdown" id="picker-dropdown-dist"></div>
            </div>
            <textarea
              class="form-textarea"
              style="min-height: 62px;"
              name="distinction"
              placeholder="Ghi chú so sánh sắc thái, điểm khác biệt (Enter xuống dòng)..."
            >${escapeHTML(item.distinction || '')}</textarea>
          </div>
        </div>

        <!-- BỘ CHỌN LIÊN KẾT MẪU TƯƠNG TỰ -->
        <div class="form-field">
          <label class="form-label">
            <span>≈ Mẫu tương tự</span>
            <span class="form-hint">Gắn chip 🔗 tới mẫu cùng nhóm &amp;/hoặc ghi chú tự do</span>
          </label>
          <div class="link-picker-box sim" data-picker="sim">
            <div class="link-chip-row" id="picker-chips-sim"></div>
            <div class="picker-search-wrap">
              <input
                type="text"
                class="picker-search-input"
                id="picker-input-sim"
                placeholder="🔍 Tìm mẫu ngữ pháp trong kho để liên kết tương tự..."
                autocomplete="off"
              >
              <div class="picker-dropdown" id="picker-dropdown-sim"></div>
            </div>
            <textarea
              class="form-textarea"
              style="min-height: 58px;"
              name="similar"
              placeholder="Ghi chú các mẫu tương tự tự do (Enter xuống dòng)..."
            >${escapeHTML(item.similar || '')}</textarea>
          </div>
        </div>

        <!-- SWITCH GẠT 1 CHIỀU / 2 CHIỀU (MẶC ĐỊNH 1 CHIỀU) -->
        <div class="bidirectional-switch-box">
          <div class="switch-info">
            <span class="switch-title">🔁 Tự động liên kết 2 chiều</span>
            <span class="switch-desc">Mặc định tắt (1 chiều). Bật để các mẫu được chọn tự động gắn ngược lại mẫu này.</span>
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
                const target = grammarMap.get(id);
                if (!target) return '';
                return `
                  <span class="vocab-link-chip ${type}">
                    <span>🔗 ${escapeHTML(target.pattern)}</span>
                    ${target.group ? `<span class="chip-sub">(${escapeHTML(target.group)})</span>` : ''}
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
            const candidates = allGrammar.filter((g) => {
              if (g.id === item.id) return false;
              if (idList.includes(g.id)) return false;
              if (!q) return true;
              return [g.pattern, g.group, g.meaning]
                .join(' ')
                .toLowerCase()
                .includes(q);
            });

            if (candidates.length === 0) {
              dropdownEl.innerHTML = `<div class="picker-empty">Không tìm thấy mẫu ngữ pháp phù hợp trong kho</div>`;
            } else {
              dropdownEl.innerHTML = candidates
                .slice(0, 12)
                .map(
                  (g) => `
                  <button type="button" class="picker-option" data-pick-id="${g.id}">
                    <span>
                      <span class="picker-option-main">${escapeHTML(g.pattern)}</span>
                      ${g.group ? `<span class="picker-option-reading">${escapeHTML(g.group)}</span>` : ''}
                    </span>
                    <span class="picker-option-meaning">${escapeHTML(g.meaning)}</span>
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

        setupPicker('dist', selectedDistIds);
        setupPicker('sim', selectedSimIds);

        bodyEl.addEventListener('click', (e) => {
          if (!e.target.closest('.picker-search-wrap')) {
            bodyEl.querySelectorAll('.picker-dropdown.open').forEach((dd) => {
              dd.classList.remove('open');
            });
          }
        });
      },
      onSubmit: (formData) => {
        const pattern = formData.get('pattern').trim();
        const meaning = formData.get('meaning').trim();
        if (!pattern || !meaning) return;

        const newLevel = clampLevel(formData.get('level'));
        const levelChanged = !isEdit || clampLevel(item.level) !== newLevel;
        const nextReviewAt = levelChanged
          ? calcNextReviewAt(newLevel)
          : item.nextReviewAt;
        const resetWrong = formData.get('resetWrong') === '1';
        const isBidirectional = formData.get('bidirectional') === '1';

        let list = getGrammarList();
        const payload = {
          id: isEdit ? item.id : createId('np'),
          pattern,
          group: formData.get('group').trim(),
          meaning,
          formation: formData.get('formation').trim(),
          notes: formData.get('notes').trim(),
          usage: formData.get('usage').trim(),
          examples: formData.get('examples').trim(),
          distinction: formData.get('distinction').trim(),
          distinctionIds: [...selectedDistIds],
          similar: formData.get('similar').trim(),
          similarIds: [...selectedSimIds],
          level: newLevel,
          nextReviewAt,
          correctCount: isEdit ? item.correctCount || 0 : 0,
          wrongCount: isEdit ? (resetWrong ? 0 : item.wrongCount || 0) : 0
        };

        if (isEdit) {
          const idx = list.findIndex((x) => x.id === item.id);
          if (idx !== -1) list[idx] = payload;
        } else {
          // Ngữ pháp thêm trực tiếp từ web hiển thị lên đầu danh sách
          list.unshift(payload);
        }

        if (
          isBidirectional &&
          (selectedSimIds.length > 0 || selectedDistIds.length > 0)
        ) {
          list = syncGrammarBidirectionalLinks(
            list,
            payload.id,
            selectedSimIds,
            selectedDistIds
          );
        }

        saveGrammarList(list);
        closeCrudModal();

        if (isEdit) {
          showToast(
            resetWrong
              ? 'Đã cập nhật & đặt lại số lần sai!'
              : isBidirectional
                ? 'Đã cập nhật mẫu ngữ pháp (liên kết 2 chiều)!'
                : 'Đã cập nhật mẫu ngữ pháp!'
          );
        } else {
          showToast(
            isBidirectional
              ? 'Đã thêm mẫu ngữ pháp mới (liên kết 2 chiều)!'
              : 'Đã thêm mẫu ngữ pháp mới!'
          );
        }

        this.render();
      }
    });
  },

  render() {
    const allItems = getGrammarList();
    const grammarMap = new Map(allItems.map((x) => [x.id, x]));

    // Tự dọn các ID đã bị xóa khỏi danh sách đang chọn
    for (const id of [...this.selectedIds]) {
      if (!grammarMap.has(id)) this.selectedIds.delete(id);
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

      const linkedPatternsText = [
        ...(item.distinctionIds || []),
        ...(item.similarIds || [])
      ]
        .map((id) => grammarMap.get(id))
        .filter(Boolean)
        .map((g) => `${g.pattern} ${g.group}`)
        .join(' ');

      return [
        item.pattern,
        item.group,
        item.meaning,
        item.formation,
        item.notes || '',
        item.usage,
        item.examples,
        item.distinction || '',
        item.similar || '',
        linkedPatternsText
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    const hasAnyDetails = (i) =>
      Boolean(
        i.notes ||
          i.usage ||
          i.examples ||
          i.distinction ||
          i.similar ||
          (i.distinctionIds && i.distinctionIds.length > 0) ||
          (i.similarIds && i.similarIds.length > 0)
      );

    const expandableItems = filtered.filter(hasAnyDetails);
    const allExpanded =
      expandableItems.length > 0 &&
      expandableItems.every((i) => this.expandedIds.has(i.id));

    // Cách A: Chọn tất cả / Bỏ chọn chỉ tác động lên các mẫu đang hiển thị (filtered)
    const allVisibleSelected =
      filtered.length > 0 && filtered.every((i) => this.selectedIds.has(i.id));

    const renderLinkChips = (ids = [], type) => {
      const linked = ids.map((id) => grammarMap.get(id)).filter(Boolean);
      if (linked.length === 0) return '';
      return `
        <div class="link-chip-row">
          ${linked
            .map(
              (target) => `
            <button type="button" class="vocab-link-chip ${type}" data-qv-open-id="${target.id}" title="Bấm để xem nhanh mẫu ngữ pháp này">
              <span>🔗 ${escapeHTML(target.pattern)}</span>
              ${target.group ? `<span class="chip-sub">(${escapeHTML(target.group)})</span>` : ''}
            </button>
          `
            )
            .join('')}
        </div>
      `;
    };

    const cardsHtml =
      filtered.length === 0
        ? `<div class="shell-card empty-state">Chưa có mẫu ngữ pháp nào${allItems.length > 0 ? ' khớp bộ lọc hiện tại' : ''}. Hãy bấm <strong>➕ Thêm ngữ pháp</strong> hoặc <strong>📥 Nhập file</strong> nhé!</div>`
        : filtered
            .map((item) => {
              const hasDist = Boolean(
                item.distinction ||
                  (item.distinctionIds && item.distinctionIds.length > 0)
              );
              const hasSim = Boolean(
                item.similar || (item.similarIds && item.similarIds.length > 0)
              );

              const tags = [];
              if (item.notes) tags.push('📌 Chú thích');
              if (item.usage) tags.push('💡 Cách dùng');
              if (item.examples) tags.push('📖 Ví dụ');
              if (hasDist) tags.push('⚖️ Phân biệt');
              if (hasSim) tags.push('≈ Tương tự');

              const hasDetails = tags.length > 0;
              const isExpanded = this.expandedIds.has(item.id);
              const isChecked = this.selectedIds.has(item.id);
              const timeStatus = getReviewTimeStatus(item);
              const leechFlag = isLeech(item);
              const lv = clampLevel(item.level);
              const lvText = lv === 9 ? 'Lv 9 ★' : `Lv ${lv}`;

              return `
                <article class="study-card ${isExpanded ? 'expanded' : ''} ${leechFlag ? 'is-leech-card' : ''}" data-id="${item.id}">
                  <div class="study-card-main">
                    <label class="item-check-label" title="Chọn mẫu này">
                      <input type="checkbox" class="item-checkbox" data-check-id="${item.id}" ${isChecked ? 'checked' : ''}>
                    </label>

                    <div class="study-card-body">
                      <div class="vocab-head">
                        <span class="vocab-kanji">${escapeHTML(item.pattern)}</span>
                        ${item.group ? `<span class="grammar-group-badge">${escapeHTML(item.group)}</span>` : ''}
                      </div>

                      <!-- Ý nghĩa đứng trước Cấu trúc (Cách chia) -->
                      <div class="vocab-meaning grammar-meaning">${escapeHTML(item.meaning)}</div>
                      ${item.formation ? `<div class="grammar-formation">${escapeHTML(item.formation)}</div>` : ''}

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
                        item.notes
                          ? `
                        <div class="detail-box note full-span">
                          <div class="detail-title">📌 Chú thích thêm</div>
                          <div class="multiline-text">${escapeHTML(item.notes)}</div>
                        </div>
                      `
                          : ''
                      }
                      ${
                        item.usage
                          ? `
                        <div class="detail-box extra full-span">
                          <div class="detail-title">💡 Cách dùng / Lưu ý</div>
                          <div class="multiline-text">${escapeHTML(item.usage)}</div>
                        </div>
                      `
                          : ''
                      }
                      ${
                        item.examples
                          ? `
                        <div class="detail-box syn full-span">
                          <div class="detail-title">📖 Câu ví dụ</div>
                          <div class="multiline-text">${escapeHTML(item.examples)}</div>
                        </div>
                      `
                          : ''
                      }
                      ${
                        hasDist
                          ? `
                        <div class="detail-box dist full-span">
                          <div class="detail-title">⚖️ Phân biệt</div>
                          ${renderLinkChips(item.distinctionIds, 'dist')}
                          ${item.distinction ? `<div class="multiline-text">${escapeHTML(item.distinction)}</div>` : ''}
                        </div>
                      `
                          : ''
                      }
                      ${
                        hasSim
                          ? `
                        <div class="detail-box sim full-span">
                          <div class="detail-title">≈ Mẫu tương tự</div>
                          ${renderLinkChips(item.similarIds, 'sim')}
                          ${item.similar ? `<div class="multiline-text">${escapeHTML(item.similar)}</div>` : ''}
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

    this.container.innerHTML = `
      <div id="view-nguphap-list">
        <div class="list-toolbar">
          <div class="list-search-wrap">
            <span class="list-search-icon">🔍</span>
            <input
              type="text"
              class="list-search-input"
              id="np-search-input"
              placeholder="Tìm theo mẫu câu, nhóm, ý nghĩa, phân biệt, mẫu tương tự..."
              value="${escapeHTML(this.searchQuery)}"
            >
          </div>
          <div class="list-toolbar-actions">
            ${
              filtered.length > 0
                ? `
              <button type="button" class="shell-secondary-btn" id="np-select-all">
                ${allVisibleSelected ? `☐ Bỏ chọn (${filtered.length})` : `☑️ Chọn tất cả (${filtered.length})`}
              </button>
            `
                : ''
            }
            ${
              this.selectedIds.size > 0
                ? `
              <button type="button" class="shell-danger-btn" id="np-bulk-delete">
                🗑️ Xóa (${this.selectedIds.size})
              </button>
            `
                : ''
            }
            ${
              expandableItems.length > 0
                ? `
              <button type="button" class="shell-secondary-btn" id="np-toggle-all">
                ${allExpanded ? '▴ Thu gọn' : '▾ Mở chi tiết'}
              </button>
            `
                : ''
            }
            <button type="button" class="shell-secondary-btn" id="np-import-btn">📥 Nhập file</button>
            <button type="button" class="shell-secondary-btn" id="np-export-btn">📤 Xuất file</button>
            <button type="button" class="shell-action-btn" id="np-add-btn">➕ Thêm ngữ pháp</button>
          </div>
        </div>

        <div class="level-legend">${filterChipsHtml}</div>
        <div class="item-list">${cardsHtml}</div>
      </div>
    `;

    // --- Gắn sự kiện tương tác ---
    const searchInput = this.container.querySelector('#np-search-input');
    searchInput.addEventListener('input', (e) => {
      this.searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      this.render();
      const newInput = this.container.querySelector('#np-search-input');
      newInput.focus();
      newInput.setSelectionRange(pos, pos);
    });

    this.container.querySelectorAll('[data-lv-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.levelFilter = btn.dataset.lvFilter;
        this.render();
      });
    });

    const selectAllBtn = this.container.querySelector('#np-select-all');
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

    this.container.querySelector('#np-import-btn').addEventListener('click', () => {
      GrammarIO.openImportModal(() => this.render());
    });

    this.container.querySelector('#np-export-btn').addEventListener('click', () => {
      GrammarIO.openExportModal(this.selectedIds);
    });

    this.container.querySelector('#np-add-btn').addEventListener('click', () => {
      this.openFormModal(null);
    });

    const toggleAllBtn = this.container.querySelector('#np-toggle-all');
    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', () => {
        if (allExpanded) expandableItems.forEach((i) => this.expandedIds.delete(i.id));
        else expandableItems.forEach((i) => this.expandedIds.add(i.id));
        this.render();
      });
    }

    const bulkBtn = this.container.querySelector('#np-bulk-delete');
    if (bulkBtn) {
      bulkBtn.addEventListener('click', () => {
        openConfirmModal(
          `Bạn có chắc muốn xóa ${this.selectedIds.size} mẫu ngữ pháp đã chọn không? (Các liên kết trỏ tới mẫu bị xóa sẽ tự động dọn sạch)`,
          () => {
            const remain = getGrammarList().filter(
              (item) => !this.selectedIds.has(item.id)
            );
            this.selectedIds.clear();
            saveGrammarList(remain);
            showToast('Đã xóa các mẫu ngữ pháp đã chọn!');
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
        const found = getGrammarList().find((x) => x.id === id);
        if (!found) return;

        openQuickLevelMenu(btn, found.level, (newLv) => {
          const latestList = getGrammarList();
          const idx = latestList.findIndex((x) => x.id === id);
          if (idx === -1) return;

          latestList[idx] = {
            ...latestList[idx],
            level: newLv,
            nextReviewAt: calcNextReviewAt(newLv)
          };

          saveGrammarList(latestList);
          const lvLabel = newLv === 9 ? 'Lv 9 ★ (Đã thuộc)' : `Lv ${newLv}`;
          showToast(`✨ Đã đổi "${latestList[idx].pattern}" sang ${lvLabel}`);
          this.render();
        });
      });
    });

    this.container.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = getGrammarList().find((x) => x.id === btn.dataset.editId);
        if (found) this.openFormModal(found);
      });
    });

    this.container.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteId;
        const found = getGrammarList().find((x) => x.id === id);
        if (!found) return;
        openConfirmModal(`Bạn có chắc muốn xóa mẫu "${found.pattern}" không?`, () => {
          const remain = getGrammarList().filter((x) => x.id !== id);
          this.selectedIds.delete(id);
          this.expandedIds.delete(id);
          saveGrammarList(remain);
          showToast(`Đã xóa mẫu "${found.pattern}"`);
          this.render();
        });
      });
    });
  }
};
