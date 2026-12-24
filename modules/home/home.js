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

/**
 * Tạo SVG cây thông Noel màu hồng pastel hiển thị trong thẻ Chào mừng
 * (Tự đổi sắc độ giữa Tuyết hồng / Noel kẹo và Sáng / Tối qua biến CSS)
 */
function renderPinkChristmasTreeSVG(palette) {
  const isBerry = palette === 'xmas-berry';

  return `
    <div class="home-xmas-tree-wrap" aria-hidden="true">
      <svg viewBox="0 0 120 146" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Bóng tuyết dưới gốc -->
        <ellipse cx="60" cy="136" rx="38" ry="7.5" fill="var(--xmas-tree-snow)" opacity="0.92" />
        <!-- Thân cây -->
        <rect x="52" y="114" width="16" height="20" rx="5" fill="var(--xmas-tree-trunk)" />

        <!-- Tầng tán dưới cùng -->
        <path
          d="M60 66 C46 84 26 101 16 116 C25 122 35 122 42 117 C49 123 55 123 60 118 C65 123 71 123 78 117 C85 122 95 122 104 116 C94 101 74 84 60 66 Z"
          fill="var(--xmas-tree-tier-3)"
        />
        <path
          d="M20 113 C28 119 35 118 42 114 C49 120 55 119 60 115 C65 119 71 120 78 114 C85 118 92 119 100 113"
          stroke="var(--xmas-tree-snow)"
          stroke-width="3.6"
          stroke-linecap="round"
        />

        <!-- Tầng tán giữa -->
        <path
          d="M60 42 C48 58 33 74 24 89 C32 95 40 94 46 89 C52 95 57 95 60 90 C63 95 68 95 74 89 C80 94 88 95 96 89 C87 74 72 58 60 42 Z"
          fill="var(--xmas-tree-tier-2)"
        />
        <path
          d="M27 86 C34 91 40 91 46 87 C52 92 57 92 60 88 C63 92 68 92 74 87 C80 91 86 91 93 86"
          stroke="var(--xmas-tree-snow)"
          stroke-width="3.2"
          stroke-linecap="round"
        />

        <!-- Tầng tán đỉnh -->
        <path
          d="M60 20 C51 35 40 50 33 63 C40 68 47 67 52 63 C56 67 64 67 68 63 C73 67 80 68 87 63 C80 50 69 35 60 20 Z"
          fill="var(--xmas-tree-tier-1)"
        />
        <path
          d="M36 60 C42 64 48 64 52 61 C57 65 63 65 68 61 C72 64 78 64 84 60"
          stroke="var(--xmas-tree-snow)"
          stroke-width="2.8"
          stroke-linecap="round"
        />

        <!-- Ngôi sao đỉnh cây -->
        <path
          d="M60 5 L63.5 13 L72 13.8 L65.5 19.4 L67.4 27.6 L60 23.2 L52.6 27.6 L54.5 19.4 L48 13.8 L56.5 13 Z"
          fill="var(--xmas-tree-star)"
        />

        <!-- Dây kim tuyến chấm bi mềm mại -->
        <path
          d="M42 54 Q60 62 78 54 M34 80 Q60 91 86 80 M28 106 Q60 117 92 106"
          stroke="var(--xmas-tree-snow)"
          stroke-width="2"
          stroke-dasharray="2 5.5"
          stroke-linecap="round"
        />

        <!-- Nơ xinh giữa cây -->
        <g transform="translate(60 70)">
          <ellipse cx="-6.5" cy="0" rx="6.5" ry="4" transform="rotate(-18 -6.5 0)" fill="var(--xmas-tree-ribbon)" />
          <ellipse cx="6.5" cy="0" rx="6.5" ry="4" transform="rotate(18 6.5 0)" fill="var(--xmas-tree-ribbon)" />
          <circle cx="0" cy="0" r="2.8" fill="var(--xmas-tree-snow)" />
        </g>

        <!-- Quả châu trang trí -->
        <circle cx="49" cy="49" r="3.6" fill="var(--xmas-tree-orn-1)" />
        <circle cx="71" cy="51" r="3.2" fill="var(--xmas-tree-orn-2)" />
        <circle cx="42" cy="79" r="4" fill="var(--xmas-tree-orn-2)" />
        <circle cx="77" cy="78" r="4.2" fill="var(--xmas-tree-orn-1)" />
        <circle cx="38" cy="105" r="4.4" fill="var(--xmas-tree-orn-1)" />
        <circle cx="61" cy="102" r="4" fill="var(--xmas-tree-star)" />
        <circle cx="83" cy="106" r="4.4" fill="var(--xmas-tree-orn-2)" />

        ${
          isBerry
            ? `
          <!-- Chi tiết kẹo gậy & nơ mint nhỏ cho theme Noel kẹo -->
          <path
            d="M92 92 C92 85 101 85 101 91 L101 108"
            stroke="#ff6c9e"
            stroke-width="4.2"
            stroke-linecap="round"
          />
          <path
            d="M92 92 C92 85 101 85 101 91 L101 108"
            stroke="#ffffff"
            stroke-width="4.2"
            stroke-dasharray="3 4"
            stroke-linecap="round"
          />
        `
            : `
          <!-- Điểm sao tuyết lấp lánh cho theme Tuyết hồng -->
          <circle cx="24" cy="44" r="2.2" fill="var(--xmas-tree-snow)" opacity="0.9" />
          <circle cx="96" cy="48" r="2.6" fill="var(--xmas-tree-orn-2)" opacity="0.85" />
          <circle cx="98" cy="76" r="2" fill="var(--xmas-tree-snow)" opacity="0.85" />
        `
        }
      </svg>
    </div>
  `;
}

/**
 * Tạo SVG bó hoa xanh trắng mini thắt nơ lụa xanh cho theme 💐 Hoa Xanh
 * (Tự thích ứng chế độ Sáng / Tối qua biến CSS --bf-*)
 */
function renderBlueFloralBouquetSVG() {
  return `
    <div class="home-bouquet-wrap" aria-hidden="true">
      <svg viewBox="0 0 150 160" fill="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Lớp giấy gói trong -->
        <path
          d="M26 70 C24 52 38 42 58 44 L100 48 C118 52 126 66 122 82 L88 138 C80 146 66 146 58 136 Z"
          fill="var(--bf-paper-inner)"
          stroke="var(--bf-paper-stroke)"
          stroke-width="2.2"
        />

        <!-- Lá xanh dịu phía sau -->
        <g fill="var(--bf-leaf)" stroke="var(--bf-leaf-dark)" stroke-width="1.8">
          <ellipse cx="42" cy="64" rx="13" ry="6" transform="rotate(-45 42 64)" />
          <ellipse cx="64" cy="48" rx="14" ry="6" transform="rotate(-18 64 48)" />
          <ellipse cx="94" cy="48" rx="14" ry="6" transform="rotate(24 94 48)" />
          <ellipse cx="112" cy="66" rx="12" ry="5.5" transform="rotate(48 112 66)" />
        </g>

        <!-- Hoa 5 cánh xanh pastel bên trái -->
        <g transform="translate(52 62) scale(0.76)">
          <circle cx="0" cy="-11" r="9" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="10.5" cy="-3.2" r="9" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="6.5" cy="9" r="9" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="-6.5" cy="9" r="9" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="-10.5" cy="-3.2" r="9" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="0" cy="0" r="5" fill="var(--bf-flower-white)" />
        </g>

        <!-- Hoa trắng nhụy vàng ở giữa -->
        <g transform="translate(78 55) scale(0.84)">
          <circle cx="0" cy="-11" r="9" fill="var(--bf-flower-white)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="10.5" cy="-3.2" r="9" fill="var(--bf-flower-white)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="6.5" cy="9" r="9" fill="var(--bf-flower-white)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="-6.5" cy="9" r="9" fill="var(--bf-flower-white)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="-10.5" cy="-3.2" r="9" fill="var(--bf-flower-white)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="0" cy="0" r="5" fill="var(--bf-flower-center)" />
        </g>

        <!-- Hoa xanh đậm hơn bên phải -->
        <g transform="translate(99 68) scale(0.72)">
          <circle cx="0" cy="-11" r="9" fill="var(--bf-flower-blue-deep)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="10.5" cy="-3.2" r="9" fill="var(--bf-flower-blue-deep)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="6.5" cy="9" r="9" fill="var(--bf-flower-blue-deep)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="-6.5" cy="9" r="9" fill="var(--bf-flower-blue-deep)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="-10.5" cy="-3.2" r="9" fill="var(--bf-flower-blue-deep)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="0" cy="0" r="5" fill="var(--bf-flower-white)" />
        </g>

        <!-- Hoa xanh phía trước -->
        <g transform="translate(68 78) scale(0.75)">
          <circle cx="0" cy="-10.5" r="8.8" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="10" cy="-3" r="8.8" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="6" cy="8.5" r="8.8" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="-6" cy="8.5" r="8.8" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="-10" cy="-3" r="8.8" fill="var(--bf-flower-blue)" stroke="var(--bf-flower-stroke)" stroke-width="2.2" />
          <circle cx="0" cy="0" r="4.8" fill="var(--bf-flower-center)" />
        </g>

        <!-- Nếp gấp giấy gói trắng -->
        <path
          d="M28 84 C50 88 68 96 80 108 L68 140 C58 136 38 112 28 84 Z"
          fill="var(--bf-paper)"
          stroke="var(--bf-paper-stroke)"
          stroke-width="2.2"
          stroke-linejoin="round"
        />
        <path
          d="M120 86 C98 90 80 98 68 112 L80 142 C92 136 112 112 120 86 Z"
          fill="var(--bf-paper)"
          stroke="var(--bf-paper-stroke)"
          stroke-width="2.2"
          stroke-linejoin="round"
        />

        <!-- Nơ ruy-băng lụa xanh -->
        <g transform="translate(74 123) scale(0.78)">
          <path d="M-4 6 C-12 18 -22 28 -30 33 L-16 36 C-10 30 -3 20 0 10 Z" fill="var(--bf-bow-main)" stroke="var(--bf-bow-stroke)" stroke-width="2.2" />
          <path d="M4 6 C12 18 22 28 30 33 L16 36 C10 30 3 20 0 10 Z" fill="var(--bf-bow-main)" stroke="var(--bf-bow-stroke)" stroke-width="2.2" />
          <path d="M-3 -2 C-20 -18 -36 -10 -32 5 C-28 18 -12 12 -3 3 Z" fill="var(--bf-bow-main)" stroke="var(--bf-bow-stroke)" stroke-width="2.3" />
          <path d="M3 -2 C20 -18 36 -10 32 5 C28 18 12 12 3 3 Z" fill="var(--bf-bow-main)" stroke="var(--bf-bow-stroke)" stroke-width="2.3" />
          <rect x="-7" y="-6" width="14" height="14" rx="5" fill="var(--bf-bow-highlight)" stroke="var(--bf-bow-stroke)" stroke-width="2.2" />
        </g>
      </svg>
    </div>
  `;
}

export const HomeModule = {
  title: 'Trang chủ - Thống kê học tập',
  distTab: 'vocab', // 'vocab' | 'grammar'
  leechTab: 'all', // 'all' | 'vocab' | 'grammar'

  mount(container, navigateTo) {
    this.container = container;
    this.navigateTo = navigateTo;
    this.render();
  },

  render() {
    if (!this.container) return;

    const vocabList = getVocabList();
    const grammarList = getGrammarList();
    const palette =
      document.documentElement.getAttribute('data-palette') || 'rainbow';
    const isXmas = palette === 'xmas-snow' || palette === 'xmas-berry';
    const isBlueFloral = palette === 'blue-floral';

    const welcomeHeading =
      palette === 'blue-floral'
        ? 'Ngày mới trong trẻo nhé! 💐❄️'
        : palette === 'xmas-snow'
          ? 'Giáng sinh Tuyết hồng vui vẻ! ❄️🎄'
          : palette === 'xmas-berry'
            ? 'Berry Christmas ngọt ngào! 🍓🎄'
            : palette === 'rainbow'
              ? 'Chào mừng trở lại! 🌈☁️'
              : 'Chào mừng trở lại! 🌸';

    const leadDecorHtml = isXmas
      ? renderPinkChristmasTreeSVG(palette)
      : isBlueFloral
        ? renderBlueFloralBouquetSVG()
        : '';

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
          <div class="home-welcome-row">
            <div class="home-welcome-lead">
              ${leadDecorHtml}
              <div>
                <h2 style="margin: 0 0 6px;">${welcomeHeading}</h2>
                <p style="color: var(--shell-text-muted); margin: 0; font-size: 0.92rem;">
                  SRS tối đa <strong>15 ngày</strong> · Mục sai từ <strong>${LEECH_THRESHOLD} lần</strong> sẽ tự đưa vào nhóm <strong>⚠️ Hay sai</strong> để củng cố.
                </p>
              </div>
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
        if (
          this.leechTab === 'grammar' ||
          (this.leechTab === 'all' &&
            leechVocab.length === 0 &&
            leechGrammar.length > 0)
        ) {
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