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

// Bảng ánh xạ tên cột linh hoạt (Tiếng Việt / Tiếng Anh / Tiếng Nhật / Mẫu AI)
const COLUMN_ALIASES = {
  kanji: [
    'kanji',
    'chu han',
    'chữ hán',
    'tu vung',
    'từ vựng',
    'tu',
    'từ',
    'word',
    'vocab',
    'vocabulary',
    '漢字',
    '単語',
    '語彙'
  ],
  reading: [
    'phien am',
    'phiên âm',
    'cach doc',
    'cách đọc',
    'kana',
    'hiragana',
    'furigana',
    'reading',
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
    'meaning',
    'dich nghia',
    'dịch nghĩa',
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
 * Chuẩn hóa chuỗi tiêu đề cột để đối chiếu không phân biệt hoa/thường & ký hiệu thừa
 */
function normalizeHeaderKey(raw) {
  return String(raw || '')
    .replace(/\*\*|__|`/g, '')
    .replace(/^[#\-•*\s]+/, '')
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

  for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
    if (aliases.includes(norm)) return field;
  }

  // Khớp mở rộng nếu tiêu đề có kèm chú thích trong ngoặc, VD: "Cụm từ hay dùng (Collocation)"
  const withoutParen = norm.replace(/\s*[\(（][^\)\）]*[\)）]\s*/g, ' ').trim();
  if (withoutParen && withoutParen !== norm) {
    for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
      if (aliases.includes(withoutParen)) return field;
    }
  }

  // Khớp theo từ khóa đặc trưng
  if (norm.includes('ngữ pháp') || norm.includes('ngu phap') || norm.includes('grammar')) {
    return 'relatedGrammar';
  }
  if (norm.includes('cụm từ') || norm.includes('cum tu') || norm.includes('collocation')) {
    return 'extra';
  }
  if (norm.includes('đồng nghĩa') || norm.includes('dong nghia') || norm.includes('synonym')) {
    return 'synonyms';
  }
  if (norm.includes('trái nghĩa') || norm.includes('trai nghia') || norm.includes('antonym')) {
    return 'antonyms';
  }
  if (norm.includes('phiên âm') || norm.includes('phien am') || norm.includes('cách đọc') || norm.includes('kana')) {
    return 'reading';
  }
  if (norm.includes('loại từ') || norm.includes('loai tu') || norm.includes('từ loại')) {
    return 'pos';
  }
  if (norm.includes('nghĩa') || norm.includes('nghia') || norm.includes('meaning')) {
    return 'meaning';
  }
  if (norm.includes('kanji') || norm.includes('chữ hán') || norm.includes('từ vựng')) {
    return 'kanji';
  }

  return null;
}

/**
 * Làm sạch nội dung 1 ô văn bản:
 * - Đổi <br> thành xuống dòng thật \n
 * - Khôi phục \| thành |
 * - Bỏ dấu in đậm Markdown **...** (vì thẻ Từ vựng hiển thị chữ thuần)
 * - Đưa các giá trị trống giả (-, —, Không có...) về chuỗi rỗng ""
 */
function cleanCellText(raw, { singleLine = false } = {}) {
  let text = String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/\\\|/g, '|')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/__([^_\n]+?)__/g, '$1');

  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line, idx, arr) => {
      // Bỏ các dòng rỗng thừa ở đầu và cuối ô
      if (line !== '') return true;
      const hasBefore = arr.slice(0, idx).some((x) => x !== '');
      const hasAfter = arr.slice(idx + 1).some((x) => x !== '');
      return hasBefore && hasAfter;
    });

  let joined = singleLine ? lines.join(' ').replace(/\s+/g, ' ').trim() : lines.join('\n').trim();
  if (!joined || EMPTY_PLACEHOLDER_RE.test(joined)) {
    return '';
  }
  return joined;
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
      draft[field] = cleanCellText(rawVal, { singleLine: true });
    } else {
      draft[field] = cleanCellText(rawVal, { singleLine: false });
    }
  });

  return draft;
}

/**
 * 1. BỘ ĐỌC BẢNG MARKDOWN (Hỗ trợ ĐỒNG THỜI cả xuống dòng thật `\n` trong ô lẫn `<br>`)
 * - Tự bỏ qua toàn bộ chữ thừa ngoài bảng (Phần 1, Phần 2, giải thích, bài tập...)
 * - Tự đếm đủ số cột của bảng để gom các dòng con vào đúng ô trước khi chốt hàng
 */
function parseMarkdownVocabTables(rawText) {
  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
  const drafts = [];
  let i = 0;

  while (i < lines.length - 1) {
    // Tìm cặp: dòng tiêu đề có `|` + ngay dưới là dòng phân cách |---|---|
    if (!lines[i].includes('|') || !isMarkdownSeparatorLine(lines[i + 1])) {
      i++;
      continue;
    }

    const headerCells = splitSimplePipeLine(lines[i]);
    const numCols = headerCells.length;
    let fieldByCol = headerCells.map((h) => mapHeaderToField(h));
    const matchedCount = fieldByCol.filter(Boolean).length;

    // Phải khớp ít nhất 2 cột từ vựng (hoặc đủ 8 cột chuẩn) để tránh đọc nhầm bảng ngữ pháp/bảng lạ
    if (matchedCount < 2) {
      if (numCols === 8) {
        fieldByCol = [...DEFAULT_8_FIELDS];
      } else {
        i += 2;
        continue;
      }
    }

    const hasOuterPipes = lines[i].trim().startsWith('|');
    i += 2; // Bắt đầu đọc các dòng dữ liệu bên dưới dòng phân cách

    let currentCells = null;
    let rowCounter = 0;

    const flushCurrentRow = () => {
      if (!currentCells) return;
      // Chỉ chốt nếu hàng có ít nhất 1 ô không rỗng
      if (currentCells.some((c) => String(c || '').trim() !== '')) {
        rowCounter++;
        drafts.push(rowCellsToVocabDraft(currentCells, fieldByCol, rowCounter));
      }
      currentCells = null;
    };

    while (i < lines.length) {
      const rawLine = lines[i];
      const trimmed = rawLine.trim();

      // Nếu đang ở trạng thái chờ hàng mới
      if (!currentCells) {
        if (!trimmed) {
          i++;
          // Dừng bảng nếu sau dòng trống không còn bắt đầu bằng bảng mới cùng khung
          break;
        }

        // Bỏ qua nếu gặp 1 dòng phân cách lặp hoặc tiêu đề bảng mới
        if (isMarkdownSeparatorLine(trimmed)) {
          i++;
          continue;
        }
        if (i + 1 < lines.length && trimmed.includes('|') && isMarkdownSeparatorLine(lines[i + 1])) {
          // Chạm sang bảng Markdown khác -> nhường cho vòng while ngoài xử lý
          break;
        }

        // Nếu bảng có dấu `|` đầu dòng nhưng dòng này không bắt đầu bằng `|` -> hết bảng
        if (hasOuterPipes && !trimmed.startsWith('|')) {
          break;
        }
        if (!hasOuterPipes && !trimmed.includes('|')) {
          break;
        }

        // Khởi tạo hàng mới
        let content = trimmed;
        if (content.startsWith('|')) content = content.slice(1);
        const parts = splitUnescapedPipes(content);

        // Kiểm tra đóng hàng ngay trên 1 dòng (trường hợp dùng <br> hoặc không xuống dòng trong ô)
        if (parts.length > numCols && parts[numCols].trim() === '') {
          currentCells = parts.slice(0, numCols);
          flushCurrentRow();
          i++;
          continue;
        }

        // Trường hợp không có pipe đóng cuối nhưng đủ số cột trên 1 dòng
        if (!hasOuterPipes && parts.length === numCols) {
          currentCells = parts.slice(0, numCols);
          flushCurrentRow();
          i++;
          continue;
        }

        // Hàng đang mở dở (có xuống dòng thật bên trong ô)
        currentCells = parts.slice(0, numCols);
        i++;
        continue;
      }

      // ĐANG Ở GIỮA 1 HÀNG DỞ DANG (gặp các dòng con bên trong ô)
      // Nếu đột ngột gặp heading lớn hoặc 1 bảng mới thì chốt hàng cũ để tránh nuốt nhầm
      if (
        /^#{1,6}\s+/.test(trimmed) ||
        /^phần\s+\d+\s*[:：]/i.test(trimmed) ||
        (i + 1 < lines.length && trimmed.includes('|') && isMarkdownSeparatorLine(lines[i + 1]))
      ) {
        flushCurrentRow();
        break;
      }

      // Nếu đã đủ số cột và dòng mới bắt đầu bằng `|` -> dòng trước bị thiếu pipe đóng cuối
      if (currentCells.length >= numCols && hasOuterPipes && trimmed.startsWith('|')) {
        flushCurrentRow();
        continue; // Không tăng i để vòng lặp xử lý dòng này như hàng mới
      }

      const parts = splitUnescapedPipes(rawLine);

      // Phần đầu trước dấu `|` đầu tiên luôn nối tiếp vào ô đang mở hiện tại
      const lastIdx = currentCells.length - 1;
      if (parts[0] !== '' || parts.length === 1) {
        currentCells[lastIdx] = currentCells[lastIdx]
          ? `${currentCells[lastIdx]}\n${parts[0]}`
          : parts[0];
      }

      // Các phần sau dấu `|` mở sang các ô tiếp theo
      let closedByTrailingPipe = false;
      for (let p = 1; p < parts.length; p++) {
        if (currentCells.length < numCols) {
          currentCells.push(parts[p]);
        } else if (parts[p].trim() === '') {
          // Gặp dấu `|` đóng cuối hàng!
          closedByTrailingPipe = true;
        } else {
          // Phòng trường hợp thừa `|` trong ô cuối: nối lại nguyên văn vào ô cuối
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
 * 2. BỘ ĐỌC BẢNG TAB (TSV) — Khi copy bảng từ Laptop / Excel / Google Sheets
 * Hỗ trợ chuẩn cả ô bọc ngoặc kép `"..."` có xuống dòng bên trong lẫn TSV không ngoặc kép
 */
function parseTSVRows(rawText) {
  const text = String(rawText || '').replace(/\r\n?/g, '\n');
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
    } else if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === '\t') {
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
  return rows.filter((r) => r.some((c) => String(c || '').trim() !== ''));
}

function parseTSVVocab(rawText) {
  if (!String(rawText || '').includes('\t')) return [];
  const rawRows = parseTSVRows(rawText);
  if (rawRows.length === 0) return [];

  // Tìm dòng tiêu đề đầu tiên chứa ít nhất 2 cột khớp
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
    // Không có dòng tiêu đề: mặc định dùng 8 cột chuẩn nếu có >= 3 cột
    const maxCols = Math.max(...rawRows.map((r) => r.length));
    if (maxCols < 3) return [];
    fieldByCol = DEFAULT_8_FIELDS.slice(0, maxCols);
    dataRows = rawRows;
  }

  const numCols = fieldByCol.length;
  // Gom lại các dòng bị tách lẻ (khi copy từ web không có ngoặc kép bọc ô nhiều dòng)
  const mergedRows = [];
  for (const r of dataRows) {
    if (r.length >= numCols) {
      mergedRows.push(r.slice(0, numCols));
    } else if (mergedRows.length > 0 && r.length === 1 && mergedRows[mergedRows.length - 1].length > 0) {
      const prev = mergedRows[mergedRows.length - 1];
      prev[prev.length - 1] = `${prev[prev.length - 1]}\n${r[0]}`;
    } else if (mergedRows.length > 0 && mergedRows[mergedRows.length - 1].length < numCols) {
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
 * 3. BỘ ĐỌC DẠNG KHỐI (`### Kanji` + `- **Phiên âm:** ...`)
 * Hữu ích khi người dùng muốn kéo tay bôi đen lẻ từng từ trên điện thoại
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

    // Nhận diện đầu mục từ mới: `### 再放送` hoặc `## 1. 再放送 (さいほうそう)`
    const headingMatch = trimmed.match(/^#{2,4}\s+(.+)$/);
    if (headingMatch) {
      pushCurrent();
      let title = headingMatch[1]
        .replace(/\*\*|__|`/g, '')
        .replace(/^(?:từ\s*)?\d+\s*[.):\-]\s*/i, '')
        .trim();

      let kanji = title;
      let reading = '';
      // Nếu tiêu đề có dạng `再放送（さいほうそう）` hoặc `再放送 (さいほうそう)`
      const krMatch = title.match(/^(.+?)\s*[\(（]([\u3040-\u309f\u30a0-\u30ffー・\s]+)[\)）]\s*$/);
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

    // Nhận diện dòng nhãn trường: `- **Phiên âm:** さいほうそう` hoặc `Nghĩa: ...`
    const labelMatch = trimmed.match(/^(?:[-•*]\s+)?(?:\*\*)?([^:\n：]{1,40}?)(?:\*\*)?\s*[:：]\s*(.*)$/);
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

    // Dòng con nối tiếp vào trường đang mở (VD: danh sách gạch đầu dòng dưới `Cụm từ hay dùng:`)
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
 * Hàm tổng phân tích văn bản dán từ AI (tự nhận diện định dạng tốt nhất)
 */
export function parseAIVocabText(rawText) {
  const text = String(rawText || '').trim();
  if (!text) {
    return { format: null, formatLabel: '', items: [], errors: [] };
  }

  let rawDrafts = [];
  let format = null;
  let formatLabel = '';

  // Ưu tiên 1: Bảng Markdown (dạng chuẩn nhất khi bấm nút Copy của AI trên cả Laptop & Điện thoại)
  const mdDrafts = parseMarkdownVocabTables(text);
  if (mdDrafts.length > 0) {
    rawDrafts = mdDrafts;
    format = 'markdown';
    formatLabel = '📑 Bảng Markdown';
  }

  // Ưu tiên 2: Dạng khối `### Từ vựng`
  if (rawDrafts.length === 0) {
    const blockDrafts = parseBlockVocab(text);
    if (blockDrafts.length > 0) {
      rawDrafts = blockDrafts;
      format = 'block';
      formatLabel = '📝 Dạng khối (###)';
    }
  }

  // Ưu tiên 3: Bảng Tab (TSV — copy trực tiếp từ Laptop / Excel / Google Sheets)
  if (rawDrafts.length === 0) {
    const tsvDrafts = parseTSVVocab(text);
    if (tsvDrafts.length > 0) {
      rawDrafts = tsvDrafts;
      format = 'tsv';
      formatLabel = '📊 Bảng Tab (Excel/Laptop)';
    }
  }

  const items = [];
  const errors = [];

  rawDrafts.forEach((d, idx) => {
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

  return { format, formatLabel, items, errors };
}

/**
 * Phân tích bảng 2 chiều (từ file CSV / Excel) thành danh sách bản ghi Từ vựng
 */
function parseMatrixRows(matrix) {
  if (!Array.isArray(matrix) || matrix.length === 0) {
    return { items: [], errors: ['Tệp không có dữ liệu.'] };
  }

  const nonEmpty = matrix.filter(
    (row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== '')
  );
  if (nonEmpty.length === 0) {
    return { items: [], errors: ['Tệp không có dòng dữ liệu nào.'] };
  }

  const firstRowMapped = nonEmpty[0].map((h) => mapHeaderToField(h));
  const hasHeader = firstRowMapped.filter(Boolean).length >= 2;
  const fieldByCol = hasHeader
    ? firstRowMapped
    : EXPORT_COLUMNS.map((c) => c.key).slice(0, nonEmpty[0].length);
  const bodyRows = hasHeader ? nonEmpty.slice(1) : nonEmpty;

  const items = [];
  const errors = [];

  bodyRows.forEach((row, idx) => {
    const draft = rowCellsToVocabDraft(row, fieldByCol, idx + (hasHeader ? 2 : 1));
    if (!draft.kanji && !draft.reading) {
      errors.push(`Dòng ${draft._rowNum}: Thiếu cả Kanji lẫn Phiên âm.`);
      return;
    }
    if (!draft.meaning) {
      errors.push(`Dòng ${draft._rowNum} (${draft.kanji || draft.reading}): Thiếu cột Nghĩa.`);
      return;
    }
    items.push(draft);
  });

  return { items, errors };
}

/**
 * Bộ đọc CSV chuẩn RFC 4180 (hỗ trợ ô có dấu phẩy và xuống dòng trong ngoặc kép)
 */
function parseCSVText(rawText) {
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
    } else if (ch === '"' && cell === '') {
      inQuotes = true;
    } else if (ch === ',') {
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
 * Hợp nhất danh sách từ vựng mới vào kho hiện tại theo chế độ xử lý trùng:
 * - 'skip': Bỏ qua từ trùng
 * - 'update': Cập nhật 8 cột nội dung cho từ trùng, GIỮ NGUYÊN Lv, lịch SRS, thống kê & chip liên kết thủ công
 * - 'keep': Vẫn thêm mới dù trùng
 */
function commitVocabDrafts(drafts, { duplicateMode = 'skip', defaultLevel = 0, preserveBackupMeta = false } = {}) {
  const existingList = getVocabList();
  const keyToIndex = new Map();

  existingList.forEach((item, idx) => {
    const key = buildVocabDedupKey(item.kanji, item.reading);
    if (key && !keyToIndex.has(key)) {
      keyToIndex.set(key, idx);
    }
  });

  const nextList = [...existingList];
  let added = 0;
  let updated = 0;
  let skipped = 0;

  drafts.forEach((d) => {
    const key = buildVocabDedupKey(d.kanji, d.reading);
    const existingIdx = key ? keyToIndex.get(key) : undefined;
    const isDup = existingIdx !== undefined;

    if (isDup && duplicateMode === 'skip') {
      skipped++;
      return;
    }

    if (isDup && duplicateMode === 'update') {
      const prev = nextList[existingIdx];
      nextList[existingIdx] = {
        ...prev,
        kanji: d.kanji || prev.kanji,
        reading: d.reading || prev.reading,
        pos: d.pos || prev.pos,
        meaning: d.meaning || prev.meaning,
        extra: d.extra || prev.extra,
        synonyms: d.synonyms || prev.synonyms,
        antonyms: d.antonyms || prev.antonyms,
        relatedGrammar: d.relatedGrammar || prev.relatedGrammar
        // Giữ nguyên prev.level, prev.nextReviewAt, prev.correctCount, prev.wrongCount
        // và giữ nguyên toàn bộ chip liên kết thủ công (synonymIds, antonymIds, relatedGrammarIds)
      };
      updated++;
      return;
    }

    const lv = d.level !== null && d.level !== undefined ? clampLevel(d.level) : clampLevel(defaultLevel);
    const newItem = {
      id: preserveBackupMeta && d.id && !nextList.some((x) => x.id === d.id) ? d.id : createId('tv'),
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
      relatedGrammarIds: preserveBackupMeta && Array.isArray(d.relatedGrammarIds) ? d.relatedGrammarIds : [],
      level: lv,
      nextReviewAt:
        preserveBackupMeta && Number.isFinite(d.nextReviewAt)
          ? d.nextReviewAt
          : calcNextReviewAt(lv),
      correctCount: Number.isFinite(d.correctCount) ? d.correctCount : 0,
      wrongCount: Number.isFinite(d.wrongCount) ? d.wrongCount : 0
    };

    nextList.push(newItem);
    if (key && !keyToIndex.has(key)) {
      keyToIndex.set(key, nextList.length - 1);
    }
    added++;
  });

  saveVocabList(nextList);
  return { added, updated, skipped, total: nextList.length };
}

/**
 * Tạo chuỗi ngày gọn cho tên file xuất (YYYYMMDD)
 */
function getDateStamp() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

/**
 * Tải xuống tệp từ Blob trong trình duyệt
 */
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

/**
 * Chuyển 1 ô sang định dạng CSV an toàn
 */
function escapeCSVCell(val) {
  const str = String(val ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Xuất danh sách từ vựng sang file CSV (UTF-8 BOM để mở Excel không lỗi tiếng Việt/Nhật)
 */
function downloadVocabCSV(items, filename) {
  const headerLine = EXPORT_COLUMNS.map((c) => escapeCSVCell(c.header)).join(',');
  const dataLines = items.map((item) =>
    EXPORT_COLUMNS.map((c) => escapeCSVCell(item[c.key] ?? '')).join(',')
  );
  const csvContent = `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
  triggerDownload(new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }), filename);
}

/**
 * Xuất danh sách từ vựng sang file Excel (.xlsx) bằng thư viện SheetJS
 */
function downloadVocabExcel(items, filename) {
  if (!window.XLSX) {
    showToast('⚠️ Chưa tải được thư viện Excel (có thể đang offline). Hãy dùng xuất CSV hoặc JSON nhé!');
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
    { wch: 14 }, // Kanji
    { wch: 16 }, // Phiên âm
    { wch: 24 }, // Loại từ
    { wch: 36 }, // Nghĩa
    { wch: 40 }, // Cụm từ
    { wch: 34 }, // Đồng nghĩa
    { wch: 30 }, // Trái nghĩa
    { wch: 36 }, // Ngữ pháp liên quan
    { wch: 6 },  // Lv
    { wch: 11 }, // Đúng
    { wch: 11 }  // Sai
  ];

  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'TuVung');
  window.XLSX.writeFile(wb, filename);
  return true;
}

/**
 * Tải file mẫu (.xlsx hoặc .csv) có sẵn 1 từ ví dụ
 */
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
   * 1. HỘP THOẠI DÁN MẪU AI TỪ VỰNG (Hỗ trợ Bảng Markdown có xuống dòng thật / <br>, Bảng Tab & Khối ###)
   */
  openPasteAIModal(onImported = null) {
    const existingKeys = new Set(
      getVocabList().map((v) => buildVocabDedupKey(v.kanji, v.reading))
    );

    let parsedState = { format: null, formatLabel: '', items: [], errors: [] };

    const bodyHtml = `
      <div class="io-template-bar">
        <span>
          💡 <strong>Mẹo cho Điện thoại &amp; Laptop:</strong> Bấm nút <strong>Copy</strong> có sẵn của AI rồi dán nguyên đoạn vào đây — web tự lọc đúng bảng 8 cột (kể cả ô có xuống dòng trực tiếp hoặc kèm chữ thừa bên ngoài).
        </span>
      </div>

      <div class="form-field">
        <label class="form-label">
          <span>📋 Dán bảng từ vựng từ AI</span>
          <span class="form-hint">Hỗ trợ Bảng Markdown · Bảng Tab · Khối ###</span>
        </label>
        <textarea
          class="form-textarea gm-paste-textarea"
          id="tv-ai-paste-input"
          placeholder="Dán nguyên bảng Markdown | Kanji | Phiên âm | Loại từ | Nghĩa | Cụm từ hay dùng | Đồng nghĩa | Trái nghĩa | Ngữ pháp liên quan | vào đây..."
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

      <div id="tv-ai-preview-area"></div>
    `;

    const footerHtml = `
      <button type="button" class="shell-secondary-btn" id="io-modal-cancel">Hủy</button>
      <button type="button" class="shell-action-btn" id="tv-ai-confirm-btn" disabled>
        💾 Nhập vào kho
      </button>
    `;

    openIOModal({
      title: '📋 Dán nhanh bảng Từ vựng từ AI',
      bodyHtml,
      footerHtml,
      afterRender: (bodyEl, footerEl) => {
        const textarea = bodyEl.querySelector('#tv-ai-paste-input');
        const dupSelect = bodyEl.querySelector('#tv-ai-dup-mode');
        const lvSelect = bodyEl.querySelector('#tv-ai-default-lv');
        const previewArea = bodyEl.querySelector('#tv-ai-preview-area');
        const confirmBtn = footerEl.querySelector('#tv-ai-confirm-btn');

        const renderPreview = () => {
          const raw = textarea.value;
          parsedState = parseAIVocabText(raw);

          if (!raw.trim()) {
            previewArea.innerHTML = '';
            confirmBtn.disabled = true;
            confirmBtn.textContent = '💾 Nhập vào kho';
            return;
          }

          const dupMode = dupSelect.value;
          let dupCount = 0;
          const annotated = parsedState.items.map((item) => {
            const isDup = existingKeys.has(buildVocabDedupKey(item.kanji, item.reading));
            if (isDup) dupCount++;
            return { item, isDup };
          });

          const newCount = annotated.length - dupCount;
          const actionableCount =
            dupMode === 'skip' ? newCount : annotated.length;

          if (annotated.length === 0) {
            previewArea.innerHTML = `
              <div class="io-stat-pills" style="margin-bottom: 8px;">
                <span class="io-stat-pill err">⚠️ Chưa nhận diện được từ vựng nào</span>
              </div>
              <div style="font-size: 0.82rem; color: var(--shell-text-muted); line-height: 1.5;">
                ${
                  parsedState.errors.length > 0
                    ? parsedState.errors.slice(0, 4).map((e) => `<div>• ${escapeHTML(e)}</div>`).join('')
                    : 'Hãy đảm bảo bạn bấm nút <strong>Copy</strong> của AI (giữ nguyên dấu <code>|</code> phân cột) hoặc dán theo dạng khối <code>### Từ vựng</code>.'
                }
              </div>
            `;
            confirmBtn.disabled = true;
            confirmBtn.textContent = '💾 Nhập vào kho';
            return;
          }

          const cardsHtml = annotated
            .slice(0, 12)
            .map(({ item, isDup }) => {
              const tags = [];
              if (item.pos) tags.push(`🏷️ ${item.pos}`);
              if (item.extra) tags.push(`💡 Cụm từ (${item.extra.split('\n').length} dòng)`);
              if (item.synonyms) tags.push(`≈ Đồng nghĩa (${item.synonyms.split('\n').length} dòng)`);
              if (item.antonyms) tags.push(`⇄ Trái nghĩa (${item.antonyms.split('\n').length} dòng)`);
              if (item.relatedGrammar) tags.push(`📘 Ngữ pháp (${item.relatedGrammar.split('\n').length} dòng)`);

              const shortMeaning =
                item.meaning.length > 120
                  ? `${item.meaning.slice(0, 120)}…`
                  : item.meaning;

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
              ? `<div style="margin-top: 8px; font-size: 0.79rem; color: var(--shell-danger);">${parsedState.errors.slice(0, 3).map((e) => `<div>⚠️ ${escapeHTML(e)}</div>`).join('')}</div>`
              : '';

          previewArea.innerHTML = `
            <div class="io-stat-pills" style="margin-bottom: 10px;">
              ${parsedState.formatLabel ? `<span class="io-stat-pill">${parsedState.formatLabel}</span>` : ''}
              <span class="io-stat-pill ok">✓ Hợp lệ: ${annotated.length} từ</span>
              ${dupCount > 0 ? `<span class="io-stat-pill dup">⚠️ Trùng kho: ${dupCount}</span>` : ''}
              ${parsedState.errors.length > 0 ? `<span class="io-stat-pill err">✕ Lỗi: ${parsedState.errors.length}</span>` : ''}
            </div>
            <div class="gm-paste-preview-list">
              ${cardsHtml}
            </div>
            ${moreNote}
            ${errorNote}
          `;

          confirmBtn.disabled = actionableCount === 0;
          if (actionableCount === 0) {
            confirmBtn.textContent = 'Không có từ mới để nhập';
          } else if (dupMode === 'update' && dupCount > 0) {
            confirmBtn.textContent = `💾 Nhập ${newCount} mới · Cập nhật ${dupCount}`;
          } else {
            confirmBtn.textContent = `💾 Nhập ${actionableCount} từ vào kho`;
          }
        };

        textarea.addEventListener('input', renderPreview);
        dupSelect.addEventListener('change', renderPreview);

        confirmBtn.addEventListener('click', () => {
          if (parsedState.items.length === 0) return;
          const res = commitVocabDrafts(parsedState.items, {
            duplicateMode: dupSelect.value,
            defaultLevel: clampLevel(lvSelect.value),
            preserveBackupMeta: false
          });

          closeIOModal();

          const parts = [];
          if (res.added > 0) parts.push(`thêm ${res.added} từ mới`);
          if (res.updated > 0) parts.push(`cập nhật ${res.updated} từ`);
          if (res.skipped > 0) parts.push(`bỏ qua ${res.skipped} từ trùng`);

          showToast(`✅ Đã ${parts.join(', ') || 'hoàn tất nhập dữ liệu'}!`);
          if (typeof onImported === 'function') onImported(res);
        });

        setTimeout(() => textarea.focus(), 60);
      }
    });
  },

  /**
   * 2. HỘP THOẠI NHẬP TỆP TỪ VỰNG (.xlsx, .xls, .csv, .json)
   */
  openImportModal(onImported = null) {
    const existingKeys = new Set(
      getVocabList().map((v) => buildVocabDedupKey(v.kanji, v.reading))
    );

    let loadedItems = [];
    let loadedErrors = [];
    let isJsonBackup = false;
    let loadedFileName = '';

    const bodyHtml = `
      <div class="io-template-bar">
        <span>📄 Chưa có file mẫu? Tải nhanh bảng 8 cột chuẩn:</span>
        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
          <button type="button" class="shell-secondary-btn" id="tv-tpl-xlsx" style="padding: 5px 10px; font-size: 0.78rem;">📊 Mẫu Excel</button>
          <button type="button" class="shell-secondary-btn" id="tv-tpl-csv" style="padding: 5px 10px; font-size: 0.78rem;">📄 Mẫu CSV</button>
        </div>
      </div>

      <div class="io-dropzone" id="tv-import-dropzone">
        <input type="file" id="tv-import-file" accept=".xlsx,.xls,.csv,.json" style="display: none;" />
        <div class="io-dropzone-icon">📂</div>
        <div class="io-dropzone-title" id="tv-dropzone-title">Bấm để chọn tệp hoặc kéo thả vào đây</div>
        <div class="io-dropzone-sub">Hỗ trợ Excel (.xlsx, .xls), CSV (.csv) và bản sao lưu JSON (.json)</div>
      </div>

      <div class="form-row-2">
        <div class="form-field">
          <label class="form-label">Xử lý khi trùng từ</label>
          <select class="form-select" id="tv-import-dup-mode">
            <option value="skip">Bỏ qua từ bị trùng</option>
            <option value="update">Cập nhật nội dung mới (giữ Lv &amp; chip)</option>
            <option value="keep">Vẫn thêm mới (cho phép trùng)</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label">Cấp độ mặc định (nếu thiếu cột Lv)</label>
          <select class="form-select" id="tv-import-default-lv" name="level">
            ${renderLevelOptions(0)}
          </select>
        </div>
      </div>

      <div id="tv-import-preview"></div>
    `;

    const footerHtml = `
      <button type="button" class="shell-secondary-btn" id="io-modal-cancel">Hủy</button>
      <button type="button" class="shell-action-btn" id="tv-import-confirm-btn" disabled>
        📥 Nhập vào kho
      </button>
    `;

    openIOModal({
      title: '📥 Nhập từ vựng từ tệp',
      bodyHtml,
      footerHtml,
      afterRender: (bodyEl, footerEl) => {
        const dropzone = bodyEl.querySelector('#tv-import-dropzone');
        const fileInput = bodyEl.querySelector('#tv-import-file');
        const dropTitle = bodyEl.querySelector('#tv-dropzone-title');
        const dupSelect = bodyEl.querySelector('#tv-import-dup-mode');
        const lvSelect = bodyEl.querySelector('#tv-import-default-lv');
        const previewEl = bodyEl.querySelector('#tv-import-preview');
        const confirmBtn = footerEl.querySelector('#tv-import-confirm-btn');

        bodyEl.querySelector('#tv-tpl-xlsx')?.addEventListener('click', () => downloadTemplate('xlsx'));
        bodyEl.querySelector('#tv-tpl-csv')?.addEventListener('click', () => downloadTemplate('csv'));

        const renderPreview = () => {
          if (!loadedFileName) {
            previewEl.innerHTML = '';
            confirmBtn.disabled = true;
            confirmBtn.textContent = '📥 Nhập vào kho';
            return;
          }

          const dupMode = dupSelect.value;
          let dupCount = 0;
          const annotated = loadedItems.map((item) => {
            const isDup = existingKeys.has(buildVocabDedupKey(item.kanji, item.reading));
            if (isDup) dupCount++;
            return { item, isDup };
          });

          const newCount = annotated.length - dupCount;
          const actionableCount = dupMode === 'skip' ? newCount : annotated.length;

          const rowsHtml = annotated
            .slice(0, 8)
            .map(
              ({ item, isDup }) => `
              <tr>
                <td><strong>${escapeHTML(item.kanji || '—')}</strong></td>
                <td>${escapeHTML(item.reading || '—')}</td>
                <td>${escapeHTML(item.meaning.length > 70 ? `${item.meaning.slice(0, 70)}…` : item.meaning)}</td>
                <td>${isDup ? '<span class="io-stat-pill dup" style="padding:1px 7px;font-size:0.72rem;">Trùng</span>' : '<span class="io-stat-pill ok" style="padding:1px 7px;font-size:0.72rem;">Mới</span>'}</td>
              </tr>
            `
            )
            .join('');

          previewEl.innerHTML = `
            <div class="io-stat-pills" style="margin-bottom: 10px;">
              <span class="io-stat-pill">📄 ${escapeHTML(loadedFileName)}</span>
              <span class="io-stat-pill ok">✓ Hợp lệ: ${annotated.length}</span>
              ${dupCount > 0 ? `<span class="io-stat-pill dup">⚠️ Trùng: ${dupCount}</span>` : ''}
              ${loadedErrors.length > 0 ? `<span class="io-stat-pill err">✕ Lỗi: ${loadedErrors.length}</span>` : ''}
            </div>
            ${
              annotated.length > 0
                ? `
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
                  <tbody>${rowsHtml}</tbody>
                </table>
              </div>
              ${
                annotated.length > 8
                  ? `<div style="font-size: 0.78rem; color: var(--shell-text-muted); margin-top: 6px;">… hiển thị 8/${annotated.length} từ đầu tiên</div>`
                  : ''
              }
            `
                : ''
            }
            ${
              loadedErrors.length > 0
                ? `<div style="margin-top: 8px; font-size: 0.79rem; color: var(--shell-danger);">${loadedErrors.slice(0, 4).map((e) => `<div>⚠️ ${escapeHTML(e)}</div>`).join('')}</div>`
                : ''
            }
          `;

          confirmBtn.disabled = actionableCount === 0;
          confirmBtn.textContent =
            actionableCount > 0
              ? `📥 Nhập ${actionableCount} từ vào kho`
              : 'Không có từ hợp lệ để nhập';
        };

        const handleFile = async (file) => {
          if (!file) return;
          loadedFileName = file.name;
          loadedItems = [];
          loadedErrors = [];
          isJsonBackup = false;
          dropTitle.textContent = `📄 Đang đọc: ${file.name}`;

          const ext = (file.name.split('.').pop() || '').toLowerCase();
          try {
            if (ext === 'json') {
              const text = await file.text();
              const parsed = JSON.parse(text);
              const arr = Array.isArray(parsed)
                ? parsed
                : Array.isArray(parsed?.items)
                  ? parsed.items
                  : Array.isArray(parsed?.vocab)
                    ? parsed.vocab
                    : null;

              if (!arr) {
                loadedErrors = ['File JSON không đúng cấu trúc danh sách từ vựng.'];
              } else {
                isJsonBackup = true;
                arr.forEach((raw, idx) => {
                  const kanji = cleanCellText(raw.kanji, { singleLine: true });
                  const reading = cleanCellText(raw.reading, { singleLine: true });
                  const meaning = cleanCellText(raw.meaning, { singleLine: false });
                  if ((!kanji && !reading) || !meaning) {
                    loadedErrors.push(`Mục #${idx + 1}: Thiếu Kanji/Phiên âm hoặc Nghĩa.`);
                    return;
                  }
                  loadedItems.push({
                    id: raw.id,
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
                    level: Number.isFinite(raw.level) ? clampLevel(raw.level) : null,
                    nextReviewAt: Number.isFinite(raw.nextReviewAt) ? raw.nextReviewAt : undefined,
                    correctCount: Number.isFinite(raw.correctCount) ? raw.correctCount : 0,
                    wrongCount: Number.isFinite(raw.wrongCount) ? raw.wrongCount : 0
                  });
                });
              }
            } else if (ext === 'csv') {
              const text = await file.text();
              const matrix = parseCSVText(text);
              const res = parseMatrixRows(matrix);
              loadedItems = res.items;
              loadedErrors = res.errors;
            } else if (ext === 'xlsx' || ext === 'xls') {
              if (!window.XLSX) {
                loadedErrors = [
                  'Không nạp được thư viện đọc Excel (có thể máy đang offline). Bạn hãy lưu file sang CSV hoặc dùng chức năng Dán mẫu AI nhé!'
                ];
              } else {
                const buf = await file.arrayBuffer();
                const wb = window.XLSX.read(buf, { type: 'array' });
                const firstSheet = wb.Sheets[wb.SheetNames[0]];
                const matrix = window.XLSX.utils.sheet_to_json(firstSheet, {
                  header: 1,
                  defval: ''
                });
                const res = parseMatrixRows(matrix);
                loadedItems = res.items;
                loadedErrors = res.errors;
              }
            } else {
              loadedErrors = ['Định dạng tệp chưa được hỗ trợ. Hãy chọn .xlsx, .xls, .csv hoặc .json.'];
            }
          } catch (err) {
            console.error('[VocabIO] Lỗi đọc file:', err);
            loadedErrors = ['Không thể đọc tệp này. Hãy kiểm tra lại định dạng file.'];
          }

          dropTitle.textContent = `📄 Đã chọn: ${file.name}`;
          renderPreview();
        };

        dropzone.addEventListener('click', () => fileInput.click());
        fileInput.addEventListener('change', () => {
          if (fileInput.files && fileInput.files[0]) {
            handleFile(fileInput.files[0]);
          }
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
          const file = e.dataTransfer?.files?.[0];
          if (file) handleFile(file);
        });

        dupSelect.addEventListener('change', renderPreview);

        confirmBtn.addEventListener('click', () => {
          if (loadedItems.length === 0) return;
          const res = commitVocabDrafts(loadedItems, {
            duplicateMode: dupSelect.value,
            defaultLevel: clampLevel(lvSelect.value),
            preserveBackupMeta: isJsonBackup
          });

          closeIOModal();
          const parts = [];
          if (res.added > 0) parts.push(`thêm ${res.added} từ mới`);
          if (res.updated > 0) parts.push(`cập nhật ${res.updated} từ`);
          if (res.skipped > 0) parts.push(`bỏ qua ${res.skipped} từ trùng`);

          showToast(`✅ Đã ${parts.join(', ') || 'hoàn tất nhập file'}!`);
          if (typeof onImported === 'function') onImported(res);
        });
      }
    });
  },

  /**
   * 3. HỘP THOẠI XUẤT FILE TỪ VỰNG (Excel .xlsx, CSV .csv, JSON sao lưu đầy đủ)
   */
  openExportModal(selectedIds = new Set()) {
    const allItems = getVocabList();
    if (allItems.length === 0) {
      showToast('Kho Từ vựng đang trống, chưa có dữ liệu để xuất!');
      return;
    }

    const selectedItems = allItems.filter((item) => selectedIds && selectedIds.has(item.id));
    const hasSelected = selectedItems.length > 0;

    const bodyHtml = `
      ${
        hasSelected
          ? `
        <div class="form-field">
          <label class="form-label">Phạm vi xuất dữ liệu</label>
          <select class="form-select" id="tv-export-scope">
            <option value="selected">Chỉ xuất ${selectedItems.length} từ đang tick chọn</option>
            <option value="all">Xuất toàn bộ kho (${allItems.length} từ)</option>
          </select>
        </div>
      `
          : `
        <p style="margin: 0; font-size: 0.9rem; color: var(--shell-text-muted);">
          Sẵn sàng xuất toàn bộ <strong>${allItems.length} từ vựng</strong> trong kho. Chọn định dạng bạn muốn tải về:
        </p>
      `
      }

      <div class="io-export-grid">
        <button type="button" class="io-export-card" id="tv-exp-xlsx">
          <div>
            <div class="io-export-card-title">📊 Xuất bảng Excel (.xlsx)</div>
            <div class="io-export-card-desc">Đầy đủ 8 cột nội dung + Lv + số lần đúng/sai, mở trực tiếp bằng Excel / Google Sheets.</div>
          </div>
          <span class="io-export-badge">.xlsx</span>
        </button>

        <button type="button" class="io-export-card" id="tv-exp-csv">
          <div>
            <div class="io-export-card-title">📄 Xuất tệp CSV (.csv)</div>
            <div class="io-export-card-desc">Nhẹ, mã hóa UTF-8 chuẩn không lỗi chữ tiếng Nhật/Việt, hoạt động 100% offline.</div>
          </div>
          <span class="io-export-badge">.csv</span>
        </button>

        <button type="button" class="io-export-card" id="tv-exp-json">
          <div>
            <div class="io-export-card-title">💾 Sao lưu đầy đủ JSON (.json)</div>
            <div class="io-export-card-desc">Giữ nguyên toàn bộ lịch ôn SRS, cấp độ, số lần đúng/sai và các chip liên kết thủ công.</div>
          </div>
          <span class="io-export-badge">.json</span>
        </button>
      </div>
    `;

    openIOModal({
      title: '📤 Xuất dữ liệu Từ vựng',
      bodyHtml,
      afterRender: (bodyEl) => {
        const getTargetItems = () => {
          const scopeEl = bodyEl.querySelector('#tv-export-scope');
          if (scopeEl && scopeEl.value === 'selected') return selectedItems;
          return allItems;
        };

        const stamp = getDateStamp();

        bodyEl.querySelector('#tv-exp-xlsx')?.addEventListener('click', () => {
          const list = getTargetItems();
          if (downloadVocabExcel(list, `tuvung-${stamp}.xlsx`)) {
            closeIOModal();
            showToast(`📊 Đã xuất ${list.length} từ vựng ra file Excel!`);
          }
        });

        bodyEl.querySelector('#tv-exp-csv')?.addEventListener('click', () => {
          const list = getTargetItems();
          downloadVocabCSV(list, `tuvung-${stamp}.csv`);
          closeIOModal();
          showToast(`📄 Đã xuất ${list.length} từ vựng ra file CSV!`);
        });

        bodyEl.querySelector('#tv-exp-json')?.addEventListener('click', () => {
          const list = getTargetItems();
          const payload = {
            app: 'OnTapTongHop',
            module: 'tuvung',
            exportedAt: new Date().toISOString(),
            count: list.length,
            items: list
          };
          const blob = new Blob([JSON.stringify(payload, null, 2)], {
            type: 'application/json;charset=utf-8;'
          });
          triggerDownload(blob, `tuvung-backup-${stamp}.json`);
          closeIOModal();
          showToast(`💾 Đã sao lưu ${list.length} từ vựng ra file JSON!`);
        });
      }
    });
  }
};