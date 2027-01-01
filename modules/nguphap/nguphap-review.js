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
  shuffleArray
} from '../../js/srs.js';
import { showToast } from '../../js/ui.js';
import {
  getGrammarList,
  saveGrammarList,
  renderGrammarMarkdown
} from './nguphap-data.js';

// Cấu hình mặc định & danh sách giá trị hợp lệ để khôi phục an toàn sau mỗi lần tải lại trang
const DEFAULT_GRAMMAR_REVIEW_CONFIG = {
  multiSize: 'vary', // 'vary' (biến thiên 1-5) | '2' | '3' | '4' | '5'
  order: 'random',   // 'random' (xáo trộn) | 'sequential' (1, 2, 3...)
  source: 'all',     // 'all' | 'due' | 'leech'
  limit: '5',        // '1' | '3' | '5' | 'all'
  updateSRS: true
};

const VALID_GRAMMAR_CONFIG_VALUES = {
  multiSize: ['vary', '2', '3', '4', '5'],
  order: ['random', 'sequential'],
  source: ['all', 'due', 'leech'],
  limit: ['1', '3', '5', 'all']
};

/**
 * Chuẩn hóa & khôi phục cấu hình Ôn tập Match Ngữ pháp đã lưu trong localStorage
 */
function loadSavedGrammarReviewConfig() {
  const saved = Storage.load('nguphap', 'review_config', null);
  if (!saved || typeof saved !== 'object') {
    return { ...DEFAULT_GRAMMAR_REVIEW_CONFIG };
  }

  return {
    multiSize: VALID_GRAMMAR_CONFIG_VALUES.multiSize.includes(String(saved.multiSize))
      ? String(saved.multiSize)
      : DEFAULT_GRAMMAR_REVIEW_CONFIG.multiSize,
    order: VALID_GRAMMAR_CONFIG_VALUES.order.includes(saved.order)
      ? saved.order
      : DEFAULT_GRAMMAR_REVIEW_CONFIG.order,
    source: VALID_GRAMMAR_CONFIG_VALUES.source.includes(saved.source)
      ? saved.source
      : DEFAULT_GRAMMAR_REVIEW_CONFIG.source,
    limit: VALID_GRAMMAR_CONFIG_VALUES.limit.includes(String(saved.limit))
      ? String(saved.limit)
      : DEFAULT_GRAMMAR_REVIEW_CONFIG.limit,
    updateSRS:
      typeof saved.updateSRS === 'boolean'
        ? saved.updateSRS
        : DEFAULT_GRAMMAR_REVIEW_CONFIG.updateSRS
  };
}

export const NguPhapReviewModule = {
  title: 'Ngữ pháp / Ôn tập Match',
  session: null,
  keyHandler: null,
  shakeTimer: null,

  config: loadSavedGrammarReviewConfig(),

  /**
   * Lưu cấu hình Match Ngữ pháp vào localStorage để giữ nguyên sau khi thoát hoặc tải lại trang
   */
  saveConfig() {
    Storage.save('nguphap', 'review_config', { ...this.config });
  },

  mount(container, navigateTo) {
    this.container = container;
    this.navigateTo = navigateTo;

    // Đồng bộ lại cấu hình mới nhất đã lưu khi vào màn hình thiết lập
    if (!this.session) {
      this.config = loadSavedGrammarReviewConfig();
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
    const all = getGrammarList().filter((item) => clampLevel(item.level) < 9);
    if (this.config.source === 'due') {
      return all.filter((i) => getReviewTimeStatus(i).isDue);
    }
    if (this.config.source === 'leech') {
      return all.filter((i) => isLeech(i));
    }
    return all;
  },

  pickDistractors(targetItem, field, allGrammar, count = 3) {
    const targetVal = String(targetItem[field] || '').trim().toLowerCase();
    const others = shuffleArray(allGrammar.filter((g) => g.id !== targetItem.id));

    const chosen = [];
    const usedTexts = new Set([targetVal]);

    for (const cand of others) {
      if (chosen.length >= count) break;
      const txt = String(cand[field] || '').trim();
      if (!txt) continue;
      const norm = txt.toLowerCase();
      if (usedTexts.has(norm)) continue;
      usedTexts.add(norm);
      chosen.push(cand);
    }

    if (chosen.length < count) {
      for (const cand of others) {
        if (chosen.length >= count) break;
        if (chosen.some((x) => x.id === cand.id)) continue;
        if (field === 'formation' && !String(cand.formation || '').trim()) continue;
        chosen.push(cand);
      }
    }

    return chosen;
  },

  buildRounds(queueItems) {
    const allGrammar = getGrammarList();
    const rounds = [];
    let cursor = 0;
    let roundIdx = 0;

    while (cursor < queueItems.length) {
      const remain = queueItems.length - cursor;
      let take = 1;

      if (this.config.multiSize === 'vary') {
        const choices =
          remain >= 5
            ? [1, 2, 3, 4, 5]
            : Array.from({ length: remain }, (_, i) => i + 1);
        if (roundIdx === 0 && remain >= 3) {
          take = choices[Math.floor(Math.random() * Math.min(3, choices.length))];
        } else {
          take = choices[Math.floor(Math.random() * choices.length)];
        }
      } else {
        const fixed = parseInt(this.config.multiSize, 10) || 3;
        take = Math.min(fixed, remain);
      }

      const slice = queueItems.slice(cursor, cursor + take);
      cursor += take;
      roundIdx++;

      const isSingle = slice.length === 1;
      const hasFormationCol = slice.some((it) => Boolean((it.formation || '').trim()));

      let meaningCards;
      let formationCards = [];

      if (isSingle) {
        const target = slice[0];
        meaningCards = shuffleArray([
          target,
          ...this.pickDistractors(target, 'meaning', allGrammar, 3)
        ]);
        if (hasFormationCol) {
          formationCards = shuffleArray([
            target,
            ...this.pickDistractors(target, 'formation', allGrammar, 3)
          ]);
        }
      } else {
        meaningCards = shuffleArray(slice);
        if (hasFormationCol) {
          formationCards = shuffleArray(slice);
        }
      }

      rounds.push({
        items: slice,
        hasFormationCol,
        promptCards: slice,
        meaningCards,
        formationCards,
        selectedPromptId: isSingle ? slice[0].id : null,
        selectedMeaningId: null,
        selectedFormationId: null,
        matchedOrder: [],
        mistakesById: Object.fromEntries(slice.map((it) => [it.id, 0])),
        shakeKeys: [],
        feedback: null,
        activeTheoryId: null
      });
    }

    return rounds;
  },

  startSession(customItems = null, customLabel = null, customOptions = {}) {
    let pool = customItems ? [...customItems] : this.getEligiblePool();
    if (pool.length === 0) {
      showToast('⚠️ Không có mẫu ngữ pháp nào phù hợp để bắt đầu!');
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
    const sizeText =
      this.config.multiSize === 'vary'
        ? 'Biến thiên 1–5 mẫu'
        : `${this.config.multiSize} mẫu/lượt`;

    const shouldUpdateSRS =
      customOptions.updateSRS !== undefined
        ? customOptions.updateSRS
        : customItems
          ? false
          : this.config.updateSRS;

    this.session = {
      rounds,
      roundIndex: 0,
      totalItems: pool.length,
      correctCount: 0,
      wrongCount: 0,
      results: [],
      updateSRS: shouldUpdateSRS,
      modeLabel:
        customLabel ||
        `Match Ngữ pháp (${sizeText}) · ${this.config.order === 'random' ? 'Random' : 'Theo thứ tự'}`
    };

    this.render();
  },

  /**
   * Cập nhật SRS cho Ngữ pháp (đúng tăng 1 cấp tối đa Lv 8; sai >= 2 lần hoặc bỏ qua -> về Lv 0, hẹn 5 phút)
   */
  recordResult(itemId, isCorrect, updateSRS) {
    const list = getGrammarList();
    const idx = list.findIndex((x) => x.id === itemId);
    if (idx === -1) return { note: '', triggeredLeech: false, newLevel: 0 };

    const target = list[idx];
    const currentLv = clampLevel(target.level);

    if (isCorrect) target.correctCount = (target.correctCount || 0) + 1;
    else target.wrongCount = (target.wrongCount || 0) + 1;

    const isNowLeech = !isCorrect && target.wrongCount >= LEECH_THRESHOLD;

    if (!updateSRS) {
      saveGrammarList(list);
      return {
        note: isCorrect
          ? 'Chế độ tự do (không đổi cấp độ Lv)'
          : `Ghi nhận sai lần thứ ${target.wrongCount} (chế độ tự do)`,
        triggeredLeech: isNowLeech,
        newLevel: currentLv
      };
    }

    if (currentLv === 9) {
      saveGrammarList(list);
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
    saveGrammarList(list);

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

  handleTileClick(zone, itemId) {
    const s = this.session;
    if (!s) return;
    const round = s.rounds[s.roundIndex];
    if (!round) return;

    if (round.matchedOrder.includes(itemId)) {
      if (zone === 'prompt') {
        round.activeTheoryId = itemId;
        this.render();
      }
      return;
    }

    const isSingle = round.items.length === 1;
    if (isSingle && zone === 'prompt') return;

    if (zone === 'prompt') {
      round.selectedPromptId = round.selectedPromptId === itemId ? null : itemId;
    } else if (zone === 'meaning') {
      round.selectedMeaningId = round.selectedMeaningId === itemId ? null : itemId;
    } else if (zone === 'formation') {
      round.selectedFormationId =
        round.selectedFormationId === itemId ? null : itemId;
    }

    const ready =
      Boolean(round.selectedPromptId) &&
      Boolean(round.selectedMeaningId) &&
      (!round.hasFormationCol || Boolean(round.selectedFormationId));

    if (ready) {
      this.evaluateSelection();
    } else {
      this.render();
    }
  },

  evaluateSelection() {
    const s = this.session;
    const round = s.rounds[s.roundIndex];

    const pId = round.selectedPromptId;
    const mId = round.selectedMeaningId;
    const fId = round.selectedFormationId;

    const allMatch =
      pId === mId && (!round.hasFormationCol || pId === fId);

    if (allMatch) {
      this.completeGrammarInRound(pId, false);
      return;
    }

    const anchorItem = round.items.find((x) => x.id === pId) || round.items[0];
    round.mistakesById[pId] = (round.mistakesById[pId] || 0) + 1;
    const mistakes = round.mistakesById[pId];

    round.shakeKeys = [`prompt:${pId}`, `meaning:${mId}`];
    if (round.hasFormationCol && fId) {
      round.shakeKeys.push(`formation:${fId}`);
    }

    if (mistakes === 1) {
      round.feedback = {
        type: 'warn',
        title: '⚠️ Chưa khớp! (Nhầm lần 1 — Chưa bị trừ điểm)',
        detail: `Có thể do nhìn nhầm thôi, bạn thử nối lại mẫu "${anchorItem.pattern}" nhé! Sai từ lần thứ 2 mới tính.`
      };
    } else {
      round.feedback = {
        type: 'wrong',
        title: `❌ Chưa khớp! (Đã nhầm ${mistakes} lần — Tính Sai)`,
        detail: `Mẫu "${anchorItem.pattern}" sẽ bị tính Sai cho lượt này. Bạn có thể nối lại cho đúng hoặc bấm "💡 Gợi ý đáp án".`
      };
    }

    const isSingle = round.items.length === 1;
    round.selectedPromptId = isSingle ? round.items[0].id : null;
    round.selectedMeaningId = null;
    round.selectedFormationId = null;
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

  completeGrammarInRound(itemId, usedHint = false) {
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
    round.activeTheoryId = itemId;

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

    if (usedHint) {
      round.feedback = {
        type: 'wrong',
        title: `💡 Đáp án: ${item.pattern}`,
        detail: `Đã bỏ qua (tính Sai) · ${outcome.note}`,
        triggeredLeech: outcome.triggeredLeech
      };
    } else if (isCorrect && mistakes === 0) {
      round.feedback = {
        type: 'ok',
        title: `🎉 Khớp chính xác: ${item.pattern}`,
        detail: outcome.note
      };
    } else if (isCorrect && mistakes === 1) {
      round.feedback = {
        type: 'ok',
        title: `✅ Khớp đúng: ${item.pattern} (Nhầm 1 lần được bỏ qua)`,
        detail: outcome.note
      };
    } else {
      round.feedback = {
        type: 'wrong',
        title: `⚠️ Đã nối xong: ${item.pattern} (Tính Sai do nhầm ${mistakes} lần)`,
        detail: outcome.note,
        triggeredLeech: outcome.triggeredLeech
      };
    }

    const isSingle = round.items.length === 1;
    round.selectedPromptId = isSingle ? round.items[0].id : null;
    round.selectedMeaningId = null;
    round.selectedFormationId = null;
    this.render();
  },

  revealHintOneItem() {
    const s = this.session;
    if (!s) return;
    const round = s.rounds[s.roundIndex];
    if (!round) return;

    const targetId =
      round.selectedPromptId && !round.matchedOrder.includes(round.selectedPromptId)
        ? round.selectedPromptId
        : round.items.find((it) => !round.matchedOrder.includes(it.id))?.id;

    if (targetId) {
      this.completeGrammarInRound(targetId, true);
    }
  },

  goNextRound() {
    const s = this.session;
    if (!s) return;
    s.roundIndex++;
    this.render();
  },

  /**
   * Hiển thị bảng Lý thuyết đầy đủ (đủ khuôn mẫu + Bảng phân biệt Markdown + Furigana <ruby>) cho cả Đúng & Sai
   */
  renderTheoryPanel(round) {
    if (!round.activeTheoryId) return '';

    const allGrammar = getGrammarList();
    const grammarMap = new Map(allGrammar.map((x) => [x.id, x]));
    const item =
      grammarMap.get(round.activeTheoryId) ||
      round.items.find((x) => x.id === round.activeTheoryId);
    if (!item) return '';

    const distLinked = (item.distinctionIds || [])
      .map((id) => grammarMap.get(id))
      .filter(Boolean);
    const simLinked = (item.similarIds || [])
      .map((id) => grammarMap.get(id))
      .filter(Boolean);

    const renderStaticChips = (arr, type) =>
      arr.length === 0
        ? ''
        : `
          <div class="link-chip-row">
            ${arr
              .map(
                (t) => `
              <span class="vocab-link-chip ${type}" style="cursor: default;">
                <span>🔗 ${escapeHTML(t.pattern)}</span>
                ${t.group ? `<span class="chip-sub">(${escapeHTML(t.group)})</span>` : ''}
              </span>
            `
              )
              .join('')}
          </div>
        `;

    const switcherHtml =
      round.matchedOrder.length > 1
        ? `
          <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding-bottom: 6px; border-bottom: 1px dashed var(--shell-border);">
            <span style="font-size: 0.77rem; font-weight: 700; color: var(--shell-text-muted);">📚 Xem lý thuyết mẫu đã nối:</span>
            ${round.matchedOrder
              .map((id, idx) => {
                const it = round.items.find((x) => x.id === id);
                if (!it) return '';
                return `
                  <button
                    type="button"
                    class="match-pill-btn ${id === round.activeTheoryId ? 'active' : ''}"
                    data-theory-id="${id}"
                    style="padding: 4px 10px; font-size: 0.77rem;"
                  >
                    #${idx + 1} ${escapeHTML(it.pattern)}
                  </button>
                `;
              })
              .join('')}
          </div>
        `
        : '';

    return `
      <div class="gm-theory-panel">
        ${switcherHtml}

        <div class="gm-theory-head">
          <div style="display: flex; flex-direction: column; gap: 4px; min-width: 0; flex: 1;">
            <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px;">
              <span class="gm-theory-pattern">📘 ${escapeHTML(item.pattern)}</span>
              ${item.group ? `<span class="grammar-group-badge">${escapeHTML(item.group)}</span>` : ''}
            </div>
            ${item.levelStyle ? `<div class="grammar-level-style" style="margin: 0;">🏷️ ${escapeHTML(item.levelStyle)}</div>` : ''}
          </div>
          <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
            ${renderWrongBadge(item)}
            ${renderLevelBadge(item.level)}
          </div>
        </div>

        <div class="gm-theory-grid">
          <div class="detail-box" style="background: var(--shell-bg);">
            <div class="detail-title">🇻🇳 Ý nghĩa</div>
            <div style="font-weight: 600;">${renderGrammarMarkdown(item.meaning)}</div>
          </div>

          ${
            item.formation
              ? `
            <div class="detail-box" style="background: var(--shell-surface-soft);">
              <div class="detail-title">🧩 Cách chia / Cấu trúc</div>
              <div style="font-weight: 700; color: var(--shell-accent-strong);">${renderGrammarMarkdown(item.formation)}</div>
            </div>
          `
              : ''
          }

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
              ${renderStaticChips(distLinked, 'dist')}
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
              ${renderStaticChips(simLinked, 'sim')}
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
        </div>
      </div>
    `;
  },

  render() {
    if (!this.container) return;

    /* --------------------------------------------------
       1. MÀN HÌNH CẤU HÌNH TRƯỚC KHI ÔN TẬP
       -------------------------------------------------- */
    if (!this.session) {
      const allGrammar = getGrammarList();
      const activeAll = allGrammar.filter((i) => clampLevel(i.level) < 9);
      const dueList = activeAll.filter((i) => getReviewTimeStatus(i).isDue);
      const leechList = activeAll.filter((i) => isLeech(i));
      const masteredCount = allGrammar.length - activeAll.length;

      const pool = this.getEligiblePool();
      const plannedCount =
        this.config.limit === 'all'
          ? pool.length
          : Math.min(pool.length, parseInt(this.config.limit, 10) || pool.length);

      this.container.innerHTML = `
        <div id="view-nguphap-review" class="shell-card">
          <h2 style="margin-top: 0;">🎯 Ôn tập Ngữ pháp — Nối Tên ngữ pháp → Ý nghĩa + Cách chia</h2>
          <p style="color: var(--shell-text-muted); margin-top: 4px; line-height: 1.55;">
            Cố định 1 chiều: chọn <strong>Tên ngữ pháp ở trên</strong> rồi nối đúng <strong>Ý nghĩa</strong> và <strong>Cách chia</strong> ở 2 cột bên dưới.
            Nhầm lần 1 được <strong>bỏ qua</strong>, sai từ lần 2 hoặc bỏ qua về <strong>Lv 0 (5 phút)</strong>, và luôn hiện <strong>lý thuyết đầy đủ</strong> ngay sau khi trả lời.
          </p>

          <div class="quiz-setup-grid">
            <div class="quiz-stat-box">
              <div class="num">${activeAll.length}</div>
              <div class="lbl">📘 Mẫu sẵn sàng ôn</div>
            </div>
            <div class="quiz-stat-box">
              <div class="num" style="color: var(--timer-due-color);">${dueList.length}</div>
              <div class="lbl">🔥 Đến giờ ôn (SRS)</div>
            </div>
            <div class="quiz-stat-box">
              <div class="num" style="color: var(--shell-warn);">${leechList.length}</div>
              <div class="lbl">⚠️ Mẫu hay sai (≥ ${LEECH_THRESHOLD} lần)</div>
            </div>
            <div class="quiz-stat-box">
              <div class="num" style="color: var(--timer-mastered-color);">${masteredCount}</div>
              <div class="lbl">✨ Đã thuộc (Lv 9 ★ · ẩn)</div>
            </div>
          </div>

          <div class="match-config-section">
            <div class="match-config-row">
              <div class="match-config-label">
                <span>🧩 Số mẫu xuất hiện mỗi lượt nối</span>
                <span class="form-hint">Mẫu chưa nhập Cách chia sẽ tự chuyển sang nối 2 mặt (Tên ↔ Ý nghĩa)</span>
              </div>
              <div class="match-pill-group">
                <button type="button" class="match-pill-btn ${this.config.multiSize === 'vary' ? 'active' : ''}" data-gm-msize="vary">🎲 Biến thiên 1–5 mẫu</button>
                <button type="button" class="match-pill-btn ${this.config.multiSize === '2' ? 'active' : ''}" data-gm-msize="2">2 mẫu</button>
                <button type="button" class="match-pill-btn ${this.config.multiSize === '3' ? 'active' : ''}" data-gm-msize="3">3 mẫu</button>
                <button type="button" class="match-pill-btn ${this.config.multiSize === '4' ? 'active' : ''}" data-gm-msize="4">4 mẫu</button>
                <button type="button" class="match-pill-btn ${this.config.multiSize === '5' ? 'active' : ''}" data-gm-msize="5">5 mẫu</button>
              </div>
            </div>

            <div class="form-row-2">
              <div class="match-config-row">
                <div class="match-config-label"><span>🔀 Thứ tự mẫu ngữ pháp</span></div>
                <div class="match-pill-group">
                  <button type="button" class="match-pill-btn ${this.config.order === 'random' ? 'active' : ''}" data-gm-order="random">🔀 Random (Xáo trộn)</button>
                  <button type="button" class="match-pill-btn ${this.config.order === 'sequential' ? 'active' : ''}" data-gm-order="sequential">📋 Theo danh sách (1, 2, 3...)</button>
                </div>
              </div>

              <div class="match-config-row">
                <div class="match-config-label"><span>🔢 Giới hạn số mẫu / phiên</span></div>
                <div class="match-pill-group">
                  <button type="button" class="match-pill-btn ${this.config.limit === '1' ? 'active' : ''}" data-gm-limit="1">1 mẫu</button>
                  <button type="button" class="match-pill-btn ${this.config.limit === '3' ? 'active' : ''}" data-gm-limit="3">3 mẫu</button>
                  <button type="button" class="match-pill-btn ${this.config.limit === '5' ? 'active' : ''}" data-gm-limit="5">5 mẫu</button>
                  <button type="button" class="match-pill-btn ${this.config.limit === 'all' ? 'active' : ''}" data-gm-limit="all">Tất cả (${pool.length})</button>
                </div>
              </div>
            </div>

            <div class="match-config-row">
              <div class="match-config-label"><span>📦 Nguồn mẫu đưa vào phiên</span></div>
              <div class="match-pill-group">
                <button type="button" class="match-pill-btn ${this.config.source === 'all' ? 'active' : ''}" data-gm-src="all">📘 Tất cả chưa thuộc (${activeAll.length})</button>
                <button type="button" class="match-pill-btn ${this.config.source === 'due' ? 'active' : ''}" data-gm-src="due">🔥 Chỉ mẫu đến giờ ôn (${dueList.length})</button>
                <button type="button" class="match-pill-btn ${this.config.source === 'leech' ? 'active' : ''}" data-gm-src="leech">⚠️ Chỉ mẫu hay sai (${leechList.length})</button>
              </div>
            </div>
          </div>

          <div class="quiz-option-row" style="margin-top: 0;">
            <label class="quiz-checkbox-label">
              <input type="checkbox" id="gm-opt-srs" ${this.config.updateSRS ? 'checked' : ''}>
              <span>Cập nhật cấp độ SRS (Lv 0 = 5 phút, tối đa 15 ngày) &amp; đếm Mẫu hay sai</span>
            </label>
          </div>

          <div style="display: flex; flex-wrap: wrap; gap: 10px;">
            <button type="button" class="shell-action-btn" id="btn-start-gm-match" ${plannedCount === 0 ? 'disabled' : ''}>
              🚀 Bắt đầu ôn Ngữ pháp (${plannedCount} mẫu)
            </button>
            <button type="button" class="shell-secondary-btn" id="goto-np-list">📋 Về Danh sách Ngữ pháp</button>
          </div>
        </div>
      `;

      this.container.querySelectorAll('[data-gm-msize]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.multiSize = btn.dataset.gmMsize;
          this.saveConfig();
          this.render();
        });
      });
      this.container.querySelectorAll('[data-gm-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.order = btn.dataset.gmOrder;
          this.saveConfig();
          this.render();
        });
      });
      this.container.querySelectorAll('[data-gm-limit]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.limit = btn.dataset.gmLimit;
          this.saveConfig();
          this.render();
        });
      });
      this.container.querySelectorAll('[data-gm-src]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.config.source = btn.dataset.gmSrc;
          this.saveConfig();
          this.render();
        });
      });

      this.container
        .querySelector('#gm-opt-srs')
        .addEventListener('change', (e) => {
          this.config.updateSRS = e.target.checked;
          this.saveConfig();
        });
      this.container
        .querySelector('#btn-start-gm-match')
        .addEventListener('click', () => this.startSession());
      this.container
        .querySelector('#goto-np-list')
        .addEventListener('click', () => this.navigateTo('nguphap-list'));
      return;
    }

    const s = this.session;

    /* --------------------------------------------------
       2. MÀN HÌNH TỔNG KẾT PHIÊN ÔN NGỮ PHÁP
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
            <h2 style="margin-top: 0; text-align: center;">🎉 Hoàn thành phiên ôn Ngữ pháp!</h2>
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
                        <strong>${escapeHTML(r.item.pattern)}</strong>
                        ${r.item.group ? `<span class="grammar-group-badge" style="margin-left: 6px;">${escapeHTML(r.item.group)}</span>` : ''}
                        <div style="font-size: 0.82rem; color: var(--shell-text-muted); margin-top: 3px;">${renderGrammarMarkdown(r.item.meaning)}</div>
                        ${r.item.formation ? `<div style="font-size: 0.8rem; color: var(--shell-accent-strong); font-weight: 600; margin-top: 2px;">${renderGrammarMarkdown(r.item.formation)}</div>` : ''}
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
                <button type="button" class="shell-action-btn" id="btn-gm-retry-wrong">
                  🔁 Ôn lại ${wrongItems.length} mẫu sai
                </button>
              `
                  : ''
              }
              <button type="button" class="shell-action-btn" id="btn-gm-play-again">
                🎲 Chơi ván mới
              </button>
              <button type="button" class="shell-secondary-btn" id="btn-gm-back-setup">
                ↩️ Đổi cấu hình
              </button>
              <button type="button" class="shell-secondary-btn" id="btn-gm-home">
                🏠 Về Trang chủ
              </button>
            </div>
          </div>
        </div>
      `;

      const retryBtn = this.container.querySelector('#btn-gm-retry-wrong');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          this.startSession(wrongItems, 'Ôn lại các mẫu ngữ pháp sai', {
            updateSRS: false
          });
        });
      }
      this.container
        .querySelector('#btn-gm-play-again')
        .addEventListener('click', () => this.startSession());
      this.container
        .querySelector('#btn-gm-back-setup')
        .addEventListener('click', () => {
          this.session = null;
          this.render();
        });
      this.container
        .querySelector('#btn-gm-home')
        .addEventListener('click', () => {
          this.session = null;
          this.navigateTo('home');
        });
      return;
    }

    /* --------------------------------------------------
       3. MÀN HÌNH CHƠI: TÊN NGỮ PHÁP Ở TRÊN -> 2 CỘT ĐÁP ÁN Ở DƯỚI
       -------------------------------------------------- */
    const round = s.rounds[s.roundIndex];
    const isSingle = round.items.length === 1;
    const roundDone = round.matchedOrder.length >= round.items.length;
    const completedItems = s.results.length;
    const progressPct = Math.round(
      (completedItems / Math.max(1, s.totalItems)) * 100
    );

    const renderCornerBadge = (itemId, zone) => {
      const matchedIdx = round.matchedOrder.indexOf(itemId);
      if (matchedIdx !== -1) {
        return `<span class="match-tile-corner ok">✓ #${matchedIdx + 1}</span>`;
      }
      if (zone === 'prompt') {
        const mistakes = round.mistakesById[itemId] || 0;
        if (mistakes === 1) {
          return `<span class="match-tile-corner warn1" title="Nhầm lần 1 chưa bị trừ điểm">⚠️ 1/2</span>`;
        }
        if (mistakes >= 2) {
          return `<span class="match-tile-corner fail2" title="Đã tính sai">✕ Sai</span>`;
        }
      }
      return '';
    };

    this.container.innerHTML = `
      <div class="match-stage-container">
        <div class="shell-card">
          <div class="quiz-header-bar">
            <span>${escapeHTML(s.modeLabel)} • Lượt ${s.roundIndex + 1} / ${s.rounds.length}</span>
            <span>✓ ${s.correctCount} &nbsp;|&nbsp; ✕ ${s.wrongCount} &nbsp;(${completedItems}/${s.totalItems} mẫu)</span>
            <button type="button" class="shell-secondary-btn" id="btn-quit-gm-match" style="padding: 5px 10px; font-size: 0.8rem;">Thoát</button>
          </div>

          <div class="quiz-progress-track">
            <div class="quiz-progress-fill" style="width: ${progressPct}%"></div>
          </div>

          <div class="match-meta-bar">
            <span>
              🎯 Lượt này: <strong>${round.items.length} mẫu ngữ pháp</strong>
            </span>
            <span style="color: var(--shell-text-muted); font-size: 0.8rem;">
              ${
                isSingle
                  ? `Chọn đúng ${round.hasFormationCol ? 'Ý nghĩa (trái) và Cách chia (phải)' : 'Ý nghĩa'} ở bên dưới`
                  : `Chọn 1 Tên ngữ pháp ở trên → ghép đúng ${round.hasFormationCol ? 'Ý nghĩa & Cách chia' : 'Ý nghĩa'} ở dưới`
              }
            </span>
          </div>

          <!-- VÙNG TRÊN: TÊN NGỮ PHÁP (ĐỀ) -->
          <div class="gm-prompt-section">
            <div class="match-col-head col-prompt">
              <span>🎯 Đề: Tên ngữ pháp (${round.items.length})</span>
              <span>📘</span>
            </div>
            <div class="gm-prompt-grid">
              ${round.promptCards
                .map((cardItem) => {
                  const matchedIdx = round.matchedOrder.indexOf(cardItem.id);
                  const isMatched = matchedIdx !== -1;
                  const isSelected = round.selectedPromptId === cardItem.id;
                  const isShaking = round.shakeKeys.includes(`prompt:${cardItem.id}`);
                  const lockedPrompt = isSingle;
                  const corner = renderCornerBadge(cardItem.id, 'prompt');

                  return `
                    <button
                      type="button"
                      class="match-tile gm-prompt-tile ${corner ? 'has-corner' : ''} ${isSelected && !isMatched ? 'is-selected' : ''} ${lockedPrompt ? 'is-locked-prompt' : ''} ${isMatched ? `is-matched pair-${matchedIdx % 5}` : ''} ${isShaking ? 'is-wrong-shake' : ''}"
                      data-gm-zone="prompt"
                      data-gm-id="${cardItem.id}"
                      title="${isMatched ? 'Bấm để xem lại lý thuyết mẫu này' : 'Chọn mẫu ngữ pháp này'}"
                    >
                      ${corner}
                      <span class="match-tile-kanji">${escapeHTML(cardItem.pattern)}</span>
                      ${cardItem.group ? `<span class="match-tile-subtag">${escapeHTML(cardItem.group)}</span>` : ''}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>

          <!-- VÙNG DƯỚI: 2 CỘT ĐÁP ÁN (Ý NGHĨA | CÁCH CHIA) -->
          <div class="gm-answers-grid ${round.hasFormationCol ? '' : 'cols-1'}">
            <!-- Cột 1: Ý nghĩa -->
            <div class="match-col">
              <div class="match-col-head col-mid">
                <span>1️⃣ Ý nghĩa</span>
                <span>🇻🇳</span>
              </div>
              ${round.meaningCards
                .map((cardItem) => {
                  const matchedIdx = round.matchedOrder.indexOf(cardItem.id);
                  const isMatched = matchedIdx !== -1;
                  const isSelected = round.selectedMeaningId === cardItem.id;
                  const isShaking = round.shakeKeys.includes(`meaning:${cardItem.id}`);
                  const corner = renderCornerBadge(cardItem.id, 'meaning');

                  return `
                    <button
                      type="button"
                      class="match-tile is-grammar-answer ${corner ? 'has-corner' : ''} ${isSelected && !isMatched ? 'is-selected' : ''} ${isMatched ? `is-matched pair-${matchedIdx % 5}` : ''} ${isShaking ? 'is-wrong-shake' : ''}"
                      data-gm-zone="meaning"
                      data-gm-id="${cardItem.id}"
                      ${isMatched ? 'disabled' : ''}
                    >
                      ${corner}
                      <div class="gm-answer-text">${renderGrammarMarkdown(cardItem.meaning)}</div>
                    </button>
                  `;
                })
                .join('')}
            </div>

            <!-- Cột 2: Cách chia (tự ẩn nếu lượt này toàn mẫu chưa nhập Cách chia) -->
            ${
              round.hasFormationCol
                ? `
              <div class="match-col">
                <div class="match-col-head col-end">
                  <span>2️⃣ Cách chia / Cấu trúc</span>
                  <span>🧩</span>
                </div>
                ${round.formationCards
                  .map((cardItem) => {
                    const matchedIdx = round.matchedOrder.indexOf(cardItem.id);
                    const isMatched = matchedIdx !== -1;
                    const isSelected = round.selectedFormationId === cardItem.id;
                    const isShaking = round.shakeKeys.includes(
                      `formation:${cardItem.id}`
                    );
                    const corner = renderCornerBadge(cardItem.id, 'formation');
                    const formationText = (cardItem.formation || '').trim();

                    return `
                      <button
                        type="button"
                        class="match-tile is-grammar-answer ${corner ? 'has-corner' : ''} ${isSelected && !isMatched ? 'is-selected' : ''} ${isMatched ? `is-matched pair-${matchedIdx % 5}` : ''} ${isShaking ? 'is-wrong-shake' : ''}"
                        data-gm-zone="formation"
                        data-gm-id="${cardItem.id}"
                        ${isMatched ? 'disabled' : ''}
                      >
                        ${corner}
                        <div class="gm-answer-text is-formation">${formationText ? renderGrammarMarkdown(formationText) : '(Chưa nhập cách chia)'}</div>
                      </button>
                    `;
                  })
                  .join('')}
              </div>
            `
                : ''
            }
          </div>

          <!-- THANH PHẢN HỒI + BẢNG LÝ THUYẾT ĐẦY ĐỦ (HIỆN CẢ ĐÚNG & SAI) -->
          ${
            round.feedback
              ? `
            <div class="match-feedback-bar ${round.feedback.type}">
              <div style="font-weight: 800; font-size: 0.96rem; margin-bottom: 3px;">
                ${escapeHTML(round.feedback.title)}
              </div>
              <div class="multiline-text" style="font-size: 0.85rem; color: var(--shell-text-muted); line-height: 1.48;">
                ${escapeHTML(round.feedback.detail)}
              </div>
              ${
                round.feedback.triggeredLeech
                  ? `
                <div class="leech-alert-box">
                  <strong>⚠️ Mẫu ngữ pháp này đã rơi vào nhóm Hay sai (≥ ${LEECH_THRESHOLD} lần)!</strong>
                  Hãy đọc kỹ phần <em>Chú thích, Lưu ý tránh sai &amp; Phân biệt</em> ngay bên dưới để củng cố lại nhé.
                </div>
              `
                  : ''
              }
              ${this.renderTheoryPanel(round)}
            </div>
          `
              : ''
          }

          <div class="match-footer-actions">
            ${
              !roundDone
                ? `
              <button type="button" class="shell-secondary-btn" id="btn-gm-hint">
                💡 ${isSingle ? 'Xem đáp án & Lý thuyết (tính sai)' : 'Gợi ý 1 mẫu (tính sai)'}
              </button>
              <span style="font-size: 0.8rem; color: var(--shell-text-muted);">
                Đã nối: <strong>${round.matchedOrder.length} / ${round.items.length}</strong> mẫu trong lượt này
              </span>
            `
                : `
              <span style="font-size: 0.86rem; font-weight: 700; color: var(--shell-success);">
                ✨ Đã hoàn thành lượt ${s.roundIndex + 1}! (Nhấn Enter để đi tiếp)
              </span>
              <button type="button" class="shell-action-btn" id="btn-gm-next">
                ${s.roundIndex + 1 >= s.rounds.length ? 'Xem tổng kết →' : 'Lượt tiếp theo ↵'}
              </button>
            `
            }
          </div>
        </div>
      </div>
    `;

    this.container
      .querySelector('#btn-quit-gm-match')
      .addEventListener('click', () => {
        this.session = null;
        this.render();
      });

    this.container.querySelectorAll('[data-gm-zone]').forEach((tile) => {
      tile.addEventListener('click', () => {
        this.handleTileClick(tile.dataset.gmZone, tile.dataset.gmId);
      });
    });

    this.container.querySelectorAll('[data-theory-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        round.activeTheoryId = btn.dataset.theoryId;
        this.render();
      });
    });

    const hintBtn = this.container.querySelector('#btn-gm-hint');
    if (hintBtn) {
      hintBtn.addEventListener('click', () => this.revealHintOneItem());
    }

    const nextBtn = this.container.querySelector('#btn-gm-next');
    if (nextBtn) {
      nextBtn.focus();
      nextBtn.addEventListener('click', () => this.goNextRound());
    }
  }
};