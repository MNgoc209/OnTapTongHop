export const MINUTE_MS = 60 * 1000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

// Ngưỡng cảnh báo "Hay sai" (5 lần)
export const LEECH_THRESHOLD = 5;

/**
 * Lịch lặp lại ngắt quãng SRS:
 * Lv 0 -> 5 phút | Lv 1 -> 1 giờ | Lv 2 -> 4 giờ | Lv 3 -> 12 giờ
 * Lv 4 -> 2 ngày | Lv 5 -> 4 ngày | Lv 6 -> 7 ngày | Lv 7 -> 11 ngày | Lv 8 -> 15 ngày
 * Lv 9 ★ -> Đã thuộc (chỉnh thủ công, không cần ôn lại)
 */
export const LEVEL_CONFIG = [
  { lv: 0, label: 'Lv 0 — Mới (Sau 5 phút)', hours: 5 / 60, barVar: '--lv0-bd' },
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

// Biểu thức nhận diện Kanji & định dạng phiên âm `Kanji(hiragana)` hoặc `Kanji (hiragana)`
const KANJI_CHAR_RE = /[\u4e00-\u9fff々ヶヵ]/;
const FURIGANA_PAIR_RE =
  /([\u4e00-\u9fff々ヶヵ]+(?:[\u3040-\u309fー]{1,3}[\u4e00-\u9fff々ヶヵ]+)*[\u3040-\u309fー]*)[ \t]*\(([\u3040-\u309f\u30a0-\u30ffー・\s]+)\)([ \t]+(?=(?:[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9fff々ヶヵ、。！？「」『』・]|\*\*)))?/g;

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
  return Date.now() + Math.round(cfg.hours * HOUR_MS);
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
  return LEVEL_CONFIG.map(
    (cfg) => `
    <option value="${cfg.lv}" ${cfg.lv === cur ? 'selected' : ''}>${cfg.label}</option>
  `
  ).join('');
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

  const mins = Math.ceil(diff / MINUTE_MS);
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
 * Tách phần gốc Kanji, okurigana ở đuôi và phần tiền tố (nếu cụm phía trước không thuộc phiên âm)
 * VD:
 * - "略" + "りゃく" -> base: "略", reading: "りゃく", suffix: ""
 * - "悩んだ" + "なやんだ" -> base: "悩", reading: "なや", suffix: "んだ"
 * - "話し合った" + "はなしあった" -> base: "話し合", reading: "はなしあ", suffix: "った"
 * - "会社を辞める" + "やめる" -> prefix: "会社を", base: "辞", reading: "や", suffix: "める"
 */
function findMatchingRubySplit(candidate, rawReading) {
  const reading = String(rawReading || '').trim();
  if (!candidate || !reading) return null;

  const kanjiStarts = [];
  for (let i = 0; i < candidate.length; i++) {
    if (
      KANJI_CHAR_RE.test(candidate[i]) &&
      (i === 0 || !KANJI_CHAR_RE.test(candidate[i - 1]))
    ) {
      kanjiStarts.push(i);
    }
  }
  if (kanjiStarts.length === 0) return null;

  const tailMatch = candidate.match(/([\u3040-\u309fー]+)$/);
  const fullTail = tailMatch ? tailMatch[1] : '';

  for (const startIdx of kanjiStarts) {
    const prefix = candidate.slice(0, startIdx);
    const sub = candidate.slice(startIdx);

    let okurigana = '';
    let stem = sub;
    let readingStem = reading;

    if (fullTail && sub.length > fullTail.length) {
      let matchedLen = 0;
      const maxCheck = Math.min(fullTail.length, reading.length - 1);
      for (let len = maxCheck; len >= 1; len--) {
        const tailPart = fullTail.slice(fullTail.length - len);
        if (reading.endsWith(tailPart)) {
          matchedLen = len;
          break;
        }
      }
      if (matchedLen > 0) {
        okurigana = fullTail.slice(fullTail.length - matchedLen);
        stem = sub.slice(0, sub.length - matchedLen);
        readingStem = reading.slice(0, reading.length - matchedLen);
      } else {
        // Đuôi hiragana không khớp với đuôi của phiên âm -> không ghép nhầm
        continue;
      }
    }

    if (
      !stem ||
      !KANJI_CHAR_RE.test(stem[0]) ||
      !KANJI_CHAR_RE.test(stem[stem.length - 1])
    ) {
      continue;
    }

    const innerKanaChunks = stem.match(/[\u3040-\u309fー]+/g);
    if (!innerKanaChunks) {
      return { prefix, base: stem, reading: readingStem, suffix: okurigana };
    }

    let searchPos = 1;
    let allInnerMatched = true;
    for (const chunk of innerKanaChunks) {
      const foundPos = readingStem.indexOf(chunk, searchPos);
      if (foundPos === -1 || foundPos + chunk.length >= readingStem.length) {
        allInnerMatched = false;
        break;
      }
      searchPos = foundPos + chunk.length + 1;
    }

    if (allInnerMatched) {
      return { prefix, base: stem, reading: readingStem, suffix: okurigana };
    }
  }

  return null;
}

/**
 * Chuyển đổi các cụm `Kanji(hiragana)` / `Kanji (hiragana)` trong chuỗi HTML ĐÃ ESCAPE
 * sang thẻ `<ruby class="jp-ruby">Kanji<rp>(</rp><rt>hiragana</rt><rp>)</rp></ruby>`.
 * - Bỏ qua toàn bộ thẻ HTML `<...>` để không bao giờ làm hỏng cấu trúc thẻ.
 * - Chỉ chuyển ngoặc nửa chiều rộng `(...)` chứa thuần Kana, giữ nguyên ngoặc toàn chiều rộng `（に）`/`（する）` và giải thích tiếng Việt.
 */
export function applyFuriganaRuby(escapedHtml = '') {
  const input = String(escapedHtml || '');
  if (!input || !input.includes('(')) return input;

  return input
    .split(/(<[^>]+>)/g)
    .map((segment, idx) => {
      // Vị trí lẻ là thẻ HTML (<strong...>, <br>, <code>...) -> giữ nguyên
      if (idx % 2 === 1 || !segment || !segment.includes('(')) {
        return segment;
      }
      return segment.replace(
        FURIGANA_PAIR_RE,
        (fullMatch, candidate, rawReading) => {
          const split = findMatchingRubySplit(candidate, rawReading);
          if (!split) return fullMatch;
          return `${split.prefix}<ruby class="jp-ruby">${split.base}<rp>(</rp><rt>${split.reading}</rt><rp>)</rp></ruby>${split.suffix}`;
        }
      );
    })
    .join('');
}

/**
 * Escape HTML an toàn rồi đẩy phiên âm `Kanji(hiragana)` lên trên đầu Kanji bằng `<ruby>`
 * (Dùng cho các trường văn bản thuần của Từ vựng: Nghĩa, Cụm từ, Đồng nghĩa, Trái nghĩa, Ngữ pháp liên quan)
 */
export function formatTextWithFurigana(rawText = '') {
  return applyFuriganaRuby(escapeHTML(rawText));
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