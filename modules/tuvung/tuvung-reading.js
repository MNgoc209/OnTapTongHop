import { Storage } from '../../js/storage.js';
import {
  LEECH_THRESHOLD,
  LEVEL_CONFIG,
  clampLevel,
  calcNextReviewAt,
  isLeech,
  renderLevelBadge,
  renderWrongBadge,
  getReviewTimeStatus,
  escapeHTML,
  formatTextWithFurigana,
  isReadingMatch,
  shuffleArray
} from '../../js/srs.js';
import { showToast } from '../../js/ui.js';
import { getVocabList, saveVocabList, getKanjiPracticeEligible } from './tuvung-data.js';

// Cấu hình mặc định cho màn hình Luyện đọc Kanji
const DEFAULT_READING_CONFIG = {
  alwaysShowHint: false,
  updateSRSInFreeMode: true
};

/**
 * Khôi phục cấu hình Luyện đọc đã lưu trong localStorage (giữ nguyên kể cả khi reload trang)
 */
function loadSavedReadingConfig() {
  const saved = Storage.load('tuvung', 'reading_config', null);
  if (!saved || typeof saved !== 'object') {
    return { ...DEFAULT_READING_CONFIG };
  }
  return {
    alwaysShowHint:
      typeof saved.alwaysShowHint === 'boolean'
        ? saved.alwaysShowHint
        : DEFAULT_READING_CONFIG.alwaysShowHint,
    updateSRSInFreeMode:
      typeof saved.updateSRSInFreeMode === 'boolean'
        ? saved.updateSRSInFreeMode
        : DEFAULT_READING_CONFIG.updateSRSInFreeMode
  };
}

const initialReadingConfig = loadSavedReadingConfig();

export const TuVungReadingModule = {
  title: 'Từ vựng / Luyện đọc Kanji',
  session: null,
  alwaysShowHint: initialReadingConfig.alwaysShowHint,
  updateSRSInFreeMode: initialReadingConfig.updateSRSInFreeMode,

  /**
   * Lưu các tùy chọn Luyện đọc vào localStorage
   */
  saveConfig() {
    Storage.save('tuvung', 'reading_config', {
      alwaysShowHint: Boolean(this.alwaysShowHint),
      updateSRSInFreeMode: Boolean(this.updateSRSInFreeMode)
    });
  },

  mount(container, navigateTo) {
    this.container = container;
    this.navigateTo = navigateTo;

    if (!this.session) {
      const cfg = loadSavedReadingConfig();
      this.alwaysShowHint = cfg.alwaysShowHint;
      this.updateSRSInFreeMode = cfg.updateSRSInFreeMode;
    }

    this.render();
  },

  /**
   * Khởi tạo một phiên luyện đọc mới với mảng từ vựng truyền vào
   */
  startSession(items, options = {}) {
    if (!items || items.length === 0) {
      showToast('Không có từ vựng có Kanji nào phù hợp để bắt đầu!');
      return;
    }
    this.session = {
      queue: shuffleArray(items),
      index: 0,
      correctCount: 0,
      wrongCount: 0,
      results: [],
      answered: false,
      lastAnswerCorrect: false,
      lastUserInput: '',
      lastSrsNote: '',
      triggeredLeech: false,
      showHint: this.alwaysShowHint,
      updateSRS: options.updateSRS !== false,
      modeLabel: options.modeLabel || 'Luyện đọc SRS'
    };
  },

  /**
   * Lưu kết quả đúng/sai và tính lại cấp độ SRS (sai hoặc bỏ qua -> về Lv 0, hẹn sau 5 phút)
   */
  recordResult(itemId, isCorrect, updateSRS) {
    const list = getVocabList();
    const idx = list.findIndex((x) => x.id === itemId);
    if (idx === -1) return { note: '', triggeredLeech: false };

    const target = list[idx];
    const currentLv = clampLevel(target.level);

    if (isCorrect) {
      target.correctCount = (target.correctCount || 0) + 1;
    } else {
      target.wrongCount = (target.wrongCount || 0) + 1;
    }

    const isNowLeech = !isCorrect && target.wrongCount >= LEECH_THRESHOLD;

    if (!updateSRS) {
      saveVocabList(list);
      return {
        note: isCorrect
          ? 'Chế độ tự do (không đổi cấp độ Lv)'
          : `Đã ghi nhận sai lần thứ ${target.wrongCount} (chế độ tự do)`,
        triggeredLeech: isNowLeech
      };
    }

    if (currentLv === 9) {
      saveVocabList(list);
      return { note: 'Giữ nguyên Lv 9 ★ (Đã thuộc)', triggeredLeech: false };
    }

    // Đúng -> tăng 1 cấp (tối đa Lv 8); Sai hoặc Bỏ qua -> đưa thẳng về Lv 0 (5 phút)
    const nextLv = isCorrect ? Math.min(8, currentLv + 1) : 0;

    target.level = nextLv;
    target.nextReviewAt = calcNextReviewAt(nextLv);
    saveVocabList(list);

    const hrs = LEVEL_CONFIG[nextLv].hours;
    const nextText =
      hrs <= 0
        ? 'Ôn ngay'
        : hrs < 1
          ? `${Math.round(hrs * 60)} phút nữa`
          : hrs < 24
            ? `${hrs} giờ nữa`
            : `${Math.round(hrs / 24)} ngày nữa`;

    if (isNowLeech) {
      return {
        note: `⚠️ Sai lần thứ ${target.wrongCount} · Đưa về Lv 0 để củng cố (${nextText})`,
        triggeredLeech: true
      };
    }

    if (isCorrect && currentLv === 8) {
      return { note: 'Giữ Lv 8 (Tối đa SRS) · Hẹn lại sau 15 ngày', triggeredLeech: false };
    }

    return {
      note: `Lv ${currentLv} → Lv ${nextLv} · Hẹn lại: ${nextText}`,
      triggeredLeech: false
    };
  },

  checkCurrentAnswer(userInput, skipped = false) {
    const s = this.session;
    if (!s || s.answered) return;

    const currentItem = s.queue[s.index];
    const isCorrect = !skipped && isReadingMatch(userInput, currentItem.reading);

    s.answered = true;
    s.lastAnswerCorrect = isCorrect;
    s.lastUserInput = skipped ? '(Bỏ qua)' : userInput.trim();

    if (isCorrect) s.correctCount++;
    else s.wrongCount++;

    const outcome = this.recordResult(currentItem.id, isCorrect, s.updateSRS);
    s.lastSrsNote = outcome.note;
    s.triggeredLeech = outcome.triggeredLeech;

    s.results.push({ item: currentItem, isCorrect, userInput: s.lastUserInput });
    this.render();
  },

  goNextQuestion() {
    const s = this.session;
    if (!s) return;
    s.index++;
    s.answered = false;
    s.lastAnswerCorrect = false;
    s.lastUserInput = '';
    s.lastSrsNote = '';
    s.triggeredLeech = false;
    s.showHint = this.alwaysShowHint;
    this.render();
  },

  render() {
    if (!this.container) return;

    // 1. Màn hình chọn chế độ Luyện đọc
    if (!this.session) {
      const allVocab = getVocabList();
      const eligible = getKanjiPracticeEligible(allVocab);
      const dueList = eligible.filter((i) => getReviewTimeStatus(i).isDue);
      const leechList = eligible.filter((i) => isLeech(i));
      const masteredCount = allVocab.filter((i) => clampLevel(i.level) === 9).length;

      this.container.innerHTML = `
        <div class="shell-card">
          <h2 style="margin-top: 0;">⌨️ Luyện đọc Kanji (Gõ phiên âm Kana)</h2>
          <p style="color: var(--shell-text-muted); margin-top: 4px; line-height: 1.55;">
            Hệ thống hiển thị mặt chữ <strong>Kanji</strong> để bạn gõ đúng <strong>cách đọc (Hiragana/Katakana)</strong>.
            Lịch SRS giãn tối đa <strong>15 ngày (Lv 8)</strong>; từ sai từ <strong>${LEECH_THRESHOLD} lần</strong> sẽ tự đưa vào nhóm <strong>⚠️ Hay sai</strong>.
          </p>

          <div class="quiz-setup-grid">
            <div class="quiz-stat-box">
              <div class="num" style="color: var(--timer-due-color);">${dueList.length}</div>
              <div class="lbl">🔥 Đến giờ ôn (SRS)</div>
            </div>
            <div class="quiz-stat-box">
              <div class="num" style="color: var(--shell-warn);">${leechList.length}</div>
              <div class="lbl">⚠️ Từ hay sai (≥ ${LEECH_THRESHOLD} lần)</div>
            </div>
            <div class="quiz-stat-box">
              <div class="num">${eligible.length}</div>
              <div class="lbl">📚 Tổng từ có Kanji</div>
            </div>
            <div class="quiz-stat-box">
              <div class="num" style="color: var(--timer-mastered-color);">${masteredCount}</div>
              <div class="lbl">✨ Đã thuộc (Lv 9 ★)</div>
            </div>
          </div>

          <div class="quiz-option-row">
            <label class="quiz-checkbox-label">
              <input type="checkbox" id="opt-show-hint" ${this.alwaysShowHint ? 'checked' : ''}>
              <span>Hiện sẵn gợi ý Loại từ &amp; Ý nghĩa</span>
            </label>
            <label class="quiz-checkbox-label">
              <input type="checkbox" id="opt-free-srs" ${this.updateSRSInFreeMode ? 'checked' : ''}>
              <span>Cập nhật Lv ngắt quãng khi luyện tất cả</span>
            </label>
          </div>

          <div style="display: flex; flex-wrap: wrap; gap: 10px;">
            <button type="button" class="shell-action-btn" id="btn-start-due" ${dueList.length === 0 ? 'disabled' : ''}>
              🔥 Ôn từ đến giờ (${dueList.length})
            </button>
            <button type="button" class="shell-secondary-btn" id="btn-start-leech" ${leechList.length === 0 ? 'disabled' : ''}>
              ⚠️ Luyện riêng từ hay sai (${leechList.length})
            </button>
            <button type="button" class="shell-secondary-btn" id="btn-start-all" ${eligible.length === 0 ? 'disabled' : ''}>
              ⌨️ Luyện tất cả từ có Kanji (${eligible.length})
            </button>
          </div>
        </div>
      `;

      this.container.querySelector('#opt-show-hint').addEventListener('change', (e) => {
        this.alwaysShowHint = e.target.checked;
        this.saveConfig();
      });
      this.container.querySelector('#opt-free-srs').addEventListener('change', (e) => {
        this.updateSRSInFreeMode = e.target.checked;
        this.saveConfig();
      });
      this.container.querySelector('#btn-start-due').addEventListener('click', () => {
        this.startSession(dueList, { updateSRS: true, modeLabel: 'Luyện đọc theo lịch SRS' });
        this.render();
      });
      this.container.querySelector('#btn-start-leech').addEventListener('click', () => {
        this.startSession(leechList, { updateSRS: true, modeLabel: 'Củng cố từ hay sai' });
        this.render();
      });
      this.container.querySelector('#btn-start-all').addEventListener('click', () => {
        this.startSession(eligible, {
          updateSRS: this.updateSRSInFreeMode,
          modeLabel: 'Luyện tất cả từ có Kanji'
        });
        this.render();
      });
      return;
    }

    const s = this.session;

    // 2. Màn hình tổng kết sau khi hoàn thành phiên
    if (s.index >= s.queue.length) {
      const total = s.results.length;
      const accuracy = total > 0 ? Math.round((s.correctCount / total) * 100) : 0;
      const wrongItems = s.results.filter((r) => !r.isCorrect).map((r) => r.item);

      this.container.innerHTML = `
        <div class="quiz-container">
          <div class="shell-card">
            <h2 style="margin-top: 0; text-align: center;">🎉 Hoàn thành phiên luyện đọc!</h2>
            <div class="quiz-setup-grid">
              <div class="quiz-stat-box">
                <div class="num">${s.correctCount} / ${total}</div>
                <div class="lbl">Số câu chính xác</div>
              </div>
              <div class="quiz-stat-box">
                <div class="num">${accuracy}%</div>
                <div class="lbl">Tỉ lệ đúng</div>
              </div>
            </div>

            <div class="quiz-summary-list">
              ${s.results
                .map(
                  (r) => `
                <div class="quiz-summary-item ${r.isCorrect ? '' : 'wrong'}">
                  <div>
                    <strong>${escapeHTML(r.item.kanji)}</strong>
                    <span style="color: var(--shell-reading-color); font-weight: 700; margin-left: 8px;">${escapeHTML(r.item.reading)}</span>
                    <div style="font-size: 0.82rem; color: var(--shell-text-muted); margin-top: 2px;">${formatTextWithFurigana(r.item.meaning)}</div>
                  </div>
                  <div style="text-align: right; flex-shrink: 0;">
                    ${
                      r.isCorrect
                        ? '<span style="color: var(--shell-success); font-weight: 800;">✓ Đúng</span>'
                        : `<span style="color: var(--shell-danger); font-weight: 800;">✕ Bạn gõ: ${escapeHTML(r.userInput)}</span>`
                    }
                  </div>
                </div>
              `
                )
                .join('')}
            </div>

            <div style="display: flex; flex-wrap: wrap; gap: 10px; justify-content: center;">
              ${
                wrongItems.length > 0
                  ? `
                <button type="button" class="shell-action-btn" id="btn-retry-wrong">
                  🔁 Luyện lại ${wrongItems.length} từ sai
                </button>
              `
                  : ''
              }
              <button type="button" class="shell-secondary-btn" id="btn-finish-setup">
                ↩️ Chọn chế độ khác
              </button>
              <button type="button" class="shell-secondary-btn" id="btn-finish-home">
                🏠 Xem thống kê Trang chủ
              </button>
            </div>
          </div>
        </div>
      `;

      const retryBtn = this.container.querySelector('#btn-retry-wrong');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          this.startSession(wrongItems, {
            updateSRS: false,
            modeLabel: 'Luyện lại các từ sai'
          });
          this.render();
        });
      }
      this.container.querySelector('#btn-finish-setup').addEventListener('click', () => {
        this.session = null;
        this.render();
      });
      this.container.querySelector('#btn-finish-home').addEventListener('click', () => {
        this.session = null;
        this.navigateTo('home');
      });
      return;
    }

    // 3. Màn hình trả lời câu hỏi
    const currentItem = s.queue[s.index];
    const latestItem = getVocabList().find((x) => x.id === currentItem.id) || currentItem;
    const progressPct = Math.round(((s.index + (s.answered ? 1 : 0)) / s.queue.length) * 100);

    this.container.innerHTML = `
      <div class="quiz-container">
        <div class="shell-card">
          <div class="quiz-header-bar">
            <span>${escapeHTML(s.modeLabel)} • Câu ${s.index + 1} / ${s.queue.length}</span>
            <span>✓ ${s.correctCount} &nbsp;|&nbsp; ✕ ${s.wrongCount}</span>
            <button type="button" class="shell-secondary-btn" id="btn-quit-quiz" style="padding: 5px 10px; font-size: 0.8rem;">Thoát</button>
          </div>

          <div class="quiz-progress-track">
            <div class="quiz-progress-fill" style="width: ${progressPct}%"></div>
          </div>

          <div class="quiz-kanji-stage">
            <div class="quiz-stage-badges">
              ${renderLevelBadge(latestItem.level)}
              ${renderWrongBadge(latestItem)}
            </div>
            <div class="quiz-kanji-word">${escapeHTML(currentItem.kanji)}</div>

            ${
              s.showHint || s.answered
                ? `
              <div class="quiz-hint-box">
                ${currentItem.pos ? `<div style="font-size: 0.8rem; margin-bottom: 2px;">${escapeHTML(currentItem.pos)}</div>` : ''}
                <div class="multiline-text" style="font-weight: 600;">${formatTextWithFurigana(currentItem.meaning)}</div>
              </div>
            `
                : `
              <button type="button" class="expand-toggle-btn" id="btn-show-hint" style="margin-top: 8px;">
                💡 Xem gợi ý nghĩa / loại từ
              </button>
            `
            }
          </div>

          <div class="quiz-input-wrap">
            <input
              type="text"
              id="quiz-kana-input"
              class="quiz-answer-input ${s.answered ? (s.lastAnswerCorrect ? 'is-correct' : 'is-wrong') : ''}"
              placeholder="Nhập phiên âm Kana rồi nhấn Enter..."
              value="${escapeHTML(s.answered ? s.lastUserInput : '')}"
              ${s.answered ? 'readonly' : ''}
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
            >
            ${
              !s.answered
                ? `
              <button type="button" class="shell-action-btn" id="btn-check-answer">Kiểm tra ↵</button>
            `
                : `
              <button type="button" class="shell-action-btn" id="btn-next-question">
                ${s.index + 1 >= s.queue.length ? 'Xem tổng kết →' : 'Câu tiếp theo ↵'}
              </button>
            `
            }
          </div>

          ${
            !s.answered
              ? `
            <div style="text-align: right;">
              <button type="button" class="shell-secondary-btn" id="btn-skip-question" style="font-size: 0.82rem; padding: 6px 12px;">
                🙈 Không nhớ · Xem đáp án
              </button>
            </div>
          `
              : `
            <div class="quiz-feedback ${s.lastAnswerCorrect ? 'correct' : 'wrong'}">
              <div class="quiz-feedback-title">
                <span>${s.lastAnswerCorrect ? '🎉 Chính xác!' : '❌ Chưa chính xác rồi!'}</span>
                <span style="font-size: 0.82rem; font-weight: 700; opacity: 0.9;">${escapeHTML(s.lastSrsNote)}</span>
              </div>
              <div style="font-size: 1rem; margin-top: 4px;">
                Đáp án đúng: <strong>${escapeHTML(currentItem.kanji)}</strong>
                <span style="color: var(--shell-accent-strong); font-weight: 800; font-size: 1.15rem; margin-left: 6px;">
                  【 ${escapeHTML(currentItem.reading)} 】
                </span>
              </div>

              ${
                s.triggeredLeech
                  ? `
                <div class="leech-alert-box">
                  <strong>⚠️ Từ này đã bị sai ${latestItem.wrongCount} lần!</strong>
                  Gợi ý: Hãy đọc to cách đọc 3 lần hoặc thêm một mẹo nhớ riêng vào phần <em>Mở rộng</em>.
                  ${latestItem.extra ? `<div class="multiline-text" style="margin-top: 6px;">💡 <strong>Cụm từ:</strong> ${formatTextWithFurigana(latestItem.extra)}</div>` : ''}
                  ${latestItem.synonyms ? `<div class="multiline-text" style="margin-top: 4px;">≈ <strong>Đồng nghĩa:</strong> ${formatTextWithFurigana(latestItem.synonyms)}</div>` : ''}
                </div>
              `
                  : ''
              }
            </div>
          `
          }
        </div>
      </div>
    `;

    this.container.querySelector('#btn-quit-quiz').addEventListener('click', () => {
      this.session = null;
      this.render();
    });

    const hintBtn = this.container.querySelector('#btn-show-hint');
    if (hintBtn) {
      hintBtn.addEventListener('click', () => {
        s.showHint = true;
        this.render();
      });
    }

    const inputEl = this.container.querySelector('#quiz-kana-input');
    if (!s.answered) {
      inputEl.focus();
      const handleCheck = () => {
        if (!inputEl.value.trim()) {
          showToast('Hãy nhập phiên âm Kana trước khi kiểm tra nhé!');
          inputEl.focus();
          return;
        }
        this.checkCurrentAnswer(inputEl.value, false);
      };

      this.container.querySelector('#btn-check-answer').addEventListener('click', handleCheck);
      this.container.querySelector('#btn-skip-question').addEventListener('click', () => {
        this.checkCurrentAnswer('', true);
      });
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) {
          e.preventDefault();
          handleCheck();
        }
      });
    } else {
      const nextBtn = this.container.querySelector('#btn-next-question');
      nextBtn.focus();
      nextBtn.addEventListener('click', () => this.goNextQuestion());
      inputEl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.goNextQuestion();
        }
      });
    }
  }
};