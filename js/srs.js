export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

// Ngưỡng cảnh báo "Từ hay sai" (đã chốt = 5 lần; có thể chỉnh lại bất kỳ lúc nào)
export const LEECH_THRESHOLD = 5;

/**
 * Lịch lặp lại ngắt quãng (đã rút ngắn Lv 1, 2, 3 — giãn tối đa 15 ngày ở Lv 8):
 * Lv 0 -> 0h | Lv 1 -> 1h | Lv 2 -> 4h | Lv 3 -> 12h | Lv 4 -> 2 ngày
 * Lv 5 -> 4 ngày | Lv 6 -> 7 ngày | Lv 7 -> 11 ngày | Lv 8 -> 15 ngày
 * Lv 9 ★ -> Không cần ôn lại (chỉnh thủ công)
 *
 * (Nếu muốn rút ngắn hơn nữa, bạn có thể sửa hours thành 0.5 cho 30 phút)
 */
export const LEVEL_CONFIG = [
  { lv: 0, label: 'Lv 0 — Mới (Ôn ngay)', hours: 0, barVar: '--lv0-bd' },
  { lv: 1, label: 'Lv 1 — Sau 1 giờ', hours: 1, barVar: '--lv1-bd' },
  { lv: 2, label: 'Lv 2 — Sau 4 giờ', hours: 4, barVar: '--lv2-bd' },
  { lv: 3, label: 'Lv 3 — Sau 12 giờ', hours: 12, barVar: '--lv3-bd' },
  { lv: 4, label: 'Lv 4 — Sau 2 ngày', hours: 48, barVar: '--lv4-bd' },
  { lv: 5, label: 'Lv 5 — Sau 4 ngày', hours: 96, barVar: '--lv5-bd' },
  { lv: 6, label: 'Lv 6 — Sau 7 ngày', hours: 168, barVar: '--lv6-bd' },
  { lv: 7, label: 'Lv 7 — Sau 11 ngày', hours: 264, barVar: '--lv7-bd' },
  { lv: 8, label: 'Lv 8 — Sau 15 ngày (Tối đa SRS)', hours: 360, barVar: '--lv8-bd' },
  { lv: 9, label: 'Lv 9 ★ — Đã thuộc (Không cần ôn lại)', hours: null, barVar: '--lv9-bd' }
];

/**
 * Đảm bảo giá trị cấp độ luôn nằm trong khoảng 0 - 9 (mặc định 0)
 */
export function clampLevel(lv) {
  const n = parseInt(lv, 10);
  if (Number.isNaN(n)) return 0;
  return Math.min(9, Math.max(0, n));
}

/**
 * Tính mốc thời gian ôn tiếp theo dựa theo cấp độ hiện tại
 */
export function calcNextReviewAt(level) {
  const safeLv = clampLevel(level);
  const cfg = LEVEL_CONFIG[safeLv];
  if (!cfg || cfg.hours === null) return null;
  return Date.now() + cfg.hours * HOUR_MS;
}

/**
 * Định dạng khoảng thời gian (tính theo giờ) thành chữ dễ đọc (hỗ trợ cả phút)
 */
export function formatIntervalHours(hours) {
  if (hours === null || hours === undefined) return 'Không cần ôn lại';
  if (hours <= 0) return 'Ôn ngay';
  if (hours < 1) return `${Math.round(hours * 60)} phút nữa`;
  if (hours < 24) return `${Number(hours.toFixed(1))} giờ nữa`;
  return `${Math.round(hours / 24)} ngày nữa`;
}

/**
 * Kiểm tra một mục có thuộc nhóm "Hay sai" hay không
 */
export function isLeech(item) {
  return (item.wrongCount || 0) >= LEECH_THRESHOLD && clampLevel(item.level) < 9;
}

/**
 * Tạo danh sách <option> cho thẻ <select> chọn cấp độ
 */
export function renderLevelOptions(selectedLevel = 0) {
  const cur = clampLevel(selectedLevel);
  return LEVEL_CONFIG.map((cfg) => `
    <option value="${cfg.lv}" ${cfg.lv === cur ? 'selected' : ''}>${cfg.label}</option>
  `).join('');
}

/**
 * Tạo huy hiệu hiển thị Lv 0 -> Lv 9 ★ với màu pastel riêng
 */
export function renderLevelBadge(level) {
  const lv = clampLevel(level);
  const text = lv === 9 ? 'Lv 9 ★' : `Lv ${lv}`;
  return `<span class="level-pill lv-${lv}" title="${LEVEL_CONFIG[lv].label}">${text}</span>`;
}

/**
 * Tạo nhãn hiển thị số lần sai (đổi màu đỏ khi đạt mốc LEECH_THRESHOLD)
 */
export function renderWrongBadge(item) {
  const wrong = item.wrongCount || 0;
  if (wrong <= 0) return '';
  if (wrong >= LEECH_THRESHOLD) {
    return `<span class="wrong-pill is-leech" title="Hay sai (từ ${LEECH_THRESHOLD} lần trở lên) — Cần tập trung ôn kỹ">⚠️ Hay sai (${wrong} lần)</span>`;
  }
  return `<span class="wrong-pill" title="Số lần trả lời sai">✕ Sai ${wrong} lần</span>`;
}

/**
 * Trả về nhãn văn bản + lớp màu tương ứng với khoảng thời gian tới lúc ôn
 */
export function getReviewTimeStatus(item) {
  const lv = clampLevel(item.level);
  if (lv === 9) {
    return { text: '✨ Đã thuộc · Không cần ôn', cls: 'timer-mastered', isDue: false };
  }

  const target = typeof item.nextReviewAt === 'number' ? item.nextReviewAt : 0;
  const diff = target - Date.now();

  if (diff <= 0) {
    return { text: '🔥 Đến giờ ôn ngay', cls: 'timer-due', isDue: true };
  }

  const mins = Math.ceil(diff / (60 * 1000));
  const hours = Math.max(1, Math.round(diff / HOUR_MS));
  const days = Math.max(1, Math.round(diff / DAY_MS));

  if (diff < HOUR_MS && mins < 60) {
    return { text: `⏳ ${mins} phút nữa`, cls: 'timer-soon', isDue: false };
  }
  if (diff < 6 * HOUR_MS) {
    return { text: `⏳ ${hours} giờ nữa`, cls: 'timer-soon', isDue: false };
  }
  if (diff < 24 * HOUR_MS) {
    return { text: `⏳ ${hours} giờ nữa`, cls: 'timer-today', isDue: false };
  }
  if (diff < 5 * DAY_MS) {
    return { text: `🗓️ ${days} ngày nữa`, cls: 'timer-week', isDue: false };
  }
  return { text: `🌿 ${days} ngày nữa`, cls: 'timer-long', isDue: false };
}

/**
 * Chuyển các ký tự đặc biệt sang dạng an toàn trước khi chèn vào HTML
 */
export function escapeHTML(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Tạo mã định danh (ID) duy nhất cho mỗi mục mới thêm
 */
export function createId(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Chuẩn hóa chuỗi Kana (chuyển Katakana về Hiragana, bỏ khoảng trắng thừa)
 */
export function normalizeKana(str = '') {
  return String(str)
    .trim()
    .replace(/[\s\u3000・\-ー~～()（）]/g, (m) => (m === 'ー' ? 'ー' : ''))
    .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .toLowerCase();
}

/**
 * So sánh đáp án người dùng gõ với cách đọc mẫu (hỗ trợ nhiều cách đọc ngăn bởi dấu / hoặc ,)
 */
export function isReadingMatch(userInput, expectedReading) {
  const cleanedUser = normalizeKana(userInput);
  if (!cleanedUser) return false;
  const candidates = String(expectedReading)
    .split(/[/,、;\n]+/)
    .map((part) => normalizeKana(part))
    .filter(Boolean);
  return candidates.includes(cleanedUser);
}

/**
 * Xáo trộn ngẫu nhiên một mảng (thuật toán Fisher-Yates)
 */
export function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
