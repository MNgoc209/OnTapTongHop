import {
  LEECH_THRESHOLD,
  LEVEL_CONFIG,
  clampLevel,
  isLeech,
  renderLevelBadge,
  getReviewTimeStatus,
  escapeHTML
} from '../../js/srs.js';
import { getVocabList, getKanjiPracticeEligible } from '../tuvung/tuvung-data.js';
import { TuVungListModule } from '../tuvung/tuvung-list.js';
import { TuVungReadingModule } from '../tuvung/tuvung-reading.js';
import { TuVungReviewModule } from '../tuvung/tuvung-review.js';
import { getGrammarList } from '../nguphap/nguphap-data.js';
import { NguPhapListModule } from '../nguphap/nguphap-list.js';
import { NguPhapReviewModule } from '../nguphap/nguphap-review.js';

export const HomeModule = {
  title: 'Trang chủ - Thống kê học tập',
  distTab: 'vocab',  // 'vocab' | 'grammar'
  leechTab: 'all',   // 'all' | 'vocab' | 'grammar'

  mount(container, navigateTo) {
    this.container = container;
    this.navigateTo = navigateTo;
    this.render();
  },

  render() {
    if (!this.container) return;

    const vocabList = getVocabList();
    const grammarList = getGrammarList();
    const isRainbow =
      document.documentElement.getAttribute('data-palette') === 'rainbow';

    const dueVocab = getKanjiPracticeEligible(vocabList).filter(
      (i) => getReviewTimeStatus(i).isDue
    );
    const dueGrammar = grammarList.filter((i) => getReviewTimeStatus(i).isDue);

    const masteredVocab = vocabList.filter((i) => clampLevel(i.level) === 9);
    const masteredGrammar = grammarList.filter((i) => clampLevel(i.level) === 9);

    const leechVocab = vocabList
      .filter((i) => isLeech(i))
      .sort((a, b) => (b.wrongCount || 0) - (a.wrongCount || 0));
    const leechGrammar = grammarList
      .filter((i) => isLeech(i))
      .sort((a, b) => (b.wrongCount || 0) - (a.wrongCount || 0));
    const leechKanji = leechVocab.filter(
      (i) => (i.kanji || '').trim() && (i.reading || '').trim()
    );

    const totalLeechCount = leechVocab.length + leechGrammar.length;

    const vocabCorrect = vocabList.reduce((acc, i) => acc + (i.correctCount || 0), 0);
    const vocabWrong = vocabList.reduce((acc, i) => acc + (i.wrongCount || 0), 0);
    const grammarCorrect = grammarList.reduce((acc, i) => acc + (i.correctCount || 0), 0);
    const grammarWrong = grammarList.reduce((acc, i) => acc + (i.wrongCount || 0), 0);

    const totalCorrect = vocabCorrect + grammarCorrect;
    const totalWrong = vocabWrong + grammarWrong;
    const totalAttempts = totalCorrect + totalWrong;
    const accuracyRate =
      totalAttempts > 0
        ? Math.round((totalCorrect / totalAttempts) * 100)
        : 100;

    // Dữ liệu biểu đồ phân bố cấp độ theo tab đang chọn (Từ vựng / Ngữ pháp)
    const distSource = this.distTab === 'grammar' ? grammarList : vocabList;
    const levelCounts = LEVEL_CONFIG.map((cfg) => ({
      ...cfg,
      count: distSource.filter((i) => clampLevel(i.level) === cfg.lv).length
    }));
    const maxInLevel = Math.max(1, ...levelCounts.map((x) => x.count));

    const tabCorrect = this.distTab === 'grammar' ? grammarCorrect : vocabCorrect;
    const tabWrong = this.distTab === 'grammar' ? grammarWrong : vocabWrong;
    const tabAttempts = tabCorrect + tabWrong;
    const tabAccuracy =
      tabAttempts > 0 ? Math.round((tabCorrect / tabAttempts) * 100) : 100;

    // Danh sách mục hay sai theo tab đang chọn (Tất cả / Từ vựng / Ngữ pháp)
    const combinedLeech = [
      ...leechVocab.map((item) => ({ kind: 'vocab', item })),
      ...leechGrammar.map((item) => ({ kind: 'grammar', item }))
    ].sort((a, b) => (b.item.wrongCount || 0) - (a.item.wrongCount || 0));

    const visibleLeech =
      this.leechTab === 'vocab'
        ? combinedLeech.filter((x) => x.kind === 'vocab')
        : this.leechTab === 'grammar'
          ? combinedLeech.filter((x) => x.kind === 'grammar')
          : combinedLeech;

    this.container.innerHTML = `
      <div id="view-home">
        <div class="shell-card-soft">
          <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;">
            <div>
              <h2 style="margin: 0 0 6px;">Chào mừng trở lại! ${isRainbow ? '🌈☁️' : '🌸'}</h2>
              <p style="color: var(--shell-text-muted); margin: 0; font-size: 0.92rem;">
                SRS tối đa <strong>15 ngày</strong> · Mục sai từ <strong>${LEECH_THRESHOLD} lần</strong> sẽ tự đưa vào nhóm <strong>⚠️ Hay sai</strong> để củng cố.
              </p>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button class="shell-action-btn" id="home-quick-reading">⌨️ Luyện đọc</button>
              <button class="shell-secondary-btn" id="home-quick-review">🎯 Match Từ vựng</button>
              <button class="shell-secondary-btn" id="home-quick-gm-review">📘 Match Ngữ pháp</button>
              <button class="shell-secondary-btn" id="home-quick-list">📋 Kho từ vựng</button>
            </div>
          </div>
        </div>

        <!-- 4 THẺ CHỈ SỐ THỐNG KÊ TỔNG HỢP -->
        <div class="home-kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">📚 Tổng kho kiến thức</div>
            <div class="kpi-value">${vocabList.length + grammarList.length}</div>
            <div class="kpi-sub">${vocabList.length} từ vựng · ${grammarList.length} ngữ pháp</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">🔥 Đến giờ ôn ngay</div>
            <div class="kpi-value" style="color: var(--timer-due-color);">${dueVocab.length + dueGrammar.length}</div>
            <div class="kpi-sub">${dueVocab.length} từ Kanji · ${dueGrammar.length} ngữ pháp</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">⚠️ Hay sai (≥ ${LEECH_THRESHOLD} lần)</div>
            <div class="kpi-value" style="color: var(--shell-warn);">${totalLeechCount}</div>
            <div class="kpi-sub">${leechVocab.length} từ vựng · ${leechGrammar.length} ngữ pháp (${totalWrong} lượt sai)</div>
          </div>

          <div class="kpi-card">
            <div class="kpi-label">✨ Đã thuộc (Lv 9 ★)</div>
            <div class="kpi-value" style="color: var(--timer-mastered-color);">${masteredVocab.length + masteredGrammar.length}</div>
            <div class="kpi-sub">${masteredVocab.length} từ · ${masteredGrammar.length} ngữ pháp · Chính xác <strong>${accuracyRate}%</strong></div>
          </div>
        </div>

        <!-- 2 KHỐI CHI TIẾT: PHÂN BỐ LV & TOP HAY SAI -->
        <div class="home-dashboard-grid">
          <div class="shell-card">
            <div class="section-head" style="flex-wrap: wrap;">
              <h3 class="section-title">📊 Phân bố cấp độ (Lv 0 – Lv 9 ★)</h3>
              <div style="display: flex; gap: 6px;">
                <button
                  type="button"
                  class="level-filter-chip ${this.distTab === 'vocab' ? 'active' : ''}"
                  data-dist-tab="vocab"
                >📝 Từ vựng (${vocabList.length})</button>
                <button
                  type="button"
                  class="level-filter-chip ${this.distTab === 'grammar' ? 'active' : ''}"
                  data-dist-tab="grammar"
                >📘 Ngữ pháp (${grammarList.length})</button>
              </div>
            </div>

            <div class="dist-list">
              ${levelCounts
                .map((c) => {
                  const pct =
                    c.count > 0
                      ? Math.max(8, Math.round((c.count / maxInLevel) * 100))
                      : 0;
                  const fillStyle =
                    c.lv === 9
                      ? 'background: var(--lv9-bg);'
                      : `background: var(${c.barVar});`;
                  return `
                    <div class="dist-row" data-jump-lv="${c.lv}" title="${c.label} — Bấm để lọc danh sách">
                      <div>${renderLevelBadge(c.lv)}</div>
                      <div class="dist-track">
                        <div class="dist-fill" style="width: ${pct}%; ${fillStyle}"></div>
                      </div>
                      <div class="dist-count">${c.count}</div>
                    </div>
                  `;
                })
                .join('')}
            </div>

            <div class="accuracy-bar-wrap">
              <div style="display: flex; justify-content: space-between; font-size: 0.82rem; font-weight: 700;">
                <span>🎯 Chính xác ${this.distTab === 'grammar' ? 'Ngữ pháp' : 'Từ vựng'} (${tabCorrect}/${tabAttempts} lượt)</span>
                <span style="color: var(--timer-long-color);">${tabAccuracy}%</span>
              </div>
              <div class="accuracy-track">
                <div class="accuracy-fill" style="width: ${tabAccuracy}%"></div>
              </div>
            </div>
          </div>

          <div class="shell-card" style="display: flex; flex-direction: column;">
            <div class="section-head" style="flex-wrap: wrap;">
              <h3 class="section-title">⚠️ Hay sai cần chú ý</h3>
              ${
                totalLeechCount > 0
                  ? `
                <button type="button" class="shell-secondary-btn" id="home-filter-leech" style="padding: 5px 10px; font-size: 0.78rem;">
                  Xem danh sách →
                </button>
              `
                  : ''
              }
            </div>

            <div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px;">
              <button type="button" class="level-filter-chip ${this.leechTab === 'all' ? 'active' : ''}" data-leech-tab="all">
                Tất cả (${totalLeechCount})
              </button>
              <button type="button" class="level-filter-chip ${this.leechTab === 'vocab' ? 'active' : ''}" data-leech-tab="vocab">
                📝 Từ vựng (${leechVocab.length})
              </button>
              <button type="button" class="level-filter-chip ${this.leechTab === 'grammar' ? 'active' : ''}" data-leech-tab="grammar">
                📘 Ngữ pháp (${leechGrammar.length})
              </button>
            </div>

            ${
              visibleLeech.length === 0
                ? `
              <div class="empty-state" style="padding: 28px 10px; flex: 1;">
                🎉 Tuyệt vời! Không có mục nào trong nhóm này bị sai từ ${LEECH_THRESHOLD} lần trở lên.
              </div>
            `
                : `
              <div class="leech-list" style="flex: 1;">
                ${visibleLeech
                  .slice(0, 5)
                  .map(({ kind, item }) => {
                    if (kind === 'grammar') {
                      return `
                        <div class="leech-item">
                          <div style="min-width: 0;">
                            <div>
                              <span class="leech-type-tag">Ngữ pháp</span>
                              <span class="leech-word">${escapeHTML(item.pattern)}</span>
                            </div>
                            <div class="leech-meaning">${escapeHTML(item.meaning)}</div>
                          </div>
                          <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0;">
                            <span class="wrong-pill is-leech">Sai ${item.wrongCount} lần</span>
                            ${renderLevelBadge(item.level)}
                          </div>
                        </div>
                      `;
                    }
                    return `
                      <div class="leech-item">
                        <div style="min-width: 0;">
                          <div>
                            <span class="leech-type-tag">Từ vựng</span>
                            <span class="leech-word">${escapeHTML(item.kanji || item.reading)}</span>
                            ${item.kanji && item.reading ? `<span class="leech-reading">${escapeHTML(item.reading)}</span>` : ''}
                          </div>
                          <div class="leech-meaning">${escapeHTML(item.meaning)}</div>
                        </div>
                        <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0;">
                          <span class="wrong-pill is-leech">Sai ${item.wrongCount} lần</span>
                          ${renderLevelBadge(item.level)}
                        </div>
                      </div>
                    `;
                  })
                  .join('')}
              </div>

              <div style="margin-top: 14px; display: flex; flex-wrap: wrap; gap: 8px;">
                ${
                  leechKanji.length > 0
                    ? `
                  <button type="button" class="shell-action-btn" id="home-practice-leech" style="flex: 1;">
                    ⌨️ Đọc Kanji (${leechKanji.length})
                  </button>
                `
                    : ''
                }
                ${
                  leechVocab.length > 0
                    ? `
                  <button type="button" class="shell-secondary-btn" id="home-match-leech" style="flex: 1;">
                    🎯 Match Từ (${leechVocab.length})
                  </button>
                `
                    : ''
                }
                ${
                  leechGrammar.length > 0
                    ? `
                  <button type="button" class="shell-secondary-btn" id="home-match-gm-leech" style="flex: 1;">
                    📘 Match NP (${leechGrammar.length})
                  </button>
                `
                    : ''
                }
              </div>
            `
            }
          </div>
        </div>
      </div>
    `;

    // --- Sự kiện điều hướng nhanh ---
    this.container
      .querySelector('#home-quick-reading')
      .addEventListener('click', () => this.navigateTo('tuvung-reading'));

    this.container
      .querySelector('#home-quick-review')
      .addEventListener('click', () => this.navigateTo('tuvung-review'));

    this.container
      .querySelector('#home-quick-gm-review')
      .addEventListener('click', () => this.navigateTo('nguphap-review'));

    this.container.querySelector('#home-quick-list').addEventListener('click', () => {
      TuVungListModule.levelFilter = 'all';
      this.navigateTo('tuvung-list');
    });

    // --- Chuyển tab Phân bố cấp độ & bấm dòng để lọc danh sách tương ứng ---
    this.container.querySelectorAll('[data-dist-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.distTab = btn.dataset.distTab;
        this.render();
      });
    });

    this.container.querySelectorAll('[data-jump-lv]').forEach((row) => {
      row.addEventListener('click', () => {
        const lv = row.dataset.jumpLv;
        if (this.distTab === 'grammar') {
          NguPhapListModule.levelFilter = lv;
          this.navigateTo('nguphap-list');
        } else {
          TuVungListModule.levelFilter = lv;
          this.navigateTo('tuvung-list');
        }
      });
    });

    // --- Chuyển tab bảng Hay sai ---
    this.container.querySelectorAll('[data-leech-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.leechTab = btn.dataset.leechTab;
        this.render();
      });
    });

    const filterLeechBtn = this.container.querySelector('#home-filter-leech');
    if (filterLeechBtn) {
      filterLeechBtn.addEventListener('click', () => {
        if (this.leechTab === 'grammar' || (this.leechTab === 'all' && leechVocab.length === 0 && leechGrammar.length > 0)) {
          NguPhapListModule.levelFilter = 'leech';
          this.navigateTo('nguphap-list');
        } else {
          TuVungListModule.levelFilter = 'leech';
          this.navigateTo('tuvung-list');
        }
      });
    }

    const practiceLeechBtn = this.container.querySelector('#home-practice-leech');
    if (practiceLeechBtn && leechKanji.length > 0) {
      practiceLeechBtn.addEventListener('click', () => {
        TuVungReadingModule.startSession(leechKanji, {
          updateSRS: true,
          modeLabel: 'Củng cố từ hay sai'
        });
        this.navigateTo('tuvung-reading');
      });
    }

    const matchLeechBtn = this.container.querySelector('#home-match-leech');
    if (matchLeechBtn && leechVocab.length > 0) {
      matchLeechBtn.addEventListener('click', () => {
        TuVungReviewModule.startSession(
          leechVocab,
          'Match củng cố từ hay sai',
          { updateSRS: true }
        );
        this.navigateTo('tuvung-review');
      });
    }

    const matchGmLeechBtn = this.container.querySelector('#home-match-gm-leech');
    if (matchGmLeechBtn && leechGrammar.length > 0) {
      matchGmLeechBtn.addEventListener('click', () => {
        NguPhapReviewModule.startSession(
          leechGrammar,
          'Match củng cố ngữ pháp hay sai',
          { updateSRS: true }
        );
        this.navigateTo('nguphap-review');
      });
    }
  }
};
