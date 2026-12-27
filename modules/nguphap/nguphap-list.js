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
  syncGrammarBidirectionalLinks,
  stripFurigana,
  renderGrammarMarkdown
} from './nguphap-data.js';
import { GrammarIO } from './nguphap-io.js';

export const NguPhapListModule = {
  title: 'Ngữ pháp / Danh sách',
  searchQuery: '',
  searchTerms: [], // Danh sách chip từ khóa tìm kiếm đồng thời
  searchMode: 'or', // 'or' (khớp 1 trong các từ) | 'and' (khớp tất cả từ)
  levelFilter: 'all', // 'all', 'due', 'leech', hoặc '0'..'9'
  expandedIds: new Set(),
  selectedIds: new Set(),
  qvHistoryStack: [],
  qvCurrentId: null,
  pendingJumpId: null, // Nhận lệnh nhảy tới thẻ từ mục Ngữ pháp liên quan bên Từ vựng
  highlightTimer: null,
  _isComposing: false,
  _scrollTopHandler: null,

  mount(container, navigateTo) {
    this.container = container;
    this.navigateTo = navigateTo;
    this._isComposing = false;
    this.renderShell();
    this.renderDynamic();

    if (this.pendingJumpId) {
      const targetId = this.pendingJumpId;
      this.pendingJumpId = null;
      requestAnimationFrame(() => this.jumpToCard(targetId));
    }
  },

  unmount() {
    clearTimeout(this.highlightTimer);
    this._isComposing = false;
    if (this._scrollTopHandler) {
      window.removeEventListener('scroll', this._scrollTopHandler);
      this._scrollTopHandler = null;
    }
  },

  render() {
    if (!this.container) return;
    if (!this.container.querySelector('#np-item-list')) {
      this.renderShell();
    }
    this.renderDynamic();
  },

  /**
   * Vẽ khung cố định 1 lần duy nhất để giữ nguyên ô <input> tìm kiếm (chống ngắt IME Kanji)
   */
  renderShell() {
    this.container.innerHTML = `
      <div id="view-nguphap-list">
        <div class="list-toolbar">
          <div class="multi-search-box" id="np-search-box">
            <span class="multi-search-icon" aria-hidden="true">🔍</span>
            <div class="multi-search-field" id="np-search-field">
              <div class="multi-search-chips" id="np-search-chips"></div>
              <input
                type="text"
                class="multi-search-input"
                id="np-search-input"
                placeholder="Tìm mẫu ngữ pháp (nhấn Space / Enter để tách nhiều từ khóa)..."
                autocomplete="off"
                value="${escapeHTML(this.searchQuery)}"
              >
            </div>
            <div class="multi-search-controls">
              <button
                type="button"
                class="multi-search-mode-btn"
                id="np-search-mode"
                title="Chuyển chế độ khớp nhiều từ: OR (chứa 1 trong các từ) / AND (chứa tất cả từ)"
              >OR</button>
              <button
                type="button"
                class="multi-search-clear-btn"
                id="np-search-clear"
                title="Xóa nhanh toàn bộ từ khóa tìm kiếm"
                aria-label="Xóa tìm kiếm"
                style="display: none;"
              >✕</button>
            </div>
          </div>
          <div class="list-toolbar-actions" id="np-toolbar-actions"></div>
        </div>

        <div class="level-legend" id="np-level-legend"></div>
        <div class="item-list" id="np-item-list"></div>

        <button
          type="button"
          class="list-scroll-top-btn"
          id="np-scroll-top-btn"
          title="Lên nhanh đầu trang"
          aria-label="Lên nhanh đầu trang"
        >
          <span aria-hidden="true">↑</span>
        </button>
      </div>
    `;

    const searchBox = this.container.querySelector('#np-search-box');
    const searchInput = this.container.querySelector('#np-search-input');
    const modeBtn = this.container.querySelector('#np-search-mode');
    const clearBtn = this.container.querySelector('#np-search-clear');

    searchBox.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      searchInput.focus();
    });

    searchInput.addEventListener('compositionstart', () => {
      this._isComposing = true;
    });

    searchInput.addEventListener('compositionend', () => {
      this._isComposing = false;
      this.handleSearchInput(searchInput);
    });

    searchInput.addEventListener('input', () => {
      if (this._isComposing) return;
      this.handleSearchInput(searchInput);
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229 || this._isComposing) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        const trimmed = searchInput.value.trim();
        if (trimmed) {
          this.addSearchTermsFromText(trimmed);
          searchInput.value = '';
          this.searchQuery = '';
          this.renderDynamic();
        }
      } else if (
        e.key === 'Backspace' &&
        searchInput.value === '' &&
        this.searchTerms.length > 0
      ) {
        this.searchTerms.pop();
        this.renderDynamic();
      }
    });

    modeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.searchMode = this.searchMode === 'or' ? 'and' : 'or';
      this.renderDynamic();
      searchInput.focus();
    });

    clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.searchTerms = [];
      this.searchQuery = '';
      searchInput.value = '';
      this.renderDynamic();
      searchInput.focus();
    });

    // Gắn nút mũi tên lên nhanh đầu trang (tự hiện khi cuộn xuống > 260px)
    const scrollTopBtn = this.container.querySelector('#np-scroll-top-btn');
    if (this._scrollTopHandler) {
      window.removeEventListener('scroll', this._scrollTopHandler);
      this._scrollTopHandler = null;
    }
    if (scrollTopBtn) {
      this._scrollTopHandler = () => {
        const scrollY =
          window.scrollY || document.documentElement.scrollTop || 0;
        scrollTopBtn.classList.toggle('visible', scrollY > 260);
      };
      window.addEventListener('scroll', this._scrollTopHandler, {
        passive: true
      });
      this._scrollTopHandler();

      scrollTopBtn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
  },

  addSearchTermsFromText(text) {
    const tokens = String(text || '')
      .split(/[\s\u3000]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    tokens.forEach((tok) => {
      const lower = tok.toLowerCase();
      if (!this.searchTerms.some((existing) => existing.toLowerCase() === lower)) {
        this.searchTerms.push(tok);
      }
    });
  },

  handleSearchInput(inputEl) {
    const raw = inputEl.value;
    if (/[\s\u3000]/.test(raw)) {
      const parts = raw.split(/[\s\u3000]+/);
      const tail = parts.pop() || '';
      parts.forEach((part) => {
        const cleaned = part.trim();
        if (cleaned) this.addSearchTermsFromText(cleaned);
      });
      inputEl.value = tail;
      this.searchQuery = tail;
    } else {
      this.searchQuery = raw;
    }
    this.renderDynamic();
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
            ${item.levelStyle ? `<div class="grammar-level-style">🏷️ ${escapeHTML(item.levelStyle)}</div>` : ''}
          </div>
          <div>${renderLevelBadge(item.level)}</div>
        </div>

        <div class="vocab-meaning grammar-meaning" style="margin-top: 6px;">
          ${renderGrammarMarkdown(item.meaning)}
        </div>
        ${item.formation ? `<div class="grammar-formation">${renderGrammarMarkdown(item.formation)}</div>` : ''}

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
          ${renderGrammarMarkdown(item.notes)}
        </div>
      `
          : ''
      }

      ${
        item.usage
          ? `
        <div class="detail-box extra">
          <div class="detail-title">💡 Ngữ cảnh &amp; Sắc thái</div>
          ${renderGrammarMarkdown(item.usage)}
        </div>
      `
          : ''
      }

      ${
        item.caution
          ? `
        <div class="detail-box caution">
          <div class="detail-title">⚠️ Lưu ý tránh sai / Ràng buộc vế sau</div>
          ${renderGrammarMarkdown(item.caution)}
        </div>
      `
          : ''
      }

      ${
        item.examples
          ? `
        <div class="detail-box syn">
          <div class="detail-title">📖 Các trường hợp &amp; Ví dụ tiêu biểu</div>
          ${renderGrammarMarkdown(item.examples)}
        </div>
      `
          : ''
      }

      ${
        distLinked.length > 0 || item.distinction
          ? `
        <div class="detail-box dist">
          <div class="detail-title">⚖️ Mẫu câu tương đương / Phân biệt</div>
          ${distLinked.length > 0 ? `<div class="link-chip-row">${renderQvChips(distLinked, 'dist')}</div>` : ''}
          ${item.distinction ? renderGrammarMarkdown(item.distinction) : ''}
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
          ${item.similar ? renderGrammarMarkdown(item.similar) : ''}
        </div>
      `
          : ''
      }

      ${
        item.passage
          ? `
        <div class="detail-box passage">
          <div class="detail-title">📰 Đoạn văn mẫu thực tế</div>
          ${renderGrammarMarkdown(item.passage)}
        </div>
      `
          : ''
      }
    `;

    openQuickViewModal({
      title: '🔗 Xem nhanh mẫu ngữ pháp',
      bodyHtml,
      showBack: this.qvHistoryStack.length > 0,
      jumpLabel: '📍 Đi tới thẻ trong danh sách →',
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
    if (
      !targetEl &&
      (this.searchQuery || this.searchTerms.length > 0 || this.levelFilter !== 'all')
    ) {
      this.searchQuery = '';
      this.searchTerms = [];
      this.levelFilter = 'all';
      const inputEl = this.container.querySelector('#np-search-input');
      if (inputEl) inputEl.value = '';
    }

    this.expandedIds.add(targetId);
    this.renderDynamic();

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

  /**
   * Form Thêm / Sửa mẫu ngữ pháp (đủ trường khuôn mẫu + 2 công tắc 2 chiều ĐỘC LẬP có tự gỡ chiều ngược)
   */
  openFormModal(editItem = null) {
    const isEdit = Boolean(editItem);
    const allGrammar = getGrammarList();
    const grammarMap = new Map(allGrammar.map((x) => [x.id, x]));

    const item = editItem || {
      id: null,
      pattern: '',
      group: '',
      levelStyle: '',
      meaning: '',
      formation: '',
      notes: '',
      usage: '',
      caution: '',
      examples: '',
      distinction: '',
      distinctionIds: [],
      similar: '',
      similarIds: [],
      passage: '',
      level: 0,
      nextReviewAt: calcNextReviewAt(0),
      correctCount: 0,
      wrongCount: 0
    };

    const selectedDistIds = [...(item.distinctionIds || [])].filter((id) =>
      grammarMap.has(id)
    );
    const selectedSimIds = [...(item.similarIds || [])].filter((id) =>
      grammarMap.has(id)
    );
    // Lưu lại danh sách liên kết ban đầu để tự gỡ chiều ngược nếu người dùng bấm × khi bật 2 chiều
    const initialDistIds = [...selectedDistIds];
    const initialSimIds = [...selectedSimIds];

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
              placeholder="VD: 〜あげく（に） / ～わけにはいかない"
              value="${escapeHTML(item.pattern)}"
            >
          </div>
          <div class="form-field">
            <label class="form-label">
              <span>Cấp độ (Lv)</span>
              <span class="form-hint">Mặc định Lv 0 (5 phút)</span>
            </label>
            <select class="form-select" name="level">
              ${renderLevelOptions(item.level)}
            </select>
          </div>
        </div>

        <div class="form-row-2">
          <div class="form-field">
            <label class="form-label">Nhóm ngữ pháp</label>
            <input
              class="form-input"
              name="group"
              placeholder="VD: Nhóm chỉ trình tự - kết quả"
              value="${escapeHTML(item.group)}"
            >
          </div>
          <div class="form-field">
            <label class="form-label">🏷️ Trình độ &amp; Văn phong</label>
            <input
              class="form-input"
              name="levelStyle"
              placeholder="VD: JLPT N2 | Văn viết & Giao tiếp thông thường"
              value="${escapeHTML(item.levelStyle || '')}"
            >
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
            <span class="form-hint">Hỗ trợ **in đậm** &amp; Enter xuống dòng</span>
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
            placeholder="VD: V-た + あげく（に）&#10;N + の + あげく（に）"
          >${escapeHTML(item.formation)}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>📌 Chú thích thêm</span>
            <span class="form-hint">Thu gọn trên thẻ • Hỗ trợ Markdown</span>
          </label>
          <textarea
            class="form-textarea"
            name="notes"
            placeholder="Các dạng kết hợp ít gặp, ngoại lệ chia thể..."
          >${escapeHTML(item.notes || '')}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>💡 Ngữ cảnh &amp; Sắc thái</span>
            <span class="form-hint">Thu gọn trên thẻ • Hỗ trợ Markdown</span>
          </label>
          <textarea
            class="form-textarea"
            name="usage"
            placeholder="Giải thích môi trường sử dụng thực tế và sắc thái biểu đạt..."
          >${escapeHTML(item.usage)}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>⚠️ Lưu ý tránh sai / Ràng buộc vế sau</span>
            <span class="form-hint">Bẫy JLPT, giới hạn thì / chủ ngữ / kết quả tốt-xấu</span>
          </label>
          <textarea
            class="form-textarea"
            name="caution"
            placeholder="- Vế sau hầu hết là kết quả xấu...&#10;- Không đi kèm câu mệnh lệnh, ý chí..."
          >${escapeHTML(item.caution || '')}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>📖 Các trường hợp &amp; Ví dụ tiêu biểu</span>
            <span class="form-hint">Hỗ trợ **in đậm** ngữ pháp &amp; gạch đầu dòng</span>
          </label>
          <textarea
            class="form-textarea"
            style="min-height: 92px;"
            name="examples"
            placeholder="Nhập các trường hợp và câu ví dụ tiếng Nhật kèm dịch nghĩa..."
          >${escapeHTML(item.examples)}</textarea>
        </div>

        <!-- KHUNG PHÂN BIỆT (CÓ CÔNG TẮC 2 CHIỀU ĐỘC LẬP + HỖ TRỢ BẢNG MARKDOWN) -->
        <div class="form-field">
          <label class="form-label">
            <span>⚖️ Mẫu câu tương đương / Phân biệt</span>
            <span class="form-hint">Chip 🔗 &amp;/hoặc Bảng Markdown so sánh</span>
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
            <div class="inline-switch-row">
              <div class="switch-info">
                <span class="switch-title">🔁 2 chiều Phân biệt</span>
                <span class="switch-desc">Bật để tự gắn &amp; tự gỡ chiều ngược lại bên các mẫu Phân biệt</span>
              </div>
              <label class="toggle-switch" title="Bật/tắt liên kết 2 chiều cho Phân biệt">
                <input type="checkbox" name="syncDist" value="1">
                <span class="toggle-slider"></span>
              </label>
            </div>
            <textarea
              class="form-textarea"
              style="min-height: 76px;"
              name="distinction"
              placeholder="Ghi chú so sánh hoặc dán trực tiếp Bảng Markdown | Mẫu câu | Sắc thái | Điểm khác biệt |..."
            >${escapeHTML(item.distinction || '')}</textarea>
          </div>
        </div>

        <!-- KHUNG MẪU TƯƠNG TỰ (CÓ CÔNG TẮC 2 CHIỀU ĐỘC LẬP — TỰ ẨN KHI TRỐNG) -->
        <div class="form-field">
          <label class="form-label">
            <span>≈ Mẫu tương tự</span>
            <span class="form-hint">Tùy chọn (tự ẩn trên thẻ nếu để trống)</span>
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
            <div class="inline-switch-row">
              <div class="switch-info">
                <span class="switch-title">🔁 2 chiều Mẫu tương tự</span>
                <span class="switch-desc">Bật để tự gắn &amp; tự gỡ chiều ngược lại bên các Mẫu tương tự</span>
              </div>
              <label class="toggle-switch" title="Bật/tắt liên kết 2 chiều cho Mẫu tương tự">
                <input type="checkbox" name="syncSim" value="1">
                <span class="toggle-slider"></span>
              </label>
            </div>
            <textarea
              class="form-textarea"
              style="min-height: 58px;"
              name="similar"
              placeholder="Ghi chú các mẫu tương tự tự do (Enter xuống dòng)..."
            >${escapeHTML(item.similar || '')}</textarea>
          </div>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>📰 Đoạn văn mẫu thực tế &amp; Dịch nghĩa</span>
            <span class="form-hint">Thu gọn trên thẻ • Hỗ trợ **in đậm**</span>
          </label>
          <textarea
            class="form-textarea"
            style="min-height: 92px;"
            name="passage"
            placeholder="Đoạn văn hoặc hội thoại thực tế kèm phần Dịch nghĩa tiếng Việt..."
          >${escapeHTML(item.passage || '')}</textarea>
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
              const text = `${g.pattern} ${g.group} ${g.levelStyle || ''} ${g.meaning}`;
              return `${text} ${stripFurigana(text)}`.toLowerCase().includes(q);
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
        const syncDist = formData.get('syncDist') === '1';
        const syncSim = formData.get('syncSim') === '1';

        let list = getGrammarList();
        const payload = {
          id: isEdit ? item.id : createId('np'),
          pattern,
          group: formData.get('group').trim(),
          levelStyle: formData.get('levelStyle').trim(),
          meaning,
          formation: formData.get('formation').trim(),
          notes: formData.get('notes').trim(),
          usage: formData.get('usage').trim(),
          caution: formData.get('caution').trim(),
          examples: formData.get('examples').trim(),
          distinction: formData.get('distinction').trim(),
          distinctionIds: [...selectedDistIds],
          similar: formData.get('similar').trim(),
          similarIds: [...selectedSimIds],
          passage: formData.get('passage').trim(),
          level: newLevel,
          nextReviewAt,
          correctCount: isEdit ? item.correctCount || 0 : 0,
          wrongCount: isEdit ? (resetWrong ? 0 : item.wrongCount || 0) : 0
        };

        if (isEdit) {
          const idx = list.findIndex((x) => x.id === item.id);
          if (idx !== -1) list[idx] = payload;
        } else {
          list.unshift(payload);
        }

        // Đồng bộ 2 chiều độc lập (tự gắn ngược & tự gỡ chiều ngược lại nếu vừa bấm ×)
        if (syncDist || syncSim) {
          list = syncGrammarBidirectionalLinks(list, payload.id, {
            distIds: selectedDistIds,
            prevDistIds: initialDistIds,
            syncDist,
            simIds: selectedSimIds,
            prevSimIds: initialSimIds,
            syncSim
          });
        }

        saveGrammarList(list);
        closeCrudModal();

        const syncLabels = [];
        if (syncDist) syncLabels.push('Phân biệt');
        if (syncSim) syncLabels.push('Mẫu tương tự');
        const syncText =
          syncLabels.length > 0 ? ` (2 chiều: ${syncLabels.join(' & ')})` : '';

        if (isEdit) {
          showToast(
            resetWrong
              ? `Đã cập nhật & đặt lại số lần sai${syncText}!`
              : `Đã cập nhật mẫu ngữ pháp${syncText}!`
          );
        } else {
          showToast(`Đã thêm mẫu ngữ pháp mới${syncText}!`);
        }

        this.renderDynamic();
      }
    });
  },

  /**
   * Chỉ cập nhật vùng dữ liệu động để giữ nguyên trạng thái focus & bộ gõ IME của ô tìm kiếm
   */
  renderDynamic() {
    if (!this.container) return;

    const allItems = getGrammarList();
    const grammarMap = new Map(allItems.map((x) => [x.id, x]));

    for (const id of [...this.selectedIds]) {
      if (!grammarMap.has(id)) this.selectedIds.delete(id);
    }

    const draftTerm = this.searchQuery.trim();
    const activeTerms = [
      ...this.searchTerms,
      ...(draftTerm ? [draftTerm] : [])
    ].map((t) => t.toLowerCase());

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

      if (activeTerms.length === 0) return true;

      const linkedPatternsText = [
        ...(item.distinctionIds || []),
        ...(item.similarIds || [])
      ]
        .map((id) => grammarMap.get(id))
        .filter(Boolean)
        .map((g) => `${g.pattern} ${g.group}`)
        .join(' ');

      const rawJoined = [
        item.pattern,
        item.group,
        item.levelStyle || '',
        item.meaning,
        item.formation,
        item.notes || '',
        item.usage,
        item.caution || '',
        item.examples,
        item.distinction || '',
        item.similar || '',
        item.passage || '',
        linkedPatternsText
      ].join(' ');

      // Gộp cả bản gốc lẫn bản bỏ furigana `(hiragana)` để gõ Kanji liền vẫn khớp 100%
      const haystack = `${rawJoined} ${stripFurigana(rawJoined)}`.toLowerCase();

      if (this.searchMode === 'and') {
        return activeTerms.every((term) => haystack.includes(term));
      }
      return activeTerms.some((term) => haystack.includes(term));
    });

    // 1. Cập nhật chip tìm kiếm, công tắc OR/AND & nút Clear nhanh
    const chipsWrap = this.container.querySelector('#np-search-chips');
    const modeBtn = this.container.querySelector('#np-search-mode');
    const clearBtn = this.container.querySelector('#np-search-clear');
    const searchInput = this.container.querySelector('#np-search-input');

    if (chipsWrap) {
      chipsWrap.innerHTML = this.searchTerms
        .map(
          (term, idx) => `
          <span class="search-term-chip chip-color-${idx % 5}">
            <span class="search-term-text">${escapeHTML(term)}</span>
            <button
              type="button"
              class="search-term-remove"
              data-remove-term-idx="${idx}"
              title="Xóa từ khóa '${escapeHTML(term)}'"
              aria-label="Xóa từ khóa ${escapeHTML(term)}"
            >×</button>
          </span>
        `
        )
        .join('');

      chipsWrap.querySelectorAll('[data-remove-term-idx]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = parseInt(btn.dataset.removeTermIdx, 10);
          if (!Number.isNaN(idx)) {
            this.searchTerms.splice(idx, 1);
            this.renderDynamic();
            if (searchInput) searchInput.focus();
          }
        });
      });
    }

    if (searchInput) {
      searchInput.placeholder =
        this.searchTerms.length > 0
          ? 'Gõ thêm từ khóa...'
          : 'Tìm mẫu ngữ pháp (nhấn Space / Enter để tách nhiều từ khóa)...';
    }

    if (modeBtn) {
      const hasMulti = activeTerms.length >= 2 || this.searchTerms.length >= 1;
      modeBtn.style.display = hasMulti ? 'inline-flex' : 'none';
      modeBtn.textContent = this.searchMode === 'or' ? 'OR' : 'AND';
      modeBtn.classList.toggle('is-and', this.searchMode === 'and');
      modeBtn.title =
        this.searchMode === 'or'
          ? 'Đang tìm kiểu HOẶC (OR): hiển thị mẫu chứa bất kỳ từ khóa nào — bấm để đổi sang VÀ (AND)'
          : 'Đang tìm kiểu VÀ (AND): chỉ hiển thị mẫu chứa đồng thời TẤT CẢ từ khóa — bấm để đổi sang HOẶC (OR)';
    }

    if (clearBtn) {
      const hasAnySearch = this.searchTerms.length > 0 || this.searchQuery.length > 0;
      clearBtn.style.display = hasAnySearch ? 'inline-flex' : 'none';
    }

    // 2. Cập nhật thanh nút hành động (gồm nút ⚡ Đổi Lv hàng loạt khi chọn mẫu & 📋 Dán mẫu AI)
    const hasAnyDetails = (i) =>
      Boolean(
        i.notes ||
          i.usage ||
          i.caution ||
          i.examples ||
          i.distinction ||
          i.similar ||
          i.passage ||
          (i.distinctionIds && i.distinctionIds.length > 0) ||
          (i.similarIds && i.similarIds.length > 0)
      );

    const expandableItems = filtered.filter(hasAnyDetails);
    const allExpanded =
      expandableItems.length > 0 &&
      expandableItems.every((i) => this.expandedIds.has(i.id));

    const allVisibleSelected =
      filtered.length > 0 && filtered.every((i) => this.selectedIds.has(i.id));

    const actionsEl = this.container.querySelector('#np-toolbar-actions');
    actionsEl.innerHTML = `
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
        <button
          type="button"
          class="shell-secondary-btn"
          id="np-bulk-level"
          aria-haspopup="listbox"
          aria-expanded="false"
          title="Đổi nhanh cấp độ (Lv 0 – Lv 9 ★) cho toàn bộ mẫu đang tick chọn"
        >
          ⚡ Đổi Lv (${this.selectedIds.size}) ▾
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
      <button type="button" class="shell-secondary-btn" id="np-paste-md-btn" title="Dán nguyên bài khuôn mẫu Ngữ pháp Markdown từ AI">📋 Dán mẫu AI</button>
      <button type="button" class="shell-secondary-btn" id="np-import-btn">📥 Nhập file</button>
      <button type="button" class="shell-secondary-btn" id="np-export-btn">📤 Xuất file</button>
      <button type="button" class="shell-action-btn" id="np-add-btn">➕ Thêm ngữ pháp</button>
    `;

    // 3. Cập nhật dải lọc cấp độ
    const legendEl = this.container.querySelector('#np-level-legend');
    legendEl.innerHTML = [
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

    // 4. Cập nhật danh sách thẻ Ngữ pháp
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

    const listEl = this.container.querySelector('#np-item-list');
    listEl.innerHTML =
      filtered.length === 0
        ? `<div class="shell-card empty-state">Chưa có mẫu ngữ pháp nào${allItems.length > 0 ? ' khớp từ khóa / bộ lọc hiện tại' : ''}. Hãy bấm <strong>📋 Dán mẫu AI</strong>, <strong>➕ Thêm ngữ pháp</strong> hoặc <strong>📥 Nhập file</strong> nhé!</div>`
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
              if (item.usage) tags.push('💡 Sắc thái');
              if (item.caution) tags.push('⚠️ Tránh sai');
              if (item.examples) tags.push('📖 Ví dụ');
              if (hasDist) tags.push('⚖️ Phân biệt');
              if (hasSim) tags.push('≈ Tương tự');
              if (item.passage) tags.push('📰 Đoạn văn');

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

                      ${item.levelStyle ? `<div class="grammar-level-style">🏷️ ${escapeHTML(item.levelStyle)}</div>` : ''}

                      <div class="vocab-meaning grammar-meaning">${renderGrammarMarkdown(item.meaning)}</div>
                      ${item.formation ? `<div class="grammar-formation">${renderGrammarMarkdown(item.formation)}</div>` : ''}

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
                          ${renderGrammarMarkdown(item.notes)}
                        </div>
                      `
                          : ''
                      }
                      ${
                        item.usage
                          ? `
                        <div class="detail-box extra full-span">
                          <div class="detail-title">💡 Ngữ cảnh &amp; Sắc thái</div>
                          ${renderGrammarMarkdown(item.usage)}
                        </div>
                      `
                          : ''
                      }
                      ${
                        item.caution
                          ? `
                        <div class="detail-box caution full-span">
                          <div class="detail-title">⚠️ Lưu ý tránh sai / Ràng buộc vế sau</div>
                          ${renderGrammarMarkdown(item.caution)}
                        </div>
                      `
                          : ''
                      }
                      ${
                        item.examples
                          ? `
                        <div class="detail-box syn full-span">
                          <div class="detail-title">📖 Các trường hợp &amp; Ví dụ tiêu biểu</div>
                          ${renderGrammarMarkdown(item.examples)}
                        </div>
                      `
                          : ''
                      }
                      ${
                        hasDist
                          ? `
                        <div class="detail-box dist full-span">
                          <div class="detail-title">⚖️ Mẫu câu tương đương / Phân biệt</div>
                          ${renderLinkChips(item.distinctionIds, 'dist')}
                          ${item.distinction ? renderGrammarMarkdown(item.distinction) : ''}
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
                          ${item.similar ? renderGrammarMarkdown(item.similar) : ''}
                        </div>
                      `
                          : ''
                      }
                      ${
                        item.passage
                          ? `
                        <div class="detail-box passage full-span">
                          <div class="detail-title">📰 Đoạn văn mẫu thực tế</div>
                          ${renderGrammarMarkdown(item.passage)}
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

    // --- Gắn sự kiện cho vùng động ---
    legendEl.querySelectorAll('[data-lv-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.levelFilter = btn.dataset.lvFilter;
        this.renderDynamic();
      });
    });

    const selectAllBtn = actionsEl.querySelector('#np-select-all');
    if (selectAllBtn) {
      selectAllBtn.addEventListener('click', () => {
        if (allVisibleSelected) {
          filtered.forEach((i) => this.selectedIds.delete(i.id));
        } else {
          filtered.forEach((i) => this.selectedIds.add(i.id));
        }
        this.renderDynamic();
      });
    }

    const bulkLvBtn = actionsEl.querySelector('#np-bulk-level');
    if (bulkLvBtn) {
      bulkLvBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const count = this.selectedIds.size;
        if (count === 0) return;

        openQuickLevelMenu(
          bulkLvBtn,
          null,
          (newLv) => {
            const targetIds = new Set(this.selectedIds);
            const nextReview = calcNextReviewAt(newLv);
            let changedCount = 0;

            const updatedList = getGrammarList().map((item) => {
              if (!targetIds.has(item.id)) return item;
              changedCount++;
              return {
                ...item,
                level: newLv,
                nextReviewAt: nextReview
              };
            });

            this.selectedIds.clear();
            saveGrammarList(updatedList);

            const lvLabel = newLv === 9 ? 'Lv 9 ★ (Đã thuộc)' : `Lv ${newLv}`;
            showToast(`✨ Đã đổi ${changedCount} mẫu ngữ pháp sang ${lvLabel}!`);
            this.renderDynamic();
          },
          {
            title: `⚡ Đổi Lv cho ${count} mẫu đã chọn`,
            align: 'left',
            allowSame: true
          }
        );
      });
    }

    actionsEl.querySelector('#np-paste-md-btn').addEventListener('click', () => {
      GrammarIO.openPasteMarkdownModal(() => this.renderDynamic());
    });

    actionsEl.querySelector('#np-import-btn').addEventListener('click', () => {
      GrammarIO.openImportModal(() => this.renderDynamic());
    });

    actionsEl.querySelector('#np-export-btn').addEventListener('click', () => {
      GrammarIO.openExportModal(this.selectedIds);
    });

    actionsEl.querySelector('#np-add-btn').addEventListener('click', () => {
      this.openFormModal(null);
    });

    const toggleAllBtn = actionsEl.querySelector('#np-toggle-all');
    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', () => {
        if (allExpanded) expandableItems.forEach((i) => this.expandedIds.delete(i.id));
        else expandableItems.forEach((i) => this.expandedIds.add(i.id));
        this.renderDynamic();
      });
    }

    const bulkBtn = actionsEl.querySelector('#np-bulk-delete');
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
            this.renderDynamic();
          }
        );
      });
    }

    listEl.querySelectorAll('[data-check-id]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = cb.dataset.checkId;
        if (cb.checked) this.selectedIds.add(id);
        else this.selectedIds.delete(id);
        this.renderDynamic();
      });
    });

    listEl.querySelectorAll('[data-expand-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.expandId;
        if (this.expandedIds.has(id)) this.expandedIds.delete(id);
        else this.expandedIds.add(id);
        this.renderDynamic();
      });
    });

    listEl.querySelectorAll('[data-qv-open-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.openQuickView(btn.dataset.qvOpenId, false);
      });
    });

    listEl.querySelectorAll('[data-quick-lv-id]').forEach((btn) => {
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
          this.renderDynamic();
        });
      });
    });

    listEl.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = getGrammarList().find((x) => x.id === btn.dataset.editId);
        if (found) this.openFormModal(found);
      });
    });

    listEl.querySelectorAll('[data-delete-id]').forEach((btn) => {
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
          this.renderDynamic();
        });
      });
    });
  }
};