import { escapeHTML, createId } from '../../js/srs.js';
import {
  openIOModal,
  closeIOModal,
  openCrudModal,
  closeCrudModal,
  openConfirmModal,
  showToast
} from '../../js/ui.js';
import { stripFurigana } from '../nguphap/nguphap-data.js';
import {
  POS_GROUP_META,
  POS_LEGEND_ORDER,
  getSentenceList,
  saveSentenceList,
  loadSentenceUIPrefs,
  saveSentenceUIPrefs,
  formatSentenceInlineMarkdown,
  getPosClass,
  getPosVarsStyle,
  segmentSentenceFromTable,
  getChunkSegmentIndices,
  parseAISentenceMarkdownList
} from './phantich-data.js';

const initialPrefs = loadSentenceUIPrefs();

export const PhanTichListModule = {
  title: 'Phân tích câu',
  searchQuery: '',
  searchTerms: [],
  searchMode: 'or', // 'or' | 'and'
  sourceFilter: initialPrefs.sourceFilter || 'all', // 'all' | 'study' | 'game'
  subtagFilter: '',
  expandedIds: new Set(),
  selectedIds: new Set(),
  cardUIState: new Map(), // { selectedSegIdx, activePosCls, activeChunkIdx, showTable }
  _hasAutoExpandedFirst: false,
  _isComposing: false,
  _scrollTopHandler: null,

  mount(container, navigateTo) {
    this.container = container;
    this.navigateTo = navigateTo;
    this._isComposing = false;

    // Khôi phục bộ lọc nguồn gần nhất (kể cả sau khi tải lại trang)
    const prefs = loadSentenceUIPrefs();
    this.sourceFilter = prefs.sourceFilter || 'all';

    // Tự mở sẵn câu đầu tiên ở lần vào đầu tiên cho dễ nhìn cấu trúc
    const list = getSentenceList();
    if (!this._hasAutoExpandedFirst && list.length > 0 && this.expandedIds.size === 0) {
      this.expandedIds.add(list[0].id);
      this._hasAutoExpandedFirst = true;
    }

    this.renderShell();
    this.renderDynamic();
  },

  unmount() {
    this._isComposing = false;
    if (this._scrollTopHandler) {
      window.removeEventListener('scroll', this._scrollTopHandler);
      this._scrollTopHandler = null;
    }
  },

  render() {
    if (!this.container) return;
    if (!this.container.querySelector('#pt-item-list')) {
      this.renderShell();
    }
    this.renderDynamic();
  },

  /**
   * Lấy trạng thái tương tác cục bộ của từng thẻ câu (từ đang bấm, lọc từ loại, cụm đang soi, mở bảng gốc)
   */
  getCardUI(id) {
    if (!this.cardUIState.has(id)) {
      this.cardUIState.set(id, {
        selectedSegIdx: null,
        activePosCls: null,
        activeChunkIdx: null,
        showTable: false
      });
    }
    return this.cardUIState.get(id);
  },

  /**
   * Khóa chuẩn hóa để phát hiện câu trùng khi dán từ AI
   */
  makeSentenceKey(rawSentence = '') {
    return stripFurigana(rawSentence)
      .replace(/[\s\u3000、。！？「」『』.,!?]+/g, '')
      .toLowerCase();
  },

  /**
   * Vẽ khung cố định 1 lần duy nhất để giữ nguyên ô <input> tìm kiếm (chống ngắt IME Kanji)
   */
  renderShell() {
    this.container.innerHTML = `
      <div id="view-phantich-list">
        <div class="list-toolbar">
          <div class="multi-search-box" id="pt-search-box">
            <span class="multi-search-icon" aria-hidden="true">🔍</span>
            <div class="multi-search-field" id="pt-search-field">
              <div class="multi-search-chips" id="pt-search-chips"></div>
              <input
                type="text"
                class="multi-search-input"
                id="pt-search-input"
                placeholder="Tìm câu tiếng Nhật, nghĩa, tên game, bài học (Space / Enter tách từ)..."
                autocomplete="off"
                value="${escapeHTML(this.searchQuery)}"
              >
            </div>
            <div class="multi-search-controls">
              <button
                type="button"
                class="multi-search-mode-btn"
                id="pt-search-mode"
                title="Chuyển chế độ khớp nhiều từ: OR / AND"
              >OR</button>
              <button
                type="button"
                class="multi-search-clear-btn"
                id="pt-search-clear"
                title="Xóa nhanh toàn bộ từ khóa tìm kiếm"
                aria-label="Xóa tìm kiếm"
                style="display: none;"
              >✕</button>
            </div>
          </div>
          <div class="list-toolbar-actions" id="pt-toolbar-actions"></div>
        </div>

        <div class="sa-source-filter-bar" id="pt-source-filter-bar"></div>
        <div class="item-list" id="pt-item-list"></div>

        <button
          type="button"
          class="list-scroll-top-btn"
          id="pt-scroll-top-btn"
          title="Lên nhanh đầu trang"
          aria-label="Lên nhanh đầu trang"
        >
          <span aria-hidden="true">↑</span>
        </button>
      </div>
    `;

    const searchBox = this.container.querySelector('#pt-search-box');
    const searchInput = this.container.querySelector('#pt-search-input');
    const modeBtn = this.container.querySelector('#pt-search-mode');
    const clearBtn = this.container.querySelector('#pt-search-clear');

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

    // Nút mũi tên lên nhanh đầu trang (hiện khi cuộn xuống > 260px)
    const scrollTopBtn = this.container.querySelector('#pt-scroll-top-btn');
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

  /**
   * Hộp thoại 📋 Dán mẫu AI Phân tích câu (hỗ trợ dán 1 câu hoặc nhiều câu `## Câu 1` / `## Câu 2`)
   */
  openPasteModal() {
    const prefs = loadSentenceUIPrefs();
    const existingList = getSentenceList();
    const existingKeys = new Set(
      existingList.map((item) => this.makeSentenceKey(item.sentence))
    );

    let chosenSource =
      this.sourceFilter === 'game' || this.sourceFilter === 'study'
        ? this.sourceFilter
        : prefs.lastPasteSource || 'study';
    let parsedList = [];

    const bodyHtml = `
      <div class="io-template-bar">
        <span>
          ✨ <strong>Dán nguyên bài AI Markdown</strong> (hỗ trợ 1 câu <code>## 1.</code> hoặc nhiều câu liền lúc <code>## Câu 1</code>, <code>## Câu 2</code>…) — web tự bóc tách từng từ bấm xem nghĩa &amp; giữ nguyên bảng gốc.
        </span>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label">Nguồn câu</label>
          <div class="sa-source-toggle-group">
            <button
              type="button"
              class="sa-source-toggle-btn ${chosenSource === 'study' ? 'active' : ''}"
              data-pt-pick-source="study"
            >📚 Học tập</button>
            <button
              type="button"
              class="sa-source-toggle-btn ${chosenSource === 'game' ? 'active' : ''}"
              data-pt-pick-source="game"
            >🎮 Game</button>
          </div>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>Nhãn phụ</span>
            <span class="form-hint">Tùy chọn</span>
          </label>
          <input
            type="text"
            class="form-input"
            id="pt-paste-subtag"
            placeholder="VD: Tên game, JLPT N2, Đọc hiểu..."
            value="${escapeHTML(prefs.lastPasteSubtag || '')}"
          >
        </div>
      </div>

      <div id="pt-subtag-suggestions" class="sa-subtag-suggest-row"></div>

      <div class="form-field">
        <label class="form-label">
          <span>📋 Nội dung AI trả về</span>
          <button type="button" class="shell-secondary-btn" id="pt-paste-clear" style="padding: 3px 9px; font-size: 0.75rem;">✕ Xóa trắng</button>
        </label>
        <textarea
          class="form-textarea gm-paste-textarea"
          id="pt-paste-textarea"
          placeholder="Dán bài Phân tích câu từ AI vào đây...&#10;&#10;## 1. Câu gốc & Dịch nghĩa&#10;**Câu gốc:** ...&#10;**Dịch nghĩa:** ..."
        ></textarea>
      </div>

      <div class="form-field">
        <label class="form-label">Khi gặp câu đã có sẵn trong danh sách</label>
        <select class="form-select" id="pt-paste-dup-mode">
          <option value="update" selected>🔄 Cập nhật đè bản phân tích mới</option>
          <option value="skip">⏭️ Bỏ qua câu đã có</option>
          <option value="keep">➕ Vẫn thêm mới (cho phép trùng)</option>
        </select>
      </div>

      <div id="pt-paste-preview"></div>
    `;

    const footerHtml = `
      <button type="button" class="shell-secondary-btn" id="io-modal-cancel">Hủy</button>
      <button type="button" class="shell-action-btn" id="pt-paste-confirm" disabled>
        💾 Lưu vào danh sách
      </button>
    `;

    openIOModal({
      title: '📋 Dán bài Phân tích câu từ AI',
      bodyHtml,
      footerHtml,
      afterRender: (bodyEl, footerEl) => {
        const sourceBtns = bodyEl.querySelectorAll('[data-pt-pick-source]');
        const subtagInput = bodyEl.querySelector('#pt-paste-subtag');
        const suggestWrap = bodyEl.querySelector('#pt-subtag-suggestions');
        const textarea = bodyEl.querySelector('#pt-paste-textarea');
        const clearBtn = bodyEl.querySelector('#pt-paste-clear');
        const dupSelect = bodyEl.querySelector('#pt-paste-dup-mode');
        const previewEl = bodyEl.querySelector('#pt-paste-preview');
        const confirmBtn = footerEl.querySelector('#pt-paste-confirm');

        const renderSubtagSuggestions = () => {
          const tags = [
            ...new Set(
              existingList
                .filter((x) => x.source === chosenSource && x.subtag)
                .map((x) => x.subtag)
            )
          ].slice(0, 8);

          if (tags.length === 0) {
            suggestWrap.innerHTML = '';
            suggestWrap.style.display = 'none';
            return;
          }

          suggestWrap.style.display = 'flex';
          suggestWrap.innerHTML = `
            <span class="form-hint" style="align-self: center;">Nhãn đã dùng:</span>
            ${tags
              .map(
                (t) =>
                  `<button type="button" class="sa-tag-filter-chip" data-pick-subtag="${escapeHTML(t)}">🏷️ ${escapeHTML(t)}</button>`
              )
              .join('')}
          `;

          suggestWrap.querySelectorAll('[data-pick-subtag]').forEach((btn) => {
            btn.addEventListener('click', () => {
              subtagInput.value = btn.dataset.pickSubtag;
            });
          });
        };

        const renderPreview = () => {
          const raw = textarea.value.trim();
          if (!raw) {
            parsedList = [];
            previewEl.innerHTML = '';
            confirmBtn.disabled = true;
            confirmBtn.textContent = '💾 Lưu vào danh sách';
            return;
          }

          parsedList = parseAISentenceMarkdownList(raw);
          if (parsedList.length === 0) {
            previewEl.innerHTML = `
              <div class="io-stat-pills" style="margin-bottom: 6px;">
                <span class="io-stat-pill err">⚠️ Chưa nhận diện được câu hợp lệ</span>
              </div>
              <div style="font-size: 0.82rem; color: var(--shell-text-muted); line-height: 1.48;">
                Hãy kiểm tra bài dán có dòng <code>**Câu gốc:** ...</code> theo đúng khuôn mẫu AI nhé!
              </div>
            `;
            confirmBtn.disabled = true;
            confirmBtn.textContent = '💾 Lưu vào danh sách';
            return;
          }

          const dupMode = dupSelect.value;
          let dupCount = 0;
          const annotated = parsedList.map((item) => {
            const isDup = existingKeys.has(this.makeSentenceKey(item.sentence));
            if (isDup) dupCount++;
            return { item, isDup };
          });

          const newCount = annotated.length - dupCount;
          const actionableCount = dupMode === 'skip' ? newCount : annotated.length;

          previewEl.innerHTML = `
            <div class="io-stat-pills" style="margin-bottom: 8px;">
              <span class="io-stat-pill ok">✅ Nhận diện: ${annotated.length} câu</span>
              ${dupCount > 0 ? `<span class="io-stat-pill dup">Trùng trong danh sách: ${dupCount}</span>` : ''}
            </div>
            <div class="gm-paste-preview-list">
              ${annotated
                .slice(0, 8)
                .map(({ item, isDup }, idx) => {
                  const statusLabel = isDup
                    ? dupMode === 'skip'
                      ? '⏭️ Bỏ qua'
                      : dupMode === 'update'
                        ? '🔄 Cập nhật'
                        : '➕ Thêm mới'
                    : '✨ Mới';

                  return `
                    <div class="gm-paste-preview-card">
                      <div class="gm-paste-preview-head">
                        <strong style="font-size: 0.9rem;">Câu ${idx + 1}</strong>
                        <span style="font-size: 0.74rem; font-weight: 700; color: var(--shell-accent-strong);">${statusLabel}</span>
                      </div>
                      <div class="sa-preview-jp">${formatSentenceInlineMarkdown(item.sentence)}</div>
                      ${item.translation ? `<div style="font-size: 0.82rem; color: var(--shell-text-muted); margin-top: 3px;">💬 ${formatSentenceInlineMarkdown(item.translation)}</div>` : ''}
                      <div class="gm-paste-preview-tags">
                        <span class="gm-mini-tag">🧩 ${item.chunks.length} cụm cấu trúc</span>
                        <span class="gm-mini-tag">🏷️ ${item.tokens.length} từ loại</span>
                        ${item.notes.length > 0 ? `<span class="gm-mini-tag">💡 ${item.notes.length} lưu ý</span>` : ''}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
            ${
              annotated.length > 8
                ? `<div style="font-size: 0.78rem; color: var(--shell-text-muted); text-align: center; margin-top: 6px;">… và ${annotated.length - 8} câu nữa</div>`
                : ''
            }
          `;

          if (actionableCount === 0) {
            confirmBtn.disabled = true;
            confirmBtn.textContent = 'Không có câu mới để lưu';
          } else {
            confirmBtn.disabled = false;
            confirmBtn.textContent = `💾 Lưu ${actionableCount} câu vào danh sách`;
          }
        };

        sourceBtns.forEach((btn) => {
          btn.addEventListener('click', () => {
            chosenSource = btn.dataset.ptPickSource;
            sourceBtns.forEach((b) =>
              b.classList.toggle('active', b.dataset.ptPickSource === chosenSource)
            );
            renderSubtagSuggestions();
          });
        });

        clearBtn.addEventListener('click', () => {
          textarea.value = '';
          renderPreview();
          textarea.focus();
        });

        textarea.addEventListener('input', renderPreview);
        dupSelect.addEventListener('change', renderPreview);

        confirmBtn.addEventListener('click', () => {
          if (parsedList.length === 0) return;

          const subtag = subtagInput.value.trim();
          const dupMode = dupSelect.value;
          const currentList = getSentenceList().map((x) => ({ ...x }));
          const keyToIndex = new Map();
          currentList.forEach((item, idx) => {
            const k = this.makeSentenceKey(item.sentence);
            if (k && !keyToIndex.has(k)) keyToIndex.set(k, idx);
          });

          const newEntries = [];
          const touchedIds = [];
          let added = 0;
          let updated = 0;
          let skipped = 0;

          parsedList.forEach((parsed) => {
            const key = this.makeSentenceKey(parsed.sentence);
            const existingIdx = key ? keyToIndex.get(key) : undefined;

            if (existingIdx !== undefined && dupMode === 'skip') {
              skipped++;
              return;
            }

            if (existingIdx !== undefined && dupMode === 'update') {
              const old = currentList[existingIdx];
              currentList[existingIdx] = {
                ...old,
                source: chosenSource,
                subtag: subtag || old.subtag,
                sentence: parsed.sentence,
                translation: parsed.translation || old.translation,
                chunks: parsed.chunks,
                tokens: parsed.tokens,
                notes: parsed.notes
              };
              touchedIds.push(old.id);
              updated++;
              return;
            }

            const newItem = {
              id: createId('pt'),
              source: chosenSource,
              subtag,
              sentence: parsed.sentence,
              translation: parsed.translation,
              chunks: parsed.chunks,
              tokens: parsed.tokens,
              notes: parsed.notes,
              createdAt: Date.now()
            };
            newEntries.push(newItem);
            touchedIds.push(newItem.id);
            added++;
          });

          // Đưa lô câu mới dán lên đầu danh sách (giữ nguyên thứ tự Câu 1 -> Câu 2)
          const finalList = [...newEntries, ...currentList];
          saveSentenceList(finalList);

          // Lưu lại nguồn & nhãn phụ vừa chọn cho lần dán sau
          saveSentenceUIPrefs({
            lastPasteSource: chosenSource,
            lastPasteSubtag: subtag
          });

          // Tự mở chi tiết câu đầu tiên vừa thêm/cập nhật
          if (touchedIds.length > 0) {
            this.expandedIds.add(touchedIds[0]);
            this._hasAutoExpandedFirst = true;
          }

          // Nếu đang lọc khác nguồn vừa dán thì tự chuyển sang nguồn vừa dán để thấy ngay
          if (this.sourceFilter !== 'all' && this.sourceFilter !== chosenSource) {
            this.sourceFilter = chosenSource;
            this.subtagFilter = '';
            saveSentenceUIPrefs({ sourceFilter: this.sourceFilter });
          }

          closeIOModal();

          const parts = [];
          if (added > 0) parts.push(`thêm ${added} câu mới`);
          if (updated > 0) parts.push(`cập nhật ${updated} câu`);
          if (skipped > 0) parts.push(`bỏ qua ${skipped} câu trùng`);
          showToast(
            parts.length > 0
              ? `✅ Hoàn tất: ${parts.join(', ')}!`
              : 'ℹ️ Không có thay đổi nào được lưu.'
          );

          this.renderDynamic();
        });

        renderSubtagSuggestions();
        setTimeout(() => textarea.focus(), 60);
      }
    });
  },

  /**
   * Hộp thoại ✏️ Sửa nhanh thông tin thẻ (đổi nguồn Học tập / Game, nhãn phụ, câu gốc, dịch nghĩa hoặc dán lại bài AI)
   */
  openEditModal(item) {
    if (!item) return;
    let chosenSource = item.source === 'game' ? 'game' : 'study';

    openCrudModal({
      title: '✏️ Chỉnh sửa câu đã phân tích',
      bodyHtml: `
        <div class="form-row-2">
          <div class="form-field">
            <label class="form-label">Nguồn câu</label>
            <div class="sa-source-toggle-group">
              <button
                type="button"
                class="sa-source-toggle-btn ${chosenSource === 'study' ? 'active' : ''}"
                data-edit-source="study"
              >📚 Học tập</button>
              <button
                type="button"
                class="sa-source-toggle-btn ${chosenSource === 'game' ? 'active' : ''}"
                data-edit-source="game"
              >🎮 Game</button>
            </div>
            <input type="hidden" name="source" id="pt-edit-source-input" value="${chosenSource}">
          </div>

          <div class="form-field">
            <label class="form-label">Nhãn phụ</label>
            <input
              type="text"
              class="form-input"
              name="subtag"
              placeholder="VD: Tên game, JLPT N2, Đọc hiểu..."
              value="${escapeHTML(item.subtag || '')}"
            >
          </div>
        </div>

        <div class="form-field">
          <label class="form-label">Câu gốc *</label>
          <textarea class="form-textarea" name="sentence" required style="min-height: 68px;">${escapeHTML(item.sentence)}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">Dịch nghĩa</label>
          <textarea class="form-textarea" name="translation" style="min-height: 64px;">${escapeHTML(item.translation || '')}</textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>🔄 Dán lại bài AI để cập nhật Cấu trúc &amp; Từ loại</span>
            <span class="form-hint">Để trống nếu giữ nguyên</span>
          </label>
          <textarea
            class="form-textarea"
            name="rawMarkdown"
            style="min-height: 110px;"
            placeholder="(Tùy chọn) Dán bài AI mới vào đây nếu bạn muốn thay toàn bộ Cấu trúc câu, Bảng Từ loại và Điểm lưu ý của thẻ này..."
          ></textarea>
        </div>
      `,
      afterRender: (bodyEl) => {
        const hiddenInput = bodyEl.querySelector('#pt-edit-source-input');
        const sourceBtns = bodyEl.querySelectorAll('[data-edit-source]');
        sourceBtns.forEach((btn) => {
          btn.addEventListener('click', () => {
            chosenSource = btn.dataset.editSource;
            hiddenInput.value = chosenSource;
            sourceBtns.forEach((b) =>
              b.classList.toggle('active', b.dataset.editSource === chosenSource)
            );
          });
        });
      },
      onSubmit: (formData) => {
        const rawMd = String(formData.get('rawMarkdown') || '').trim();
        const nextSource = formData.get('source') === 'game' ? 'game' : 'study';
        const nextSubtag = String(formData.get('subtag') || '').trim();
        let nextSentence = String(formData.get('sentence') || '').trim();
        let nextTranslation = String(formData.get('translation') || '').trim();

        let nextChunks = item.chunks;
        let nextTokens = item.tokens;
        let nextNotes = item.notes;

        if (rawMd) {
          const parsedArr = parseAISentenceMarkdownList(rawMd);
          if (parsedArr.length === 0) {
            showToast('⚠️ Không đọc được bài AI dán lại, hãy kiểm tra mục **Câu gốc:**!');
            return;
          }
          const parsed = parsedArr[0];
          nextSentence = parsed.sentence || nextSentence;
          nextTranslation = parsed.translation || nextTranslation;
          nextChunks = parsed.chunks;
          nextTokens = parsed.tokens;
          nextNotes = parsed.notes;
        }

        if (!nextSentence) {
          showToast('⚠️ Câu gốc không được để trống!');
          return;
        }

        const list = getSentenceList();
        const idx = list.findIndex((x) => x.id === item.id);
        if (idx !== -1) {
          list[idx] = {
            ...list[idx],
            source: nextSource,
            subtag: nextSubtag,
            sentence: nextSentence,
            translation: nextTranslation,
            chunks: nextChunks,
            tokens: nextTokens,
            notes: nextNotes
          };
          saveSentenceList(list);
          this.cardUIState.delete(item.id);
        }

        closeCrudModal();
        showToast('✅ Đã cập nhật thẻ phân tích câu!');
        this.renderDynamic();
      }
    });
  },

  /**
   * Vẽ vùng dữ liệu động (chip tìm kiếm, bộ lọc nguồn/nhãn phụ, danh sách thẻ tương tác)
   */
  renderDynamic() {
    if (!this.container) return;

    const allItems = getSentenceList();
    const idSet = new Set(allItems.map((x) => x.id));
    for (const id of [...this.selectedIds]) {
      if (!idSet.has(id)) this.selectedIds.delete(id);
    }

    const studyCount = allItems.filter((i) => i.source === 'study').length;
    const gameCount = allItems.filter((i) => i.source === 'game').length;

    const visibleForSubtags =
      this.sourceFilter === 'all'
        ? allItems
        : allItems.filter((i) => i.source === this.sourceFilter);
    const subtags = [
      ...new Set(visibleForSubtags.map((i) => i.subtag).filter(Boolean))
    ];
    if (this.subtagFilter && !subtags.includes(this.subtagFilter)) {
      this.subtagFilter = '';
    }

    const draftTerm = this.searchQuery.trim();
    const activeTerms = [
      ...this.searchTerms,
      ...(draftTerm ? [draftTerm] : [])
    ].map((t) => t.toLowerCase());

    const filtered = allItems.filter((item) => {
      if (this.sourceFilter !== 'all' && item.source !== this.sourceFilter) {
        return false;
      }
      if (this.subtagFilter && item.subtag !== this.subtagFilter) {
        return false;
      }
      if (activeTerms.length === 0) return true;

      const rawJoined = [
        item.sentence,
        item.translation,
        item.subtag,
        item.source === 'game' ? 'game' : 'học tập',
        ...(item.chunks || []).map((c) => `${c.role} ${c.jp} ${c.meaning}`),
        ...(item.tokens || []).map((t) => `${t.word} ${t.reading} ${t.pos} ${t.meaning}`),
        ...(item.notes || [])
      ].join(' ');

      const haystack = `${rawJoined} ${stripFurigana(rawJoined)}`.toLowerCase();

      if (this.searchMode === 'and') {
        return activeTerms.every((term) => haystack.includes(term));
      }
      return activeTerms.some((term) => haystack.includes(term));
    });

    // 1. Cập nhật chip tìm kiếm, OR/AND & nút xóa nhanh
    const chipsWrap = this.container.querySelector('#pt-search-chips');
    const modeBtn = this.container.querySelector('#pt-search-mode');
    const clearBtn = this.container.querySelector('#pt-search-clear');
    const searchInput = this.container.querySelector('#pt-search-input');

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
          : 'Tìm câu tiếng Nhật, nghĩa, tên game, bài học (Space / Enter tách từ)...';
    }

    if (modeBtn) {
      const hasMulti = activeTerms.length >= 2 || this.searchTerms.length >= 1;
      modeBtn.style.display = hasMulti ? 'inline-flex' : 'none';
      modeBtn.textContent = this.searchMode === 'or' ? 'OR' : 'AND';
      modeBtn.classList.toggle('is-and', this.searchMode === 'and');
    }

    if (clearBtn) {
      const hasAnySearch =
        this.searchTerms.length > 0 || this.searchQuery.length > 0;
      clearBtn.style.display = hasAnySearch ? 'inline-flex' : 'none';
    }

    // 2. Cập nhật thanh hành động
    const expandableItems = filtered.filter(
      (i) =>
        (i.chunks && i.chunks.length > 0) ||
        (i.notes && i.notes.length > 0) ||
        (i.tokens && i.tokens.length > 0)
    );
    const allExpanded =
      expandableItems.length > 0 &&
      expandableItems.every((i) => this.expandedIds.has(i.id));
    const allVisibleSelected =
      filtered.length > 0 && filtered.every((i) => this.selectedIds.has(i.id));

    const actionsEl = this.container.querySelector('#pt-toolbar-actions');
    actionsEl.innerHTML = `
      ${
        filtered.length > 0
          ? `
        <button type="button" class="shell-secondary-btn" id="pt-select-all">
          ${allVisibleSelected ? `☐ Bỏ chọn (${filtered.length})` : `☑️ Chọn tất cả (${filtered.length})`}
        </button>
      `
          : ''
      }
      ${
        this.selectedIds.size > 0
          ? `
        <button type="button" class="shell-danger-btn" id="pt-bulk-delete">
          🗑️ Xóa (${this.selectedIds.size})
        </button>
      `
          : ''
      }
      ${
        expandableItems.length > 0
          ? `
        <button type="button" class="shell-secondary-btn" id="pt-toggle-all">
          ${allExpanded ? '▴ Thu gọn' : '▾ Mở cấu trúc'}
        </button>
      `
          : ''
      }
      <button type="button" class="shell-action-btn" id="pt-paste-ai-btn">
        📋 Dán mẫu AI
      </button>
    `;

    // 3. Cập nhật dải lọc nguồn Học tập / Game + nhãn phụ
    const filterBar = this.container.querySelector('#pt-source-filter-bar');
    filterBar.innerHTML = `
      <button
        type="button"
        class="level-filter-chip ${this.sourceFilter === 'all' ? 'active' : ''}"
        data-src-filter="all"
      >Tất cả (${allItems.length})</button>
      <button
        type="button"
        class="level-filter-chip ${this.sourceFilter === 'study' ? 'active' : ''}"
        data-src-filter="study"
      >📚 Học tập (${studyCount})</button>
      <button
        type="button"
        class="level-filter-chip ${this.sourceFilter === 'game' ? 'active' : ''}"
        data-src-filter="game"
      >🎮 Game (${gameCount})</button>
      ${
        subtags.length > 0
          ? `
        <span class="sa-filter-divider" aria-hidden="true"></span>
        ${subtags
          .map(
            (tag) => `
          <button
            type="button"
            class="sa-tag-filter-chip ${this.subtagFilter === tag ? 'active' : ''}"
            data-subtag-filter="${escapeHTML(tag)}"
          >🏷️ ${escapeHTML(tag)}</button>
        `
          )
          .join('')}
      `
          : ''
      }
    `;

    // 4. Cập nhật danh sách thẻ Phân tích câu
    const listEl = this.container.querySelector('#pt-item-list');
    listEl.innerHTML =
      filtered.length === 0
        ? `<div class="shell-card empty-state">
            Chưa có câu phân tích nào${allItems.length > 0 ? ' khớp từ khóa / bộ lọc hiện tại' : ''}.
            Hãy bấm <strong>📋 Dán mẫu AI</strong> để thêm câu từ <strong>📚 Học tập</strong> hoặc <strong>🎮 Game</strong> nhé!
          </div>`
        : filtered
            .map((item) => {
              const ui = this.getCardUI(item.id);
              const isExpanded = this.expandedIds.has(item.id);
              const isChecked = this.selectedIds.has(item.id);

              const srcBadge =
                item.source === 'game'
                  ? `<span class="sa-source-badge is-game">🎮 Game</span>`
                  : `<span class="sa-source-badge is-study">📚 Học tập</span>`;

              const { plain, segments } = segmentSentenceFromTable(
                item.sentence,
                item.tokens
              );
              const chunkMatchSet = getChunkSegmentIndices(
                plain,
                segments,
                item.chunks,
                ui.activeChunkIdx
              );
              const hasFilter = Boolean(ui.activePosCls) || chunkMatchSet.size > 0;

              const flowHtml = segments
                .map((seg, idx) => {
                  if (seg.isPunct) {
                    const dim = hasFilter && !chunkMatchSet.has(idx) ? 'is-dimmed' : '';
                    return `<span class="sa-punct ${seg.isSpace ? 'is-space' : ''} ${dim}">${seg.html}</span>`;
                  }
                  const cls = [
                    'sa-token',
                    ui.selectedSegIdx === idx ? 'is-active' : '',
                    chunkMatchSet.has(idx) ? 'is-chunk-match' : '',
                    (ui.activePosCls && ui.activePosCls !== seg.posCls) ||
                    (chunkMatchSet.size > 0 && !chunkMatchSet.has(idx))
                      ? 'is-dimmed'
                      : ''
                  ]
                    .filter(Boolean)
                    .join(' ');

                  return `
                    <button
                      type="button"
                      class="${cls}"
                      style="${getPosVarsStyle(seg.posCls)}"
                      data-pt-card="${item.id}"
                      data-seg-idx="${idx}"
                      title="Bấm xem nghĩa (${escapeHTML(seg.pos)})"
                    >${seg.html}</button>
                  `;
                })
                .join('');

              // Thẻ giải nghĩa bung ngay dưới câu khi bấm vào 1 từ (KHÔNG có nút ➕ Lưu)
              let inspectorHtml = '';
              if (
                ui.selectedSegIdx !== null &&
                segments[ui.selectedSegIdx] &&
                !segments[ui.selectedSegIdx].isPunct
              ) {
                const seg = segments[ui.selectedSegIdx];
                const showBase = seg.baseWord && seg.baseWord !== seg.surface;
                inspectorHtml = `
                  <div class="sa-token-inspector" style="${getPosVarsStyle(seg.posCls)}">
                    <div style="min-width: 0; flex: 1;">
                      <div class="sa-inspector-head">
                        <span class="sa-inspector-word">${escapeHTML(seg.surface)}</span>
                        ${seg.reading ? `<span class="sa-inspector-reading">${escapeHTML(seg.reading)}</span>` : ''}
                        <span class="sa-pos-pill ${seg.posCls}">
                          <span class="sa-pos-dot" aria-hidden="true"></span>
                          <span>${formatSentenceInlineMarkdown(seg.pos)}</span>
                        </span>
                        ${
                          showBase
                            ? `<span class="sa-inspector-base">Nguyên thể: ${escapeHTML(seg.baseWord)}</span>`
                            : ''
                        }
                      </div>
                      <div class="sa-inspector-meaning">${formatSentenceInlineMarkdown(seg.meaning)}</div>
                    </div>
                    <button type="button" class="sa-close-inspector" data-close-seg="${item.id}" aria-label="Đóng">✕</button>
                  </div>
                `;
              }

              // Dải chip chú thích màu theo các từ loại có mặt trong câu
              const presentPosClasses = [
                ...new Set(segments.filter((s) => !s.isPunct).map((s) => s.posCls))
              ];
              const legendHtml = POS_LEGEND_ORDER.filter((cls) =>
                presentPosClasses.includes(cls)
              )
                .map((cls) => {
                  const meta = POS_GROUP_META[cls];
                  return `
                    <button
                      type="button"
                      class="sa-legend-chip ${ui.activePosCls === cls ? 'is-active' : ''}"
                      style="${getPosVarsStyle(cls)}"
                      data-pt-card="${item.id}"
                      data-pos-filter="${cls}"
                      title="Bấm để lọc nổi bật ${meta.label}"
                    >
                      <span class="sa-legend-dot"></span>
                      <span>${escapeHTML(meta.label)}</span>
                    </button>
                  `;
                })
                .join('');

              const chunksHtml = (item.chunks || [])
                .map(
                  (ch, idx) => `
                  <div
                    class="sa-chunk-card ${ch.isMain ? 'is-main' : ''} ${ui.activeChunkIdx === idx ? 'is-selected' : ''}"
                    data-pt-card="${item.id}"
                    data-chunk-idx="${idx}"
                    role="button"
                    tabindex="0"
                    title="Bấm để soi sáng cụm này trên câu gốc"
                  >
                    <div class="sa-chunk-top">
                      <span class="sa-role-pill">${ch.isMain ? '★ ' : ''}${escapeHTML(ch.role)}</span>
                      <span class="sa-chunk-num">#${idx + 1}</span>
                    </div>
                    <div class="sa-chunk-jp">${formatSentenceInlineMarkdown(ch.jp)}</div>
                    ${ch.meaning ? `<div class="sa-chunk-meaning">${formatSentenceInlineMarkdown(ch.meaning)}</div>` : ''}
                  </div>
                `
                )
                .join('');

              const tableRowsHtml = (item.tokens || [])
                .map((tok) => {
                  const posCls = getPosClass(tok.pos);
                  return `
                    <tr>
                      <td class="sa-word-cell">${formatSentenceInlineMarkdown(tok.word)}</td>
                      <td class="sa-reading-cell">${escapeHTML(tok.reading)}</td>
                      <td>
                        <span class="sa-pos-pill ${posCls}">
                          <span class="sa-pos-dot" aria-hidden="true"></span>
                          <span>${formatSentenceInlineMarkdown(tok.pos)}</span>
                        </span>
                      </td>
                      <td>${formatSentenceInlineMarkdown(tok.meaning)}</td>
                    </tr>
                  `;
                })
                .join('');

              const notesHtml =
                item.notes && item.notes.length > 0
                  ? `
                <div class="sa-notes-box">
                  <div class="sa-section-head" style="margin-bottom: 5px;">
                    <span>💡 Điểm ngữ pháp &amp; Sắc thái đáng chú ý</span>
                  </div>
                  <ul class="sa-note-list">
                    ${item.notes.map((n) => `<li>${formatSentenceInlineMarkdown(n)}</li>`).join('')}
                  </ul>
                </div>
              `
                  : '';

              const hasDrawerContent = Boolean(chunksHtml || notesHtml || tableRowsHtml);

              return `
                <article class="study-card sa-card ${isExpanded ? 'expanded' : ''}" data-id="${item.id}">
                  <div class="sa-card-top">
                    <div class="sa-card-top-left">
                      <label class="item-check-label" title="Chọn câu này">
                        <input type="checkbox" class="item-checkbox" data-check-id="${item.id}" ${isChecked ? 'checked' : ''}>
                      </label>
                      <div class="sa-badges-row">
                        ${srcBadge}
                        ${item.subtag ? `<span class="sa-subtag">🏷️ ${escapeHTML(item.subtag)}</span>` : ''}
                      </div>
                    </div>

                    <div class="sa-top-actions">
                      ${
                        hasFilter
                          ? `<button type="button" class="sa-toggle-btn is-accent" data-clear-filter="${item.id}">✕ Bỏ lọc</button>`
                          : ''
                      }
                      ${
                        isExpanded && tableRowsHtml
                          ? `<button type="button" class="sa-toggle-btn" data-toggle-table="${item.id}">${ui.showTable ? '🙈 Ẩn bảng gốc' : '📋 Bảng gốc'}</button>`
                          : ''
                      }
                      ${
                        hasDrawerContent
                          ? `
                        <button type="button" class="sa-toggle-btn" data-expand-id="${item.id}">
                          <span>${isExpanded ? '▴ Thu gọn' : '▾ Xem cấu trúc'}</span>
                        </button>
                      `
                          : ''
                      }
                      <div class="card-crud-actions">
                        <button type="button" class="icon-btn" title="Sửa nguồn / nhãn / nội dung" data-edit-id="${item.id}">✏️</button>
                        <button type="button" class="icon-btn danger" title="Xóa câu này" data-delete-id="${item.id}">🗑️</button>
                      </div>
                    </div>
                  </div>

                  <!-- KHỐI 1: CÂU GỐC TƯƠNG TÁC (BẤM TỪNG TỪ XEM NGHĨA) + DỊCH NGHĨA + CHÚ THÍCH MÀU -->
                  <div class="sa-stage-box">
                    <div class="sa-sentence-flow">${flowHtml}</div>
                    ${inspectorHtml}
                    ${
                      item.translation
                        ? `<div class="sa-sentence-vi">💬 ${formatSentenceInlineMarkdown(item.translation)}</div>`
                        : ''
                    }
                    ${
                      legendHtml
                        ? `
                      <div class="sa-legend-bar">
                        <span class="sa-legend-label">Bấm từ xem nghĩa · Lọc:</span>
                        ${legendHtml}
                      </div>
                    `
                        : ''
                    }
                  </div>

                  ${
                    isExpanded && hasDrawerContent
                      ? `
                    <div class="sa-drawer">
                      ${
                        chunksHtml
                          ? `
                        <div>
                          <div class="sa-section-head">
                            <span>🧩 Cấu trúc câu (${item.chunks.length} cụm · bấm để soi trên câu gốc)</span>
                          </div>
                          <div class="sa-chunks-grid">${chunksHtml}</div>
                        </div>
                      `
                          : ''
                      }

                      ${notesHtml}

                      ${
                        ui.showTable && tableRowsHtml
                          ? `
                        <div>
                          <div class="sa-section-head">
                            <span>📋 Bảng Từ loại gốc từ AI (${item.tokens.length} mục)</span>
                          </div>
                          <div class="sa-table-wrap">
                            <table class="sa-table">
                              <thead>
                                <tr>
                                  <th>Từ / Cụm</th>
                                  <th>Phiên âm</th>
                                  <th>Loại từ</th>
                                  <th>Nghĩa thực tế trong câu</th>
                                </tr>
                              </thead>
                              <tbody>${tableRowsHtml}</tbody>
                            </table>
                          </div>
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
    filterBar.querySelectorAll('[data-src-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sourceFilter = btn.dataset.srcFilter;
        this.subtagFilter = '';
        saveSentenceUIPrefs({ sourceFilter: this.sourceFilter });
        this.renderDynamic();
      });
    });

    filterBar.querySelectorAll('[data-subtag-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.subtagFilter;
        this.subtagFilter = this.subtagFilter === val ? '' : val;
        this.renderDynamic();
      });
    });

    actionsEl
      .querySelector('#pt-paste-ai-btn')
      ?.addEventListener('click', () => this.openPasteModal());

    actionsEl.querySelector('#pt-select-all')?.addEventListener('click', () => {
      if (allVisibleSelected) {
        filtered.forEach((i) => this.selectedIds.delete(i.id));
      } else {
        filtered.forEach((i) => this.selectedIds.add(i.id));
      }
      this.renderDynamic();
    });

    actionsEl.querySelector('#pt-toggle-all')?.addEventListener('click', () => {
      if (allExpanded) {
        expandableItems.forEach((i) => this.expandedIds.delete(i.id));
      } else {
        expandableItems.forEach((i) => this.expandedIds.add(i.id));
      }
      this.renderDynamic();
    });

    actionsEl.querySelector('#pt-bulk-delete')?.addEventListener('click', () => {
      openConfirmModal(
        `Bạn có chắc muốn xóa ${this.selectedIds.size} câu phân tích đã chọn không?`,
        () => {
          const remain = getSentenceList().filter(
            (i) => !this.selectedIds.has(i.id)
          );
          for (const id of this.selectedIds) {
            this.expandedIds.delete(id);
            this.cardUIState.delete(id);
          }
          this.selectedIds.clear();
          saveSentenceList(remain);
          showToast('Đã xóa các câu phân tích đã chọn!');
          this.renderDynamic();
        }
      );
    });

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

    listEl.querySelectorAll('[data-toggle-table]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ui = this.getCardUI(btn.dataset.toggleTable);
        ui.showTable = !ui.showTable;
        this.renderDynamic();
      });
    });

    listEl.querySelectorAll('[data-seg-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ui = this.getCardUI(btn.dataset.ptCard);
        const idx = Number(btn.dataset.segIdx);
        ui.selectedSegIdx = ui.selectedSegIdx === idx ? null : idx;
        this.renderDynamic();
      });
    });

    listEl.querySelectorAll('[data-close-seg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.getCardUI(btn.dataset.closeSeg).selectedSegIdx = null;
        this.renderDynamic();
      });
    });

    listEl.querySelectorAll('[data-pos-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ui = this.getCardUI(btn.dataset.ptCard);
        ui.activeChunkIdx = null;
        ui.activePosCls =
          ui.activePosCls === btn.dataset.posFilter ? null : btn.dataset.posFilter;
        this.renderDynamic();
      });
    });

    listEl.querySelectorAll('[data-chunk-idx]').forEach((el) => {
      const handleChunkToggle = () => {
        const ui = this.getCardUI(el.dataset.ptCard);
        const idx = Number(el.dataset.chunkIdx);
        ui.activePosCls = null;
        ui.activeChunkIdx = ui.activeChunkIdx === idx ? null : idx;
        this.renderDynamic();
      };
      el.addEventListener('click', handleChunkToggle);
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleChunkToggle();
        }
      });
    });

    listEl.querySelectorAll('[data-clear-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ui = this.getCardUI(btn.dataset.clearFilter);
        ui.activePosCls = null;
        ui.activeChunkIdx = null;
        this.renderDynamic();
      });
    });

    listEl.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const found = getSentenceList().find((x) => x.id === btn.dataset.editId);
        if (found) this.openEditModal(found);
      });
    });

    listEl.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteId;
        const found = getSentenceList().find((x) => x.id === id);
        if (!found) return;
        const preview = stripFurigana(found.sentence).slice(0, 36);
        openConfirmModal(`Bạn có chắc muốn xóa câu "${preview}..." không?`, () => {
          const remain = getSentenceList().filter((x) => x.id !== id);
          this.selectedIds.delete(id);
          this.expandedIds.delete(id);
          this.cardUIState.delete(id);
          saveSentenceList(remain);
          showToast('Đã xóa câu phân tích!');
          this.renderDynamic();
        });
      });
    });
  }
};