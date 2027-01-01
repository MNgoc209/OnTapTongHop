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
  formatTextWithFurigana,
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
import {
  getGrammarList,
  stripFurigana,
  renderGrammarMarkdown
} from '../nguphap/nguphap-data.js';
import { NguPhapListModule } from '../nguphap/nguphap-list.js';
import { VocabIO } from './tuvung-io.js';
import { TuVungReadingModule } from './tuvung-reading.js';

export const TuVungListModule = {
  title: 'Từ vựng / Danh sách',
  searchQuery: '',
  searchTerms: [], // Danh sách chip từ khóa tìm kiếm đồng thời
  searchMode: 'or', // 'or' (khớp 1 trong các từ) | 'and' (khớp tất cả từ)
  levelFilter: 'all', // 'all', 'due', 'leech', hoặc '0'..'9'
  expandedIds: new Set(),
  selectedIds: new Set(),
  qvHistoryStack: [], // Mảng { kind: 'vocab' | 'grammar', id }
  qvCurrent: null,
  highlightTimer: null,
  _isComposing: false,
  _scrollTopHandler: null,

  mount(container, navigateTo) {
    this.container = container;
    this.navigateTo = navigateTo;
    this._isComposing = false;
    this.renderShell();
    this.renderDynamic();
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
    if (!this.container.querySelector('#tv-item-list')) {
      this.renderShell();
    }
    this.renderDynamic();
  },

  /**
   * Vẽ khung cố định 1 lần duy nhất để giữ nguyên ô <input> tìm kiếm (chống ngắt IME Kanji)
   */
  renderShell() {
    this.container.innerHTML = `
      <div id="view-tuvung-list" class="vocab-font-scope">
        <div class="list-toolbar">
          <div class="multi-search-box" id="tv-search-box">
            <span class="multi-search-icon" aria-hidden="true">🔍</span>
            <div class="multi-search-field" id="tv-search-field">
              <div class="multi-search-chips" id="tv-search-chips"></div>
              <input
                type="text"
                class="multi-search-input"
                id="tv-search-input"
                placeholder="Tìm từ (nhấn Space / Enter để tách nhiều từ khóa)..."
                autocomplete="off"
                value="${escapeHTML(this.searchQuery)}"
              >
            </div>
            <div class="multi-search-controls">
              <button
                type="button"
                class="multi-search-mode-btn"
                id="tv-search-mode"
                title="Chuyển chế độ khớp nhiều từ: OR (chứa 1 trong các từ) / AND (chứa tất cả từ)"
              >OR</button>
              <button
                type="button"
                class="multi-search-clear-btn"
                id="tv-search-clear"
                title="Xóa nhanh toàn bộ từ khóa tìm kiếm"
                aria-label="Xóa tìm kiếm"
                style="display: none;"
              >✕</button>
            </div>
          </div>
          <div class="list-toolbar-actions" id="tv-toolbar-actions"></div>
        </div>

        <div class="level-legend" id="tv-level-legend"></div>
        <div class="item-list" id="tv-item-list"></div>

        <button
          type="button"
          class="list-scroll-top-btn"
          id="tv-scroll-top-btn"
          title="Lên nhanh đầu trang"
          aria-label="Lên nhanh đầu trang"
        >
          <span aria-hidden="true">↑</span>
        </button>
      </div>
    `;

    const searchBox = this.container.querySelector('#tv-search-box');
    const searchInput = this.container.querySelector('#tv-search-input');
    const modeBtn = this.container.querySelector('#tv-search-mode');
    const clearBtn = this.container.querySelector('#tv-search-clear');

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
    const scrollTopBtn = this.container.querySelector('#tv-scroll-top-btn');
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

  openQuickView(targetId, isChained = false, kind = 'vocab') {
    if (kind === 'grammar') {
      const allGrammar = getGrammarList();
      if (!allGrammar.some((g) => g.id === targetId)) {
        showToast('Mẫu ngữ pháp được liên kết không còn trong danh sách!');
        return;
      }
    } else {
      const allList = getVocabList();
      if (!allList.some((x) => x.id === targetId)) {
        showToast('Từ vựng được liên kết không còn trong danh sách!');
        return;
      }
    }

    if (
      isChained &&
      this.qvCurrent &&
      (this.qvCurrent.id !== targetId || this.qvCurrent.kind !== kind)
    ) {
      this.qvHistoryStack.push({ ...this.qvCurrent });
    } else if (!isChained) {
      this.qvHistoryStack = [];
    }

    if (kind === 'grammar') {
      this.renderGrammarQuickView(targetId);
    } else {
      this.renderQuickView(targetId);
    }
  },

  renderQuickView(vocabId) {
    const allList = getVocabList();
    const vocabMap = new Map(allList.map((x) => [x.id, x]));
    const item = vocabMap.get(vocabId);

    if (!item) {
      closeQuickViewModal();
      return;
    }

    const grammarMap = new Map(getGrammarList().map((g) => [g.id, g]));

    this.qvCurrent = { kind: 'vocab', id: vocabId };
    const timeStatus = getReviewTimeStatus(item);
    const synLinked = (item.synonymIds || [])
      .map((id) => vocabMap.get(id))
      .filter(Boolean);
    const antLinked = (item.antonymIds || [])
      .map((id) => vocabMap.get(id))
      .filter(Boolean);
    const gramLinked = (item.relatedGrammarIds || [])
      .map((id) => grammarMap.get(id))
      .filter(Boolean);

    const renderQvVocabChips = (arr, type) =>
      arr
        .map(
          (target) => `
        <button type="button" class="vocab-link-chip ${type}" data-qv-chain-kind="vocab" data-qv-chain-id="${target.id}">
          <span>🔗 ${escapeHTML(target.kanji || target.reading)}</span>
          ${target.kanji && target.reading ? `<span class="chip-sub">(${escapeHTML(target.reading)})</span>` : ''}
        </button>
      `
        )
        .join('');

    const renderQvGrammarChips = (arr) =>
      arr
        .map(
          (g) => `
        <button type="button" class="vocab-link-chip gram" data-qv-chain-kind="grammar" data-qv-chain-id="${g.id}">
          <span>📘 ${escapeHTML(g.pattern)}</span>
          ${g.group ? `<span class="chip-sub">(${escapeHTML(g.group)})</span>` : ''}
        </button>
      `
        )
        .join('');

    // Bọc trong .vocab-font-scope.qv-vocab-scope để vừa giữ cỡ chữ A-/A/A+ vừa giữ gap thoáng giữa các thẻ
    const bodyHtml = `
      <div class="vocab-font-scope qv-vocab-scope">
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
            ${formatTextWithFurigana(item.meaning)}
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
            <div class="detail-title">💡 Cụm từ</div>
            <div class="multiline-text">${formatTextWithFurigana(item.extra)}</div>
          </div>
        `
            : ''
        }

        ${
          synLinked.length > 0 || item.synonyms
            ? `
          <div class="detail-box syn">
            <div class="detail-title">≈ Đồng nghĩa</div>
            ${synLinked.length > 0 ? `<div class="link-chip-row">${renderQvVocabChips(synLinked, 'syn')}</div>` : ''}
            ${item.synonyms ? `<div class="multiline-text">${formatTextWithFurigana(item.synonyms)}</div>` : ''}
          </div>
        `
            : ''
        }

        ${
          antLinked.length > 0 || item.antonyms
            ? `
          <div class="detail-box ant">
            <div class="detail-title">⇄ Trái nghĩa</div>
            ${antLinked.length > 0 ? `<div class="link-chip-row">${renderQvVocabChips(antLinked, 'ant')}</div>` : ''}
            ${item.antonyms ? `<div class="multiline-text">${formatTextWithFurigana(item.antonyms)}</div>` : ''}
          </div>
        `
            : ''
        }

        ${
          gramLinked.length > 0 || item.relatedGrammar
            ? `
          <div class="detail-box gram">
            <div class="detail-title">📘 Ngữ pháp liên quan</div>
            ${gramLinked.length > 0 ? `<div class="link-chip-row">${renderQvGrammarChips(gramLinked)}</div>` : ''}
            ${item.relatedGrammar ? `<div class="multiline-text">${formatTextWithFurigana(item.relatedGrammar)}</div>` : ''}
          </div>
        `
            : ''
        }
      </div>
    `;

    openQuickViewModal({
      title: '🔗 Xem nhanh từ liên kết',
      bodyHtml,
      showBack: this.qvHistoryStack.length > 0,
      jumpLabel: '📍 Đi tới thẻ trong danh sách →',
      onBack: () => {
        if (this.qvHistoryStack.length === 0) return;
        const prev = this.qvHistoryStack.pop();
        if (prev.kind === 'grammar') this.renderGrammarQuickView(prev.id);
        else this.renderQuickView(prev.id);
      },
      onJump: () => {
        const targetId = this.qvCurrent?.id;
        closeQuickViewModal();
        if (targetId) this.jumpToCard(targetId);
      },
      onClose: () => {
        this.qvHistoryStack = [];
        this.qvCurrent = null;
      },
      afterRender: (bodyEl) => {
        bodyEl.querySelectorAll('[data-qv-chain-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.openQuickView(
              btn.dataset.qvChainId,
              true,
              btn.dataset.qvChainKind || 'vocab'
            );
          });
        });
      }
    });
  },

  /**
   * Xem nhanh mẫu Ngữ pháp được gắn ở mục "📘 Ngữ pháp liên quan" trên thẻ Từ vựng
   * (Không gắn .vocab-font-scope để giữ đúng cỡ chữ gốc của Ngữ pháp & hỗ trợ Markdown đầy đủ)
   */
  renderGrammarQuickView(grammarId) {
    const allGrammar = getGrammarList();
    const grammarMap = new Map(allGrammar.map((g) => [g.id, g]));
    const item = grammarMap.get(grammarId);

    if (!item) {
      closeQuickViewModal();
      return;
    }

    this.qvCurrent = { kind: 'grammar', id: grammarId };
    const timeStatus = getReviewTimeStatus(item);
    const distLinked = (item.distinctionIds || [])
      .map((id) => grammarMap.get(id))
      .filter(Boolean);
    const simLinked = (item.similarIds || [])
      .map((id) => grammarMap.get(id))
      .filter(Boolean);

    const renderQvGrammarChips = (arr, type) =>
      arr
        .map(
          (target) => `
        <button type="button" class="vocab-link-chip ${type}" data-qv-chain-kind="grammar" data-qv-chain-id="${target.id}">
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
          <div class="detail-title">📖 Câu ví dụ</div>
          ${renderGrammarMarkdown(item.examples)}
        </div>
      `
          : ''
      }

      ${
        distLinked.length > 0 || item.distinction
          ? `
        <div class="detail-box dist">
          <div class="detail-title">⚖️ Phân biệt</div>
          ${distLinked.length > 0 ? `<div class="link-chip-row">${renderQvGrammarChips(distLinked, 'dist')}</div>` : ''}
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
          ${simLinked.length > 0 ? `<div class="link-chip-row">${renderQvGrammarChips(simLinked, 'sim')}</div>` : ''}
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
      title: '📘 Xem nhanh ngữ pháp liên quan',
      bodyHtml,
      showBack: this.qvHistoryStack.length > 0,
      jumpLabel: '📍 Đi tới thẻ Ngữ pháp →',
      onBack: () => {
        if (this.qvHistoryStack.length === 0) return;
        const prev = this.qvHistoryStack.pop();
        if (prev.kind === 'grammar') this.renderGrammarQuickView(prev.id);
        else this.renderQuickView(prev.id);
      },
      onJump: () => {
        const targetGrammarId = this.qvCurrent?.id;
        closeQuickViewModal();
        if (targetGrammarId && typeof this.navigateTo === 'function') {
          NguPhapListModule.pendingJumpId = targetGrammarId;
          this.navigateTo('nguphap-list');
        }
      },
      onClose: () => {
        this.qvHistoryStack = [];
        this.qvCurrent = null;
      },
      afterRender: (bodyEl) => {
        bodyEl.querySelectorAll('[data-qv-chain-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.openQuickView(btn.dataset.qvChainId, true, 'grammar');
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
      const inputEl = this.container.querySelector('#tv-search-input');
      if (inputEl) inputEl.value = '';
    }

    this.expandedIds.add(targetId);
    this.renderDynamic();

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
    const allGrammar = getGrammarList();
    const grammarMap = new Map(allGrammar.map((g) => [g.id, g]));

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
      relatedGrammar: '',
      relatedGrammarIds: [],
      level: 0,
      nextReviewAt: calcNextReviewAt(0),
      correctCount: 0,
      wrongCount: 0
    };

    // Lưu bản gốc lúc mở form để nếu bật 2 chiều & bấm gỡ × thì tự gỡ luôn chiều ngược lại
    const initialSynIds = [...(item.synonymIds || [])].filter((id) => vocabMap.has(id));
    const initialAntIds = [...(item.antonymIds || [])].filter((id) => vocabMap.has(id));

    const selectedSynIds = [...initialSynIds];
    const selectedAntIds = [...initialAntIds];
    const selectedGrammarIds = [...(item.relatedGrammarIds || [])].filter((id) =>
      grammarMap.has(id)
    );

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
            <span>💡 Cụm từ</span>
            <span class="form-hint">Enter xuống dòng • Thu gọn trên thẻ</span>
          </label>
          <textarea class="form-textarea" name="extra" placeholder="Nhập các cụm từ hay đi kèm, collocation, câu ví dụ ngắn...">${escapeHTML(item.extra)}</textarea>
        </div>

        <!-- ĐỒNG NGHĨA + CÔNG TẮC 2 CHIỀU ĐỘC LẬP -->
        <div class="form-field">
          <label class="form-label">
            <span>≈ Đồng nghĩa</span>
            <span class="form-hint">Liên kết từ trong kho &amp;/hoặc ghi chú tự do</span>
          </label>
          <div class="link-picker-box syn" data-picker="syn">
            <div class="picker-inline-switch">
              <div class="switch-info">
                <span class="switch-title">🔁 Liên kết 2 chiều Đồng nghĩa</span>
                <span class="switch-desc">Bật để tự gắn ngược &amp; tự gỡ chiều ngược khi xóa chip ×</span>
              </div>
              <label class="toggle-switch toggle-switch-sm" title="Bật/tắt liên kết 2 chiều riêng cho Đồng nghĩa">
                <input type="checkbox" name="bidirectionalSyn" value="1">
                <span class="toggle-slider"></span>
              </label>
            </div>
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

        <!-- TRÁI NGHĨA + CÔNG TẮC 2 CHIỀU ĐỘC LẬP -->
        <div class="form-field">
          <label class="form-label">
            <span>⇄ Trái nghĩa</span>
            <span class="form-hint">Liên kết từ trong kho &amp;/hoặc ghi chú tự do</span>
          </label>
          <div class="link-picker-box ant" data-picker="ant">
            <div class="picker-inline-switch">
              <div class="switch-info">
                <span class="switch-title">🔁 Liên kết 2 chiều Trái nghĩa</span>
                <span class="switch-desc">Bật để tự gắn ngược &amp; tự gỡ chiều ngược khi xóa chip ×</span>
              </div>
              <label class="toggle-switch toggle-switch-sm" title="Bật/tắt liên kết 2 chiều riêng cho Trái nghĩa">
                <input type="checkbox" name="bidirectionalAnt" value="1">
                <span class="toggle-slider"></span>
              </label>
            </div>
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

        <!-- MỤC CUỐI: NGỮ PHÁP LIÊN QUAN (1 CHIỀU TỪ TỪ VỰNG -> NGỮ PHÁP) -->
        <div class="form-field">
          <label class="form-label">
            <span>📘 Ngữ pháp liên quan</span>
            <span class="form-hint">Liên kết 1 chiều tới kho Ngữ pháp &amp;/hoặc ghi chú tự do</span>
          </label>
          <div class="link-picker-box gram" data-picker="gram">
            <div class="link-chip-row" id="picker-chips-gram"></div>
            <div class="picker-search-wrap">
              <input
                type="text"
                class="picker-search-input"
                id="picker-input-gram"
                placeholder="🔍 Tìm mẫu ngữ pháp trong kho để gắn liên kết..."
                autocomplete="off"
              >
              <div class="picker-dropdown" id="picker-dropdown-gram"></div>
            </div>
            <textarea class="form-textarea" style="min-height: 58px;" name="relatedGrammar" placeholder="Ghi chú cấu trúc / ngữ pháp liên quan tự do (Enter xuống dòng)...">${escapeHTML(item.relatedGrammar || '')}</textarea>
          </div>
        </div>
      `,
      afterRender: (bodyEl) => {
        const setupVocabPicker = (type, idList) => {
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
              const joined = `${v.kanji} ${v.reading} ${v.meaning}`;
              return `${joined} ${stripFurigana(joined)}`.toLowerCase().includes(q);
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

        const setupGrammarPicker = (idList) => {
          const chipsWrap = bodyEl.querySelector('#picker-chips-gram');
          const inputEl = bodyEl.querySelector('#picker-input-gram');
          const dropdownEl = bodyEl.querySelector('#picker-dropdown-gram');

          const renderChips = () => {
            if (idList.length === 0) {
              chipsWrap.innerHTML = '';
              chipsWrap.style.display = 'none';
              return;
            }
            chipsWrap.style.display = 'flex';
            chipsWrap.innerHTML = idList
              .map((id) => {
                const g = grammarMap.get(id);
                if (!g) return '';
                return `
                  <span class="vocab-link-chip gram">
                    <span>📘 ${escapeHTML(g.pattern)}</span>
                    ${g.group ? `<span class="chip-sub">(${escapeHTML(g.group)})</span>` : ''}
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
              if (idList.includes(g.id)) return false;
              if (!q) return true;
              const joined = `${g.pattern} ${g.group} ${g.meaning} ${g.formation}`;
              return `${joined} ${stripFurigana(joined)}`.toLowerCase().includes(q);
            });

            if (candidates.length === 0) {
              dropdownEl.innerHTML = `<div class="picker-empty">${
                allGrammar.length === 0
                  ? 'Kho Ngữ pháp đang trống'
                  : 'Không tìm thấy mẫu ngữ pháp phù hợp'
              }</div>`;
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

        setupVocabPicker('syn', selectedSynIds);
        setupVocabPicker('ant', selectedAntIds);
        setupGrammarPicker(selectedGrammarIds);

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

        const syncSyn = formData.get('bidirectionalSyn') === '1';
        const syncAnt = formData.get('bidirectionalAnt') === '1';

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
          relatedGrammar: formData.get('relatedGrammar').trim(),
          relatedGrammarIds: [...selectedGrammarIds],
          level: newLevel,
          nextReviewAt,
          correctCount: isEdit ? item.correctCount || 0 : 0,
          wrongCount: isEdit ? (resetWrong ? 0 : item.wrongCount || 0) : 0
        };

        if (isEdit) {
          const idx = list.findIndex((x) => x.id === item.id);
          if (idx !== -1) list[idx] = payload;
        } else {
          // Từ mới tạo từ form đẩy lên đầu danh sách (e, d, c, b, a)
          list.unshift(payload);
        }

        if (syncSyn || syncAnt) {
          list = syncBidirectionalLinks(list, payload.id, {
            synIds: selectedSynIds,
            prevSynIds: initialSynIds,
            syncSyn,
            antIds: selectedAntIds,
            prevAntIds: initialAntIds,
            syncAnt
          });
        }

        saveVocabList(list);
        closeCrudModal();

        const syncNotes = [];
        if (syncSyn) syncNotes.push('2 chiều Đồng nghĩa');
        if (syncAnt) syncNotes.push('2 chiều Trái nghĩa');
        const syncSuffix = syncNotes.length > 0 ? ` (${syncNotes.join(' · ')})` : '';

        if (isEdit) {
          showToast(
            resetWrong
              ? `Đã cập nhật & đặt lại số lần sai${syncSuffix}!`
              : `Đã cập nhật từ vựng${syncSuffix}!`
          );
        } else {
          showToast(`Đã thêm từ vựng mới${syncSuffix}!`);
        }

        this.renderDynamic();
      }
    });
  },

  /**
   * Chỉ cập nhật các vùng dữ liệu động để giữ nguyên focus & bộ gõ IME của ô tìm kiếm
   */
  renderDynamic() {
    if (!this.container) return;

    const allItems = getVocabList();
    const vocabMap = new Map(allItems.map((x) => [x.id, x]));
    const grammarMap = new Map(getGrammarList().map((g) => [g.id, g]));

    for (const id of [...this.selectedIds]) {
      if (!vocabMap.has(id)) this.selectedIds.delete(id);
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

      const linkedWordsText = [
        ...(item.synonymIds || []),
        ...(item.antonymIds || [])
      ]
        .map((id) => vocabMap.get(id))
        .filter(Boolean)
        .map((v) => `${v.kanji} ${v.reading}`)
        .join(' ');

      const linkedGrammarText = (item.relatedGrammarIds || [])
        .map((id) => grammarMap.get(id))
        .filter(Boolean)
        .map((g) => `${g.pattern} ${g.group}`)
        .join(' ');

      const rawJoined = [
        item.kanji,
        item.reading,
        item.pos,
        item.meaning,
        item.extra,
        item.synonyms,
        item.antonyms,
        item.relatedGrammar || '',
        linkedWordsText,
        linkedGrammarText
      ].join(' ');

      // Gộp cả bản gốc lẫn bản bỏ furigana `Kanji(kana)` để gõ Kanji liền như 繰り返し, 見逃し配信 vẫn khớp 100%
      const haystack = `${rawJoined} ${stripFurigana(rawJoined)}`.toLowerCase();

      if (this.searchMode === 'and') {
        return activeTerms.every((term) => haystack.includes(term));
      }
      return activeTerms.some((term) => haystack.includes(term));
    });

    // 1. Cập nhật các chip từ khóa màu riêng + nút OR/AND + nút Clear nhanh
    const chipsWrap = this.container.querySelector('#tv-search-chips');
    const modeBtn = this.container.querySelector('#tv-search-mode');
    const clearBtn = this.container.querySelector('#tv-search-clear');
    const searchInput = this.container.querySelector('#tv-search-input');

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
          : 'Tìm từ (nhấn Space / Enter để tách nhiều từ khóa)...';
    }

    if (modeBtn) {
      const hasMulti = activeTerms.length >= 2 || this.searchTerms.length >= 1;
      modeBtn.style.display = hasMulti ? 'inline-flex' : 'none';
      modeBtn.textContent = this.searchMode === 'or' ? 'OR' : 'AND';
      modeBtn.classList.toggle('is-and', this.searchMode === 'and');
      modeBtn.title =
        this.searchMode === 'or'
          ? 'Đang tìm kiểu HOẶC (OR): hiển thị thẻ chứa bất kỳ từ khóa nào — bấm để đổi sang VÀ (AND)'
          : 'Đang tìm kiểu VÀ (AND): chỉ hiển thị thẻ chứa đồng thời TẤT CẢ từ khóa — bấm để đổi sang HOẶC (OR)';
    }

    if (clearBtn) {
      const hasAnySearch = this.searchTerms.length > 0 || this.searchQuery.length > 0;
      clearBtn.style.display = hasAnySearch ? 'inline-flex' : 'none';
    }

    // 2. Cập nhật thanh nút hành động (gồm nút ⚡ Đổi Lv hàng loạt khi chọn từ & 📋 Dán mẫu AI)
    const hasAnyDetails = (i) =>
      Boolean(
        i.extra ||
          i.synonyms ||
          i.antonyms ||
          i.relatedGrammar ||
          (i.synonymIds && i.synonymIds.length > 0) ||
          (i.antonymIds && i.antonymIds.length > 0) ||
          (i.relatedGrammarIds && i.relatedGrammarIds.length > 0)
      );

    const expandableItems = filtered.filter(hasAnyDetails);
    const allExpanded =
      expandableItems.length > 0 &&
      expandableItems.every((i) => this.expandedIds.has(i.id));

    const allVisibleSelected =
      filtered.length > 0 && filtered.every((i) => this.selectedIds.has(i.id));

    const selectedKanjiCount = allItems.filter(
      (i) =>
        this.selectedIds.has(i.id) &&
        (i.kanji || '').trim() &&
        (i.reading || '').trim()
    ).length;

    const actionsEl = this.container.querySelector('#tv-toolbar-actions');
    actionsEl.innerHTML = `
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
        this.selectedIds.size > 0
          ? `
        <button
          type="button"
          class="shell-secondary-btn"
          id="tv-bulk-level"
          aria-haspopup="listbox"
          aria-expanded="false"
          title="Đổi nhanh cấp độ (Lv 0 – Lv 9 ★) cho toàn bộ từ đang tick chọn"
        >
          ⚡ Đổi Lv (${this.selectedIds.size}) ▾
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
      <button type="button" class="shell-secondary-btn" id="tv-paste-ai-btn" title="Dán nhanh bảng từ vựng Markdown / Tab / Khối từ AI">📋 Dán mẫu AI</button>
      <button type="button" class="shell-secondary-btn" id="tv-import-btn">📥 Nhập file</button>
      <button type="button" class="shell-secondary-btn" id="tv-export-btn">📤 Xuất file</button>
      <button type="button" class="shell-action-btn" id="tv-add-btn">➕ Thêm từ vựng</button>
    `;

    // 3. Cập nhật dải lọc cấp độ
    const legendEl = this.container.querySelector('#tv-level-legend');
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

    // 4. Cập nhật danh sách thẻ
    const renderVocabLinkChips = (ids = [], type) => {
      const linked = ids.map((id) => vocabMap.get(id)).filter(Boolean);
      if (linked.length === 0) return '';
      return `
        <div class="link-chip-row">
          ${linked
            .map(
              (target) => `
            <button type="button" class="vocab-link-chip ${type}" data-qv-kind="vocab" data-qv-open-id="${target.id}" title="Bấm để xem nhanh từ này">
              <span>🔗 ${escapeHTML(target.kanji || target.reading)}</span>
              ${target.kanji && target.reading ? `<span class="chip-sub">(${escapeHTML(target.reading)})</span>` : ''}
            </button>
          `
            )
            .join('')}
        </div>
      `;
    };

    const renderGrammarLinkChips = (ids = []) => {
      const linked = ids.map((id) => grammarMap.get(id)).filter(Boolean);
      if (linked.length === 0) return '';
      return `
        <div class="link-chip-row">
          ${linked
            .map(
              (g) => `
            <button type="button" class="vocab-link-chip gram" data-qv-kind="grammar" data-qv-open-id="${g.id}" title="Bấm để xem nhanh mẫu ngữ pháp này">
              <span>📘 ${escapeHTML(g.pattern)}</span>
              ${g.group ? `<span class="chip-sub">(${escapeHTML(g.group)})</span>` : ''}
            </button>
          `
            )
            .join('')}
        </div>
      `;
    };

    const listEl = this.container.querySelector('#tv-item-list');
    listEl.innerHTML =
      filtered.length === 0
        ? `<div class="shell-card empty-state">Chưa có từ vựng nào${allItems.length > 0 ? ' khớp từ khóa / bộ lọc hiện tại' : ''}. Hãy bấm <strong>📋 Dán mẫu AI</strong>, <strong>➕ Thêm từ vựng</strong> hoặc <strong>📥 Nhập file</strong> nhé!</div>`
        : filtered
            .map((item) => {
              const hasSyn = Boolean(
                item.synonyms || (item.synonymIds && item.synonymIds.length > 0)
              );
              const hasAnt = Boolean(
                item.antonyms || (item.antonymIds && item.antonymIds.length > 0)
              );
              const hasGram = Boolean(
                item.relatedGrammar ||
                  (item.relatedGrammarIds && item.relatedGrammarIds.length > 0)
              );

              const tags = [];
              if (item.extra) tags.push('💡 Cụm từ');
              if (hasSyn) tags.push('≈ Đồng nghĩa');
              if (hasAnt) tags.push('⇄ Trái nghĩa');
              if (hasGram) tags.push('📘 Ngữ pháp');

              const hasDetails = tags.length > 0;
              const isExpanded = this.expandedIds.has(item.id);
              const isChecked = this.selectedIds.has(item.id);
              const timeStatus = getReviewTimeStatus(item);
              const leechFlag = isLeech(item);
              const lv = clampLevel(item.level);
              const lvText = lv === 9 ? 'Lv 9 ★' : `Lv ${lv}`;

              // Kiểu 1: Tiêu đề từ vựng luôn giữ nguyên Kanji + Cách đọc màu bên cạnh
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
                      <div class="vocab-meaning">${formatTextWithFurigana(item.meaning)}</div>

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
                          <div class="detail-title">💡 Cụm từ</div>
                          <div class="multiline-text">${formatTextWithFurigana(item.extra)}</div>
                        </div>
                      `
                          : ''
                      }
                      ${
                        hasSyn
                          ? `
                        <div class="detail-box syn">
                          <div class="detail-title">≈ Đồng nghĩa</div>
                          ${renderVocabLinkChips(item.synonymIds, 'syn')}
                          ${item.synonyms ? `<div class="multiline-text">${formatTextWithFurigana(item.synonyms)}</div>` : ''}
                        </div>
                      `
                          : ''
                      }
                      ${
                        hasAnt
                          ? `
                        <div class="detail-box ant">
                          <div class="detail-title">⇄ Trái nghĩa</div>
                          ${renderVocabLinkChips(item.antonymIds, 'ant')}
                          ${item.antonyms ? `<div class="multiline-text">${formatTextWithFurigana(item.antonyms)}</div>` : ''}
                        </div>
                      `
                          : ''
                      }
                      ${
                        hasGram
                          ? `
                        <div class="detail-box gram full-span">
                          <div class="detail-title">📘 Ngữ pháp liên quan</div>
                          ${renderGrammarLinkChips(item.relatedGrammarIds)}
                          ${item.relatedGrammar ? `<div class="multiline-text">${formatTextWithFurigana(item.relatedGrammar)}</div>` : ''}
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

    const selectAllBtn = actionsEl.querySelector('#tv-select-all');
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

    const bulkLvBtn = actionsEl.querySelector('#tv-bulk-level');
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

            const updatedList = getVocabList().map((item) => {
              if (!targetIds.has(item.id)) return item;
              changedCount++;
              return {
                ...item,
                level: newLv,
                nextReviewAt: nextReview
              };
            });

            this.selectedIds.clear();
            saveVocabList(updatedList);

            const lvLabel = newLv === 9 ? 'Lv 9 ★ (Đã thuộc)' : `Lv ${newLv}`;
            showToast(`✨ Đã đổi ${changedCount} từ vựng sang ${lvLabel}!`);
            this.renderDynamic();
          },
          {
            title: `⚡ Đổi Lv cho ${count} từ đã chọn`,
            align: 'left',
            allowSame: true
          }
        );
      });
    }

    actionsEl.querySelector('#tv-paste-ai-btn').addEventListener('click', () => {
      VocabIO.openPasteAIModal(() => this.renderDynamic());
    });

    actionsEl.querySelector('#tv-import-btn').addEventListener('click', () => {
      VocabIO.openImportModal(() => this.renderDynamic());
    });

    actionsEl.querySelector('#tv-export-btn').addEventListener('click', () => {
      VocabIO.openExportModal(this.selectedIds);
    });

    actionsEl.querySelector('#tv-add-btn').addEventListener('click', () => {
      this.openFormModal(null);
    });

    const practiceSelectedBtn = actionsEl.querySelector('#tv-practice-selected');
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

    const toggleAllBtn = actionsEl.querySelector('#tv-toggle-all');
    if (toggleAllBtn) {
      toggleAllBtn.addEventListener('click', () => {
        if (allExpanded) expandableItems.forEach((i) => this.expandedIds.delete(i.id));
        else expandableItems.forEach((i) => this.expandedIds.add(i.id));
        this.renderDynamic();
      });
    }

    const bulkBtn = actionsEl.querySelector('#tv-bulk-delete');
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
        this.openQuickView(
          btn.dataset.qvOpenId,
          false,
          btn.dataset.qvKind || 'vocab'
        );
      });
    });

    listEl.querySelectorAll('[data-quick-lv-id]').forEach((btn) => {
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
          this.renderDynamic();
        });
      });
    });

    listEl.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = getVocabList().find((x) => x.id === btn.dataset.editId);
        if (found) this.openFormModal(found);
      });
    });

    listEl.querySelectorAll('[data-delete-id]').forEach((btn) => {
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
          this.renderDynamic();
        });
      });
    });
  }
};