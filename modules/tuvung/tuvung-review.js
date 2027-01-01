import { Storage } from '../../js/storage.js';
import {
  LEECH_THRESHOLD,
  LEVEL_CONFIG,
  clampLevel,
  calcNextReviewAt,
  isLeech,
  renderLevelBadge,
  getReviewTimeStatus,
  escapeHTML,
  formatTextWithFurigana,
  shuffleArray
} from '../../js/srs.js';
import { showToast } from '../../js/ui.js';
import { getVocabList, saveVocabList } from './tuvung-data.js';

const MATCH_FACE_META = {
  kanji: { label: 'Kanji', icon: '漢' },
  reading: { label: 'Phiên âm', icon: 'あ' },
  meaning: { label: 'Ý nghĩa', icon: '🇻🇳' }
};

// Cấu hình mặc định & danh sách giá trị hợp lệ để khôi phục an toàn sau mỗi lần tải lại trang
const DEFAULT_REVIEW_CONFIG = {
  mode: 'multi',
  multiSize: 'vary',
  order: 'random',
  direction: 'random',
  source: 'all',
  limit: '10',
  updateSRS: true
};

const VALID_CONFIG_VALUES = {
  mode: ['single', 'multi'],
  multiSize: ['vary', '2', '3', '4', '5'],
  order: ['random', 'sequential'],
  direction: ['random', 'kanji', 'reading', 'meaning'],
  source: ['all', 'due', 'leech'],
  limit: ['10', '20', 'all']
};

/**
 * Chuẩn hóa & khôi phục cấu hình Ôn tập Match Từ vựng đã lưu trong localStorage
 */
function loadSavedReviewConfig() {
  const saved = Storage.load('tuvung', 'review_config', null);
  if (!saved || typeof saved !== 'object') {
    return { ...DEFAULT_REVIEW_CONFIG };
  }

  return {
    mode: VALID_CONFIG_VALUES.mode.includes(saved.mode)
      ? saved.mode
      : DEFAULT_REVIEW_CONFIG.mode,
    multiSize: VALID_CONFIG_VALUES.multiSize.includes(String(saved.multiSize))
      ? String(saved.multiSize)
      : DEFAULT_REVIEW_CONFIG.multiSize,
    order: VALID_CONFIG_VALUES.order.includes(saved.order)
      ? saved.order
      : DEFAULT_REVIEW_CONFIG.order,
    direction: VALID_CONFIG_VALUES.direction.includes(saved.direction)
      ? saved.direction
      : DEFAULT_REVIEW_CONFIG.direction,
    source: VALID_CONFIG_VALUES.source.includes(saved.source)
      ? saved.source
      : DEFAULT_REVIEW_CONFIG.source,
    limit: VALID_CONFIG_VALUES.limit.includes(String(saved.limit))
      ? String(saved.limit)
      : DEFAULT_REVIEW_CONFIG.limit,
    updateSRS:
      typeof saved.updateSRS === 'boolean'
        ? saved.updateSRS
        : DEFAULT_REVIEW_CONFIG.updateSRS
  };
}

export const TuVungReviewModule = {
  title: 'Từ vựng / Ôn tập Match',
  session: null,
  keyHandler: null,
  shakeTimer: null,

  config: loadSavedReviewConfig(),

  /**
   * Lưu cấu hình Match Từ vựng vào localStorage để giữ nguyên sau khi thoát hoặc reload trang
   */
  saveConfig() {
    Storage.save('tuvung', 'review_config', { ...this.config });
  },

  mount(container, navigateTo) {
    this.container = container;
    this.navigateTo = navigateTo;

    // Đảm bảo đồng bộ cấu hình mới nhất khi mở màn hình cấu hình
    if (!this.session) {
      this.config = loadSavedReviewConfig();
    }

    this.keyHandler = (e) => {
      if (e.key !== 'Enter') return;
      const s = this.session;
      if (!s || s.roundIndex >= s.rounds.length) return;
      const round = s.rounds[s.roundIndex];
      if (round && round.matchedOrder.length >= round.items.length) {
        e.preventDefault();
        this.goNextRound();
      }
    };
    document.addEventListener('keydown', this.keyHandler);
    this.render();
  },

  unmount() {
    if (this.keyHandler) {
      document.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    clearTimeout(this.shakeTimer);
  },

  getEligiblePool() {
    const all = getVocabList().filter((item) => clampLevel(item.level) < 9);
    if (this.config.source === 'due') {
      return all.filter((i) => getReviewTimeStatus(i).isDue);
    }
    if (this.config.source === 'leech') {
      return all.filter((i) => isLeech(i));
    }
    return all;
  },

  buildRoundColumns(roundItems) {
    const singleKanaOnly =
      roundItems.length === 1 && !(roundItems[0].kanji || '').trim();
    let promptFace = this.config.direction;

    if (singleKanaOnly) {
      if (promptFace === 'random' || promptFace === 'kanji') {
        promptFace = Math.random() < 0.5 ? 'reading' : 'meaning';
      }
      return promptFace === 'reading'
        ? ['reading', 'meaning']
        : ['meaning', 'reading'];
    }

    if (promptFace === 'random') {
      const faces = ['kanji', 'reading', 'meaning'];
      promptFace = faces[Math.floor(Math.random() * faces.length)];
    }

    if (promptFace === 'kanji') return ['kanji', 'reading', 'meaning'];
    if (promptFace === 'reading') return ['reading', 'kanji', 'meaning'];
    return ['meaning', 'kanji', 'reading'];
  },

  pickDistractors(targetItem, face, allVocab, count = 3) {
    const targetText = this.getFaceText(targetItem, face).main.toLowerCase();
    const others = shuffleArray(allVocab.filter((v) => v.id !== targetItem.id));

    const chosen = [];
    const usedTexts = new Set([targetText]);

    for (const cand of others) {
      if (chosen.length >= count) break;
      if (face === 'kanji' && !(cand.kanji || '').trim()) continue;
      const txt = this.getFaceText(cand, face).main.toLowerCase();
      if (!txt || usedTexts.has(txt)) continue;
      usedTexts.add(txt);
      chosen.push(cand);
    }

    if (chosen.length < count) {
      for (const cand of others) {
        if (chosen.length >= count) break;
        if (chosen.some((x) => x.id === cand.id)) continue;
        chosen.push(cand);
      }
    }

    return chosen;
  },

  getFaceText(item, face) {
    if (face === 'kanji') {
      if ((item.kanji || '').trim()) {
        return { main: item.kanji, sub: '' };
      }
      return { main: item.reading || '—', sub: 'chỉ Kana' };
    }
    if (face === 'reading') {
      return { main: item.reading || item.kanji || '—', sub: '' };
    }
    return { main: item.meaning || '—', sub: item.pos || '' };
  },

  buildRounds(queueItems) {
    const allVocab = getVocabList();
    const rounds = [];
    let cursor = 0;
    let roundIdx = 0;

    while (cursor < queueItems.length) {
      const remain = queueItems.length - cursor;
      let take = 1;

      if (this.config.mode === 'single') {
        take = 1;
      } else if (this.config.multiSize === 'vary') {
        const choices =
          remain >= 5
            ? [1, 2, 3, 4, 5]
            : Array.from({ length: remain }, (_, i) => i + 1);
        if (roundIdx === 0 && remain >= 4) {
          take = Math.random() < 0.5 ? 1 : Math.floor(Math.random() * 3) + 2;
        } else {
          take = choices[Math.floor(Math.random() * choices.length)];
        }
      } else {
        const fixed = parseInt(this.config.multiSize, 10) || 4;
        take = Math.min(fixed, remain);
      }

      const slice = queueItems.slice(cursor, cursor + take);
      cursor += take;
      roundIdx++;

      const columns = this.buildRoundColumns(slice);
      const isSingle = slice.length === 1;

      const colCards = columns.map((face, colIndex) => {
        if (isSingle && colIndex === 0) {
          return [slice[0]];
        }
        if (isSingle) {
          const distractors = this.pickDistractors(slice[0], face, allVocab, 3);
          return shuffleArray([slice[0], ...distractors]);
        }
        return shuffleArray(slice);
      });

      rounds.push({
        items: slice,
        columns,
        colCards,
        selected: columns.map((_, cIdx) =>
          isSingle && cIdx === 0 ? slice[0].id : null
        ),
        matchedOrder: [],
        mistakesById: Object.fromEntries(slice.map((it) => [it.id, 0])),
        shakeKeys: [],
        feedback: null
      });
    }

    return rounds;
  },

  startSession(customItems = null, customLabel = null, customOptions = {}) {
    let pool = customItems ? [...customItems] : this.getEligiblePool();
    if (pool.length === 0) {
      showToast('⚠️ Không có từ vựng nào phù hợp để bắt đầu!');
      return;
    }

    if (this.config.order === 'random') {
      pool = shuffleArray(pool);
    }

    if (!customItems && this.config.limit !== 'all') {
      const lim = parseInt(this.config.limit, 10);
      if (!Number.isNaN(lim) && lim > 0) {
        pool = pool.slice(0, lim);
      }
    }

    const rounds = this.buildRounds(pool);
    const modeText =
      this.config.mode === 'single'
        ? 'Match Đơn (1 từ)'
        : this.config.multiSize === 'vary'
          ? 'Match Multi (Biến thiên 1–5 từ)'
          : `Match Multi (${this.config.multiSize} từ/lượt)`;

    const shouldUpdateSRS =
      customOptions.updateSRS !== undefined
        ? customOptions.updateSRS
        : customItems
          ? false
          : this.config.updateSRS;

    this.session = {
      rounds,
      roundIndex: 0,
      totalWords: pool.length,
      correctCount: 0,
      wrongCount: 0,
      results: [],
      updateSRS: shouldUpdateSRS,
      modeLabel:
        customLabel ||
        `${modeText} · ${this.config.order === 'random' ? 'Random' : 'Theo thứ tự'}`
    };

    this.render();
  },

  /**
   * Cập nhật SRS (đúng tăng 1 cấp tối đa Lv 8; sai >= 2 lần hoặc bỏ qua -> về Lv 0, hẹn sau 5 phút)
   */
  recordResult(itemId, isCorrect, updateSRS) {
    const list = getVocabList();
    const idx = list.findIndex((x) => x.id === itemId);
    if (idx === -1) return { note: '', triggeredLeech: false, newLevel: 0 };

    const target = list[idx];
    const currentLv = clampLevel(target.level);

    if (isCorrect) target.correctCount = (target.correctCount || 0) + 1;
    else target.wrongCount = (target.wrongCount || 0) + 1;

    const isNowLeech = !isCorrect && target.wrongCount >= LEECH_THRESHOLD;

    if (!updateSRS) {
      saveVocabList(list);
      return {
        note: isCorrect
          ? 'Chế độ tự do (không đổi cấp độ Lv)'
          : `Ghi nhận sai lần thứ ${target.wrongCount} (chế độ tự do)`,
        triggeredLeech: isNowLeech,
        newLevel: currentLv
      };
    }

    if (currentLv === 9) {
      saveVocabList(list);
      return {
        note: 'Giữ nguyên Lv 9 ★ (Đã thuộc)',
        triggeredLeech: false,
        newLevel: 9
      };
    }

    // Đúng -> tăng 1 cấp (tối đa Lv 8); Sai hoặc Bỏ qua (gợi ý) -> đưa thẳng về Lv 0 (5 phút)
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
        triggeredLeech: true,
        newLevel: nextLv
      };
    }

    if (isCorrect && currentLv === 8) {
      return {
        note: 'Giữ Lv 8 (Tối đa SRS) · Hẹn lại sau 15 ngày',
        triggeredLeech: false,
        newLevel: 8
      };
    }

    return {
      note: `Lv ${currentLv} → Lv ${nextLv} · Hẹn lại: ${nextText}`,
      triggeredLeech: false,
      newLevel: nextLv
    };
  },

  handleTileClick(colIndex, itemId) {
    const s = this.session;
    if (!s) return;
    const round = s.rounds[s.roundIndex];
    if (!round) return;

    if (round.matchedOrder.includes(itemId)) return;

    const isSingle = round.items.length === 1;
    if (isSingle && colIndex === 0) return;

    if (round.selected[colIndex] === itemId) {
      round.selected[colIndex] = null;
    } else {
      round.selected[colIndex] = itemId;
    }

    if (round.selected.every(Boolean)) {
      this.evaluateSelection();
    } else {
      this.render();
    }
  },

  evaluateSelection() {
    const s = this.session;
    const round = s.rounds[s.roundIndex];
    const firstId = round.selected[0];
    const allMatch = round.selected.every((id) => id === firstId);

    if (allMatch) {
      this.completeWordInRound(firstId, false);
      return;
    }

    const anchorId = firstId;
    const anchorItem =
      round.items.find((x) => x.id === anchorId) || round.items[0];
    round.mistakesById[anchorId] = (round.mistakesById[anchorId] || 0) + 1;
    const mistakes = round.mistakesById[anchorId];
    const wordLabel = anchorItem.kanji || anchorItem.reading;

    round.shakeKeys = round.selected.map((id, colIdx) => `${colIdx}:${id}`);

    if (mistakes === 1) {
      round.feedback = {
        type: 'warn',
        title: '⚠️ Chưa khớp! (Nhầm lần 1 — Chưa bị trừ điểm)',
        detail: `Có thể do nhìn nhầm thôi, bạn thử nối lại từ "${wordLabel}" nhé! Sai từ lần thứ 2 mới tính.`
      };
    } else {
      round.feedback = {
        type: 'wrong',
        title: `❌ Chưa khớp! (Đã nhầm ${mistakes} lần — Tính Sai)`,
        detail: `Từ "${wordLabel}" sẽ bị tính Sai cho lượt này. Bạn có thể nối lại cho đúng hoặc bấm "💡 Gợi ý đáp án".`
      };
    }

    const isSingle = round.items.length === 1;
    round.selected = round.columns.map((_, cIdx) =>
      isSingle && cIdx === 0 ? round.items[0].id : null
    );
    this.render();

    clearTimeout(this.shakeTimer);
    this.shakeTimer = setTimeout(() => {
      if (round) {
        round.shakeKeys = [];
        this.container
          ?.querySelectorAll('.is-wrong-shake')
          .forEach((el) => el.classList.remove('is-wrong-shake'));
      }
    }, 480);
  },

  completeWordInRound(itemId, usedHint = false) {
    const s = this.session;
    const round = s.rounds[s.roundIndex];
    if (round.matchedOrder.includes(itemId)) return;

    const item = round.items.find((x) => x.id === itemId);
    if (!item) return;

    if (usedHint) {
      round.mistakesById[itemId] = Math.max(
        2,
        (round.mistakesById[itemId] || 0) + 2
      );
    }

    const mistakes = round.mistakesById[itemId] || 0;
    const isCorrect = !usedHint && mistakes < 2;

    round.matchedOrder.push(itemId);
    if (isCorrect) s.correctCount++;
    else s.wrongCount++;

    const outcome = this.recordResult(itemId, isCorrect, s.updateSRS);
    s.results.push({
      item,
      isCorrect,
      mistakes,
      usedHint,
      srsNote: outcome.note,
      triggeredLeech: outcome.triggeredLeech,
      newLevel: outcome.newLevel
    });

    const wordDisplay = item.kanji
      ? `${item.kanji} 【${item.reading}】`
      : item.reading;

    if (usedHint) {
      round.feedback = {
        type: 'wrong',
        title: `💡 Đáp án: ${wordDisplay}`,
        detail: `${item.meaning}\n→ Đã bỏ qua (tính Sai) · ${outcome.note}`,
        triggeredLeech: outcome.triggeredLeech,
        item
      };
    } else if (isCorrect && mistakes === 0) {
      round.feedback = {
        type: 'ok',
        title: `🎉 Khớp chính xác: ${wordDisplay}`,
        detail: `${item.meaning}\n→ ${outcome.note}`
      };
    } else if (isCorrect && mistakes === 1) {
      round.feedback = {
        type: 'ok',
        title: `✅ Khớp đúng: ${wordDisplay} (Nhầm 1 lần được bỏ qua)`,
        detail: `${item.meaning}\n→ ${outcome.note}`
      };
    } else {
      round.feedback = {
        type: 'wrong',
        title: `⚠️ Đã nối xong: ${wordDisplay} (Tính Sai do nhầm ${mistakes} lần)`,
        detail: `${item.meaning}\n→ ${outcome.note}`,
        triggeredLeech: outcome.triggeredLeech,
        item
      };
    }

    const isSingle = round.items.length === 1;
    round.selected = round.columns.map((_, cIdx) =>
      isSingle && cIdx === 0 ? round.items[0].id : null
    );
    this.render();
  },

  revealHintOneWord() {
    const s = this.session;
    if (!s) return;
    const round = s.rounds[s.roundIndex];
    if (!round) return;

    const selectedPrompt = round.selected[0];
    const targetId =
      selectedPrompt && !round.matchedOrder.includes(selectedPrompt)
        ? selectedPrompt
        : round.items.find((it) => !round.matchedOrder.includes(it.id))?.id;

    if (targetId) {
      this.completeWordInRound(targetId, true);
    }
  },

  goNextRound() {
    const s = this.session;
    if (!s) return;
    s.roundIndex++;
    this.render();
  },

  render() {
    if (!this.container) return;

    /* --------------------------------------------------
       1. MÀN HÌNH CẤU HÌNH TRƯỚC KHI BẮT ĐẦU
       -------------------------------------------------- */
    if (!this.session) {
      const allVocab = getVocabList();
      const activeAll = allVocab.filter((i) => clampLevel(i.level) < 9);
      const dueList = activeAll.filter((i) => getReviewTimeStatus(i).isDue);
      const leechList = activeAll.filter((i) => isLeech(i));
      const masteredCount = allVocab.length - activeAll.length;

      const pool = this.getEligiblePool();
      const plannedCount =
        this.config.limit === 'all'
          ? pool.length
          : Math.min(pool.length, parseInt(this.config.limit, 10) || pool.length);

      this.container.innerHTML = `
        <div id="view-tuvung-review" class="shell-card">
          <h2 style="margin-top: 0;">🎯 Ôn tập Từ vựng — Dạng Match 3 Cột</h2>
          <p style="color: var(--shell-text-muted); margin-top: 4px; line-height: 1.55;">
            Nối đủ <strong>3 mặt của mỗi từ</strong> (<strong>Kanji ↔ Phiên âm ↔ Nghĩa</strong>).
            Nhầm lần 1 được <strong>bỏ qua</strong> (tránh nhìn nhầm), chỉ tính sai &amp; cập nhật SRS từ <strong>lần nhầm thứ 2</strong>.
          </p>

          <div class="quiz-setup-grid">
            <div class="quiz-stat-box">
              <div class="num">${activeAll.length}</div>
              <div class="lbl">📚 Từ sẵn sàng ôn</div>
            </div>
            <div class="quiz-stat-box">
              <div class="num" style="color: var(--timer-due-color);">${dueList.length}</div>
              <div class="lbl">🔥 Đến giờ ôn (SRS)</div>
            </div>
            <div class="quiz-stat-box">
              <div class="num" style="color: var(--shell-warn);">${leechList.length}</div>
              <div class="lbl">⚠️ Từ hay sai (≥ ${LEECH_THRESHOLD} lần)</div>
            </div>
            <div class="quiz-stat-box">
              <div class="num" style="color: var(--timer-mastered-color);">${masteredCount}</div>
              <div class="lbl">✨ Đã thuộc (Lv 9 ★ · ẩn)</div>
            </div>
          </div>

          <div class="match-config-section">
            <div class="match-config-row">
              <div class="match-config-label">
                <span>🧩 Chế độ Match</span>
                <span class="form-hint">Đơn = 1 từ/lượt (có đáp án nhiễu) · Multi = nối nhiều từ cùng lúc</span>
              </div>
              <div class="match-pill-group">
                <button type="button" class="match-pill-btn ${this.config.mode === 'single' ? 'active' : ''}" data-cfg-mode="single">
                  1️⃣ Đơn (1 từ / lượt)
                </button>
                <button type="button" class="match-pill-btn ${this.config.mode === 'multi' ? 'active' : ''}" data-cfg-mode="multi">
                  🧩 Multi (Nhiều từ / lượt)
                </button>
              </div>

              ${
                this.config.mode === 'multi'
                  ? `
                <div style="margin-top: 6px; padding-top: 8px; border-top: 1px dashed var(--shell-border);">
                  <div class="form-hint" style="margin-bottom: 6px;">Số từ xuất hiện mỗi lượt Multi:</div>
                  <div class="match-pill-group">
                    <button type="button" class="match-pill-btn ${this.config.multiSize === 'vary' ? 'active' : ''}" data-cfg-msize="vary">🎲 Biến thiên 1–5 từ</button>
                    <button type="button" class="match-pill-btn ${this.config.multiSize === '2' ? 'active' : ''}" data-cfg-msize="2">2 từ</button>
                    <button type="button" class="match-pill-btn ${this.config.multiSize === '3' ? 'active' : ''}" data-cfg-msize="3">3 từ</button>
                    <button type="button" class="match-pill-btn ${this.config.multiSize === '4' ? 'active' : ''}" data-cfg-msize="4">4 từ</button>
                    <button type="button" class="match-pill-btn ${this.config.multiSize === '5' ? 'active' : ''}" data-cfg-msize="5">5 từ</button>
                  </div>
                </div>
              `
                  : ''
              }
            </div>

            <div class="match-config-row">
              <div class="match-config-label">
                <span>🧭 Chiều hỏi – đáp (Cột 1 làm đề)</span>
                <span class="form-hint">Từ chỉ có Kana tự động chuyển sang nối 2 mặt</span>
              </div>
              <div class="match-pill-group">
                <button type="button" class="match-pill-btn ${this.config.direction === 'random' ? 'active' : ''}" data-cfg-dir="random">🎲 Ngẫu nhiên 3 chiều</button>
                <button type="button" class="match-pill-btn ${this.config.direction === 'kanji' ? 'active' : ''}" data-cfg-dir="kanji">漢 Kanji → Phiên âm + Nghĩa</button>
                <button type="button" class="match-pill-btn ${this.config.direction === 'reading' ? 'active' : ''}" data-cfg-dir="reading">あ Phiên âm → Kanji + Nghĩa</button>
                <button type="button" class="match-pill-btn ${this.config.direction === 'meaning' ? 'active' : ''}" data-cfg-dir="meaning">🇻🇳 Nghĩa → Kanji + Phiên âm</button>
              </div>
            </div>

            <div class="form-row-2">
              <div class="match-config-row">
                <div class="match-config-label"><span>🔀 Thứ tự từ vựng</span></div>
                <div class="match-pill-group">
                  <button type="button" class="match-pill-btn ${this.config.order === 'random' ? 'active' : ''}" data-cfg-order="random">🔀 Random (Xáo trộn)</button>
                  <button type="button" class="match-pill-btn ${this.config.order === 'sequential' ? 'active' : ''}" data-cfg-order="sequential">📋 Theo danh sách (1, 2, 3...)</button>
                </div>
              </div>

              <div class="match-config-row">
                <div class="match-config-label"><span>🔢 Số lượng từ / phiên</span></div>
                <div class="match-pill-group">
                  <button type="button" class="match-pill-btn ${this.config.limit === '10' ? 'active' : ''}" data-cfg-limit="10">10 từ</button>
                  <button type="button" class="match-pill-btn ${this.config.limit === '20' ? 'active' : ''}" data-cfg-limit="20">20 từ</button>
                  <button type="button" class="match-pill-btn ${this.config.limit === 'all' ? 'active' : ''}" data-cfg-limit="all">Tất cả (${pool.length})</button>
                </div>
              </div>
            </div>

            <div class="match-config-row">
              <div class="match-config-label"><span>📦 Nguồn từ đưa vào phiên</span></div>
              <div class="match-pill-group">
                <button type="button" class="match-pill-btn ${this.config.source === 'all' ? 'active' : ''}" data-cfg-src="all">📚 Tất cả chưa thuộc (${activeAll.length})</button>
                <button type="button" class="match-pill-btn ${this.config.source === 'due' ? 'active' : ''}" data-cfg-src="due">🔥 Chỉ từ đến giờ ôn (${dueList.length})</button>
                <button type="button" class="match-pill-btn ${this.config.source === 'leech' ? 'active' : ''}" data-cfg-src="leech">⚠️ Chỉ từ hay sai (${leechList.length})</button>
              </div>
            </div>
          </div>

          <div class="quiz-option-row" style="margin-top: 0;">
            <label class="quiz-checkbox-label">
              <input type="checkbox" id="match-opt-srs" ${this.config.updateSRS ? 'checked' : ''}>
              <span>Cập nhật cấp độ SRS (Lv 0–8, tối đa 15 ngày) &amp; đếm Từ hay sai</span>
            </label>
          </div>

          <div style="display: flex; flex-wrap: wrap; gap: 10px;">
            <button type="button" class="shell-action-btn" id="btn-start-match" ${plannedCount === 0 ? 'disabled' : ''}>
              🚀 Bắt đầu ôn Match (${plannedCount} từ)
            </button>
            <button type="button" class="shell-secondary-btn" id="tv-rev-to-list">📋 Về Danh sách Từ vựng</button>
          </div>
        </div>
      `;

      this.container.querySelectorAll('[data-cfg-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.mode = btn.dataset.cfgMode;
          this.saveConfig();
          this.render();
        });
      });
      this.container.querySelectorAll('[data-cfg-msize]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.multiSize = btn.dataset.cfgMsize;
          this.saveConfig();
          this.render();
        });
      });
      this.container.querySelectorAll('[data-cfg-dir]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.direction = btn.dataset.cfgDir;
          this.saveConfig();
          this.render();
        });
      });
      this.container.querySelectorAll('[data-cfg-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.order = btn.dataset.cfgOrder;
          this.saveConfig();
          this.render();
        });
      });
      this.container.querySelectorAll('[data-cfg-limit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.limit = btn.dataset.cfgLimit;
          this.saveConfig();
          this.render();
        });
      });
      this.container.querySelectorAll('[data-cfg-src]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.source = btn.dataset.cfgSrc;
          this.saveConfig();
          this.render();
        });
      });

      this.container
        .querySelector('#match-opt-srs')
        .addEventListener('change', (e) => {
          this.config.updateSRS = e.target.checked;
          this.saveConfig();
        });
      this.container
        .querySelector('#btn-start-match')
        .addEventListener('click', () => this.startSession());
      this.container
        .querySelector('#tv-rev-to-list')
        .addEventListener('click', () => this.navigateTo('tuvung-list'));
      return;
    }

    const s = this.session;

    /* --------------------------------------------------
       2. MÀN HÌNH TỔNG KẾT PHIÊN MATCH
       -------------------------------------------------- */
    if (s.roundIndex >= s.rounds.length) {
      const total = s.results.length;
      const accuracy =
        total > 0 ? Math.round((s.correctCount / total) * 100) : 0;
      const wrongItems = s.results
        .filter((r) => !r.isCorrect)
        .map((r) => r.item);

      this.container.innerHTML = `
        <div class="quiz-container">
          <div class="shell-card">
            <h2 style="margin-top: 0; text-align: center;">🎉 Hoàn thành phiên ôn Match!</h2>
            <div class="quiz-setup-grid">
              <div class="quiz-stat-box">
                <div class="num">${s.correctCount} / ${total}</div>
                <div class="lbl">Đạt yêu cầu (nhầm ≤ 1 lần)</div>
              </div>
              <div class="quiz-stat-box">
                <div class="num">${accuracy}%</div>
                <div class="lbl">Tỉ lệ chính xác</div>
              </div>
            </div>

            <div class="quiz-summary-list">
              ${s.results
                .map((r) => {
                  let statusHtml =
                    '<span style="color: var(--shell-success); font-weight: 800;">✓ Đúng</span>';
                  if (r.isCorrect && r.mistakes === 1) {
                    statusHtml =
                      '<span style="color: var(--shell-success); font-weight: 800;">✓ Đúng (nhầm 1 lần · bỏ qua)</span>';
                  } else if (!r.isCorrect) {
                    statusHtml = `<span style="color: var(--shell-danger); font-weight: 800;">✕ Sai (${r.usedHint ? 'dùng gợi ý' : `nhầm ${r.mistakes} lần`})</span>`;
                  }

                  return `
                    <div class="quiz-summary-item ${r.isCorrect ? '' : 'wrong'}">
                      <div style="min-width: 0; flex: 1;">
                        <strong>${escapeHTML(r.item.kanji || r.item.reading)}</strong>
                        ${r.item.kanji && r.item.reading ? `<span style="color: var(--shell-reading-color); font-weight: 700; margin-left: 8px;">${escapeHTML(r.item.reading)}</span>` : ''}
                        <div class="multiline-text" style="font-size: 0.82rem; color: var(--shell-text-muted); margin-top: 3px;">${formatTextWithFurigana(r.item.meaning)}</div>
                      </div>
                      <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0;">
                        ${statusHtml}
                        ${renderLevelBadge(r.newLevel)}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <div style="display: flex; flex-wrap: wrap; gap: 10px; justify-content: center;">
              ${
                wrongItems.length > 0
                  ? `
                <button type="button" class="shell-action-btn" id="btn-match-retry-wrong">
                  🔁 Ôn lại ${wrongItems.length} từ sai
                </button>
              `
                  : ''
              }
              <button type="button" class="shell-action-btn" id="btn-match-play-again">
                🎲 Chơi ván mới
              </button>
              <button type="button" class="shell-secondary-btn" id="btn-match-back-setup">
                ↩️ Đổi cấu hình
              </button>
              <button type="button" class="shell-secondary-btn" id="btn-match-home">
                🏠 Về Trang chủ
              </button>
            </div>
          </div>
        </div>
      `;

      const retryBtn = this.container.querySelector('#btn-match-retry-wrong');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          this.startSession(wrongItems, 'Ôn lại các từ sai', {
            updateSRS: false
          });
        });
      }
      this.container
        .querySelector('#btn-match-play-again')
        .addEventListener('click', () => this.startSession());
      this.container
        .querySelector('#btn-match-back-setup')
        .addEventListener('click', () => {
          this.session = null;
          this.render();
        });
      this.container
        .querySelector('#btn-match-home')
        .addEventListener('click', () => {
          this.session = null;
          this.navigateTo('home');
        });
      return;
    }

    /* --------------------------------------------------
       3. MÀN HÌNH CHƠI MATCH 3 CỘT (HOẶC 2 CỘT VỚI TỪ KANA)
       -------------------------------------------------- */
    const round = s.rounds[s.roundIndex];
    const isSingle = round.items.length === 1;
    const roundDone = round.matchedOrder.length >= round.items.length;
    const completedWords = s.results.length;
    const progressPct = Math.round(
      (completedWords / Math.max(1, s.totalWords)) * 100
    );
    const promptMeta = MATCH_FACE_META[round.columns[0]];
    const colClasses = ['col-prompt', 'col-mid', 'col-end'];

    this.container.innerHTML = `
      <div class="match-stage-container">
        <div class="shell-card">
          <div class="quiz-header-bar">
            <span>${escapeHTML(s.modeLabel)} • Lượt ${s.roundIndex + 1} / ${s.rounds.length}</span>
            <span>✓ ${s.correctCount} &nbsp;|&nbsp; ✕ ${s.wrongCount} &nbsp;(${completedWords}/${s.totalWords} từ)</span>
            <button type="button" class="shell-secondary-btn" id="btn-quit-match" style="padding: 5px 10px; font-size: 0.8rem;">Thoát</button>
          </div>

          <div class="quiz-progress-track">
            <div class="quiz-progress-fill" style="width: ${progressPct}%"></div>
          </div>

          <div class="match-meta-bar">
            <span>
              🎯 Lượt này: <strong>${round.items.length} từ</strong> · Đề là <strong>${promptMeta.icon} ${promptMeta.label}</strong>
            </span>
            <span style="color: var(--shell-text-muted); font-size: 0.8rem;">
              ${
                isSingle
                  ? `Chọn 1 thẻ ở ${round.columns.length === 3 ? 'Cột 2 và Cột 3' : 'Cột 2'} để ghép đúng`
                  : `Chọn 1 thẻ ở mỗi cột (${round.columns.length} cột) để nối thành bộ đúng`
              }
            </span>
          </div>

          <div class="match-board-grid ${round.columns.length === 2 ? 'cols-2' : ''}">
            ${round.columns
              .map((face, colIdx) => {
                const meta = MATCH_FACE_META[face];
                const cards = round.colCards[colIdx];
                const stepTitle =
                  colIdx === 0
                    ? `🎯 Đề: ${meta.label}`
                    : `${colIdx + 1}️⃣ ${meta.label}`;
                const isMeaningCol = face === 'meaning';

                return `
                  <div class="match-col">
                    <div class="match-col-head ${colClasses[colIdx] || 'col-end'}">
                      <span>${stepTitle}</span>
                      <span>${meta.icon}</span>
                    </div>
                    ${cards
                      .map((cardItem) => {
                        const matchedIdx = round.matchedOrder.indexOf(cardItem.id);
                        const isMatched = matchedIdx !== -1;
                        const isSelected = round.selected[colIdx] === cardItem.id;
                        const isShaking = round.shakeKeys.includes(
                          `${colIdx}:${cardItem.id}`
                        );
                        const lockedPrompt = isSingle && colIdx === 0;
                        const faceData = this.getFaceText(cardItem, face);
                        const mistakes =
                          colIdx === 0
                            ? round.mistakesById[cardItem.id] || 0
                            : 0;

                        let cornerBadge = '';
                        if (isMatched) {
                          cornerBadge = `<span class="match-tile-corner ok">✓ #${matchedIdx + 1}</span>`;
                        } else if (colIdx === 0 && mistakes === 1) {
                          cornerBadge = `<span class="match-tile-corner warn1" title="Nhầm lần 1 chưa bị trừ điểm">⚠️ 1/2</span>`;
                        } else if (colIdx === 0 && mistakes >= 2) {
                          cornerBadge = `<span class="match-tile-corner fail2" title="Đã tính sai">✕ Sai</span>`;
                        }

                        const textClass =
                          face === 'kanji'
                            ? 'match-tile-kanji'
                            : face === 'reading'
                              ? 'match-tile-reading'
                              : 'match-tile-meaning';

                        const mainHtml = isMeaningCol
                          ? formatTextWithFurigana(faceData.main)
                          : escapeHTML(faceData.main);

                        return `
                          <button
                            type="button"
                            class="match-tile ${isMeaningCol ? 'is-meaning-tile' : ''} ${cornerBadge ? 'has-corner' : ''} ${isSelected && !isMatched ? 'is-selected' : ''} ${lockedPrompt ? 'is-locked-prompt' : ''} ${isMatched ? `is-matched pair-${matchedIdx % 5}` : ''} ${isShaking ? 'is-wrong-shake' : ''}"
                            data-match-col="${colIdx}"
                            data-match-id="${cardItem.id}"
                            ${isMatched ? 'disabled' : ''}
                          >
                            ${cornerBadge}
                            <span class="${textClass}">${mainHtml}</span>
                            ${faceData.sub ? `<span class="match-tile-subtag">${escapeHTML(faceData.sub)}</span>` : ''}
                          </button>
                        `;
                      })
                      .join('')}
                  </div>
                `;
              })
              .join('')}
          </div>

          ${
            round.feedback
              ? `
            <div class="match-feedback-bar ${round.feedback.type}">
              <div style="font-weight: 800; font-size: 0.96rem; margin-bottom: 3px;">
                ${escapeHTML(round.feedback.title)}
              </div>
              <div class="multiline-text" style="font-size: 0.85rem; color: var(--shell-text-muted); line-height: 1.48;">
                ${formatTextWithFurigana(round.feedback.detail)}
              </div>
              ${
                round.feedback.triggeredLeech && round.feedback.item
                  ? `
                <div class="leech-alert-box">
                  <strong>⚠️ Từ này đã rơi vào nhóm Hay sai (≥ ${LEECH_THRESHOLD} lần)!</strong>
                  ${round.feedback.item.extra ? `<div class="multiline-text" style="margin-top: 4px;"><strong>💡 Cụm từ:</strong> ${formatTextWithFurigana(round.feedback.item.extra)}</div>` : ''}
                </div>
              `
                  : ''
              }
            </div>
          `
              : ''
          }

          <div class="match-footer-actions">
            ${
              !roundDone
                ? `
              <button type="button" class="shell-secondary-btn" id="btn-match-hint">
                💡 ${isSingle ? 'Xem đáp án & Bỏ qua' : 'Gợi ý 1 từ (tính sai)'}
              </button>
              <span style="font-size: 0.8rem; color: var(--shell-text-muted);">
                Đã nối: <strong>${round.matchedOrder.length} / ${round.items.length}</strong> từ trong lượt này
              </span>
            `
                : `
              <span style="font-size: 0.86rem; font-weight: 700; color: var(--shell-success);">
                ✨ Đã hoàn thành lượt ${s.roundIndex + 1}! (Nhấn Enter để đi tiếp)
              </span>
              <button type="button" class="shell-action-btn" id="btn-match-next">
                ${s.roundIndex + 1 >= s.rounds.length ? 'Xem tổng kết →' : 'Lượt tiếp theo ↵'}
              </button>
            `
            }
          </div>
        </div>
      </div>
    `;

    this.container
      .querySelector('#btn-quit-match')
      .addEventListener('click', () => {
        this.session = null;
        this.render();
      });

    this.container.querySelectorAll('[data-match-col]').forEach((tile) => {
      tile.addEventListener('click', () => {
        this.handleTileClick(
          parseInt(tile.dataset.matchCol, 10),
          tile.dataset.matchId
        );
      });
    });

    const hintBtn = this.container.querySelector('#btn-match-hint');
    if (hintBtn) {
      hintBtn.addEventListener('click', () => this.revealHintOneWord());
    }

    const nextBtn = this.container.querySelector('#btn-match-next');
    if (nextBtn) {
      nextBtn.focus();
      nextBtn.addEventListener('click', () => this.goNextRound());
    }
  }
};