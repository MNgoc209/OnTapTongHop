import { Storage } from '../../js/storage.js';
import {
  escapeHTML,
  applyFuriganaRuby,
  createId
} from '../../js/srs.js';
import { notifyDataChanged } from '../../js/ui.js';
import { stripFurigana } from '../nguphap/nguphap-data.js';

// Biểu thức hỗ trợ tách Furigana khớp chuẩn với js/srs.js
const KANJI_CHAR_RE = /[\u4e00-\u9fff々ヶヵ]/;
const FURIGANA_PAIR_RE =
  /([\u4e00-\u9fff々ヶヵ]+(?:[\u3040-\u309fー]{1,3}[\u4e00-\u9fff々ヶヵ]+)*[\u3040-\u309fー]*)[ \t]*\(([\u3040-\u309f\u30a0-\u30ffー・\s]+)\)([ \t]+(?=(?:[\u3040-\u309f\u30a0-\u30ff\u4e00-\u9fff々ヶヵ、。！？「」『』・]|\*\*)))?/g;

// Nhận diện dấu câu & khoảng trắng (gồm cả khoảng trắng ngắt nhịp trong thoại game)
const PUNCT_RE = /^[、。！？「」『』（）()・…〜～,\.!?\s\u3000]+/;

// Nhóm 7 màu pastel cho Từ loại (đồng bộ với biến CSS --pos-* trong shell.css)
export const POS_GROUP_META = {
  'pos-noun': { label: 'Danh từ / Đại từ', key: 'noun' },
  'pos-verb': { label: 'Động từ', key: 'verb' },
  'pos-adj': { label: 'Tính từ / Chỉ định', key: 'adj' },
  'pos-adv': { label: 'Phó từ', key: 'adv' },
  'pos-part': { label: 'Trợ từ', key: 'part' },
  'pos-aux': { label: 'Trợ động từ', key: 'aux' },
  'pos-other': { label: 'Cụm biểu đạt / Khác', key: 'other' }
};

export const POS_LEGEND_ORDER = [
  'pos-noun',
  'pos-verb',
  'pos-adj',
  'pos-adv',
  'pos-part',
  'pos-aux',
  'pos-other'
];

// Danh sách trợ từ & từ chức năng dự phòng khi bảng AI không liệt kê riêng (VD: に, を, は, が, の, その...)
const FALLBACK_FUNC_WORDS = [
  { s: 'について', pos: 'Trợ từ kép', posCls: 'pos-part', m: 'Về (vấn đề, chủ đề)' },
  { s: 'にとって', pos: 'Trợ từ kép', posCls: 'pos-part', m: 'Đối với (lập trường, góc nhìn)' },
  { s: 'によって', pos: 'Trợ từ kép', posCls: 'pos-part', m: 'Bởi, do, tùy theo' },
  { s: 'に対して', pos: 'Trợ từ kép', posCls: 'pos-part', m: 'Đối với, hướng tới' },
  { s: 'けれど', pos: 'Trợ từ nối', posCls: 'pos-part', m: 'Tuy nhiên, nhưng mà' },
  { s: 'ながら', pos: 'Trợ từ nối', posCls: 'pos-part', m: 'Vừa... vừa...' },
  { s: 'から', pos: 'Trợ từ', posCls: 'pos-part', m: 'Từ / vì (nguyên nhân)' },
  { s: 'まで', pos: 'Trợ từ', posCls: 'pos-part', m: 'Đến, cho tới' },
  { s: 'より', pos: 'Trợ từ', posCls: 'pos-part', m: 'Hơn (so sánh)' },
  { s: 'けど', pos: 'Trợ từ nối', posCls: 'pos-part', m: 'Nhưng mà (văn nói)' },
  { s: 'ので', pos: 'Trợ từ nối', posCls: 'pos-part', m: 'Vì, bởi vì' },
  { s: 'のに', pos: 'Trợ từ nối', posCls: 'pos-part', m: 'Mặc dù... vậy mà' },
  { s: 'への', pos: 'Trợ từ', posCls: 'pos-part', m: 'Hướng tới, đối với (bổ nghĩa danh từ)' },
  { s: 'では', pos: 'Trợ từ', posCls: 'pos-part', m: 'Ở tại / bằng (nhấn mạnh chủ đề)' },
  { s: 'には', pos: 'Trợ từ', posCls: 'pos-part', m: 'Đối với / ở tại (nhấn mạnh)' },
  { s: 'とも', pos: 'Trợ từ', posCls: 'pos-part', m: 'Cả hai / cùng với' },
  { s: 'その', pos: 'Từ chỉ định (Liên thể từ)', posCls: 'pos-adj', m: 'Đó, ấy (đã nhắc tới / gần người nghe)' },
  { s: 'この', pos: 'Từ chỉ định (Liên thể từ)', posCls: 'pos-adj', m: 'Này (gần người nói)' },
  { s: 'あの', pos: 'Từ chỉ định (Liên thể từ)', posCls: 'pos-adj', m: 'Kia, ấy (xa cả hai người)' },
  { s: 'どの', pos: 'Từ chỉ định (Liên thể từ)', posCls: 'pos-adj', m: 'Nào (nghi vấn)' },
  { s: 'です', pos: 'Trợ động từ', posCls: 'pos-aux', m: 'Là (lịch sự)' },
  { s: 'ます', pos: 'Trợ động từ', posCls: 'pos-aux', m: 'Đuôi động từ lịch sự' },
  { s: 'に', pos: 'Trợ từ', posCls: 'pos-part', m: 'Chỉ mục đích, đích đến, trạng thái biến đổi hoặc thời điểm' },
  { s: 'を', pos: 'Trợ từ', posCls: 'pos-part', m: 'Chỉ tân ngữ trực tiếp của hành động' },
  { s: 'は', pos: 'Trợ từ', posCls: 'pos-part', m: 'Chỉ chủ đề của câu' },
  { s: 'が', pos: 'Trợ từ', posCls: 'pos-part', m: 'Chỉ chủ ngữ / nhấn mạnh đối tượng' },
  { s: 'の', pos: 'Trợ từ', posCls: 'pos-part', m: 'Của / nối định ngữ bổ nghĩa danh từ' },
  { s: 'で', pos: 'Trợ từ', posCls: 'pos-part', m: 'Tại (nơi diễn ra hành động) / bằng (phương tiện)' },
  { s: 'と', pos: 'Trợ từ', posCls: 'pos-part', m: 'Và / cùng với / trích dẫn "rằng"' },
  { s: 'も', pos: 'Trợ từ', posCls: 'pos-part', m: 'Cũng, ngay cả' },
  { s: 'へ', pos: 'Trợ từ', posCls: 'pos-part', m: 'Về phía, hướng tới' },
  { s: 'や', pos: 'Trợ từ', posCls: 'pos-part', m: 'Và... (liệt kê tiêu biểu)' },
  { s: 'か', pos: 'Trợ từ', posCls: 'pos-part', m: 'Không? (nghi vấn) / hay là' },
  { s: 'な', pos: 'Trợ từ', posCls: 'pos-part', m: 'Nối tính từ -na / trợ từ cảm thán cuối câu' },
  { s: 'ね', pos: 'Trợ từ cuối câu', posCls: 'pos-part', m: 'Nhỉ, nhé (tìm sự đồng cảm)' },
  { s: 'よ', pos: 'Trợ từ cuối câu', posCls: 'pos-part', m: 'Đấy, nhé (nhấn mạnh thông tin/cảm xúc)' },
  { s: 'て', pos: 'Trợ từ nối', posCls: 'pos-part', m: 'Nối động từ / vế câu (thể て)' },
  { s: 'た', pos: 'Trợ động từ', posCls: 'pos-aux', m: 'Thì quá khứ / hoàn thành' },
  { s: 'だ', pos: 'Trợ động từ', posCls: 'pos-aux', m: 'Là (thể thông thường)' }
];

/**
 * Chuẩn hóa danh sách Phân tích câu (an toàn cho dữ liệu lưu trữ & đồng bộ)
 */
export function sanitizeSentenceList(list) {
  if (!Array.isArray(list)) return [];

  return list
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : createId('pt'),
      source: item.source === 'game' ? 'game' : 'study',
      subtag: String(item.subtag || '').trim(),
      sentence: String(item.sentence || '').trim(),
      translation: String(item.translation || '').trim(),
      chunks: Array.isArray(item.chunks)
        ? item.chunks
            .filter((c) => c && typeof c === 'object')
            .map((c) => ({
              role: String(c.role || '').trim(),
              jp: String(c.jp || '').trim(),
              meaning: String(c.meaning || '').trim(),
              isMain: Boolean(c.isMain)
            }))
            .filter((c) => c.jp || c.role)
        : [],
      tokens: Array.isArray(item.tokens)
        ? item.tokens
            .filter((t) => t && typeof t === 'object')
            .map((t) => ({
              word: String(t.word || '').trim(),
              reading: String(t.reading || '').trim(),
              pos: String(t.pos || '').trim(),
              meaning: String(t.meaning || '').trim()
            }))
            .filter((t) => t.word)
        : [],
      notes: Array.isArray(item.notes)
        ? item.notes.map((n) => String(n || '').trim()).filter(Boolean)
        : [],
      createdAt: Number.isFinite(item.createdAt) ? item.createdAt : Date.now()
    }))
    .filter((item) => Boolean(item.sentence));
}

/**
 * Lấy danh sách các câu đã lưu từ localStorage (mở mới hoàn toàn trả về mảng rỗng)
 */
export function getSentenceList() {
  const saved = Storage.load('phantich', 'items', null);
  if (!Array.isArray(saved)) return [];
  return sanitizeSentenceList(saved);
}

/**
 * Lưu danh sách Phân tích câu và thông báo cập nhật số đếm trên Sidebar
 */
export function saveSentenceList(list) {
  const cleaned = sanitizeSentenceList(list);
  Storage.save('phantich', 'items', cleaned);
  notifyDataChanged();
}

/**
 * Đọc / lưu tùy chọn lọc & nguồn dán gần nhất của Phân tích câu (giữ lại sau khi reload)
 */
export function loadSentenceUIPrefs() {
  const saved = Storage.load('phantich', 'ui_prefs', null);
  if (!saved || typeof saved !== 'object') {
    return {
      sourceFilter: 'all',
      lastPasteSource: 'study',
      lastPasteSubtag: ''
    };
  }
  return {
    sourceFilter: ['all', 'study', 'game'].includes(saved.sourceFilter)
      ? saved.sourceFilter
      : 'all',
    lastPasteSource: saved.lastPasteSource === 'game' ? 'game' : 'study',
    lastPasteSubtag: String(saved.lastPasteSubtag || '')
  };
}

export function saveSentenceUIPrefs(patch = {}) {
  const current = loadSentenceUIPrefs();
  Storage.save('phantich', 'ui_prefs', { ...current, ...patch }, { silent: true });
}

/**
 * Format inline Markdown an toàn cho các ô trong Phân tích câu (có Furigana <ruby>, **bold**, *italic*, `code`)
 */
export function formatSentenceInlineMarkdown(rawText = '') {
  let html = escapeHTML(rawText);

  const codeTokens = [];
  html = html.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code class="gm-md-code">${applyFuriganaRuby(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  html = applyFuriganaRuby(html);
  html = html.replace(/\*\*([^*\n]+?)\*\*/g, '<strong class="gm-md-bold">$1</strong>');
  html = html.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em class="gm-md-em">$2</em>');
  html = html.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');

  return html;
}

/**
 * Phân loại màu pastel tinh tế dựa trên tên Loại từ tiếng Việt từ bảng AI:
 * - Ưu tiên đọc phần nhãn chính trước dấu ngoặc `(` / `*(` để không bị nhận nhầm
 *   khi phần chú thích trong ngoặc có nhắc tới loại từ khác (VD: "Cụm biểu đạt chức năng *(trợ từ から + động từ...)*")
 */
export function getPosClass(posText = '') {
  const full = String(posText || '').toLowerCase();
  const primary = full.split(/\*?[\(（]/)[0].trim();

  const matchByText = (s) => {
    if (!s) return null;
    if (s.includes('cụm biểu đạt') || s.includes('biểu đạt chức năng') || s.includes('mẫu câu')) {
      return 'pos-other';
    }
    if (s.includes('trợ động từ')) return 'pos-aux';
    if (s.includes('trợ từ')) return 'pos-part';
    if (s.includes('động từ')) return 'pos-verb';
    if (s.includes('đại từ') || s.includes('danh từ')) return 'pos-noun';
    if (s.includes('tính từ') || s.includes('chỉ định') || s.includes('liên thể')) {
      return 'pos-adj';
    }
    if (s.includes('phó từ') || s.includes('trạng từ')) return 'pos-adv';
    return null;
  };

  return matchByText(primary) || matchByText(full) || 'pos-other';
}

/**
 * Chuỗi CSS biến màu tương ứng cho 1 lớp từ loại (dùng cho gạch chân, hộp giải nghĩa & chip lọc)
 */
export function getPosVarsStyle(posCls) {
  const k = (POS_GROUP_META[posCls] || POS_GROUP_META['pos-other']).key;
  return `--tok-bg: var(--pos-${k}-bg); --tok-bd: var(--pos-${k}-bd); --tok-tx: var(--pos-${k}-tx); --tok-line: var(--pos-${k}-line);`;
}

/**
 * Tách phần Kanji / Okurigana giống hệt js/srs.js để giữ bản đồ tọa độ Furigana cho từng lát cắt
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
    let ok = true;
    for (const chunk of innerKanaChunks) {
      const foundPos = readingStem.indexOf(chunk, searchPos);
      if (foundPos === -1 || foundPos + chunk.length >= readingStem.length) {
        ok = false;
        break;
      }
      searchPos = foundPos + chunk.length + 1;
    }
    if (ok) {
      return { prefix, base: stem, reading: readingStem, suffix: okurigana };
    }
  }

  return null;
}

/**
 * Chuyển câu gốc chứa `Kanji (hiragana)` thành chuỗi chữ trơn `plain` + danh sách khoảng `rubySpans`
 */
function parseSentenceWithRubyMap(rawSentence = '') {
  const src = String(rawSentence || '').replace(/\*\*|__|`/g, '');
  let plain = '';
  const rubySpans = [];
  let lastIndex = 0;

  const re = new RegExp(FURIGANA_PAIR_RE.source, 'g');
  let m;
  while ((m = re.exec(src)) !== null) {
    if (m.index > lastIndex) {
      plain += src.slice(lastIndex, m.index);
    }
    const sp = findMatchingRubySplit(m[1], m[2]);
    if (sp) {
      plain += sp.prefix;
      const rStart = plain.length;
      plain += sp.base;
      rubySpans.push({ start: rStart, end: plain.length, reading: sp.reading });
      plain += sp.suffix;
    } else {
      plain += m[0];
    }
    lastIndex = m.index + m[0].length;
  }
  if (lastIndex < src.length) {
    plain += src.slice(lastIndex);
  }

  return { plain, rubySpans };
}

/**
 * Vẽ lại đúng thẻ `<ruby class="jp-ruby">` cho một đoạn cắt [start, end) của câu
 */
function renderPlainSliceWithRuby(plain, rubySpans, start, end) {
  let out = '';
  let cursor = start;

  for (const sp of rubySpans) {
    if (sp.end <= start) continue;
    if (sp.start >= end) break;
    if (sp.start >= cursor && sp.end <= end) {
      if (sp.start > cursor) {
        out += escapeHTML(plain.slice(cursor, sp.start));
      }
      out += `<ruby class="jp-ruby">${escapeHTML(plain.slice(sp.start, sp.end))}<rp>(</rp><rt>${escapeHTML(sp.reading)}</rt><rp>)</rp></ruby>`;
      cursor = sp.end;
    }
  }

  if (cursor < end) {
    out += escapeHTML(plain.slice(cursor, end));
  }
  return out;
}

/**
 * Sinh các biến thể chia thể hợp lệ cho 1 dòng trong bảng Từ loại AI
 * (tự khớp được cả động từ nhóm 1/2/3, tính từ -i/-na và các dạng AI trích trong dấu `...`)
 */
function buildSurfaceCandidatesForRow(row) {
  const set = new Set();
  const rawWord = stripFurigana(row.word || '').replace(/^[〜～~]+/, '').trim();
  if (!rawWord) return [];

  set.add(rawWord);
  const noParen = rawWord.replace(/[\(（][^\)）]*[\)）]/g, '').trim();
  if (noParen) set.add(noParen);

  // 1. Lấy luôn các dạng chia thể cụ thể AI đã trích dẫn trong dấu `...` (VD: `なったら`, `行 (い) こう`, `短 (みじか) く`)
  const backtickRe = /`([^`\n]+)`/g;
  let bm;
  const metaSources = `${row.meaning || ''} ${row.pos || ''}`;
  while ((bm = backtickRe.exec(metaSources)) !== null) {
    const form = stripFurigana(bm[1]).replace(/^[〜～~]+/, '').trim();
    if (form && form.length >= 2) set.add(form);
  }

  const posLower = String(row.pos || '').toLowerCase();
  const base = noParen || rawWord;

  const addSuffixes = (stem, suffixes) => {
    suffixes.forEach((sf) => set.add(`${stem}${sf}`));
  };

  const V_COMMON = [
    'ない', 'なかった', 'なく', 'なくて', 'ずに', 'ず',
    'ます', 'ました', 'ません', 'ませんでした', 'ましょう',
    'たい', 'たかった', 'たくない', 'たく',
    'ながら', 'そう', 'すぎる', 'すぎた', 'やすい', 'にくい'
  ];

  // 2. Động từ / cụm kết thúc bằng する (VD: ことにする -> ことにした)
  if (base.endsWith('する') && base.length >= 2) {
    const st = base.slice(0, -2);
    addSuffixes(st, [
      'する', 'した', 'して', 'している', 'していた', 'してる', 'してた',
      'しない', 'しなかった', 'します', 'しました', 'しません', 'しよう',
      'したい', 'される', 'された', 'されて', 'させる', 'させた', 'すれば',
      'したら', 'したり', 'しちゃう', 'しちゃった', 'し'
    ]);
  }

  // 3. Động từ nhóm 2 (Ichidan)
  if (posLower.includes('nhóm 2') || posLower.includes('ichidan')) {
    if (base.endsWith('る') && base.length >= 2) {
      const st = base.slice(0, -1);
      set.add(st);
      addSuffixes(st, [
        'る', 'た', 'て', 'ている', 'ていた', 'てる', 'てた',
        'てしまう', 'てしまった', 'ちゃう', 'ちゃった',
        'よう', 'られる', 'られた', 'られて', 'させる', 'させた',
        'れば', 'たら', 'たり', 'ろ', 'よ', ...V_COMMON
      ]);
    }
  }

  // 4. Động từ nhóm 1 (Godan)
  if (posLower.includes('nhóm 1') || posLower.includes('godan')) {
    const st = base.slice(0, -1);
    const last = base.slice(-1);
    const godanMap = {
      う: { a: 'わ', i: 'い', e: 'え', o: 'お', te: 'って', ta: 'った', tara: 'ったら', tari: 'ったり', chau: 'っちゃう', chatta: 'っちゃった' },
      く: { a: 'か', i: 'き', e: 'け', o: 'こ', te: 'いて', ta: 'いた', tara: 'いたら', tari: 'いたり', chau: 'いちゃう', chatta: 'いちゃった' },
      ぐ: { a: 'が', i: 'ぎ', e: 'げ', o: 'ご', te: 'いで', ta: 'いだ', tara: 'いだら', tari: 'いだり', chau: 'いじゃう', chatta: 'いじゃった' },
      す: { a: 'さ', i: 'し', e: 'せ', o: 'そ', te: 'して', ta: 'した', tara: 'したら', tari: 'したり', chau: 'しちゃう', chatta: 'しちゃった' },
      つ: { a: 'た', i: 'ち', e: 'て', o: 'と', te: 'って', ta: 'った', tara: 'ったら', tari: 'ったり', chau: 'っちゃう', chatta: 'っちゃった' },
      ぬ: { a: 'な', i: 'に', e: 'ね', o: 'の', te: 'んで', ta: 'んだ', tara: 'んだら', tari: 'んだり', chau: 'んじゃう', chatta: 'んじゃった' },
      ぶ: { a: 'ば', i: 'び', e: 'べ', o: 'ぼ', te: 'んで', ta: 'んだ', tara: 'んだら', tari: 'んだり', chau: 'んじゃう', chatta: 'んじゃった' },
      む: { a: 'ま', i: 'み', e: 'め', o: 'も', te: 'んで', ta: 'んだ', tara: 'んだら', tari: 'んだり', chau: 'んじゃう', chatta: 'んじゃった' },
      る: { a: 'ら', i: 'り', e: 'れ', o: 'ろ', te: 'って', ta: 'った', tara: 'ったら', tari: 'ったり', chau: 'っちゃう', chatta: 'っちゃった' }
    };
    const g = godanMap[last];
    if (st && g) {
      addSuffixes(st, [
        last,
        g.i,
        `${g.o}う`,
        `${g.e}ば`,
        `${g.e}る`,
        `${g.e}た`,
        `${g.e}ない`,
        g.te,
        g.ta,
        g.tara,
        g.tari,
        `${g.te}いる`,
        `${g.te}いた`,
        `${g.te}る`,
        `${g.te}た`,
        g.chau,
        g.chatta,
        `${g.a}ない`,
        `${g.a}なかった`,
        `${g.a}なく`,
        `${g.a}れる`,
        `${g.a}れた`,
        `${g.a}れて`,
        `${g.a}せる`,
        `${g.a}せた`,
        `${g.a}ず`,
        `${g.a}ずに`,
        `${g.i}ます`,
        `${g.i}ました`,
        `${g.i}ません`,
        `${g.i}ましょう`,
        `${g.i}たい`,
        `${g.i}たかった`,
        `${g.i}ながら`,
        `${g.i}そう`
      ]);
      // Ngoại lệ 行く -> 行った / 行って / 行ったら
      if (base.endsWith('行く') || base.endsWith('いく')) {
        addSuffixes(st, [
          'った', 'って', 'ったら', 'ったり',
          'っている', 'っていた', 'ってる', 'ってた'
        ]);
      }
    }
  }

  // 5. Tính từ đuôi い
  if (posLower.includes('tính từ') && base.endsWith('い') && base.length >= 2) {
    const st = base.slice(0, -1);
    addSuffixes(st, [
      'い', 'く', 'くて', 'くない', 'くなかった',
      'かった', 'かったら', 'ければ', 'さ', 'げ', 'そう', 'すぎる', 'すぎた'
    ]);
    set.add(st);
  }

  return [...set].filter(Boolean);
}

/**
 * Tự động bóc tách câu gốc + Bảng Từ loại AI thành danh sách token click xem nghĩa trực tiếp
 */
export function segmentSentenceFromTable(rawSentence = '', tableTokens = []) {
  const { plain, rubySpans } = parseSentenceWithRubyMap(rawSentence);
  if (!plain) return { plain: '', rubySpans: [], segments: [] };

  const tableMatchers = [];
  (tableTokens || []).forEach((row, rowIdx) => {
    const posCls = getPosClass(row.pos);
    const candidates = buildSurfaceCandidatesForRow(row);
    candidates.forEach((surface) => {
      tableMatchers.push({ surface, row, rowIdx, posCls });
    });
  });
  tableMatchers.sort((a, b) => b.surface.length - a.surface.length);

  const segments = [];
  let cursor = 0;

  while (cursor < plain.length) {
    const slice = plain.slice(cursor);

    // 1. Dấu câu hoặc khoảng trắng ngắt nhịp
    const pMatch = slice.match(PUNCT_RE);
    if (pMatch) {
      const isOnlySpace = /^[\s\u3000]+$/.test(pMatch[0]);
      segments.push({
        isPunct: true,
        isSpace: isOnlySpace,
        start: cursor,
        end: cursor + pMatch[0].length,
        surface: pMatch[0],
        html: isOnlySpace ? '&nbsp;' : escapeHTML(pMatch[0])
      });
      cursor += pMatch[0].length;
      continue;
    }

    // 2. Khớp ứng viên dài nhất từ Bảng Từ loại AI
    let matchedTable = null;
    for (const m of tableMatchers) {
      if (slice.startsWith(m.surface)) {
        matchedTable = m;
        break;
      }
    }

    if (matchedTable) {
      const end = cursor + matchedTable.surface.length;
      const baseClean = stripFurigana(matchedTable.row.word || '').trim();
      segments.push({
        isPunct: false,
        fromTable: true,
        start: cursor,
        end,
        surface: matchedTable.surface,
        html: renderPlainSliceWithRuby(plain, rubySpans, cursor, end),
        baseWord: baseClean,
        reading: matchedTable.row.reading || '',
        pos: matchedTable.row.pos || '',
        posCls: matchedTable.posCls,
        meaning: matchedTable.row.meaning || ''
      });
      cursor = end;
      continue;
    }

    // 3. Dự phòng: trợ từ / từ chức năng phổ biến bị lược khỏi bảng AI
    let matchedFunc = null;
    for (const fw of FALLBACK_FUNC_WORDS) {
      if (slice.startsWith(fw.s)) {
        matchedFunc = fw;
        break;
      }
    }

    if (matchedFunc) {
      const end = cursor + matchedFunc.s.length;
      segments.push({
        isPunct: false,
        fromTable: false,
        start: cursor,
        end,
        surface: matchedFunc.s,
        html: renderPlainSliceWithRuby(plain, rubySpans, cursor, end),
        baseWord: matchedFunc.s,
        reading: '',
        pos: matchedFunc.pos,
        posCls: matchedFunc.posCls,
        meaning: matchedFunc.m
      });
      cursor = end;
      continue;
    }

    // 4. Phần chưa có trong bảng -> gom thành 1 cụm nhỏ liên tiếp để không rách câu
    let nextPos = cursor + 1;
    while (nextPos < plain.length) {
      const rest = plain.slice(nextPos);
      if (PUNCT_RE.test(rest)) break;
      if (tableMatchers.some((m) => rest.startsWith(m.surface))) break;
      if (FALLBACK_FUNC_WORDS.some((fw) => rest.startsWith(fw.s))) break;
      nextPos++;
    }

    const surface = plain.slice(cursor, nextPos);
    segments.push({
      isPunct: false,
      fromTable: false,
      start: cursor,
      end: nextPos,
      surface,
      html: renderPlainSliceWithRuby(plain, rubySpans, cursor, nextPos),
      baseWord: surface,
      reading: '',
      pos: 'Thành phần trong câu',
      posCls: 'pos-other',
      meaning: 'Xem chi tiết trong phần Cấu trúc câu bên dưới.'
    });
    cursor = nextPos;
  }

  return { plain, rubySpans, segments };
}

/**
 * Tìm các token trên câu gốc tương ứng với 1 cụm trong mục Cấu trúc câu khi người dùng bấm soi sáng
 * (Hỗ trợ cả câu có khoảng trắng ngắt nhịp trong thoại game bằng bảng ánh xạ ký tự không khoảng trắng)
 */
export function getChunkSegmentIndices(plain, segments, chunks, activeChunkIdx) {
  const set = new Set();
  if (activeChunkIdx === null || !chunks || !chunks[activeChunkIdx]) return set;

  // Xây chuỗi không khoảng trắng kèm mảng map ngược về chỉ số gốc trong `plain`
  let compactPlain = '';
  const compactToPlainIdx = [];
  for (let i = 0; i < plain.length; i++) {
    if (!/[\s\u3000]/.test(plain[i])) {
      compactPlain += plain[i];
      compactToPlainIdx.push(i);
    }
  }

  let searchFrom = 0;
  let targetRange = null;

  chunks.forEach((ch, idx) => {
    const cleanChunk = stripFurigana(ch.jp || '').replace(/[\s\u3000]+/g, '');
    if (!cleanChunk) return;

    let pos = compactPlain.indexOf(cleanChunk, searchFrom);
    if (pos === -1) pos = compactPlain.indexOf(cleanChunk);
    if (pos !== -1) {
      if (idx === activeChunkIdx) {
        const plainStart = compactToPlainIdx[pos];
        const plainEnd = compactToPlainIdx[pos + cleanChunk.length - 1] + 1;
        targetRange = { start: plainStart, end: plainEnd };
      }
      searchFrom = pos + cleanChunk.length;
    }
  });

  if (!targetRange) return set;

  segments.forEach((seg, idx) => {
    if (seg.end > targetRange.start && seg.start < targetRange.end) {
      set.add(idx);
    }
  });

  return set;
}

/**
 * Phân tích 1 khối Markdown của 1 câu (hỗ trợ cả heading cấp ## lẫn ### cho 1. / 2. / 3.)
 * Lưu ý: KHÔNG dùng cờ `m` cùng `$` để tránh bị ngắt sớm ở dòng trống ngay sau tiêu đề!
 */
function parseSingleSentenceBlock(rawBlock = '') {
  const text = String(rawBlock || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return null;

  const sec1Match = text.match(
    /(?:^|\n)[ \t]*#{1,4}\s*1\.[^\n]*\n([\s\S]*?)(?=\n[ \t]*#{1,4}\s*2\.|$)/i
  );
  const sec2Match = text.match(
    /(?:^|\n)[ \t]*#{1,4}\s*2\.[^\n]*\n([\s\S]*?)(?=\n[ \t]*#{1,4}\s*3\.|$)/i
  );
  const sec3Match = text.match(
    /(?:^|\n)[ \t]*#{1,4}\s*3\.[^\n]*\n([\s\S]*)$/i
  );

  const sec1 = sec1Match ? sec1Match[1] : text;
  const sec2 = sec2Match ? sec2Match[1] : '';
  const sec3 = sec3Match ? sec3Match[1] : '';

  const origMatch = sec1.match(
    /(?:^|\n)[ \t]*(?:[-•*]\s+)?(?:\*\*)?Câu\s*gốc\s*:?(?:\*\*)?\s*:?\s*(.+)/i
  );
  const transMatch = sec1.match(
    /(?:^|\n)[ \t]*(?:[-•*]\s+)?(?:\*\*)?Dịch\s*nghĩa\s*:?(?:\*\*)?\s*:?\s*(.+)/i
  );

  const sentence = origMatch ? origMatch[1].trim() : '';
  const translation = transMatch ? transMatch[1].trim() : '';

  if (!sentence) return null;

  // Parse mục 2: Cấu trúc câu
  const chunks = [];
  sec2.split('\n').forEach((line) => {
    const t = line.trim();
    if (!t || /^---+$/.test(t)) return;
    const m = t.match(/^(?:[-•*]\s+)?(\*\*)?`?\[([^\]]+)\]`?(\*\*)?\s*(.+)$/);
    if (!m) return;
    const role = m[2].trim();
    const isMain = Boolean(m[1]) || /vị\s*ngữ\s*chính/i.test(role);
    const rest = m[4].trim();
    const splitMatch = rest.match(/^(.+?)\s+[—–-]\s+(.+)$/);
    chunks.push({
      role,
      jp: splitMatch ? splitMatch[1].trim() : rest,
      meaning: splitMatch ? splitMatch[2].trim() : '',
      isMain
    });
  });

  // Parse mục 3: Bảng Từ loại & Ghi chú
  const tokens = [];
  const notes = [];
  const sec3Lines = sec3.split('\n');
  let inNotes = false;

  for (let i = 0; i < sec3Lines.length; i++) {
    const t = sec3Lines[i].trim();
    if (!t || /^---+$/.test(t)) continue;

    if (/^\*\*Điểm\s*ngữ\s*pháp|^\*\*Lưu\s*ý|^\*\*Sắc\s*thái/i.test(t)) {
      inNotes = true;
      continue;
    }

    if (!inNotes && t.includes('|')) {
      const cells = t
        .replace(/^\||\|$/g, '')
        .split('|')
        .map((c) => c.trim());
      if (cells.length >= 4) {
        const isSep = cells.every((c) => /^:?-{2,}:?$/.test(c));
        const isHeader = /từ\s*\/?\s*cụm/i.test(cells[0]);
        if (!isSep && !isHeader) {
          tokens.push({
            word: cells[0],
            reading: cells[1],
            pos: cells[2],
            meaning: cells[3]
          });
        }
      }
      continue;
    }

    if (inNotes || /^[-•*]\s+/.test(t)) {
      inNotes = true;
      notes.push(t.replace(/^[-•*]\s+/, '').trim());
    }
  }

  return { sentence, translation, chunks, tokens, notes };
}

/**
 * Bóc tách văn bản dán từ AI thành danh sách 1 hoặc nhiều câu:
 * - Hỗ trợ dán 1 câu (`## 1. Câu gốc & Dịch nghĩa ...`)
 * - Hỗ trợ dán liền lúc nhiều câu (`## Câu 1` / `## Câu 2` với `### 1. / ### 2. / ### 3.`)
 * - Hỗ trợ dán nhiều khối `## 1. Câu gốc & Dịch nghĩa` nối tiếp nhau
 */
export function parseAISentenceMarkdownList(rawText = '') {
  const text = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return [];

  let rawBlocks = [];

  // Trường hợp 1: Có tiêu đề tách từng câu như "## Câu 1", "## Câu 2"...
  if (/^#{1,4}\s*Câu\s*\d+/im.test(text)) {
    rawBlocks = text
      .split(/(?=^#{1,4}\s*Câu\s*\d+)/im)
      .map((b) => b.trim())
      .filter(Boolean);
  } else {
    // Trường hợp 2: Có nhiều khối "## 1. Câu gốc & Dịch nghĩa" nối tiếp nhau
    const multiSec1 = text.match(/^#{1,4}\s*1\.\s*Câu\s*gốc/gim);
    if (multiSec1 && multiSec1.length > 1) {
      rawBlocks = text
        .split(/(?=^#{1,4}\s*1\.\s*Câu\s*gốc)/im)
        .map((b) => b.trim())
        .filter(Boolean);
    } else {
      rawBlocks = [text];
    }
  }

  const parsed = [];
  rawBlocks.forEach((block) => {
    const item = parseSingleSentenceBlock(block);
    if (item) parsed.push(item);
  });

  return parsed;
}