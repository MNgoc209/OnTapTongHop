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
 * Quy chuẩn 9 cột Ngữ pháp theo đúng thứ tự 1-2-3-6-4-5-7-8-9:
 * 0: MauNguPhap | 1: Nhom | 2: YNghia | 3: CachDung | 4: CachChia
 * 5: ChuThich   | 6: ViDu | 7: PhanBiet | 8: MauTuongTu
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
    aliases: ['cachdung', 'usage', 'ngucanh', 'luuy', 'cachdungluuy', 'cachdungngucanhluuy'],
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
  }
];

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
   * Chuẩn hóa khóa kiểm tra trùng theo Mẫu ngữ pháp (đồng nhất các dấu sóng ~, ～, 〜 và khoảng trắng)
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
      if (min >= 2 && max <= 14) score += 200;
      if (Math.round(avg) === GRAMMAR_COLUMNS.length - 1) score += 150;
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

  /**
   * Chuyển mảng 2 chiều (CSV/Excel) thành danh sách mẫu Ngữ pháp:
   * - Nếu có dòng tiêu đề -> ánh xạ linh hoạt theo tên cột.
   * - Nếu KHÔNG có tiêu đề -> giữ nguyên dòng 1 và khớp theo đúng 9 cột chuẩn (1-2-3-6-4-5-7-8-9).
   */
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
      MauTuongTu: item.similar || ''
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
      { wch: 22 },
      { wch: 22 },
      { wch: 32 },
      { wch: 30 },
      { wch: 28 },
      { wch: 26 },
      { wch: 36 },
      { wch: 28 },
      { wch: 24 }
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
    this.exportCSV(this.getSampleRows(), 'Mau_Nhap_NguPhap_9Cot.csv');
  },

  downloadTemplateExcel() {
    this.exportExcel(this.getSampleRows(), 'Mau_Nhap_NguPhap_9Cot.xlsx');
  },

  getSampleRows() {
    return [
      {
        pattern: '～おきに',
        group: 'N2 · Thời gian & Tần suất',
        meaning: 'Cứ cách [khoảng thời gian / khoảng cách / số lượng]... lại...',
        usage: 'Diễn tả sự lặp lại đều đặn theo một khoảng cách cố định.',
        formation: 'N (số lượng / thời gian / khoảng cách) ＋ おきに ＋ V\nN ＋ おきの ＋ N',
        notes: '1日おきに = làm 1 ngày nghỉ 1 ngày (2 ngày 1 lần).',
        examples: 'この電車は10分おきに出発します。\n→ Chuyến tàu này cứ cách 10 phút lại khởi hành.',
        distinction: 'Khác với ～ごとに (1日ごとに = mỗi ngày / liên tục từng đơn vị).',
        similar: '～ごとに'
      },
      {
        pattern: '～につれて',
        group: 'N2 · Biến đổi song song',
        meaning: 'Càng... càng..., theo cùng với sự thay đổi của...',
        usage: 'Diễn tả hai sự việc biến đổi dần dần theo cùng một hướng (một chiều).',
        formation: 'Vる / N ＋ につれて',
        notes: 'Không dùng cho hành động có chủ ý hoặc mệnh lệnh ở vế sau.',
        examples: '年をとるにつれて、物忘れが多くなった。\n→ Càng lớn tuổi thì càng hay quên hơn.',
        distinction: 'Tương tự ～にしたがって nhưng ～につれて thiên về thay đổi tự nhiên.',
        similar: '～にしたがって / ～とともに'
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
   * Mở hộp thoại Nhập file Ngữ pháp (.xlsx / .xls / .csv / .json)
   * - Excel / CSV: đảo ngược dòng cuối file (mới nhất) lên đầu (a, b, c, d -> d, c, b, a -> e).
   * - JSON Backup: giữ nguyên thứ tự trong file.
   */
  openImportModal(onSuccess) {
    let parsedState = null;

    openIOModal({
      title: '📥 Nhập file Ngữ pháp (.xlsx / .csv / .json)',
      bodyHtml: `
        <div class="io-template-bar">
          <div style="line-height: 1.45;">
            <strong>📋 9 cột chuẩn (1-2-3-6-4-5-7-8-9):</strong>
            <span style="color: var(--shell-text-muted);">
              MauNguPhap · Nhom · YNghia · CachDung · CachChia · ChuThich · ViDu · PhanBiet · MauTuongTu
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
          <div class="io-dropzone-sub">Hỗ trợ Excel (.xlsx, .xls), CSV UTF-8 (.csv có/không tiêu đề) &amp; Backup (.json) · Dòng cuối file (mới nhất) sẽ lên đầu</div>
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
          showToast('Đã tải xuống file mẫu Excel Ngữ pháp (9 cột)!');
        });

        bodyEl.querySelector('#np-io-tpl-csv').addEventListener('click', () => {
          this.downloadTemplateCSV();
          showToast('Đã tải xuống file mẫu CSV Ngữ pháp (9 cột)!');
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
              ${!parsedState.isJsonBackup && !parsedState.hasHeader && validRows.length > 0 ? `<span class="io-stat-pill">📋 Không tiêu đề · Tự khớp 9 cột</span>` : ''}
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
          const list = getGrammarList();
          const keyToOldItem = new Map(
            list.map((item) => [this.makeDuplicateKey(item), item])
          );
          const idToOldItem = new Map(list.map((item) => [item.id, item]));
          const usedIds = new Set(list.map((item) => item.id));
          const now = Date.now();

          const rowsToProcess = parsedState.isJsonBackup
            ? parsedState.validRows
            : [...parsedState.validRows].reverse();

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
            meaning: (r.meaning || '').trim(),
            usage: (r.usage || '').trim(),
            formation: (r.formation || '').trim(),
            notes: (r.notes || '').trim(),
            examples: (r.examples || '').trim(),
            distinction: (r.distinction || '').trim(),
            similar: (r.similar || '').trim(),
            ...(parsedState.isJsonBackup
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
              parsedState.isJsonBackup && r.id && !usedIds.has(r.id)
                ? r.id
                : createId('np');
            usedIds.add(candidateId);

            if (parsedState.isJsonBackup) {
              const lv = clampLevel(r.level ?? 0);
              return {
                id: candidateId,
                pattern: (r.pattern || '').trim(),
                group: (r.group || '').trim(),
                meaning: (r.meaning || '').trim(),
                usage: (r.usage || '').trim(),
                formation: (r.formation || '').trim(),
                notes: (r.notes || '').trim(),
                examples: (r.examples || '').trim(),
                distinction: (r.distinction || '').trim(),
                distinctionIds: Array.isArray(r.distinctionIds) ? r.distinctionIds : [],
                similar: (r.similar || '').trim(),
                similarIds: Array.isArray(r.similarIds) ? r.similarIds : [],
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
              meaning: (r.meaning || '').trim(),
              usage: (r.usage || '').trim(),
              formation: (r.formation || '').trim(),
              notes: (r.notes || '').trim(),
              examples: (r.examples || '').trim(),
              distinction: (r.distinction || '').trim(),
              distinctionIds: [],
              similar: (r.similar || '').trim(),
              similarIds: [],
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
                  (parsedState.isJsonBackup && r.id ? idToOldItem.get(r.id) : null);

            if (matchedOld) {
              if (placedOldIds.has(matchedOld.id)) {
                if (dupMode === 'update' && parsedState.isJsonBackup) {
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
              <div class="io-export-card-title">📊 Xuất Excel chuẩn 9 cột (.xlsx)</div>
              <div class="io-export-card-desc">Đúng thứ tự: MauNguPhap, Nhom, YNghia, CachDung, CachChia, ChuThich, ViDu, PhanBiet, MauTuongTu — mở chỉnh sửa ngay trên Excel / Google Sheets.</div>
            </div>
            <span class="io-export-badge">.XLSX</span>
          </button>

          <button type="button" class="io-export-card" id="np-io-exp-csv">
            <div>
              <div class="io-export-card-title">📄 Xuất bảng tính CSV (.csv UTF-8)</div>
              <div class="io-export-card-desc">Đúng 9 cột chuẩn kèm UTF-8 BOM giúp mở trên Excel không bị lỗi font tiếng Nhật &amp; tiếng Việt.</div>
            </div>
            <span class="io-export-badge">.CSV</span>
          </button>

          <button type="button" class="io-export-card" id="np-io-exp-json">
            <div>
              <div class="io-export-card-title">💾 Sao lưu toàn bộ dữ liệu (.json)</div>
              <div class="io-export-card-desc">Giữ nguyên 100% cấp độ Lv, lịch hẹn SRS, số lần sai và toàn bộ chip liên kết 🔗 Phân biệt / Mẫu tương tự.</div>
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
