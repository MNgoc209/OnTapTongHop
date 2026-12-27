import {
  clampLevel,
  calcNextReviewAt,
  renderLevelOptions,
  escapeHTML,
  createId
} from '../../js/srs.js';
import { openIOModal, closeIOModal, showToast } from '../../js/ui.js';
import { getVocabList, saveVocabList } from './tuvung-data.js';

// Các giá trị "trống giả" AI hoặc file bảng hay điền khi không có nội dung
const EMPTY_PLACEHOLDER_RE =
  /^(?:-|—|–|―|\.{2,}|none|n\/a|null|không có|\(không có\)|chưa có|\(chưa có\)|không|\(không\)|なし|特になし|無し|×)$/i;

// 4 cột chi tiết thường chứa nhiều mục con dễ bị dính dòng khi xuất/copy từ CSV hoặc AI
const DETAIL_MULTILINE_FIELDS = ['extra', 'synonyms', 'antonyms', 'relatedGrammar'];

// Biểu thức nhận diện ranh giới mục bị dính dòng an toàn (bảo vệ Furigana & giải thích trong ngoặc)
const JP_START_RE = /^[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF々〜～]/;
const KANA_ONLY_RE = /^[\u3040-\u309F\u30A0-\u30FFー・\s]+$/;
const LATIN_LETTER_RE = /\p{Script=Latin}/u;
const LATIN_LOWER_RE = /^(?=\p{Script=Latin})\p{Ll}$/u;
const GRAMMAR_FORMULA_START_RE =
  /^(?:N\d?|V(?:-[\u3040-\u309F\u30A0-\u30FF]+)?|A(?:-[\u3040-\u309F]+|[いな])?|Adj)\s*\+/;

// Bảng ánh xạ tên cột linh hoạt (Tiếng Việt / Tiếng Anh / Tiếng Nhật / Mẫu AI)
const COLUMN_ALIASES = {
  kanji: [
    'kanji',
    'han tu',
    'hán tự',
    'chu han',
    'chữ hán',
    'tu vung',
    'từ vựng',
    'tu',
    'từ',
    'word',
    'vocab',
    'vocabulary',
    'expression',
    'front',
    'tieng nhat',
    'tiếng nhật',
    '漢字',
    '単語',
    '語彙',
    '日本語'
  ],
  reading: [
    'phien am',
    'phiên âm',
    'cach doc',
    'cách đọc',
    'am doc',
    'âm đọc',
    'doc',
    'đọc',
    'kana',
    'hiragana',
    'katakana',
    'furigana',
    'reading',
    'yomi',
    'yomikata',
    '読み',
    '読み方',
    'ふりがな'
  ],
  pos: [
    'loai tu',
    'loại từ',
    'tu loai',
    'từ loại',
    'pos',
    'part of speech',
    '品詞'
  ],
  meaning: [
    'nghia',
    'nghĩa',
    'y nghia',
    'ý nghĩa',
    'nghia tieng viet',
    'nghĩa tiếng việt',
    'tieng viet',
    'tiếng việt',
    'meaning',
    'definition',
    'back',
    'dich nghia',
    'dịch nghĩa',
    'giai nghia',
    'giải nghĩa',
    '意味'
  ],
  extra: [
    'cum tu hay dung',
    'cụm từ hay dùng',
    'cum tu thuong dung',
    'cụm từ thường dùng',
    'cum tu',
    'cụm từ',
    'collocation',
    'vi du',
    'ví dụ',
    'ghi chu',
    'ghi chú',
    'mo rong',
    'mở rộng',
    'extra',
    'note',
    'notes',
    'example',
    'examples',
    '例文',
    '用例'
  ],
  synonyms: [
    'dong nghia',
    'đồng nghĩa',
    'tu dong nghia',
    'từ đồng nghĩa',
    'synonym',
    'synonyms',
    '類義語',
    '同義語'
  ],
  antonyms: [
    'trai nghia',
    'trái nghĩa',
    'tu trai nghia',
    'từ trái nghĩa',
    'antonym',
    'antonyms',
    '対義語',
    '反意語'
  ],
  relatedGrammar: [
    'ngu phap lien quan',
    'ngữ pháp liên quan',
    'ngu phap',
    'ngữ pháp',
    'cau truc',
    'cấu trúc',
    'related grammar',
    'grammar',
    '関連文法',
    '文法'
  ],
  level: ['lv', 'level', 'cap do', 'cấp độ', 'レベル'],
  correctCount: ['dung', 'đúng', 'so lan dung', 'số lần đúng', 'correct', 'correctcount'],
  wrongCount: ['sai', 'so lan sai', 'số lần sai', 'wrong', 'wrongcount']
};

// Thứ tự 8 cột chuẩn khi bảng không khớp đủ tiêu đề
const DEFAULT_8_FIELDS = [
  'kanji',
  'reading',
  'pos',
  'meaning',
  'extra',
  'synonyms',
  'antonyms',
  'relatedGrammar'
];

// Định nghĩa cột dùng khi xuất Excel / CSV và tải file mẫu
const EXPORT_COLUMNS = [
  { key: 'kanji', header: 'Kanji' },
  { key: 'reading', header: 'Phiên âm' },
  { key: 'pos', header: 'Loại từ' },
  { key: 'meaning', header: 'Nghĩa' },
  { key: 'extra', header: 'Cụm từ hay dùng' },
  { key: 'synonyms', header: 'Đồng nghĩa' },
  { key: 'antonyms', header: 'Trái nghĩa' },
  { key: 'relatedGrammar', header: 'Ngữ pháp liên quan' },
  { key: 'level', header: 'Lv' },
  { key: 'correctCount', header: 'Số lần đúng' },
  { key: 'wrongCount', header: 'Số lần sai' }
];

/**
 * Bỏ dấu tiếng Việt để đối chiếu linh hoạt tên cột có dấu / không dấu
 */
function stripVietnameseTones(str = '') {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

/**
 * Đếm số dòng có nội dung thực (không tính các dòng trống phân cách)
 */
function countNonEmptyLines(text = '') {
  return String(text || '')
    .split('\n')
    .filter((line) => line.trim() !== '').length;
}

/**
 * Chuẩn hóa chuỗi tiêu đề cột để đối chiếu không phân biệt hoa/thường & ký hiệu thừa
 */
function normalizeHeaderKey(raw) {
  return String(raw || '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .replace(/[:：]+$/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Ánh xạ tên cột thô sang tên trường chuẩn của kho Từ vựng
 */
function mapHeaderToField(rawHeader) {
  const norm = normalizeHeaderKey(rawHeader);
  if (!norm) return null;
  const ascii = stripVietnameseTones(norm);

  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    if (aliases.includes(norm) || aliases.includes(ascii)) return field;
  }

  const withoutParen = norm.replace(/\s*[\(（][^\)\）]*[\)）]\s*/g, ' ').trim();
  const withoutParenAscii = stripVietnameseTones(withoutParen);
  if (withoutParen && withoutParen !== norm) {
    for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
      if (aliases.includes(withoutParen) || aliases.includes(withoutParenAscii)) {
        return field;
      }
    }
  }

  if (
    ascii.includes('ngu phap') ||
    ascii.includes('grammar') ||
    ascii.includes('cau truc') ||
    norm.includes('文法')
  ) {
    return 'relatedGrammar';
  }
  if (
    ascii.includes('dong nghia') ||
    ascii.includes('synonym') ||
    norm.includes('類義語') ||
    norm.includes('同義語')
  ) {
    return 'synonyms';
  }
  if (
    ascii.includes('trai nghia') ||
    ascii.includes('antonym') ||
    norm.includes('対義語') ||
    norm.includes('反意語')
  ) {
    return 'antonyms';
  }
  if (
    ascii.includes('cum tu') ||
    ascii.includes('collocation') ||
    ascii.includes('vi du') ||
    ascii.includes('ghi chu') ||
    ascii.includes('mo rong') ||
    ascii.includes('example') ||
    ascii.includes('note') ||
    ascii.includes('extra') ||
    norm.includes('例文') ||
    norm.includes('用例')
  ) {
    return 'extra';
  }
  if (
    ascii.includes('loai tu') ||
    ascii.includes('tu loai') ||
    ascii.includes('part of speech') ||
    ascii === 'pos' ||
    norm.includes('品詞')
  ) {
    return 'pos';
  }
  if (
    ascii.includes('phien am') ||
    ascii.includes('cach doc') ||
    ascii.includes('am doc') ||
    ascii.includes('kana') ||
    ascii.includes('hiragana') ||
    ascii.includes('katakana') ||
    ascii.includes('furigana') ||
    ascii.includes('reading') ||
    norm.includes('読み') ||
    norm.includes('ふりがな')
  ) {
    return 'reading';
  }
  if (
    ascii.includes('nghia') ||
    ascii.includes('meaning') ||
    ascii.includes('tieng viet') ||
    ascii.includes('definition') ||
    norm.includes('意味')
  ) {
    return 'meaning';
  }
  if (ascii.includes('so lan dung') || ascii.includes('correct')) {
    return 'correctCount';
  }
  if (ascii.includes('so lan sai') || ascii.includes('wrong')) {
    return 'wrongCount';
  }
  if (
    ascii.includes('cap do') ||
    ascii.includes('level') ||
    /^lv\b/.test(ascii) ||
    norm.includes('レベル')
  ) {
    return 'level';
  }
  if (
    ascii.includes('kanji') ||
    ascii.includes('han tu') ||
    ascii.includes('chu han') ||
    ascii.includes('tu vung') ||
    ascii.includes('tieng nhat') ||
    ascii.includes('vocab') ||
    ascii.includes('word') ||
    norm.includes('漢字') ||
    norm.includes('単語') ||
    norm.includes('語彙')
  ) {
    return 'kanji';
  }

  return null;
}

/**
 * Làm sạch nội dung 1 ô văn bản:
 * - Chuyển `<br>`, `<br/>`, `\\n` thành xuống dòng thật `\n`
 * - Gộp mọi cụm cách nhiều dòng (VD: `<br>\n\n<br>` tạo ra 3 dòng trống) về ĐÚNG 1 dòng trống (`a\n\nb`)
 * - Giữ nguyên xuống dòng đơn (`a\nb`) nếu nguồn chỉ cách 1 dòng
 * - Khôi phục `\|` thành `|`, bỏ dấu in đậm `**...**` và đưa các giá trị trống giả về `""`
 */
function cleanCellText(raw, { singleLine = false } = {}) {
  const text = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/\\r?\\n/g, '\n')
    .replace(/[ \t]*<br\s*\/?>[ \t]*/gi, '\n')
    .replace(/\\\|/g, '|')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/__([^_\n]+?)__/g, '$1');

  const trimmedLines = text.split('\n').map((line) => line.trim());

  if (singleLine) {
    const joined = trimmedLines
      .filter((line) => line !== '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    return !joined || EMPTY_PLACEHOLDER_RE.test(joined) ? '' : joined;
  }

  const normalized = trimmedLines
    .join('\n')
    .replace(/\n{2,}/g, '\n\n')
    .trim();

  if (!normalized || EMPTY_PLACEHOLDER_RE.test(normalized)) {
    return '';
  }
  return normalized;
}

/**
 * Tự tách các mục bị dính dòng trong 4 cột chi tiết (khi CSV/AI bị mất ký tự `\n`)
 * Bảo vệ tuyệt đối Furigana `(ひみつ)`, `機密(きみつ)情報(じょうほう)` và ví dụ trong ngoặc giải thích.
 */
function repairGluedSingleLine(line) {
  const src = String(line || '');
  if (!src) return { text: '', splits: 0 };

  const openStack = [];
  let out = '';
  let splits = 0;
  let seenSpace = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    out += ch;

    if (/\s/.test(ch)) {
      seenSpace = true;
      continue;
    }

    if (ch === '(' || ch === '（') {
      openStack.push(i);
      continue;
    }

    if (ch === ')' || ch === '）') {
      const openIdx = openStack.length > 0 ? openStack.pop() : -1;
      if (openIdx !== -1 && openStack.length === 0 && i + 1 < src.length) {
        const inner = src.slice(openIdx + 1, i);
        const isExplanationParen =
          !KANA_ONLY_RE.test(inner) && LATIN_LETTER_RE.test(inner);
        if (isExplanationParen) {
          const rest = src.slice(i + 1);
          if (JP_START_RE.test(rest) || GRAMMAR_FORMULA_START_RE.test(rest)) {
            out += '\n';
            splits++;
            seenSpace = false;
          }
        }
      }
      continue;
    }

    if (
      openStack.length === 0 &&
      seenSpace &&
      i > 0 &&
      i + 1 < src.length &&
      LATIN_LOWER_RE.test(ch) &&
      LATIN_LETTER_RE.test(src[i - 1])
    ) {
      const rest = src.slice(i + 1);
      if (JP_START_RE.test(rest) || GRAMMAR_FORMULA_START_RE.test(rest)) {
        out += '\n';
        splits++;
        seenSpace = false;
      }
    }
  }

  return { text: out, splits };
}

function repairGluedText(rawText) {
  const text = String(rawText || '');
  if (!text) return { text: '', splits: 0 };

  let totalSplits = 0;
  const fixedLines = text.split('\n').map((line) => {
    const res = repairGluedSingleLine(line);
    totalSplits += res.splits;
    return res.text;
  });

  return {
    text: fixedLines.join('\n'),
    splits: totalSplits
  };
}

/**
 * Áp dụng tách dòng dính cho danh sách bản ghi nháp (trả về bản sao mới & tổng số chỗ đã tách)
 */
function applyAutoSplitToDrafts(drafts, enabled = true) {
  if (!enabled) {
    return { items: drafts.map((d) => ({ ...d })), repairedSplits: 0 };
  }

  let repairedSplits = 0;
  const items = drafts.map((d) => {
    const copy = { ...d };
    DETAIL_MULTILINE_FIELDS.forEach((field) => {
      if (!copy[field]) return;
      const res = repairGluedText(copy[field]);
      copy[field] = res.text;
      repairedSplits += res.splits;
    });
    return copy;
  });

  return { items, repairedSplits };
}

/**
 * Tạo khóa nhận diện trùng từ (dựa trên Kanji + Phiên âm không phân biệt hoa/thường)
 */
function buildVocabDedupKey(kanji, reading) {
  const k = String(kanji || '').trim().toLowerCase();
  const r = String(reading || '').trim().toLowerCase();
  return `${k}|${r}`;
}

/**
 * Kiểm tra các từ đã có trong kho có bị lệch thứ tự so với quy tắc "cuối file lên đầu" không.
 * Chỉ đối chiếu trên tập các từ trùng khớp trong file (giữ nguyên vị trí các từ tạo lẻ từ form).
 */
function analyzeVocabOrderMismatch(drafts, existingList) {
  const keyToIndex = new Map();
  existingList.forEach((item, idx) => {
    const key = buildVocabDedupKey(item.kanji, item.reading);
    if (key && !keyToIndex.has(key)) {
      keyToIndex.set(key, idx);
    }
  });

  const seenFileKeys = new Set();
  const matchedKeysInFileOrder = [];
  drafts.forEach((d) => {
    const key = buildVocabDedupKey(d.kanji, d.reading);
    if (!key || seenFileKeys.has(key)) return;
    seenFileKeys.add(key);
    if (keyToIndex.has(key)) {
      matchedKeysInFileOrder.push(key);
    }
  });

  if (matchedKeysInFileOrder.length < 2) {
    return { misplacedCount: 0, matchedCount: matchedKeysInFileOrder.length };
  }

  const expectedKeysOrder = [...matchedKeysInFileOrder].reverse();
  const slots = matchedKeysInFileOrder
    .map((k) => keyToIndex.get(k))
    .sort((a, b) => a - b);

  let misplacedCount = 0;
  for (let i = 0; i < slots.length; i++) {
    const curItem = existingList[slots[i]];
    const expectedItem = existingList[keyToIndex.get(expectedKeysOrder[i])];
    if (curItem !== expectedItem) {
      misplacedCount++;
    }
  }

  return { misplacedCount, matchedCount: matchedKeysInFileOrder.length };
}

/**
 * Hợp nhất danh sách từ vựng mới vào kho hiện tại theo chế độ xử lý trùng:
 * - Quy tắc thứ tự: từ mới (nhập file hoặc dán mẫu AI) đẩy lên đầu (cuối file lên đầu: a, b, c -> c, b, a)
 * - Khi bật syncOrder (chế độ skip / update): tự kiểm tra & sắp lại thứ tự các từ trùng bị lệch (VD: c, b, a, d -> d, c, b, a)
 *   nhưng vẫn giữ nguyên 100% Lv, lịch SRS, số lần đúng/sai, chip liên kết & vị trí các từ không có trong file.
 * - 'skip': Bỏ qua nội dung từ trùng (vẫn sắp lại thứ tự nếu lệch)
 * - 'update': Cập nhật 8 cột nội dung cho từ trùng, GIỮ NGUYÊN Lv, lịch SRS, thống kê & chip liên kết thủ công
 * - 'keep': Vẫn thêm mới dù trùng
 */
function commitVocabDrafts(
  drafts,
  {
    duplicateMode = 'skip',
    defaultLevel = 0,
    preserveBackupMeta = false,
    syncOrder = true
  } = {}
) {
  const existingList = getVocabList().map((item) => ({ ...item }));
  const keyToRef = new Map();
  const keyToExistingIndex = new Map();
  const usedIds = new Set();

  existingList.forEach((item, idx) => {
    if (item.id) usedIds.add(item.id);
    const key = buildVocabDedupKey(item.kanji, item.reading);
    if (key && !keyToRef.has(key)) {
      keyToRef.set(key, item);
      keyToExistingIndex.set(key, idx);
    }
  });

  const seenFileKeys = new Set();
  const matchedKeysInFileOrder = [];
  drafts.forEach((d) => {
    const key = buildVocabDedupKey(d.kanji, d.reading);
    if (!key || seenFileKeys.has(key)) return;
    seenFileKeys.add(key);
    if (keyToExistingIndex.has(key)) {
      matchedKeysInFileOrder.push(key);
    }
  });

  const prependedItems = [];
  let added = 0;
  let updated = 0;
  let skipped = 0;

  drafts.forEach((d) => {
    const key = buildVocabDedupKey(d.kanji, d.reading);
    const existingRef = key ? keyToRef.get(key) : undefined;
    const isDup = Boolean(existingRef);

    if (isDup && duplicateMode === 'skip') {
      skipped++;
      return;
    }

    if (isDup && duplicateMode === 'update') {
      existingRef.kanji = d.kanji || existingRef.kanji;
      existingRef.reading = d.reading || existingRef.reading;
      existingRef.pos = d.pos || existingRef.pos;
      existingRef.meaning = d.meaning || existingRef.meaning;
      existingRef.extra = d.extra || existingRef.extra;
      existingRef.synonyms = d.synonyms || existingRef.synonyms;
      existingRef.antonyms = d.antonyms || existingRef.antonyms;
      existingRef.relatedGrammar = d.relatedGrammar || existingRef.relatedGrammar;
      updated++;
      return;
    }

    const lv =
      d.level !== null && d.level !== undefined
        ? clampLevel(d.level)
        : clampLevel(defaultLevel);
    const assignedId =
      preserveBackupMeta && d.id && !usedIds.has(d.id) ? d.id : createId('tv');
    usedIds.add(assignedId);

    const newItem = {
      id: assignedId,
      kanji: d.kanji || '',
      reading: d.reading || '',
      pos: d.pos || '',
      meaning: d.meaning || '',
      extra: d.extra || '',
      synonyms: d.synonyms || '',
      synonymIds: preserveBackupMeta && Array.isArray(d.synonymIds) ? d.synonymIds : [],
      antonyms: d.antonyms || '',
      antonymIds: preserveBackupMeta && Array.isArray(d.antonymIds) ? d.antonymIds : [],
      relatedGrammar: d.relatedGrammar || '',
      relatedGrammarIds:
        preserveBackupMeta && Array.isArray(d.relatedGrammarIds)
          ? d.relatedGrammarIds
          : [],
      level: lv,
      nextReviewAt:
        preserveBackupMeta && Number.isFinite(d.nextReviewAt)
          ? d.nextReviewAt
          : calcNextReviewAt(lv),
      correctCount: Number.isFinite(d.correctCount) ? d.correctCount : 0,
      wrongCount: Number.isFinite(d.wrongCount) ? d.wrongCount : 0
    };

    prependedItems.unshift(newItem);
    if (key && !keyToRef.has(key)) {
      keyToRef.set(key, newItem);
    }
    added++;
  });

  let reordered = 0;
  if (syncOrder && duplicateMode !== 'keep' && matchedKeysInFileOrder.length >= 2) {
    const expectedKeysOrder = [...matchedKeysInFileOrder].reverse();
    const slots = matchedKeysInFileOrder
      .map((k) => keyToExistingIndex.get(k))
      .sort((a, b) => a - b);
    const itemByMatchedKey = new Map(
      matchedKeysInFileOrder.map((k) => [k, existingList[keyToExistingIndex.get(k)]])
    );

    for (let i = 0; i < slots.length; i++) {
      if (existingList[slots[i]] !== itemByMatchedKey.get(expectedKeysOrder[i])) {
        reordered++;
      }
    }

    if (reordered > 0) {
      slots.forEach((slotIdx, i) => {
        existingList[slotIdx] = itemByMatchedKey.get(expectedKeysOrder[i]);
      });
    }
  }

  const nextList = [...prependedItems, ...existingList];
  saveVocabList(nextList);
  return { added, updated, skipped, reordered, total: nextList.length };
}

/**
 * Tách 1 dòng theo dấu `|` nhưng KHÔNG tách khi gặp `\|` đã escape
 */
function splitUnescapedPipes(line) {
  const parts = [];
  let buf = '';
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && line[i + 1] === '|') {
      buf += '\\|';
      i++;
      continue;
    }
    if (ch === '|') {
      parts.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  parts.push(buf);
  return parts;
}

/**
 * Tách 1 dòng tiêu đề bảng Markdown (bỏ dấu `|` đầu và cuối nếu có)
 */
function splitSimplePipeLine(line) {
  let trimmed = String(line || '').trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) {
    trimmed = trimmed.slice(0, -1);
  }
  return splitUnescapedPipes(trimmed).map((cell) => cell.trim());
}

/**
 * Kiểm tra 1 dòng có phải dòng phân cách bảng Markdown (|---|---|...) hay không
 */
function isMarkdownSeparatorLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitSimplePipeLine(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

/**
 * Chuyển 1 mảng ô + ánh xạ cột thành bản ghi Từ vựng chuẩn hóa
 */
function rowCellsToVocabDraft(cells, fieldByCol, sourceIndex) {
  const draft = {
    kanji: '',
    reading: '',
    pos: '',
    meaning: '',
    extra: '',
    synonyms: '',
    antonyms: '',
    relatedGrammar: '',
    level: null,
    correctCount: 0,
    wrongCount: 0,
    _rowNum: sourceIndex
  };

  fieldByCol.forEach((field, colIdx) => {
    if (!field || colIdx >= cells.length) return;
    const rawVal = cells[colIdx];
    if (field === 'level') {
      const cleaned = cleanCellText(rawVal, { singleLine: true }).replace(/^lv\.?\s*/i, '');
      const parsed = parseInt(cleaned, 10);
      if (!Number.isNaN(parsed)) draft.level = clampLevel(parsed);
    } else if (field === 'correctCount' || field === 'wrongCount') {
      const parsed = parseInt(cleanCellText(rawVal, { singleLine: true }), 10);
      if (!Number.isNaN(parsed) && parsed >= 0) draft[field] = parsed;
    } else if (field === 'kanji' || field === 'reading' || field === 'pos') {
      const val = cleanCellText(rawVal, { singleLine: true });
      if (val && !draft[field]) draft[field] = val;
    } else {
      const val = cleanCellText(rawVal, { singleLine: false });
      if (val) {
        draft[field] = draft[field] ? `${draft[field]}\n${val}` : val;
      }
    }
  });

  return draft;
}

/**
 * 1. BỘ ĐỌC BẢNG MARKDOWN (Hỗ trợ ĐỒNG THỜI xuống dòng thật `\n`, `<br>`, `<br>\n\n<br>` & dòng trống giữa hàng)
 */
function parseMarkdownVocabTables(rawText) {
  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
  const drafts = [];
  let i = 0;

  while (i < lines.length - 1) {
    if (!lines[i].includes('|') || !isMarkdownSeparatorLine(lines[i + 1])) {
      i++;
      continue;
    }

    const headerCells = splitSimplePipeLine(lines[i]);
    const numCols = headerCells.length;
    let fieldByCol = headerCells.map((h) => mapHeaderToField(h));
    const matchedCount = fieldByCol.filter(Boolean).length;

    if (matchedCount < 2) {
      if (numCols === 8) {
        fieldByCol = [...DEFAULT_8_FIELDS];
      } else {
        i += 2;
        continue;
      }
    }

    const hasOuterPipes = lines[i].trim().startsWith('|');
    i += 2;

    let currentCells = null;
    let rowCounter = 0;

    const flushCurrentRow = () => {
      if (!currentCells) return;
      if (currentCells.some((c) => String(c || '').trim() !== '')) {
        rowCounter++;
        drafts.push(rowCellsToVocabDraft(currentCells, fieldByCol, rowCounter));
      }
      currentCells = null;
    };

    while (i < lines.length) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      if (!currentCells) {
        if (!trimmed) {
          let nextIdx = i + 1;
          while (nextIdx < lines.length && !lines[nextIdx].trim()) {
            nextIdx++;
          }
          const nextTrimmed = nextIdx < lines.length ? lines[nextIdx].trim() : '';
          const isNextNewTable =
            nextIdx + 1 < lines.length &&
            nextTrimmed.includes('|') &&
            isMarkdownSeparatorLine(lines[nextIdx + 1]);
          if (
            nextTrimmed &&
            !isNextNewTable &&
            (hasOuterPipes ? nextTrimmed.startsWith('|') : nextTrimmed.includes('|'))
          ) {
            i = nextIdx;
            continue;
          }
          i++;
          break;
        }
        if (isMarkdownSeparatorLine(trimmed)) {
          i++;
          continue;
        }
        if (
          i + 1 < lines.length &&
          trimmed.includes('|') &&
          isMarkdownSeparatorLine(lines[i + 1])
        ) {
          break;
        }
        if (hasOuterPipes && !trimmed.startsWith('|')) {
          break;
        }
        if (!hasOuterPipes && !trimmed.includes('|')) {
          break;
        }

        let content = trimmed;
        if (content.startsWith('|')) content = content.slice(1);
        const parts = splitUnescapedPipes(content);

        if (parts.length > numCols && parts[numCols].trim() === '') {
          currentCells = parts.slice(0, numCols);
          flushCurrentRow();
          i++;
          continue;
        }

        if (!hasOuterPipes && parts.length === numCols) {
          currentCells = parts.slice(0, numCols);
          flushCurrentRow();
          i++;
          continue;
        }

        currentCells = parts.slice(0, numCols);
        i++;
        continue;
      }

      if (
        /^#{1,6}\s+/.test(trimmed) ||
        /^phần\s+\d+\s*[:：]/i.test(trimmed) ||
        (i + 1 < lines.length &&
          trimmed.includes('|') &&
          isMarkdownSeparatorLine(lines[i + 1]))
      ) {
        flushCurrentRow();
        break;
      }

      if (currentCells.length >= numCols && hasOuterPipes && trimmed.startsWith('|')) {
        flushCurrentRow();
        continue;
      }

      const parts = splitUnescapedPipes(rawLine);
      const lastIdx = currentCells.length - 1;
      if (parts[0] !== '' || parts.length === 1) {
        currentCells[lastIdx] = currentCells[lastIdx]
          ? `${currentCells[lastIdx]}\n${parts[0]}`
          : parts[0];
      }

      let closedByTrailingPipe = false;
      for (let p = 1; p < parts.length; p++) {
        if (currentCells.length < numCols) {
          currentCells.push(parts[p]);
        } else if (parts[p].trim() === '') {
          closedByTrailingPipe = true;
        } else {
          currentCells[numCols - 1] += ` | ${parts[p]}`;
        }
      }

      i++;
      if (closedByTrailingPipe) {
        flushCurrentRow();
      }
    }

    flushCurrentRow();
  }

  return drafts;
}

/**
 * Bộ phân tích văn bản phân tách theo dấu (CSV / TSV) hỗ trợ chuẩn ngoặc kép & nhiều dòng trong ô
 */
function parseDelimitedText(rawText, delimiter) {
  const text = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"' && cell.trim() === '') {
      cell = '';
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/**
 * Tự nhận diện dấu phân cách CSV (`,` phẩy, `;` chấm phẩy từ Excel tiếng Việt, hoặc `\t` Tab)
 */
function detectCSVDelimiter(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const candidates = [',', ';', '\t'];
  const lineCounts = [];
  let cur = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false;

  for (let i = 0; i < text.length && lineCounts.length < 8; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === '\n') {
        if (cur[','] || cur[';'] || cur['\t']) {
          lineCounts.push(cur);
        }
        cur = { ',': 0, ';': 0, '\t': 0 };
      } else if (ch === ',' || ch === ';' || ch === '\t') {
        cur[ch]++;
      }
    }
  }
  if (cur[','] || cur[';'] || cur['\t']) {
    lineCounts.push(cur);
  }

  const scores = { ',': 0, ';': 0, '\t': 0 };
  candidates.forEach((sep) => {
    const valid = lineCounts.filter((c) => c[sep] > 0);
    if (valid.length === 0) return;
    const total = valid.reduce((sum, c) => sum + c[sep], 0);
    scores[sep] = total + valid.length * 2;
  });

  if (scores['\t'] > scores[','] && scores['\t'] >= scores[';']) return '\t';
  if (scores[';'] > scores[',']) return ';';
  return ',';
}

/**
 * Bộ đọc CSV thông minh (tự nhận diện `,` / `;` / `\t` & hỗ trợ ô nhiều dòng trong ngoặc kép)
 */
function parseCSVText(rawText) {
  const delimiter = detectCSVDelimiter(rawText);
  const rows = parseDelimitedText(rawText, delimiter);
  return { rows, delimiter };
}

/**
 * Đọc tệp văn bản thông minh (tự nhận diện BOM UTF-16LE / UTF-16BE / UTF-8)
 */
async function readFileAsTextSmart(file) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * 2. BỘ ĐỌC BẢNG TAB (TSV) — Khi copy bảng từ Laptop / Excel / Google Sheets
 */
function parseTSVVocab(rawText) {
  const str = String(rawText || '');
  if (!str.includes('\t')) return [];
  const rawRows = parseDelimitedText(str, '\t').filter((r) =>
    r.some((c) => String(c || '').trim() !== '')
  );
  if (rawRows.length === 0) return [];

  let headerIdx = -1;
  let fieldByCol = null;
  for (let r = 0; r < Math.min(rawRows.length, 6); r++) {
    if (rawRows[r].length < 2) continue;
    const mapped = rawRows[r].map((h) => mapHeaderToField(h));
    if (mapped.filter(Boolean).length >= 2) {
      headerIdx = r;
      fieldByCol = mapped;
      break;
    }
  }

  let dataRows;
  if (headerIdx !== -1) {
    dataRows = rawRows.slice(headerIdx + 1);
  } else {
    const tabRowCount = rawRows.filter((r) => r.length >= 2).length;
    if (tabRowCount < Math.ceil(rawRows.length / 2)) return [];
    const maxCols = Math.max(...rawRows.map((r) => r.length));
    if (maxCols < 2) return [];
    if (maxCols === 2) fieldByCol = ['kanji', 'meaning'];
    else if (maxCols === 3) fieldByCol = ['kanji', 'reading', 'meaning'];
    else fieldByCol = DEFAULT_8_FIELDS.slice(0, maxCols);
    dataRows = rawRows;
  }

  const numCols = fieldByCol.length;
  const mergedRows = [];
  for (const r of dataRows) {
    if (r.length >= numCols) {
      mergedRows.push(r.slice(0, numCols));
    } else if (
      mergedRows.length > 0 &&
      r.length === 1 &&
      mergedRows[mergedRows.length - 1].length > 0
    ) {
      const prev = mergedRows[mergedRows.length - 1];
      prev[prev.length - 1] = `${prev[prev.length - 1]}\n${r[0]}`;
    } else if (
      mergedRows.length > 0 &&
      mergedRows[mergedRows.length - 1].length < numCols
    ) {
      const prev = mergedRows[mergedRows.length - 1];
      prev[prev.length - 1] = `${prev[prev.length - 1]}\n${r[0]}`;
      for (let k = 1; k < r.length; k++) {
        if (prev.length < numCols) prev.push(r[k]);
        else prev[numCols - 1] += `\t${r[k]}`;
      }
    } else if (r.length >= 2) {
      mergedRows.push([...r]);
    }
  }

  return mergedRows.map((cells, idx) => rowCellsToVocabDraft(cells, fieldByCol, idx + 1));
}

/**
 * 3. BỘ ĐỌC DỮ LIỆU CSV DÁN TRỰC TIẾP TỪ AI (hỗ trợ cả khối ```csv ... ``` lẫn chữ thừa xung quanh)
 */
function parseCSVVocabFromAI(rawText) {
  const str = String(rawText || '').replace(/\r\n?/g, '\n');
  if (!str.includes(',') && !str.includes(';')) return [];

  const candidates = [];
  const fenceRe = /```(?:csv|tsv|txt|text)?\s*\n([\s\S]*?)```/gi;
  let match;
  while ((match = fenceRe.exec(str)) !== null) {
    if (match[1] && match[1].trim()) {
      candidates.push(match[1]);
    }
  }
  candidates.push(str);

  for (const candidate of candidates) {
    const cleanedCandidate = candidate
      .split('\n')
      .filter((line) => !/^\s*```/.test(line))
      .join('\n');

    const { rows } = parseCSVText(cleanedCandidate);
    const nonEmpty = rows.filter(
      (r) => Array.isArray(r) && r.some((c) => String(c || '').trim() !== '')
    );
    if (nonEmpty.length < 2) continue;

    let headerIdx = -1;
    let fieldByCol = null;
    for (let r = 0; r < Math.min(nonEmpty.length, 15); r++) {
      if (nonEmpty[r].length < 2) continue;
      const mapped = nonEmpty[r].map((h) => mapHeaderToField(h));
      const matched = mapped.filter(Boolean).length;
      const hasCore =
        mapped.includes('kanji') || mapped.includes('reading') || mapped.includes('meaning');
      if (matched >= 2 && hasCore) {
        headerIdx = r;
        fieldByCol = mapped;
        break;
      }
    }

    if (headerIdx === -1) continue;

    const drafts = [];
    for (let r = headerIdx + 1; r < nonEmpty.length; r++) {
      const row = nonEmpty[r];
      if (row.length < 2) continue;
      drafts.push(rowCellsToVocabDraft(row, fieldByCol, drafts.length + 1));
    }

    if (drafts.length > 0) {
      return drafts;
    }
  }

  return [];
}

/**
 * 4. BỘ ĐỌC DẠNG KHỐI (`### Kanji` + `- **Phiên âm:** ...`)
 */
function parseBlockVocab(rawText) {
  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
  const blocks = [];
  let current = null;
  let activeField = null;

  const pushCurrent = () => {
    if (!current) return;
    if (current._hasAnyField) {
      blocks.push(current);
    }
    current = null;
    activeField = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    const headingMatch = trimmed.match(/^#{2,4}\s+(.+)$/);
    if (headingMatch) {
      pushCurrent();
      const title = headingMatch[1]
        .replace(/\*\*|__|`/g, '')
        .replace(/^(?:từ\s*)?\d+\s*[.):\-]\s*/i, '')
        .trim();

      let kanji = title;
      let reading = '';
      const krMatch = title.match(
        /^(.+?)\s*[\(（]([\u3040-\u309f\u30a0-\u30ffー・\s]+)[\)）]\s*$/
      );
      if (krMatch) {
        kanji = krMatch[1].trim();
        reading = krMatch[2].trim();
      }

      current = {
        kanji: cleanCellText(kanji, { singleLine: true }),
        reading: cleanCellText(reading, { singleLine: true }),
        pos: '',
        meaning: '',
        extra: '',
        synonyms: '',
        antonyms: '',
        relatedGrammar: '',
        level: null,
        correctCount: 0,
        wrongCount: 0,
        _hasAnyField: false,
        _rowNum: blocks.length + 1
      };
      activeField = null;
      continue;
    }

    if (!current) continue;
    if (!trimmed || /^---+$/.test(trimmed)) continue;

    const labelMatch = trimmed.match(
      /^(?:[-•*]\s+)?(?:\*\*)?([^:\n：]{1,40}?)(?:\*\*)?\s*[:：]\s*(.*)$/
    );
    if (labelMatch) {
      const mapped = mapHeaderToField(labelMatch[1]);
      if (mapped) {
        activeField = mapped;
        current._hasAnyField = true;
        const val = cleanCellText(labelMatch[2], {
          singleLine: mapped === 'kanji' || mapped === 'reading' || mapped === 'pos'
        });
        if (mapped === 'level') {
          const parsed = parseInt(val.replace(/^lv\.?\s*/i, ''), 10);
          if (!Number.isNaN(parsed)) current.level = clampLevel(parsed);
        } else if (val) {
          current[mapped] = current[mapped] ? `${current[mapped]}\n${val}` : val;
        }
        continue;
      }
    }

    if (activeField && activeField !== 'level') {
      const subText = cleanCellText(trimmed.replace(/^[-•*]\s+/, ''), { singleLine: true });
      if (subText) {
        current[activeField] = current[activeField]
          ? `${current[activeField]}\n${subText}`
          : subText;
      }
    }
  }

  pushCurrent();
  return blocks;
}

/**
 * Hàm tổng phân tích văn bản dán từ AI (tự nhận diện 4 định dạng: Markdown, Khối ###, Tab, CSV)
 */
export function parseAIVocabText(rawText, { autoSplitGlued = true } = {}) {
  const text = String(rawText || '').trim();
  if (!text) {
    return { format: null, formatLabel: '', items: [], errors: [], repairedSplits: 0 };
  }

  let rawDrafts = [];
  let format = null;
  let formatLabel = '';

  const mdDrafts = parseMarkdownVocabTables(text);
  if (mdDrafts.length > 0) {
    rawDrafts = mdDrafts;
    format = 'markdown';
    formatLabel = '📑 Bảng Markdown';
  }

  if (rawDrafts.length === 0) {
    const blockDrafts = parseBlockVocab(text);
    if (blockDrafts.length > 0) {
      rawDrafts = blockDrafts;
      format = 'block';
      formatLabel = '📝 Dạng khối (###)';
    }
  }

  if (rawDrafts.length === 0) {
    const tsvDrafts = parseTSVVocab(text);
    if (tsvDrafts.length > 0) {
      rawDrafts = tsvDrafts;
      format = 'tsv';
      formatLabel = '📊 Bảng Tab (Excel/Laptop)';
    }
  }

  if (rawDrafts.length === 0) {
    const csvDrafts = parseCSVVocabFromAI(text);
    if (csvDrafts.length > 0) {
      rawDrafts = csvDrafts;
      format = 'csv';
      formatLabel = '📄 Dữ liệu CSV';
    }
  }

  const { items: processedDrafts, repairedSplits } = applyAutoSplitToDrafts(
    rawDrafts,
    autoSplitGlued
  );

  const items = [];
  const errors = [];

  processedDrafts.forEach((d, idx) => {
    const rowNo = d._rowNum || idx + 1;
    if (!d.kanji && !d.reading) {
      errors.push(`Mục #${rowNo}: Thiếu cả Kanji lẫn Phiên âm.`);
      return;
    }
    if (!d.meaning) {
      errors.push(`Mục #${rowNo} (${d.kanji || d.reading}): Thiếu cột Nghĩa.`);
      return;
    }
    items.push(d);
  });

  return { format, formatLabel, items, errors, repairedSplits };
}

/**
 * Phân tích bảng 2 chiều (từ file CSV / Excel) thành danh sách bản ghi Từ vựng
 */
function parseMatrixRows(matrix) {
  if (!Array.isArray(matrix) || matrix.length === 0) {
    return { items: [], errors: ['Tệp không có dữ liệu.'], detectedHeaders: [] };
  }

  const nonEmpty = matrix.filter(
    (row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== '')
  );
  if (nonEmpty.length === 0) {
    return { items: [], errors: ['Tệp không có dòng dữ liệu nào.'], detectedHeaders: [] };
  }

  let headerIdx = -1;
  let fieldByCol = null;
  for (let r = 0; r < Math.min(nonEmpty.length, 5); r++) {
    const mapped = nonEmpty[r].map((h) => mapHeaderToField(h));
    if (mapped.filter(Boolean).length >= 2) {
      headerIdx = r;
      fieldByCol = mapped;
      break;
    }
  }

  let bodyRows;
  let detectedHeaders = [];
  if (headerIdx !== -1) {
    bodyRows = nonEmpty.slice(headerIdx + 1);
    detectedHeaders = nonEmpty[headerIdx].map((h, i) => ({
      raw: String(h ?? '').trim(),
      field: fieldByCol[i]
    }));
  } else {
    const colCount = Math.max(...nonEmpty.slice(0, 10).map((r) => r.length));
    if (colCount === 2) {
      fieldByCol = ['kanji', 'meaning'];
    } else if (colCount === 3) {
      fieldByCol = ['kanji', 'reading', 'meaning'];
    } else {
      fieldByCol = EXPORT_COLUMNS.map((c) => c.key).slice(0, colCount);
    }
    bodyRows = nonEmpty;
  }

  const items = [];
  const errors = [];

  bodyRows.forEach((row, idx) => {
    const rowNum = idx + (headerIdx !== -1 ? headerIdx + 2 : 1);
    const draft = rowCellsToVocabDraft(row, fieldByCol, rowNum);
    if (!draft.kanji && !draft.reading) {
      errors.push(`Dòng ${rowNum}: Thiếu cả Kanji lẫn Phiên âm.`);
      return;
    }
    if (!draft.meaning) {
      errors.push(`Dòng ${rowNum} (${draft.kanji || draft.reading}): Thiếu cột Nghĩa.`);
      return;
    }
    items.push(draft);
  });

  return { items, errors, detectedHeaders };
}

/**
 * Phân tích tệp JSON sao lưu (chấp nhận mảng trực tiếp hoặc gói `{ items: [...] }` / `{ vocab: [...] }`)
 */
function parseJSONBackup(rawText) {
  const parsed = JSON.parse(rawText);
  const arr = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.items)
      ? parsed.items
      : Array.isArray(parsed?.vocab)
        ? parsed.vocab
        : null;

  if (!arr) {
    return {
      items: [],
      errors: ['Tệp JSON không đúng định dạng danh sách từ vựng.'],
      isBackup: false
    };
  }

  const items = [];
  const errors = [];

  arr.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') {
      errors.push(`Mục #${idx + 1}: Dữ liệu không hợp lệ.`);
      return;
    }
    const kanji = cleanCellText(raw.kanji, { singleLine: true });
    const reading = cleanCellText(raw.reading, { singleLine: true });
    const meaning = cleanCellText(raw.meaning, { singleLine: false });

    if (!kanji && !reading) {
      errors.push(`Mục #${idx + 1}: Thiếu cả Kanji lẫn Phiên âm.`);
      return;
    }
    if (!meaning) {
      errors.push(`Mục #${idx + 1} (${kanji || reading}): Thiếu cột Nghĩa.`);
      return;
    }

    items.push({
      id: typeof raw.id === 'string' ? raw.id : null,
      kanji,
      reading,
      pos: cleanCellText(raw.pos, { singleLine: true }),
      meaning,
      extra: cleanCellText(raw.extra, { singleLine: false }),
      synonyms: cleanCellText(raw.synonyms, { singleLine: false }),
      synonymIds: Array.isArray(raw.synonymIds) ? raw.synonymIds : [],
      antonyms: cleanCellText(raw.antonyms, { singleLine: false }),
      antonymIds: Array.isArray(raw.antonymIds) ? raw.antonymIds : [],
      relatedGrammar: cleanCellText(raw.relatedGrammar, { singleLine: false }),
      relatedGrammarIds: Array.isArray(raw.relatedGrammarIds)
        ? raw.relatedGrammarIds
        : [],
      level: Number.isFinite(Number(raw.level)) ? clampLevel(raw.level) : null,
      nextReviewAt: Number.isFinite(raw.nextReviewAt) ? raw.nextReviewAt : null,
      correctCount: Number.isFinite(raw.correctCount) ? raw.correctCount : 0,
      wrongCount: Number.isFinite(raw.wrongCount) ? raw.wrongCount : 0
    });
  });

  return { items, errors, isBackup: true };
}

function getDateStamp() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 150);
}

function escapeCSVCell(val) {
  const str = String(val ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadVocabCSV(items, filename) {
  const headerLine = EXPORT_COLUMNS.map((c) => escapeCSVCell(c.header)).join(',');
  const dataLines = items.map((item) =>
    EXPORT_COLUMNS.map((c) => escapeCSVCell(item[c.key] ?? '')).join(',')
  );
  const csvContent = `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
  triggerDownload(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), filename);
}

function downloadVocabExcel(items, filename) {
  if (!window.XLSX) {
    showToast(
      '⚠️ Chưa tải được thư viện Excel (có thể đang offline). Hãy dùng xuất CSV hoặc JSON nhé!'
    );
    return false;
  }
  const rows = items.map((item) => {
    const obj = {};
    EXPORT_COLUMNS.forEach((col) => {
      obj[col.header] = item[col.key] ?? '';
    });
    return obj;
  });

  const ws = window.XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 14 },
    { wch: 16 },
    { wch: 24 },
    { wch: 36 },
    { wch: 40 },
    { wch: 34 },
    { wch: 30 },
    { wch: 36 },
    { wch: 6 },
    { wch: 11 },
    { wch: 11 }
  ];

  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'TuVung');
  window.XLSX.writeFile(wb, filename);
  return true;
}

function downloadVocabJSON(items, filename) {
  const payload = {
    app: 'OnTapTongHop',
    module: 'tuvung',
    exportedAt: new Date().toISOString(),
    count: items.length,
    items
  };
  triggerDownload(
    new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;'
    }),
    filename
  );
}

function downloadTemplate(ext) {
  const sample = [
    {
      kanji: '再放送',
      reading: 'さいほうそう',
      pos: 'Danh từ / Động từ nhóm 3',
      meaning: 'Phát sóng lại, chiếu lại',
      extra: 'ドラマを再放送する - phát sóng lại bộ phim',
      synonyms: 'リピート放送 - phát sóng lặp lại',
      antonyms: '初放送 - phát sóng lần đầu',
      relatedGrammar: 'N + を再放送する',
      level: 0,
      correctCount: 0,
      wrongCount: 0
    }
  ];

  if (ext === 'xlsx') {
    downloadVocabExcel(sample, 'mau-nhap-tu-vung.xlsx');
  } else {
    downloadVocabCSV(sample, 'mau-nhap-tu-vung.csv');
  }
}

export const VocabIO = {
  /**
   * 1. HỘP THOẠI DÁN MẪU AI TỪ VỰNG
   * Hỗ trợ 4 định dạng: Bảng Markdown, Dữ liệu CSV, Bảng Tab & Khối ###
   * Tự gộp gọn <br>/dòng trống thừa về đúng 1 dòng trống (a\n\nb) & tự tách dòng bị dính
   */
  openPasteAIModal(onImported = null) {
    const existingList = getVocabList();
    const existingKeys = new Set(
      existingList.map((v) => buildVocabDedupKey(v.kanji, v.reading))
    );

    let parsedState = {
      format: null,
      formatLabel: '',
      items: [],
      errors: [],
      repairedSplits: 0
    };

    const bodyHtml = `
      <div class="io-template-bar">
        <span>
          💡 <strong>Hỗ trợ 4 định dạng từ AI:</strong> Bảng Markdown (<code>|...|</code>), <strong>CSV</strong> (<code>Kanji,Phiên âm,...</code>), Bảng Tab và Khối <code>###</code> — tự gộp gọn dòng trống thừa về đúng 1 dòng &amp; tự tách dòng dính.
        </span>
      </div>

      <div class="form-field">
        <label class="form-label">
          <span>📋 Dán bảng / CSV từ vựng từ AI</span>
          <span class="form-hint">Markdown · CSV · Tab · Khối ###</span>
        </label>
        <textarea
          class="form-textarea gm-paste-textarea"
          id="tv-ai-paste-input"
          placeholder="Dán bảng Markdown | Kanji | Phiên âm | ... hoặc dữ liệu CSV Kanji,Phiên âm,Loại từ,Nghĩa,... vào đây..."
        ></textarea>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label">Khi trùng Kanji + Phiên âm</label>
          <select class="form-select" id="tv-ai-dup-mode">
            <option value="skip">Bỏ qua từ đã có trong kho</option>
            <option value="update">Cập nhật nội dung mới (giữ Lv &amp; chip liên kết)</option>
            <option value="keep">Vẫn thêm mới (cho phép trùng)</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">Cấp độ mặc định cho từ mới</label>
          <select class="form-select" id="tv-ai-default-lv" name="level">
            ${renderLevelOptions(0)}
          </select>
        </div>
      </div>

      <div class="quiz-option-row" style="margin: 0; gap: 10px 18px;">
        <label class="quiz-checkbox-label">
          <input type="checkbox" id="tv-ai-auto-split" checked />
          <span>✨ Tự tách các dòng bị dính trong ô (Cụm từ / Đồng-Trái nghĩa / Ngữ pháp)</span>
        </label>
        <label class="quiz-checkbox-label">
          <input type="checkbox" id="tv-ai-sync-order" checked />
          <span>🔀 Sắp lại thứ tự từ trùng theo bảng (cuối bảng lên đầu)</span>
        </label>
      </div>

      <div id="tv-ai-preview-area"></div>
    `;

    const footerHtml = `
      <button type="button" class="shell-secondary-btn" id="io-modal-cancel">Hủy</button>
      <button type="button" class="shell-action-btn" id="tv-ai-confirm-btn" disabled>
        💾 Nhập vào kho
      </button>
    `;

    openIOModal({
      title: '📋 Dán nhanh bảng / CSV Từ vựng từ AI',
      bodyHtml,
      footerHtml,
      afterRender: (bodyEl, footerEl) => {
        const textarea = bodyEl.querySelector('#tv-ai-paste-input');
        const dupSelect = bodyEl.querySelector('#tv-ai-dup-mode');
        const lvSelect = bodyEl.querySelector('#tv-ai-default-lv');
        const autoSplitCheckbox = bodyEl.querySelector('#tv-ai-auto-split');
        const syncOrderCheckbox = bodyEl.querySelector('#tv-ai-sync-order');
        const previewArea = bodyEl.querySelector('#tv-ai-preview-area');
        const confirmBtn = footerEl.querySelector('#tv-ai-confirm-btn');

        const renderPreview = () => {
          const raw = textarea.value;
          parsedState = parseAIVocabText(raw, {
            autoSplitGlued: autoSplitCheckbox.checked
          });

          if (!raw.trim()) {
            previewArea.innerHTML = '';
            confirmBtn.disabled = true;
            confirmBtn.textContent = '💾 Nhập vào kho';
            return;
          }

          const dupMode = dupSelect.value;
          const canSyncOrder = syncOrderCheckbox.checked && dupMode !== 'keep';
          syncOrderCheckbox.disabled = dupMode === 'keep';

          let dupCount = 0;
          const annotated = parsedState.items.map((item) => {
            const isDup = existingKeys.has(buildVocabDedupKey(item.kanji, item.reading));
            if (isDup) dupCount++;
            return { item, isDup };
          });

          const newCount = annotated.length - dupCount;
          const actionableCount = dupMode === 'skip' ? newCount : annotated.length;
          const orderInfo = canSyncOrder
            ? analyzeVocabOrderMismatch(parsedState.items, existingList)
            : { misplacedCount: 0, matchedCount: 0 };
          const hasOrderFix = orderInfo.misplacedCount > 0;

          if (annotated.length === 0) {
            previewArea.innerHTML = `
              <div class="io-stat-pills" style="margin-bottom: 8px;">
                <span class="io-stat-pill err">⚠️ Chưa nhận diện được từ vựng nào</span>
              </div>
              <div style="font-size: 0.82rem; color: var(--shell-text-muted); line-height: 1.5;">
                ${
                  parsedState.errors.length > 0
                    ? parsedState.errors
                        .slice(0, 4)
                        .map((e) => `<div>• ${escapeHTML(e)}</div>`)
                        .join('')
                    : 'Hãy dán bảng Markdown (<code>| Kanji | Phiên âm | ... |</code>), dữ liệu CSV (<code>Kanji,Phiên âm,Loại từ,Nghĩa,...</code>), hoặc dạng khối <code>### Từ vựng</code>.'
                }
              </div>
            `;
            confirmBtn.disabled = true;
            confirmBtn.textContent = '💾 Nhập vào kho';
            return;
          }

          const cardsHtml = annotated
            .slice(0, 12)
            .map(({ item, isDup }, idx) => {
              const tags = [];
              if (item.pos) tags.push(`🏷️ ${item.pos}`);
              if (item.extra) tags.push(`💡 Cụm từ (${countNonEmptyLines(item.extra)} dòng)`);
              if (item.synonyms) tags.push(`≈ Đồng nghĩa (${countNonEmptyLines(item.synonyms)} dòng)`);
              if (item.antonyms) tags.push(`⇄ Trái nghĩa (${countNonEmptyLines(item.antonyms)} dòng)`);
              if (item.relatedGrammar) {
                tags.push(`📘 Ngữ pháp (${countNonEmptyLines(item.relatedGrammar)} dòng)`);
              }

              const shortMeaning =
                item.meaning.length > 140
                  ? `${item.meaning.slice(0, 140)}…`
                  : item.meaning;

              const detailSections = [
                item.extra
                  ? `<div><strong>💡 Cụm từ:</strong><div class="multiline-text" style="font-size:0.8rem;margin-top:2px;">${escapeHTML(item.extra)}</div></div>`
                  : '',
                item.synonyms
                  ? `<div><strong>≈ Đồng nghĩa:</strong><div class="multiline-text" style="font-size:0.8rem;margin-top:2px;">${escapeHTML(item.synonyms)}</div></div>`
                  : '',
                item.antonyms
                  ? `<div><strong>⇄ Trái nghĩa:</strong><div class="multiline-text" style="font-size:0.8rem;margin-top:2px;">${escapeHTML(item.antonyms)}</div></div>`
                  : '',
                item.relatedGrammar
                  ? `<div><strong>📘 Ngữ pháp:</strong><div class="multiline-text" style="font-size:0.8rem;margin-top:2px;">${escapeHTML(item.relatedGrammar)}</div></div>`
                  : ''
              ].filter(Boolean);

              const openByDefault = annotated.length <= 2 && idx === 0 ? 'open' : '';

              return `
                <div class="gm-paste-preview-card">
                  <div class="gm-paste-preview-head">
                    <div>
                      <strong style="font-size: 0.98rem;">${escapeHTML(item.kanji || item.reading)}</strong>
                      ${
                        item.kanji && item.reading
                          ? `<span style="color: var(--shell-reading-color); font-weight: 700; margin-left: 6px; font-size: 0.86rem;">${escapeHTML(item.reading)}</span>`
                          : ''
                      }
                    </div>
                    ${
                      isDup
                        ? `<span class="io-stat-pill dup" style="padding: 2px 8px; font-size: 0.72rem;">Đã có trong kho</span>`
                        : `<span class="io-stat-pill ok" style="padding: 2px 8px; font-size: 0.72rem;">Mới</span>`
                    }
                  </div>
                  <div style="font-size: 0.84rem; color: var(--shell-text); margin-top: 4px; line-height: 1.45;">
                    ${escapeHTML(shortMeaning)}
                  </div>
                  ${
                    tags.length > 0
                      ? `<div class="gm-paste-preview-tags">${tags.map((t) => `<span class="gm-mini-tag">${escapeHTML(t)}</span>`).join('')}</div>`
                      : ''
                  }
                  ${
                    detailSections.length > 0
                      ? `
                    <details ${openByDefault} style="margin-top: 8px; padding-top: 6px; border-top: 1px dashed var(--shell-border);">
                      <summary style="cursor: pointer; font-size: 0.78rem; font-weight: 700; color: var(--shell-accent-strong); user-select: none;">
                        Xem chi tiết các dòng đã tách
                      </summary>
                      <div style="display: flex; flex-direction: column; gap: 6px; margin-top: 6px; color: var(--shell-text-muted);">
                        ${detailSections.join('')}
                      </div>
                    </details>
                  `
                      : ''
                  }
                </div>
              `;
            })
            .join('');

          const moreNote =
            annotated.length > 12
              ? `<div style="font-size: 0.78rem; color: var(--shell-text-muted); text-align: center; margin-top: 6px;">… và ${annotated.length - 12} từ nữa</div>`
              : '';

          const errorNote =
            parsedState.errors.length > 0
              ? `
                <div style="margin-top: 8px; font-size: 0.78rem; color: var(--timer-due-color); line-height: 1.45;">
                  ${parsedState.errors
                    .slice(0, 3)
                    .map((e) => `<div>• ${escapeHTML(e)}</div>`)
                    .join('')}
                </div>
              `
              : '';

          previewArea.innerHTML = `
            <div class="io-stat-pills" style="margin-bottom: 10px;">
              ${parsedState.formatLabel ? `<span class="io-stat-pill">${escapeHTML(parsedState.formatLabel)}</span>` : ''}
              <span class="io-stat-pill ok">✓ Hợp lệ: ${annotated.length} từ</span>
              ${dupCount > 0 ? `<span class="io-stat-pill dup">Trùng: ${dupCount} từ</span>` : ''}
              ${
                parsedState.repairedSplits > 0
                  ? `<span class="io-stat-pill ok">✨ Đã tự tách ${parsedState.repairedSplits} chỗ dính dòng</span>`
                  : ''
              }
              ${
                hasOrderFix
                  ? `<span class="io-stat-pill dup">🔀 Lệch thứ tự: ${orderInfo.misplacedCount} từ</span>`
                  : ''
              }
              ${
                parsedState.errors.length > 0
                  ? `<span class="io-stat-pill err">Lỗi: ${parsedState.errors.length}</span>`
                  : ''
              }
            </div>
            <div class="gm-paste-preview-list">${cardsHtml}</div>
            ${moreNote}
            ${errorNote}
          `;

          if (actionableCount === 0 && !hasOrderFix) {
            confirmBtn.disabled = true;
            confirmBtn.textContent = 'Không có thay đổi mới';
          } else {
            confirmBtn.disabled = false;
            if (actionableCount === 0 && hasOrderFix) {
              confirmBtn.textContent = `🔀 Sắp lại thứ tự ${orderInfo.misplacedCount} từ`;
            } else if (dupMode === 'update' && dupCount > 0) {
              confirmBtn.textContent = `💾 Thêm ${newCount} & cập nhật ${dupCount} từ`;
            } else {
              confirmBtn.textContent = hasOrderFix
                ? `💾 Nhập ${actionableCount} từ & sắp lại thứ tự`
                : `💾 Nhập ${actionableCount} từ vào kho`;
            }
          }
        };

        textarea.addEventListener('input', renderPreview);
        dupSelect.addEventListener('change', renderPreview);
        autoSplitCheckbox.addEventListener('change', renderPreview);
        syncOrderCheckbox.addEventListener('change', renderPreview);

        confirmBtn.addEventListener('click', () => {
          if (parsedState.items.length === 0) return;

          const res = commitVocabDrafts(parsedState.items, {
            duplicateMode: dupSelect.value,
            defaultLevel: clampLevel(lvSelect.value),
            preserveBackupMeta: false,
            syncOrder: syncOrderCheckbox.checked
          });

          closeIOModal();

          const parts = [];
          if (res.added > 0) parts.push(`thêm ${res.added} từ mới`);
          if (res.updated > 0) parts.push(`cập nhật ${res.updated} từ`);
          if (res.reordered > 0) parts.push(`sắp lại thứ tự ${res.reordered} từ`);
          if (res.skipped > 0 && res.reordered === 0) parts.push(`bỏ qua ${res.skipped} từ trùng`);

          showToast(
            parts.length > 0
              ? `✅ Hoàn tất: ${parts.join(', ')}!`
              : 'ℹ️ Không có thay đổi nào được áp dụng.'
          );

          if (typeof onImported === 'function') onImported(res);
        });

        setTimeout(() => textarea.focus(), 60);
      }
    });
  },

  /**
   * 2. HỘP THOẠI NHẬP FILE (Excel .xlsx / .xls, CSV .csv, JSON sao lưu)
   */
  openImportModal(onImported = null) {
    const existingList = getVocabList();
    const existingKeys = new Set(
      existingList.map((v) => buildVocabDedupKey(v.kanji, v.reading))
    );

    let fileState = {
      fileName: '',
      rawItems: [],
      items: [],
      errors: [],
      detectedHeaders: [],
      isBackup: false,
      repairedSplits: 0
    };

    const bodyHtml = `
      <div class="io-template-bar">
        <span>📎 Chưa có file mẫu? Tải sẵn bảng 8 cột chuẩn:</span>
        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
          <button type="button" class="shell-secondary-btn" id="tv-dl-tpl-xlsx" style="padding: 5px 10px; font-size: 0.78rem;">
            📗 Mẫu Excel (.xlsx)
          </button>
          <button type="button" class="shell-secondary-btn" id="tv-dl-tpl-csv" style="padding: 5px 10px; font-size: 0.78rem;">
            📄 Mẫu CSV (.csv)
          </button>
        </div>
      </div>

      <input
        type="file"
        id="tv-import-file-input"
        accept=".xlsx,.xls,.csv,.tsv,.txt,.json"
        style="display: none;"
      />

      <div class="io-dropzone" id="tv-import-dropzone" role="button" tabindex="0">
        <div class="io-dropzone-icon">📂</div>
        <div class="io-dropzone-title" id="tv-dropzone-title">
          Bấm để chọn file hoặc kéo thả vào đây
        </div>
        <div class="io-dropzone-sub">
          Hỗ trợ Excel (<code>.xlsx</code>, <code>.xls</code>), CSV (<code>.csv</code>) và JSON sao lưu (<code>.json</code>)
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label">Khi trùng Kanji + Phiên âm</label>
          <select class="form-select" id="tv-imp-dup-mode">
            <option value="skip">Bỏ qua từ đã có trong kho</option>
            <option value="update">Cập nhật nội dung mới (giữ Lv &amp; chip liên kết)</option>
            <option value="keep">Vẫn thêm mới (cho phép trùng)</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">Cấp độ mặc định cho từ mới</label>
          <select class="form-select" id="tv-imp-default-lv" name="level">
            ${renderLevelOptions(0)}
          </select>
        </div>
      </div>

      <div class="quiz-option-row" style="margin: 0; gap: 10px 18px;">
        <label class="quiz-checkbox-label">
          <input type="checkbox" id="tv-imp-auto-split" checked />
          <span>✨ Tự tách các dòng bị dính trong ô</span>
        </label>
        <label class="quiz-checkbox-label">
          <input type="checkbox" id="tv-imp-sync-order" checked />
          <span>🔀 Sắp lại thứ tự từ trùng theo file (cuối file lên đầu)</span>
        </label>
      </div>

      <div id="tv-import-preview-area"></div>
    `;

    const footerHtml = `
      <button type="button" class="shell-secondary-btn" id="io-modal-cancel">Hủy</button>
      <button type="button" class="shell-action-btn" id="tv-import-confirm-btn" disabled>
        📥 Nhập vào kho
      </button>
    `;

    openIOModal({
      title: '📥 Nhập Từ vựng từ tệp (Excel / CSV / JSON)',
      bodyHtml,
      footerHtml,
      afterRender: (bodyEl, footerEl) => {
        const fileInput = bodyEl.querySelector('#tv-import-file-input');
        const dropzone = bodyEl.querySelector('#tv-import-dropzone');
        const dropzoneTitle = bodyEl.querySelector('#tv-dropzone-title');
        const dupSelect = bodyEl.querySelector('#tv-imp-dup-mode');
        const lvSelect = bodyEl.querySelector('#tv-imp-default-lv');
        const autoSplitCheckbox = bodyEl.querySelector('#tv-imp-auto-split');
        const syncOrderCheckbox = bodyEl.querySelector('#tv-imp-sync-order');
        const previewArea = bodyEl.querySelector('#tv-import-preview-area');
        const confirmBtn = footerEl.querySelector('#tv-import-confirm-btn');

        bodyEl
          .querySelector('#tv-dl-tpl-xlsx')
          ?.addEventListener('click', () => downloadTemplate('xlsx'));
        bodyEl
          .querySelector('#tv-dl-tpl-csv')
          ?.addEventListener('click', () => downloadTemplate('csv'));

        const renderPreview = () => {
          if (!fileState.fileName) {
            previewArea.innerHTML = '';
            confirmBtn.disabled = true;
            confirmBtn.textContent = '📥 Nhập vào kho';
            return;
          }

          const { items: processedItems, repairedSplits } = applyAutoSplitToDrafts(
            fileState.rawItems,
            autoSplitCheckbox.checked && !fileState.isBackup
          );
          fileState.items = processedItems;
          fileState.repairedSplits = repairedSplits;

          const dupMode = dupSelect.value;
          const canSyncOrder = syncOrderCheckbox.checked && dupMode !== 'keep';
          syncOrderCheckbox.disabled = dupMode === 'keep';

          let dupCount = 0;
          const annotated = fileState.items.map((item) => {
            const isDup = existingKeys.has(buildVocabDedupKey(item.kanji, item.reading));
            if (isDup) dupCount++;
            return { item, isDup };
          });

          const newCount = annotated.length - dupCount;
          const actionableCount = dupMode === 'skip' ? newCount : annotated.length;
          const orderInfo = canSyncOrder
            ? analyzeVocabOrderMismatch(fileState.items, existingList)
            : { misplacedCount: 0, matchedCount: 0 };
          const hasOrderFix = orderInfo.misplacedCount > 0;

          if (annotated.length === 0) {
            const headersHint =
              fileState.detectedHeaders.length > 0
                ? `<div style="margin-top:6px;">Các cột đã đọc được: <code>${escapeHTML(
                    fileState.detectedHeaders.map((h) => h.raw || '(trống)').join(' | ')
                  )}</code></div>`
                : '';

            previewArea.innerHTML = `
              <div class="io-stat-pills" style="margin-bottom: 8px;">
                <span class="io-stat-pill err">⚠️ Không đọc được từ vựng hợp lệ nào</span>
              </div>
              <div style="font-size: 0.82rem; color: var(--shell-text-muted); line-height: 1.5;">
                ${
                  fileState.errors.length > 0
                    ? fileState.errors
                        .slice(0, 6)
                        .map((e) => `<div>• ${escapeHTML(e)}</div>`)
                        .join('')
                    : 'Hãy kiểm tra tệp có tối thiểu cột Kanji/Phiên âm và cột Nghĩa.'
                }
                ${headersHint}
              </div>
            `;
            confirmBtn.disabled = true;
            confirmBtn.textContent = '📥 Nhập vào kho';
            return;
          }

          const previewRowsHtml = annotated
            .slice(0, 10)
            .map(({ item, isDup }) => {
              const shortMeaning =
                item.meaning.length > 90 ? `${item.meaning.slice(0, 90)}…` : item.meaning;
              return `
                <tr>
                  <td><strong>${escapeHTML(item.kanji || '—')}</strong></td>
                  <td style="color: var(--shell-reading-color); font-weight: 600;">${escapeHTML(item.reading || '—')}</td>
                  <td>${escapeHTML(shortMeaning)}</td>
                  <td>
                    ${
                      isDup
                        ? `<span class="io-stat-pill dup" style="padding: 1px 7px; font-size: 0.72rem;">Trùng</span>`
                        : `<span class="io-stat-pill ok" style="padding: 1px 7px; font-size: 0.72rem;">Mới</span>`
                    }
                  </td>
                </tr>
              `;
            })
            .join('');

          const moreRow =
            annotated.length > 10
              ? `<tr><td colspan="4" style="text-align: center; color: var(--shell-text-muted);">… và ${annotated.length - 10} từ nữa</td></tr>`
              : '';

          const errorNote =
            fileState.errors.length > 0
              ? `
                <div style="margin-top: 8px; font-size: 0.78rem; color: var(--timer-due-color); line-height: 1.45;">
                  ${fileState.errors
                    .slice(0, 4)
                    .map((e) => `<div>• ${escapeHTML(e)}</div>`)
                    .join('')}
                  ${
                    fileState.errors.length > 4
                      ? `<div>… và ${fileState.errors.length - 4} dòng lỗi khác</div>`
                      : ''
                  }
                </div>
              `
              : '';

          previewArea.innerHTML = `
            <div class="io-stat-pills" style="margin-bottom: 10px;">
              <span class="io-stat-pill ok">✓ Hợp lệ: ${annotated.length} từ</span>
              ${dupCount > 0 ? `<span class="io-stat-pill dup">Trùng: ${dupCount} từ</span>` : ''}
              ${
                fileState.repairedSplits > 0
                  ? `<span class="io-stat-pill ok">✨ Tự tách ${fileState.repairedSplits} chỗ dính dòng</span>`
                  : ''
              }
              ${
                hasOrderFix
                  ? `<span class="io-stat-pill dup">🔀 Lệch thứ tự: ${orderInfo.misplacedCount} từ</span>`
                  : ''
              }
              ${
                fileState.errors.length > 0
                  ? `<span class="io-stat-pill err">Lỗi: ${fileState.errors.length}</span>`
                  : ''
              }
            </div>
            <div class="io-preview-wrap">
              <table class="io-preview-table">
                <thead>
                  <tr>
                    <th>Kanji</th>
                    <th>Phiên âm</th>
                    <th>Nghĩa</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  ${previewRowsHtml}
                  ${moreRow}
                </tbody>
              </table>
            </div>
            ${errorNote}
          `;

          if (actionableCount === 0 && !hasOrderFix) {
            confirmBtn.disabled = true;
            confirmBtn.textContent = 'Không có thay đổi mới';
          } else {
            confirmBtn.disabled = false;
            if (actionableCount === 0 && hasOrderFix) {
              confirmBtn.textContent = `🔀 Sắp lại thứ tự ${orderInfo.misplacedCount} từ`;
            } else if (dupMode === 'update' && dupCount > 0) {
              confirmBtn.textContent = `📥 Thêm ${newCount} & cập nhật ${dupCount} từ`;
            } else {
              confirmBtn.textContent = hasOrderFix
                ? `📥 Nhập ${actionableCount} từ & sắp lại thứ tự`
                : `📥 Nhập ${actionableCount} từ vào kho`;
            }
          }
        };

        const handleFile = async (file) => {
          if (!file) return;
          const name = file.name || 'file';
          const ext = name.split('.').pop().toLowerCase();

          dropzoneTitle.textContent = `📄 Đã chọn: ${name}`;

          try {
            if (ext === 'json') {
              const text = await readFileAsTextSmart(file);
              const res = parseJSONBackup(text);
              fileState = {
                fileName: name,
                rawItems: res.items,
                items: res.items,
                errors: res.errors,
                detectedHeaders: [],
                isBackup: res.isBackup,
                repairedSplits: 0
              };
            } else if (ext === 'xlsx' || ext === 'xls') {
              if (!window.XLSX) {
                throw new Error(
                  'Chưa tải được thư viện đọc Excel (có thể đang offline). Hãy lưu file dưới dạng .csv để nhập nhé!'
                );
              }
              const buf = await file.arrayBuffer();
              const wb = window.XLSX.read(buf, { type: 'array' });
              const firstSheet = wb.Sheets[wb.SheetNames[0]];
              const matrix = window.XLSX.utils.sheet_to_json(firstSheet, {
                header: 1,
                defval: '',
                raw: false
              });
              const res = parseMatrixRows(matrix);
              fileState = {
                fileName: name,
                rawItems: res.items,
                items: res.items,
                errors: res.errors,
                detectedHeaders: res.detectedHeaders,
                isBackup: false,
                repairedSplits: 0
              };
            } else {
              const text = await readFileAsTextSmart(file);
              const { rows } = parseCSVText(text);
              const res = parseMatrixRows(rows);
              fileState = {
                fileName: name,
                rawItems: res.items,
                items: res.items,
                errors: res.errors,
                detectedHeaders: res.detectedHeaders,
                isBackup: false,
                repairedSplits: 0
              };
            }
          } catch (err) {
            fileState = {
              fileName: name,
              rawItems: [],
              items: [],
              errors: [err?.message || 'Không thể đọc tệp này.'],
              detectedHeaders: [],
              isBackup: false,
              repairedSplits: 0
            };
          }

          renderPreview();
        };

        dropzone.addEventListener('click', () => {
          fileInput.value = '';
          fileInput.click();
        });

        dropzone.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInput.value = '';
            fileInput.click();
          }
        });

        fileInput.addEventListener('change', () => {
          const chosen = fileInput.files && fileInput.files[0];
          if (chosen) handleFile(chosen);
        });

        dropzone.addEventListener('dragover', (e) => {
          e.preventDefault();
          dropzone.classList.add('dragover');
        });

        dropzone.addEventListener('dragleave', () => {
          dropzone.classList.remove('dragover');
        });

        dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          dropzone.classList.remove('dragover');
          const dropped = e.dataTransfer?.files?.[0];
          if (dropped) handleFile(dropped);
        });

        dupSelect.addEventListener('change', renderPreview);
        autoSplitCheckbox.addEventListener('change', renderPreview);
        syncOrderCheckbox.addEventListener('change', renderPreview);

        confirmBtn.addEventListener('click', () => {
          if (fileState.items.length === 0) return;

          const res = commitVocabDrafts(fileState.items, {
            duplicateMode: dupSelect.value,
            defaultLevel: clampLevel(lvSelect.value),
            preserveBackupMeta: fileState.isBackup,
            syncOrder: syncOrderCheckbox.checked
          });

          closeIOModal();

          const parts = [];
          if (res.added > 0) parts.push(`thêm ${res.added} từ mới`);
          if (res.updated > 0) parts.push(`cập nhật ${res.updated} từ`);
          if (res.reordered > 0) parts.push(`sắp lại thứ tự ${res.reordered} từ`);
          if (res.skipped > 0 && res.reordered === 0) parts.push(`bỏ qua ${res.skipped} từ trùng`);

          showToast(
            parts.length > 0
              ? `✅ Nhập file thành công: ${parts.join(', ')}!`
              : 'ℹ️ Không có thay đổi nào được áp dụng.'
          );

          if (typeof onImported === 'function') onImported(res);
        });
      }
    });
  },

  /**
   * 3. HỘP THOẠI XUẤT FILE (Excel .xlsx, CSV .csv, JSON sao lưu đầy đủ SRS & chip liên kết)
   */
  openExportModal(selectedIds = new Set()) {
    const allItems = getVocabList();
    if (allItems.length === 0) {
      showToast('Kho Từ vựng đang trống, chưa có dữ liệu để xuất!');
      return;
    }

    const selectedItems = allItems.filter((item) => selectedIds.has(item.id));
    const hasSelected = selectedItems.length > 0;

    const bodyHtml = `
      ${
        hasSelected
          ? `
        <div class="quiz-option-row" style="margin: 0;">
          <label class="quiz-checkbox-label">
            <input type="checkbox" id="tv-export-only-selected" checked />
            <span>Chỉ xuất <strong>${selectedItems.length} từ</strong> đang tick chọn (bỏ tick để xuất toàn bộ ${allItems.length} từ)</span>
          </label>
        </div>
      `
          : `
        <p style="margin: 0; font-size: 0.88rem; color: var(--shell-text-muted);">
          Chọn định dạng xuất cho toàn bộ <strong>${allItems.length} từ vựng</strong> trong kho:
        </p>
      `
      }

      <div class="io-export-grid">
        <button type="button" class="io-export-card" id="tv-exp-xlsx">
          <div>
            <div class="io-export-card-title">📗 Xuất bảng Excel (.xlsx)</div>
            <div class="io-export-card-desc">
              Mở chỉnh sửa trực tiếp bằng Excel / Google Sheets (đủ 8 cột nội dung + Lv &amp; thống kê).
            </div>
          </div>
          <span class="io-export-badge">.XLSX</span>
        </button>

        <button type="button" class="io-export-card" id="tv-exp-csv">
          <div>
            <div class="io-export-card-title">📄 Xuất bảng CSV chuẩn UTF-8 (.csv)</div>
            <div class="io-export-card-desc">
              Nhẹ, không lỗi font tiếng Việt/Nhật, tương thích mọi ứng dụng bảng tính.
            </div>
          </div>
          <span class="io-export-badge">.CSV</span>
        </button>

        <button type="button" class="io-export-card" id="tv-exp-json">
          <div>
            <div class="io-export-card-title">💾 Sao lưu đầy đủ JSON (.json)</div>
            <div class="io-export-card-desc">
              Giữ nguyên 100% Lv, lịch hẹn SRS, số lần đúng/sai và toàn bộ chip liên kết Đồng/Trái nghĩa &amp; Ngữ pháp.
            </div>
          </div>
          <span class="io-export-badge">.JSON</span>
        </button>
      </div>
    `;

    openIOModal({
      title: '📤 Xuất dữ liệu Từ vựng',
      bodyHtml,
      afterRender: (bodyEl) => {
        const onlySelCb = bodyEl.querySelector('#tv-export-only-selected');
        const getTargetItems = () =>
          hasSelected && onlySelCb?.checked ? selectedItems : allItems;
        const stamp = getDateStamp();

        bodyEl.querySelector('#tv-exp-xlsx')?.addEventListener('click', () => {
          const target = getTargetItems();
          const ok = downloadVocabExcel(target, `tuvung-${stamp}.xlsx`);
          if (ok) {
            closeIOModal();
            showToast(`📗 Đã xuất ${target.length} từ vựng sang Excel!`);
          }
        });

        bodyEl.querySelector('#tv-exp-csv')?.addEventListener('click', () => {
          const target = getTargetItems();
          downloadVocabCSV(target, `tuvung-${stamp}.csv`);
          closeIOModal();
          showToast(`📄 Đã xuất ${target.length} từ vựng sang CSV!`);
        });

        bodyEl.querySelector('#tv-exp-json')?.addEventListener('click', () => {
          const target = getTargetItems();
          downloadVocabJSON(target, `tuvung-backup-${stamp}.json`);
          closeIOModal();
          showToast(`💾 Đã sao lưu ${target.length} từ vựng sang JSON!`);
        });
      }
    });
  }
};