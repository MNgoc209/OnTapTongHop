import {
  clampLevel,
  calcNextReviewAt,
  escapeHTML,
  createId
} from '../../js/srs.js';
import {
  openIOModal,
  closeIOModal,
  showToast
} from '../../js/ui.js';
import { getGrammarList, saveGrammarList } from './nguphap-data.js';

/**
 * Quy chuẩn 12 cột Ngữ pháp (giữ nguyên 9 cột đầu đúng thứ tự 1-2-3-6-4-5-7-8-9 để tương thích 100% file 9 cột cũ):
 * 0: MauNguPhap | 1: Nhom | 2: YNghia | 3: CachDung | 4: CachChia
 * 5: ChuThich   | 6: ViDu | 7: PhanBiet | 8: MauTuongTu
 * 9: TrinhDoVanPhong | 10: LuuYTranhSai | 11: DoanVanMau
 */
export const GRAMMAR_COLUMNS = [
  {
    key: 'pattern',
    header: 'MauNguPhap',
    aliases: ['maunguphap', 'nguphap', 'pattern', 'grammar', 'tennguphap', 'maucau'],
    jpAliases: ['文法', '文型', '表現']
  },
  {
    key: 'group',
    header: 'Nhom',
    aliases: ['nhom', 'group', 'chude', 'category', 'topic', 'nhomnguphap'],
    jpAliases: ['グループ', '分類', '項目']
  },
  {
    key: 'meaning',
    header: 'YNghia',
    aliases: ['ynghia', 'meaning', 'nghia', 'vietnamese', 'vi'],
    jpAliases: ['意味']
  },
  {
    key: 'usage',
    header: 'CachDung',
    aliases: ['cachdung', 'usage', 'ngucanh', 'luuy', 'sacthai', 'ngucanhsacthai', 'cachdungluuy'],
    jpAliases: ['使い方', '用法', '注意']
  },
  {
    key: 'formation',
    header: 'CachChia',
    aliases: ['cachchia', 'cachkethop', 'cautruc', 'formation', 'structure', 'ketnoi'],
    jpAliases: ['接続', '形', '構成']
  },
  {
    key: 'notes',
    header: 'ChuThich',
    aliases: ['chuthich', 'chuthichthem', 'notes', 'note', 'ghichu', 'bosung'],
    jpAliases: ['備考', 'メモ', '補足']
  },
  {
    key: 'examples',
    header: 'ViDu',
    aliases: ['vidu', 'cauvidu', 'examples', 'example'],
    jpAliases: ['例文', '例']
  },
  {
    key: 'distinction',
    header: 'PhanBiet',
    aliases: ['phanbiet', 'distinction', 'sosanh', 'compare', 'diff'],
    jpAliases: ['区別', '比較', '違い']
  },
  {
    key: 'similar',
    header: 'MauTuongTu',
    aliases: ['mautuongtu', 'tuongtu', 'similar', 'dongnghia', 'synonyms'],
    jpAliases: ['類義', '類似', '似た表現']
  },
  {
    key: 'levelStyle',
    header: 'TrinhDoVanPhong',
    aliases: ['trinhdovanphong', 'trinhdo', 'vanphong', 'levelstyle', 'jlpt', 'style'],
    jpAliases: ['レベル', '文体']
  },
  {
    key: 'caution',
    header: 'LuuYTranhSai',
    aliases: ['luuytranhsai', 'tranhsai', 'rangbuoc', 'caution', 'warning', 'bayjlpt'],
    jpAliases: ['誤用注意', '注意点']
  },
  {
    key: 'passage',
    header: 'DoanVanMau',
    aliases: ['doanvanmau', 'doanvan', 'hoithoai', 'passage', 'dialogue'],
    jpAliases: ['会話例', '本文', '例文集']
  }
];

/**
 * Làm gọn nhiều dòng trống liên tiếp và khoảng trắng đầu cuối
 */
function cleanMultiline(text = '') {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Bỏ dấu gạch đầu dòng đầu câu (nếu cần làm gọn mục 1 dòng như Ý nghĩa chính)
 */
function stripLeadingBullet(line = '') {
  return String(line || '').replace(/^\s*[-•*]\s+/, '').trim();
}

/**
 * Chuẩn hóa nhãn tiêu đề mục trong bài khuôn mẫu Markdown để nhận diện linh hoạt
 */
function normalizeSectionLabel(str = '') {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s&/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Phân tích 1 khối Markdown khuôn mẫu Ngữ pháp thành object chuẩn
 */
function parseSingleMarkdownBlock(blockText) {
  const lines = String(blockText || '').replace(/\r\n?/g, '\n').split('\n');
  let pattern = '';

  // 1. Trích tên mẫu ngữ pháp ở dòng tiêu đề ## ...
  let startIdx = 0;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    const hMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (hMatch) {
      pattern = hMatch[1].replace(/^\*\*|\*\*$/g, '').trim();
      startIdx = i + 1;
    }
    break;
  }

  // 2. Quét từng mục **Nhãn:**
  const sections = {
    group: [],
    levelStyle: [],
    meaningBlock: [],
    structureBlock: [],
    caution: [],
    examples: [],
    distinction: [],
    passageJp: [],
    passageVi: [],
    similar: []
  };

  let currentSection = null;

  const detectSectionKey = (rawLabel) => {
    const norm = normalizeSectionLabel(rawLabel);
    if (norm.includes('nhom ngu phap') || norm === 'nhom') return 'group';
    if (norm.includes('trinh do') || norm.includes('van phong')) return 'levelStyle';
    if (norm.includes('y nghia')) return 'meaningBlock';
    if (norm === 'cau truc' || norm.includes('cach chia') || norm.includes('cach ket hop')) return 'structureBlock';
    if (norm.includes('luu y tranh sai') || norm.includes('rang buoc ve sau')) return 'caution';
    if (norm.includes('truong hop') || norm.includes('vi du tieu bieu') || norm === 'vi du') return 'examples';
    if (norm.includes('tuong duong') || norm.includes('phan biet')) return 'distinction';
    if (norm.includes('mau tuong tu')) return 'similar';
    if (norm.includes('doan van mau')) return 'passageJp';
    if (norm.includes('dich nghia')) return 'passageVi';
    return null;
  };

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Bỏ qua đường kẻ ngang phân tách --- giữa các mẫu
    if (/^[-*_]{3,}$/.test(trimmed)) continue;

    // Nhận diện đầu mục dạng: **Nhãn:** nội dung hoặc **Nhãn**: nội dung
    const secMatch = trimmed.match(/^\*\*([^*]+?):?\*\*\s*:?\s*(.*)$/);
    if (secMatch) {
      const detected = detectSectionKey(secMatch[1]);
      if (detected) {
        currentSection = detected;
        if (secMatch[2] && secMatch[2].trim()) {
          sections[currentSection].push(secMatch[2].trim());
        }
        continue;
      }
    }

    if (currentSection) {
      sections[currentSection].push(line);
    }
  }

  // 3. Tách khối "Ý nghĩa, Ngữ cảnh & Sắc thái" -> meaning + usage
  const meaningLines = [];
  const usageLines = [];
  let inUsageSub = false;

  sections.meaningBlock.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      if (inUsageSub) usageLines.push('');
      return;
    }

    const usageMatch = trimmed.match(
      /^(?:[-•*]\s*)?\*\*[^*]*?(?:ngữ\s*cảnh|sắc\s*thái|cách\s*dùng)[^*]*?:?\*\*\s*:?\s*(.*)$/i
    );
    if (usageMatch) {
      inUsageSub = true;
      if (usageMatch[1] && usageMatch[1].trim()) {
        usageLines.push(usageMatch[1].trim());
      }
      return;
    }

    if (inUsageSub) {
      usageLines.push(trimmed);
    } else {
      meaningLines.push(stripLeadingBullet(trimmed));
    }
  });

  // 4. Tách khối "Cấu trúc" -> formation + notes (tự cắt dòng "(Chú thích thêm):")
  const formationLines = [];
  const notesLines = [];
  let inNotesSub = false;

  sections.structureBlock.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) {
      if (inNotesSub) notesLines.push('');
      return;
    }

    const noteMatch = trimmed.match(
      /^(?:[-•*]\s*)?(?:\*\*)?\s*\(?\s*chú\s*thích\s*thêm\s*\)?\s*:?\s*(?:\*\*)?\s*:?\s*(.*)$/i
    );
    if (noteMatch) {
      inNotesSub = true;
      if (noteMatch[1] && noteMatch[1].trim()) {
        notesLines.push(noteMatch[1].trim());
      }
      return;
    }

    if (inNotesSub) {
      notesLines.push(trimmed);
    } else {
      formationLines.push(stripLeadingBullet(trimmed));
    }
  });

  // 5. Gộp "Đoạn văn mẫu thực tế" + "Dịch nghĩa tiếng Việt" vào 1 ô passage sạch gọn
  const jpText = cleanMultiline(sections.passageJp.join('\n'));
  const viText = cleanMultiline(sections.passageVi.join('\n'));
  let passage = '';
  if (jpText && viText) {
    passage = `${jpText}\n\n**Dịch nghĩa tiếng Việt:**\n${viText}`;
  } else {
    passage = jpText || viText;
  }

  return {
    pattern: pattern.trim(),
    group: cleanMultiline(sections.group.join(' ')),
    levelStyle: cleanMultiline(sections.levelStyle.join(' ')),
    meaning: cleanMultiline(meaningLines.join('\n')),
    formation: cleanMultiline(formationLines.join('\n')),
    notes: cleanMultiline(notesLines.join('\n')),
    usage: cleanMultiline(usageLines.join('\n')),
    caution: cleanMultiline(sections.caution.join('\n')),
    examples: cleanMultiline(sections.examples.join('\n')),
    distinction: cleanMultiline(sections.distinction.join('\n')),
    similar: cleanMultiline(sections.similar.join('\n')),
    passage
  };
}

/**
 * Bóc tách toàn bộ văn bản dán vào (hỗ trợ dán liền lúc 1 hoặc nhiều mẫu `## ...`)
 */
export function parseGrammarMarkdownText(rawText = '') {
  const normalized = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  // Tách theo các dòng tiêu đề cấp 2 `## ...` ở đầu dòng
  const chunks = normalized
    .split(/(?=^##\s+)/m)
    .map((c) => c.trim())
    .filter(Boolean);

  const results = [];
  chunks.forEach((chunk) => {
    const parsed = parseSingleMarkdownBlock(chunk);
    if (parsed.pattern || parsed.meaning) {
      results.push(parsed);
    }
  });

  return results;
}

export const GrammarIO = {
  normalizeHeader(str = '') {
    return String(str)
      .replace(/^\uFEFF/, '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  },

  matchHeaderKey(cellText = '') {
    const raw = String(cellText ?? '').replace(/^\uFEFF/, '').trim();
    if (!raw) return null;
    const norm = this.normalizeHeader(raw);

    for (const col of GRAMMAR_COLUMNS) {
      if (norm && col.aliases.includes(norm)) return col.key;
      if (col.jpAliases && col.jpAliases.includes(raw)) return col.key;
    }
    return null;
  },

  /**
   * Chuẩn hóa khóa kiểm tra trùng theo Mẫu ngữ pháp (đồng nhất dấu sóng & khoảng trắng)
   */
  makeDuplicateKey(item) {
    return String(item.pattern || '')
      .trim()
      .replace(/[～〜~]/g, '～')
      .replace(/[\s\u3000]+/g, '')
      .toLowerCase();
  },

  decodeCsvBuffer(buffer) {
    const bytes = new Uint8Array(buffer);
    let encoding = 'utf-8';
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
      encoding = 'utf-16le';
    } else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
      encoding = 'utf-16be';
    }
    const text = new TextDecoder(encoding).decode(bytes);
    return text.replace(/^\uFEFF/, '');
  },

  detectCsvDelimiter(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const logicalLines = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        current += ch;
        if (ch === '"' && next === '"') {
          current += next;
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        }
      } else if (ch === '"') {
        inQuotes = true;
        current += ch;
      } else if (ch === '\r' && next === '\n') {
        if (current.trim() && !/^[\s;,\t]+$/.test(current)) {
          logicalLines.push(current);
        }
        current = '';
        i++;
        if (logicalLines.length >= 8) break;
      } else if (ch === '\n' || ch === '\r') {
        if (current.trim() && !/^[\s;,\t]+$/.test(current)) {
          logicalLines.push(current);
        }
        current = '';
        if (logicalLines.length >= 8) break;
      } else {
        current += ch;
      }
    }

    if (current.trim() && !/^[\s;,\t]+$/.test(current) && logicalLines.length < 8) {
      logicalLines.push(current);
    }

    if (logicalLines.length === 0) return ',';

    const countOutsideQuotes = (line, sep) => {
      let count = 0;
      let q = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (q) {
          if (ch === '"' && line[i + 1] === '"') i++;
          else if (ch === '"') q = false;
        } else if (ch === '"') {
          q = true;
        } else if (ch === sep) {
          count++;
        }
      }
      return count;
    };

    const candidates = [';', ',', '\t'];
    let bestSep = ',';
    let bestScore = -Infinity;

    candidates.forEach((sep) => {
      const counts = logicalLines.map((line) => countOutsideQuotes(line, sep));
      if (!counts.some((c) => c > 0)) return;

      const min = Math.min(...counts);
      const max = Math.max(...counts);
      const avg = counts.reduce((a, b) => a + b, 0) / counts.length;

      let score = 0;
      if (min > 0) score += 1000;
      if (min === max && min > 0) score += 500;
      else score -= (max - min) * 40;
      if (min >= 2 && max <= 16) score += 200;
      const rounded = Math.round(avg);
      if (rounded === 8 || rounded === GRAMMAR_COLUMNS.length - 1) score += 150;
      score += avg;

      if (score > bestScore) {
        bestScore = score;
        bestSep = sep;
      }
    });

    return bestScore > -Infinity ? bestSep : ',';
  },

  parseCsvToMatrix(text) {
    const clean = String(text || '').replace(/^\uFEFF/, '');
    const delimiter = this.detectCsvDelimiter(clean);
    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }

    if (cell.length > 0 || row.length > 0) {
      row.push(cell);
      rows.push(row);
    }

    return rows;
  },

  parseRowsMatrix(matrix) {
    const nonEmptyRows = (matrix || []).filter(
      (r) => Array.isArray(r) && r.some((v) => String(v ?? '').trim() !== '')
    );

    if (nonEmptyRows.length === 0) {
      return { hasHeader: false, rows: [] };
    }

    const firstRow = nonEmptyRows[0];
    const headerIndexMap = {};

    firstRow.forEach((cell, idx) => {
      const key = this.matchHeaderKey(cell);
      if (key && headerIndexMap[key] === undefined) {
        headerIndexMap[key] = idx;
      }
    });

    const matchedCount = Object.keys(headerIndexMap).length;
    const nonEmptyCellsInFirst = firstRow.filter(
      (c) => String(c ?? '').trim() !== ''
    ).length;

    const hasHeader =
      matchedCount >= 2 || (matchedCount === 1 && nonEmptyCellsInFirst <= 2);

    const dataRows = hasHeader ? nonEmptyRows.slice(1) : nonEmptyRows;

    const mapped = dataRows.map((r) => {
      const obj = {};
      if (hasHeader) {
        GRAMMAR_COLUMNS.forEach((col) => {
          const colIdx = headerIndexMap[col.key];
          obj[col.key] =
            colIdx !== undefined && r[colIdx] !== undefined
              ? String(r[colIdx]).trim()
              : '';
        });
      } else {
        GRAMMAR_COLUMNS.forEach((col, colIdx) => {
          obj[col.key] =
            r[colIdx] !== undefined ? String(r[colIdx]).trim() : '';
        });
      }
      return obj;
    });

    return { hasHeader, rows: mapped };
  },

  triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  formatDateStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  },

  csvEscape(val = '') {
    const str = String(val ?? '');
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  },

  toSheetRows(items) {
    return items.map((item) => ({
      MauNguPhap: item.pattern || '',
      Nhom: item.group || '',
      YNghia: item.meaning || '',
      CachDung: item.usage || '',
      CachChia: item.formation || '',
      ChuThich: item.notes || '',
      ViDu: item.examples || '',
      PhanBiet: item.distinction || '',
      MauTuongTu: item.similar || '',
      TrinhDoVanPhong: item.levelStyle || '',
      LuuYTranhSai: item.caution || '',
      DoanVanMau: item.passage || ''
    }));
  },

  exportCSV(items, filename) {
    const headers = GRAMMAR_COLUMNS.map((c) => c.header);
    const rows = this.toSheetRows(items);
    const lines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => this.csvEscape(r[h])).join(','))
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;'
    });
    this.triggerDownload(blob, filename);
  },

  exportExcel(items, filename) {
    if (typeof window.XLSX === 'undefined') {
      showToast('⚠️ Chưa tải được SheetJS, tự chuyển sang xuất CSV UTF-8!');
      this.exportCSV(items, filename.replace(/\.xlsx$/i, '.csv'));
      return;
    }
    const rows = this.toSheetRows(items);
    const ws = window.XLSX.utils.json_to_sheet(rows, {
      header: GRAMMAR_COLUMNS.map((c) => c.header)
    });
    ws['!cols'] = [
      { wch: 22 }, { wch: 24 }, { wch: 32 },
      { wch: 30 }, { wch: 28 }, { wch: 26 },
      { wch: 36 }, { wch: 32 }, { wch: 22 },
      { wch: 26 }, { wch: 30 }, { wch: 38 }
    ];
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'NguPhap');
    window.XLSX.writeFile(wb, filename);
  },

  exportJSON(items, filename) {
    const payload = {
      app: 'OnTapTongHop',
      type: 'nguphap_backup',
      exportedAt: new Date().toISOString(),
      count: items.length,
      items
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;'
    });
    this.triggerDownload(blob, filename);
  },

  downloadTemplateCSV() {
    this.exportCSV(this.getSampleRows(), 'Mau_Nhap_NguPhap_12Cot.csv');
  },

  downloadTemplateExcel() {
    this.exportExcel(this.getSampleRows(), 'Mau_Nhap_NguPhap_12Cot.xlsx');
  },

  getSampleRows() {
    return [
      {
        pattern: '〜あげく（に）',
        group: 'Nhóm chỉ trình tự - kết quả',
        levelStyle: 'JLPT N2 | Văn viết & Giao tiếp thông thường',
        meaning: 'Sau khi làm gì đó mãi / rốt cuộc thì / cuối cùng lại...',
        usage: 'Diễn tả kết cục tiêu cực, thất vọng sau một quá trình dài tốn công sức.',
        formation: 'V-た + あげく（に）\nN + の + あげく（に）',
        notes: 'Có thể dùng dạng `〜あげくの + N` hoặc `〜あげくの果てに`.',
        caution: 'Vế sau hầu hết là kết quả xấu và luôn ở thì quá khứ.',
        examples: '- 散々 (さんざん) 悩んだ (なやんだ)**あげく**、結局何 (なに) も買わなかった。\n(Sau khi đắn đo mãi, cuối cùng tôi chẳng mua gì cả.)',
        distinction: '| Mẫu câu | Sắc thái | Điểm khác biệt |\n| --- | --- | --- |\n| **〜あげく（に）** | Tiêu cực | Chủ yếu dùng cho kết quả xấu |\n| **〜末に** | Trung tính | Dùng cho cả kết quả tốt lẫn xấu |',
        similar: '〜末に / 〜結果',
        passage: '何時間も迷った**あげく**、不良品を買ってしまった。\n\n**Dịch nghĩa tiếng Việt:**\nSau mấy tiếng đắn đo mãi, cuối cùng lại mua trúng hàng lỗi.'
      }
    ];
  },

  async parseUploadedFile(file) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();

    if (ext === 'json') {
      const text = (await file.text()).replace(/^\uFEFF/, '');
      const parsed = JSON.parse(text);
      const rawArr = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.items)
          ? parsed.items
          : null;
      if (!rawArr) {
        throw new Error('Tệp JSON không đúng cấu trúc dữ liệu Ngữ pháp.');
      }
      return { isJsonBackup: true, hasHeader: true, rows: rawArr };
    }

    if (ext === 'csv') {
      const buffer = await file.arrayBuffer();
      const text = this.decodeCsvBuffer(buffer);
      const matrix = this.parseCsvToMatrix(text);
      const { hasHeader, rows } = this.parseRowsMatrix(matrix);
      return { isJsonBackup: false, hasHeader, rows };
    }

    if (typeof window.XLSX !== 'undefined') {
      const buffer = await file.arrayBuffer();
      const wb = window.XLSX.read(buffer, { type: 'array', codepage: 65001 });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const matrix = window.XLSX.utils.sheet_to_json(firstSheet, {
        header: 1,
        defval: ''
      });
      const { hasHeader, rows } = this.parseRowsMatrix(matrix);
      return { isJsonBackup: false, hasHeader, rows };
    }

    throw new Error(
      'Cần kết nối mạng để tải SheetJS khi đọc file Excel (.xlsx/.xls), hoặc hãy dùng file .csv / .json.'
    );
  },

  /**
   * Hàm lưu chung dùng cho cả Import File lẫn Dán nhanh khuôn mẫu AI
   */
  commitImportedRows(validRows, { dupMode = 'skip', isJsonBackup = false, reverseOrder = true } = {}) {
    const list = getGrammarList();
    const keyToOldItem = new Map(
      list.map((item) => [this.makeDuplicateKey(item), item])
    );
    const idToOldItem = new Map(list.map((item) => [item.id, item]));
    const usedIds = new Set(list.map((item) => item.id));

    const rowsToProcess = reverseOrder ? [...validRows].reverse() : [...validRows];

    const importedOrdered = [];
    const placedOldIds = new Set();
    const placedIndexById = new Map();

    let added = 0;
    let updated = 0;
    let reordered = 0;

    const buildUpdatedItem = (old, r) => ({
      ...old,
      pattern: (r.pattern || '').trim(),
      group: (r.group || '').trim(),
      levelStyle: (r.levelStyle || '').trim(),
      meaning: (r.meaning || '').trim(),
      usage: (r.usage || '').trim(),
      formation: (r.formation || '').trim(),
      notes: (r.notes || '').trim(),
      caution: (r.caution || '').trim(),
      examples: (r.examples || '').trim(),
      distinction: (r.distinction || '').trim(),
      similar: (r.similar || '').trim(),
      passage: (r.passage || '').trim(),
      ...(isJsonBackup
        ? {
            similarIds: Array.isArray(r.similarIds) ? r.similarIds : old.similarIds,
            distinctionIds: Array.isArray(r.distinctionIds)
              ? r.distinctionIds
              : old.distinctionIds,
            level: clampLevel(r.level ?? old.level),
            nextReviewAt:
              r.nextReviewAt !== undefined ? r.nextReviewAt : old.nextReviewAt,
            correctCount: Number.isFinite(r.correctCount)
              ? r.correctCount
              : old.correctCount,
            wrongCount: Number.isFinite(r.wrongCount)
              ? r.wrongCount
              : old.wrongCount
          }
        : {})
    });

    const buildNewItem = (r) => {
      const candidateId =
        isJsonBackup && r.id && !usedIds.has(r.id) ? r.id : createId('np');
      usedIds.add(candidateId);

      if (isJsonBackup) {
        const lv = clampLevel(r.level ?? 0);
        return {
          id: candidateId,
          pattern: (r.pattern || '').trim(),
          group: (r.group || '').trim(),
          levelStyle: (r.levelStyle || '').trim(),
          meaning: (r.meaning || '').trim(),
          usage: (r.usage || '').trim(),
          formation: (r.formation || '').trim(),
          notes: (r.notes || '').trim(),
          caution: (r.caution || '').trim(),
          examples: (r.examples || '').trim(),
          distinction: (r.distinction || '').trim(),
          distinctionIds: Array.isArray(r.distinctionIds) ? r.distinctionIds : [],
          similar: (r.similar || '').trim(),
          similarIds: Array.isArray(r.similarIds) ? r.similarIds : [],
          passage: (r.passage || '').trim(),
          level: lv,
          nextReviewAt:
            r.nextReviewAt !== undefined ? r.nextReviewAt : calcNextReviewAt(lv),
          correctCount: Number.isFinite(r.correctCount) ? r.correctCount : 0,
          wrongCount: Number.isFinite(r.wrongCount) ? r.wrongCount : 0
        };
      }

      return {
        id: candidateId,
        pattern: (r.pattern || '').trim(),
        group: (r.group || '').trim(),
        levelStyle: (r.levelStyle || '').trim(),
        meaning: (r.meaning || '').trim(),
        usage: (r.usage || '').trim(),
        formation: (r.formation || '').trim(),
        notes: (r.notes || '').trim(),
        caution: (r.caution || '').trim(),
        examples: (r.examples || '').trim(),
        distinction: (r.distinction || '').trim(),
        distinctionIds: [],
        similar: (r.similar || '').trim(),
        similarIds: [],
        passage: (r.passage || '').trim(),
        level: 0,
        nextReviewAt: calcNextReviewAt(0),
        correctCount: 0,
        wrongCount: 0
      };
    };

    rowsToProcess.forEach((r) => {
      const key = this.makeDuplicateKey(r);
      const matchedOld =
        dupMode === 'append'
          ? null
          : keyToOldItem.get(key) ||
            (isJsonBackup && r.id ? idToOldItem.get(r.id) : null);

      if (matchedOld) {
        if (placedOldIds.has(matchedOld.id)) {
          if (dupMode === 'update' && !reverseOrder) {
            const idxInOrdered = placedIndexById.get(matchedOld.id);
            if (idxInOrdered !== undefined) {
              importedOrdered[idxInOrdered] = buildUpdatedItem(
                importedOrdered[idxInOrdered],
                r
              );
            }
          }
          return;
        }

        placedOldIds.add(matchedOld.id);
        if (dupMode === 'skip') {
          placedIndexById.set(matchedOld.id, importedOrdered.length);
          importedOrdered.push(matchedOld);
          reordered++;
        } else {
          const updatedItem = buildUpdatedItem(matchedOld, r);
          placedIndexById.set(matchedOld.id, importedOrdered.length);
          importedOrdered.push(updatedItem);
          updated++;
        }
        return;
      }

      const newItem = buildNewItem(r);
      placedIndexById.set(newItem.id, importedOrdered.length);
      importedOrdered.push(newItem);
      if (dupMode !== 'append') {
        keyToOldItem.set(key, newItem);
        placedOldIds.add(newItem.id);
      }
      added++;
    });

    const remainingOld = list.filter((item) => !placedOldIds.has(item.id));
    const finalList = [...importedOrdered, ...remainingOld];
    saveGrammarList(finalList);

    return { added, updated, reordered };
  },

  /**
   * MỚI: Hộp thoại 📋 Dán nhanh khuôn mẫu Ngữ pháp trực tiếp từ AI (hỗ trợ 1 hoặc nhiều mẫu `## ...`)
   */
  openPasteMarkdownModal(onSuccess) {
    let validRows = [];

    openIOModal({
      title: '📋 Dán nhanh khuôn mẫu Ngữ pháp (Markdown từ AI)',
      bodyHtml: `
        <div class="io-template-bar">
          <div style="line-height: 1.48;">
            <strong>✨ Tự động bóc tách chuẩn khuôn mẫu:</strong>
            <span style="color: var(--shell-text-muted);">
              Chỉ cần copy nguyên bài AI (bắt đầu bằng <code>## Tên ngữ pháp</code>, có thể dán liền lúc nhiều mẫu) rồi dán vào ô bên dưới — web sẽ tự tách Ý nghĩa, Cấu trúc, Chú thích thêm, Lưu ý tránh sai, Ví dụ, Bảng phân biệt &amp; Đoạn văn mẫu!
            </span>
          </div>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>Nội dung khuôn mẫu Ngữ pháp</span>
            <button type="button" class="shell-secondary-btn" id="np-paste-clear" style="padding: 3px 9px; font-size: 0.75rem;">✕ Xóa trắng</button>
          </label>
          <textarea
            class="form-textarea gm-paste-textarea"
            id="np-md-paste-input"
            placeholder="Dán nguyên bài AI vào đây...&#10;&#10;## 〜あげく（に）&#10;**Nhóm ngữ pháp:** ...&#10;**Trình độ & Văn phong:** ...&#10;**Ý nghĩa, Ngữ cảnh & Sắc thái:**&#10;- ..."
          ></textarea>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>Cách xử lý nếu mẫu ngữ pháp đã có sẵn trong kho</span>
          </label>
          <select class="form-select" id="np-paste-dup-mode">
            <option value="update" selected>🔄 Cập nhật đè nội dung mới (Giữ nguyên Lv, lịch SRS &amp; chip liên kết)</option>
            <option value="skip">⏭️ Giữ nguyên mẫu cũ &amp; đẩy lên đầu</option>
            <option value="append">➕ Thêm mới tất cả (Không kiểm tra trùng)</option>
          </select>
        </div>

        <div id="np-paste-preview" style="display: none; flex-direction: column; gap: 10px;"></div>
      `,
      footerHtml: `
        <button type="button" class="shell-secondary-btn" id="io-modal-cancel">Hủy</button>
        <button type="button" class="shell-action-btn" id="np-paste-confirm" disabled>📋 Nhập vào kho Ngữ pháp</button>
      `,
      afterRender: (bodyEl, footerEl) => {
        const textarea = bodyEl.querySelector('#np-md-paste-input');
        const clearBtn = bodyEl.querySelector('#np-paste-clear');
        const dupSelect = bodyEl.querySelector('#np-paste-dup-mode');
        const previewEl = bodyEl.querySelector('#np-paste-preview');
        const confirmBtn = footerEl.querySelector('#np-paste-confirm');

        const updatePreview = () => {
          const raw = textarea.value.trim();
          if (!raw) {
            validRows = [];
            previewEl.style.display = 'none';
            confirmBtn.disabled = true;
            confirmBtn.textContent = '📋 Nhập vào kho Ngữ pháp';
            return;
          }

          const parsed = parseGrammarMarkdownText(raw);
          const existingKeys = new Set(
            getGrammarList().map((x) => this.makeDuplicateKey(x))
          );
          const dupMode = dupSelect.value;

          validRows = [];
          let invalidCount = 0;
          let dupCount = 0;

          parsed.forEach((r) => {
            if (!r.pattern || !r.meaning) {
              invalidCount++;
              return;
            }
            const isDup = existingKeys.has(this.makeDuplicateKey(r));
            if (isDup) dupCount++;
            validRows.push({ ...r, _isDup: isDup });
          });

          previewEl.style.display = 'flex';

          if (validRows.length === 0) {
            previewEl.innerHTML = `
              <div style="font-size: 0.85rem; color: var(--shell-danger); font-weight: 600;">
                ⚠️ Chưa nhận diện được mẫu hợp lệ. Hãy kiểm tra đoạn dán có dòng tiêu đề <code>## Tên cấu trúc</code> và mục <code>**Ý nghĩa...**</code> nhé!
              </div>
            `;
            confirmBtn.disabled = true;
            confirmBtn.textContent = '📋 Chưa có mẫu hợp lệ';
            return;
          }

          previewEl.innerHTML = `
            <div class="io-stat-pills">
              <span class="io-stat-pill ok">✅ Nhận diện: ${validRows.length} mẫu</span>
              ${dupCount > 0 ? `<span class="io-stat-pill dup">⚠️ Trùng trong kho: ${dupCount}</span>` : ''}
              ${invalidCount > 0 ? `<span class="io-stat-pill err">✕ Thiếu tên/nghĩa: ${invalidCount}</span>` : ''}
            </div>

            <div class="gm-paste-preview-list">
              ${validRows
                .slice(0, 6)
                .map((r) => {
                  const badges = [];
                  if (r.levelStyle) badges.push('🏷️ Trình độ');
                  if (r.formation) badges.push('🧩 Cấu trúc');
                  if (r.notes) badges.push('📌 Chú thích');
                  if (r.usage) badges.push('💡 Sắc thái');
                  if (r.caution) badges.push('⚠️ Tránh sai');
                  if (r.examples) badges.push('📖 Ví dụ');
                  if (r.distinction) badges.push('⚖️ Bảng phân biệt');
                  if (r.passage) badges.push('📰 Đoạn văn');

                  const statusLabel = r._isDup
                    ? dupMode === 'skip'
                      ? '⬆️ Giữ cũ'
                      : dupMode === 'update'
                        ? '🔄 Cập nhật đè'
                        : '➕ Thêm mới'
                    : '✨ Mới (Lv 0)';

                  return `
                    <div class="gm-paste-preview-card">
                      <div class="gm-paste-preview-head">
                        <strong>${escapeHTML(r.pattern)}</strong>
                        <span style="font-size: 0.76rem; font-weight: 700; color: var(--shell-accent-strong);">${statusLabel}</span>
                      </div>
                      ${r.group ? `<div style="font-size: 0.78rem; color: var(--shell-text-muted);">${escapeHTML(r.group)}</div>` : ''}
                      <div class="multiline-text" style="font-size: 0.83rem; margin-top: 3px;"><strong>Ý nghĩa:</strong> ${escapeHTML(r.meaning)}</div>
                      ${r.formation ? `<div class="multiline-text" style="font-size: 0.81rem; color: var(--shell-accent-strong); margin-top: 2px;"><strong>Cấu trúc:</strong> ${escapeHTML(r.formation)}</div>` : ''}
                      <div class="gm-paste-preview-tags">
                        ${badges.map((b) => `<span class="gm-mini-tag">${b}</span>`).join('')}
                      </div>
                    </div>
                  `;
                })
                .join('')}
            </div>
            ${
              validRows.length > 6
                ? `<div style="font-size: 0.78rem; color: var(--shell-text-muted); text-align: right;">... và còn ${validRows.length - 6} mẫu khác</div>`
                : ''
            }
          `;

          confirmBtn.disabled = false;
          confirmBtn.textContent = `📋 Nhập ngay (${validRows.length} mẫu)`;
        };

        textarea.addEventListener('input', updatePreview);
        dupSelect.addEventListener('change', updatePreview);
        clearBtn.addEventListener('click', () => {
          textarea.value = '';
          updatePreview();
          textarea.focus();
        });

        confirmBtn.addEventListener('click', () => {
          if (validRows.length === 0) return;
          const dupMode = dupSelect.value;
          const { added, updated, reordered } = this.commitImportedRows(validRows, {
            dupMode,
            isJsonBackup: false,
            reverseOrder: false // Dán nhiều mẫu giữ đúng thứ tự mẫu đầu tiên lên đầu
          });

          closeIOModal();
          const parts = [];
          if (added > 0) parts.push(`✅ Thêm ${added}`);
          if (updated > 0) parts.push(`🔄 Cập nhật ${updated}`);
          if (reordered > 0) parts.push(`⬆️ Giữ cũ ${reordered}`);
          showToast(`📋 Dán nhanh thành công: ${parts.join(' · ')}`);
          if (typeof onSuccess === 'function') onSuccess();
        });

        setTimeout(() => textarea.focus(), 60);
      }
    });
  },

  /**
   * Mở hộp thoại Nhập file Ngữ pháp (.xlsx / .xls / .csv / .json)
   * Tương thích cả file 9 cột cũ lẫn 12 cột mới; đảo ngược dòng cuối file lên đầu (Excel/CSV)
   */
  openImportModal(onSuccess) {
    let parsedState = null;

    openIOModal({
      title: '📥 Nhập file Ngữ pháp (.xlsx / .csv / .json)',
      bodyHtml: `
        <div class="io-template-bar">
          <div style="line-height: 1.45;">
            <strong>📋 12 cột (tương thích 100% file 9 cột cũ):</strong>
            <span style="color: var(--shell-text-muted);">
              MauNguPhap · Nhom · YNghia · CachDung · CachChia · ChuThich · ViDu · PhanBiet · MauTuongTu · TrinhDoVanPhong · LuuYTranhSai · DoanVanMau
            </span>
          </div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            <button type="button" class="shell-secondary-btn" id="np-io-tpl-xlsx" style="padding: 5px 10px; font-size: 0.78rem;">📄 Mẫu Excel</button>
            <button type="button" class="shell-secondary-btn" id="np-io-tpl-csv" style="padding: 5px 10px; font-size: 0.78rem;">📄 Mẫu CSV</button>
          </div>
        </div>

        <div class="io-dropzone" id="np-io-dropzone">
          <input type="file" id="np-io-file-input" accept=".xlsx,.xls,.csv,.json" style="display: none;">
          <div class="io-dropzone-icon">📂</div>
          <div class="io-dropzone-title" id="np-io-dropzone-title">Bấm chọn tệp hoặc kéo thả file Ngữ pháp vào đây</div>
          <div class="io-dropzone-sub">Hỗ trợ Excel (.xlsx, .xls), CSV UTF-8 (9 hoặc 12 cột, có/không tiêu đề) &amp; Backup (.json)</div>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>Cách xử lý nếu gặp mẫu trùng (theo Mẫu ngữ pháp)</span>
          </label>
          <select class="form-select" id="np-io-dup-mode">
            <option value="skip" selected>⏭️ Giữ nội dung cũ &amp; xếp lên đầu theo file (An toàn, giữ nguyên tiến độ)</option>
            <option value="update">🔄 Cập nhật đè nội dung &amp; xếp lên đầu theo file (Giữ Lv, SRS &amp; liên kết)</option>
            <option value="append">➕ Thêm mới tất cả lên đầu theo file (Không kiểm tra trùng)</option>
          </select>
        </div>

        <div id="np-io-preview-area" style="display: none; flex-direction: column; gap: 10px;"></div>
      `,
      footerHtml: `
        <button type="button" class="shell-secondary-btn" id="io-modal-cancel">Hủy</button>
        <button type="button" class="shell-action-btn" id="np-io-confirm-import" disabled>📥 Tiến hành nhập</button>
      `,
      afterRender: (bodyEl, footerEl) => {
        const dropzone = bodyEl.querySelector('#np-io-dropzone');
        const fileInput = bodyEl.querySelector('#np-io-file-input');
        const dropTitle = bodyEl.querySelector('#np-io-dropzone-title');
        const dupSelect = bodyEl.querySelector('#np-io-dup-mode');
        const previewArea = bodyEl.querySelector('#np-io-preview-area');
        const confirmBtn = footerEl.querySelector('#np-io-confirm-import');

        bodyEl.querySelector('#np-io-tpl-xlsx').addEventListener('click', () => {
          this.downloadTemplateExcel();
          showToast('Đã tải xuống file mẫu Excel Ngữ pháp (12 cột)!');
        });

        bodyEl.querySelector('#np-io-tpl-csv').addEventListener('click', () => {
          this.downloadTemplateCSV();
          showToast('Đã tải xuống file mẫu CSV Ngữ pháp (12 cột)!');
        });

        const updatePreview = () => {
          if (!parsedState) return;
          const existingList = getGrammarList();
          const existingKeySet = new Set(existingList.map((x) => this.makeDuplicateKey(x)));
          const existingIdSet = new Set(existingList.map((x) => x.id));
          const dupMode = dupSelect.value;

          const validRows = [];
          let invalidCount = 0;
          let duplicateCount = 0;

          parsedState.rows.forEach((r) => {
            const hasPattern = Boolean((r.pattern || '').trim());
            const hasMeaning = Boolean((r.meaning || '').trim());
            if (!hasPattern || !hasMeaning) {
              invalidCount++;
              return;
            }
            const isDup =
              existingKeySet.has(this.makeDuplicateKey(r)) ||
              (parsedState.isJsonBackup && Boolean(r.id) && existingIdSet.has(r.id));
            if (isDup) duplicateCount++;
            validRows.push({ ...r, _isDup: isDup });
          });

          const newCount = validRows.length - duplicateCount;
          const displayRows = parsedState.isJsonBackup
            ? validRows
            : [...validRows].reverse();

          const orderNote =
            validRows.length > 0
              ? parsedState.isJsonBackup
                ? `<div style="font-size: 0.81rem; color: var(--shell-text-muted); background: var(--shell-surface-soft); border: 1px solid var(--shell-border); padding: 8px 12px; border-radius: 10px;">
                     💾 <strong>Khôi phục JSON:</strong> Giữ nguyên thứ tự lưu trữ trong tệp JSON.
                   </div>`
                : `<div style="font-size: 0.81rem; color: var(--shell-text-muted); background: var(--shell-surface-soft); border: 1px solid var(--shell-border); padding: 8px 12px; border-radius: 10px;">
                     ⬆️ <strong>Thứ tự hiển thị (mới nhất lên đầu):</strong> File <code>a → b → c → d</code> sẽ xếp thành <strong><code>d → c → b → a</code></strong>; mẫu không có trong file tự lùi xuống cuối.
                   </div>`
              : '';

          previewArea.style.display = 'flex';
          previewArea.innerHTML = `
            <div class="io-stat-pills">
              <span class="io-stat-pill ok">✅ Hợp lệ: ${validRows.length}</span>
              ${duplicateCount > 0 ? `<span class="io-stat-pill dup">⚠️ Trùng trong kho: ${duplicateCount}</span>` : ''}
              ${invalidCount > 0 ? `<span class="io-stat-pill err">✕ Thiếu mẫu/nghĩa: ${invalidCount}</span>` : ''}
              ${!parsedState.isJsonBackup && !parsedState.hasHeader && validRows.length > 0 ? `<span class="io-stat-pill">📋 Không tiêu đề · Tự khớp theo vị trí cột</span>` : ''}
              ${parsedState.isJsonBackup ? `<span class="io-stat-pill">💾 Khôi phục JSON</span>` : ''}
            </div>

            ${orderNote}

            ${
              validRows.length > 0
                ? `
              <div class="io-preview-wrap">
                <table class="io-preview-table">
                  <thead>
                    <tr>
                      <th>Mẫu ngữ pháp</th>
                      <th>Nhóm</th>
                      <th>Ý nghĩa</th>
                      <th>Cách chia</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${displayRows
                      .slice(0, 5)
                      .map(
                        (r) => `
                      <tr>
                        <td><strong>${escapeHTML(r.pattern)}</strong></td>
                        <td>${escapeHTML(r.group || '—')}</td>
                        <td><div class="multiline-text" style="font-size: 0.8rem;">${escapeHTML(r.meaning)}</div></td>
                        <td><div class="multiline-text" style="font-size: 0.8rem;">${escapeHTML(r.formation || '—')}</div></td>
                        <td style="white-space: nowrap;">
                          ${
                            r._isDup
                              ? dupMode === 'skip'
                                ? '⬆️ Giữ cũ · Lên đầu'
                                : dupMode === 'update'
                                  ? '🔄 Cập nhật · Lên đầu'
                                  : '➕ Thêm mới'
                              : '✨ Mới (Lv 0)'
                          }
                        </td>
                      </tr>
                    `
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
              ${
                validRows.length > 5
                  ? `<div style="font-size: 0.78rem; color: var(--shell-text-muted); text-align: right;">... đang xem trước 5 mẫu đầu danh sách (còn ${validRows.length - 5} dòng khác)</div>`
                  : ''
              }
            `
                : `<div style="font-size: 0.85rem; color: var(--shell-danger);">Không tìm thấy dòng hợp lệ nào (cần có Mẫu ngữ pháp và Ý nghĩa).</div>`
            }
          `;

          parsedState.validRows = validRows;
          confirmBtn.disabled = validRows.length === 0;

          if (validRows.length === 0) {
            confirmBtn.textContent = '📥 Không có mục hợp lệ để nhập';
          } else if (dupMode === 'skip' && newCount === 0) {
            confirmBtn.textContent = `⬆️ Sắp xếp lại theo file (${duplicateCount} mẫu)`;
          } else if (dupMode === 'skip' && duplicateCount > 0) {
            confirmBtn.textContent = `📥 Nhập ${newCount} mới & xếp lại ${duplicateCount} mẫu`;
          } else {
            confirmBtn.textContent = `📥 Tiến hành nhập (${validRows.length} mẫu)`;
          }
        };

        const handleFile = async (file) => {
          if (!file) return;
          try {
            dropTitle.textContent = `📄 Đã chọn: ${file.name}`;
            parsedState = await this.parseUploadedFile(file);
            updatePreview();
          } catch (err) {
            parsedState = null;
            confirmBtn.disabled = true;
            previewArea.style.display = 'flex';
            previewArea.innerHTML = `<div style="color: var(--shell-danger); font-size: 0.86rem; font-weight: 600;">❌ Lỗi đọc tệp: ${escapeHTML(err.message)}</div>`;
          }
        };

        dropzone.addEventListener('click', () => {
          fileInput.value = '';
          fileInput.click();
        });
        fileInput.addEventListener('change', (e) => handleFile(e.target.files[0]));

        dropzone.addEventListener('dragover', (e) => {
          e.preventDefault();
          dropzone.classList.add('dragover');
        });
        dropzone.addEventListener('dragleave', () =>
          dropzone.classList.remove('dragover')
        );
        dropzone.addEventListener('drop', (e) => {
          e.preventDefault();
          dropzone.classList.remove('dragover');
          handleFile(e.dataTransfer.files[0]);
        });

        dupSelect.addEventListener('change', updatePreview);

        confirmBtn.addEventListener('click', () => {
          if (!parsedState || !parsedState.validRows || parsedState.validRows.length === 0) {
            return;
          }

          const dupMode = dupSelect.value;
          const { added, updated, reordered } = this.commitImportedRows(
            parsedState.validRows,
            {
              dupMode,
              isJsonBackup: parsedState.isJsonBackup,
              reverseOrder: !parsedState.isJsonBackup
            }
          );

          closeIOModal();

          const summaryParts = [];
          if (added > 0) summaryParts.push(`✅ Thêm ${added}`);
          if (updated > 0) summaryParts.push(`🔄 Cập nhật ${updated}`);
          if (reordered > 0) summaryParts.push(`⬆️ Giữ cũ & lên đầu ${reordered}`);
          showToast(
            `${summaryParts.join(' · ')} (${parsedState.isJsonBackup ? 'giữ nguyên thứ tự JSON' : 'mới nhất từ file lên đầu'})`
          );

          if (typeof onSuccess === 'function') onSuccess();
        });
      }
    });
  },

  /**
   * Mở hộp thoại Xuất file Ngữ pháp (.xlsx / .csv UTF-8 / .json Backup)
   */
  openExportModal(selectedIds = new Set()) {
    const allItems = getGrammarList();
    const selectedCount = allItems.filter((i) => selectedIds.has(i.id)).length;

    if (allItems.length === 0) {
      showToast('⚠️ Kho ngữ pháp đang trống, chưa có dữ liệu để xuất!');
      return;
    }

    openIOModal({
      title: '📤 Xuất dữ liệu Ngữ pháp',
      bodyHtml: `
        ${
          selectedCount > 0
            ? `
          <div class="quiz-option-row" style="margin: 0;">
            <label class="quiz-checkbox-label">
              <input type="checkbox" id="np-io-export-only-selected" checked>
              <span>Chỉ xuất <strong>${selectedCount} mẫu đang tick chọn</strong> (bỏ tick để xuất toàn bộ ${allItems.length} mẫu)</span>
            </label>
          </div>
        `
            : `
          <div style="font-size: 0.86rem; color: var(--shell-text-muted);">
            Sẵn sàng xuất toàn bộ <strong>${allItems.length} mẫu ngữ pháp</strong>. Hãy chọn định dạng bạn cần:
          </div>
        `
        }

        <div class="io-export-grid">
          <button type="button" class="io-export-card" id="np-io-exp-xlsx">
            <div>
              <div class="io-export-card-title">📊 Xuất Excel chuẩn 12 cột (.xlsx)</div>
              <div class="io-export-card-desc">Giữ nguyên 9 cột cũ ở đầu + 3 cột mới (TrinhDoVanPhong, LuuYTranhSai, DoanVanMau) ở cuối.</div>
            </div>
            <span class="io-export-badge">.XLSX</span>
          </button>

          <button type="button" class="io-export-card" id="np-io-exp-csv">
            <div>
              <div class="io-export-card-title">📄 Xuất bảng tính CSV (.csv UTF-8)</div>
              <div class="io-export-card-desc">Đúng 12 cột chuẩn kèm UTF-8 BOM giúp mở trên Excel không bị lỗi font tiếng Nhật &amp; tiếng Việt.</div>
            </div>
            <span class="io-export-badge">.CSV</span>
          </button>

          <button type="button" class="io-export-card" id="np-io-exp-json">
            <div>
              <div class="io-export-card-title">💾 Sao lưu toàn bộ dữ liệu (.json)</div>
              <div class="io-export-card-desc">Giữ nguyên 100% cấp độ Lv, lịch hẹn SRS, số lần sai, toàn bộ khuôn mẫu và chip liên kết 🔗.</div>
            </div>
            <span class="io-export-badge">.JSON</span>
          </button>
        </div>
      `,
      afterRender: (bodyEl) => {
        const getTargetItems = () => {
          const chk = bodyEl.querySelector('#np-io-export-only-selected');
          if (chk && chk.checked) {
            return allItems.filter((i) => selectedIds.has(i.id));
          }
          return allItems;
        };

        const stamp = this.formatDateStamp();

        bodyEl.querySelector('#np-io-exp-xlsx').addEventListener('click', () => {
          const items = getTargetItems();
          this.exportExcel(items, `NguPhap_${stamp}.xlsx`);
          closeIOModal();
          showToast(`📊 Đã xuất ${items.length} mẫu ngữ pháp ra file Excel (.xlsx)!`);
        });

        bodyEl.querySelector('#np-io-exp-csv').addEventListener('click', () => {
          const items = getTargetItems();
          this.exportCSV(items, `NguPhap_${stamp}.csv`);
          closeIOModal();
          showToast(`📄 Đã xuất ${items.length} mẫu ngữ pháp ra file CSV (.csv)!`);
        });

        bodyEl.querySelector('#np-io-exp-json').addEventListener('click', () => {
          const items = getTargetItems();
          this.exportJSON(items, `NguPhap_Backup_${stamp}.json`);
          closeIOModal();
          showToast(`💾 Đã sao lưu ${items.length} mẫu ngữ pháp ra file JSON!`);
        });
      }
    });
  }
};
