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
import { getVocabList, saveVocabList } from './tuvung-data.js';

/**
 * Quy chuẩn 8 cột cho file Excel / CSV Từ vựng (thứ tự 0 -> 7):
 * Kanji · CachDoc · LoaiTu · YNghia · CumTu · DongNghia · TraiNghia · NguPhapLienQuan
 * (Vẫn tương thích 100% với file 7 cột cũ dùng tên cột MoRong hoặc không có tiêu đề)
 */
export const VOCAB_COLUMNS = [
  {
    key: 'kanji',
    header: 'Kanji',
    aliases: ['kanji', 'tuvung', 'matchu', 'word', 'han'],
    jpAliases: ['漢字', '単語', '語彙']
  },
  {
    key: 'reading',
    header: 'CachDoc',
    aliases: ['cachdoc', 'reading', 'kana', 'hiragana', 'phienam', 'furigana'],
    jpAliases: ['読み方', '読み', 'ふりがな', 'フリガナ', 'かな', '仮名']
  },
  {
    key: 'pos',
    header: 'LoaiTu',
    aliases: ['loaitu', 'pos', 'tuloai', 'type'],
    jpAliases: ['品詞']
  },
  {
    key: 'meaning',
    header: 'YNghia',
    aliases: ['ynghia', 'meaning', 'nghia', 'vietnamese', 'vi'],
    jpAliases: ['意味']
  },
  {
    key: 'extra',
    header: 'CumTu',
    aliases: ['cumtu', 'morong', 'extra', 'ghichu', 'note', 'vidu', 'example', 'collocation'],
    jpAliases: ['連語', 'コロケーション', '例文', '備考', 'メモ']
  },
  {
    key: 'synonyms',
    header: 'DongNghia',
    aliases: ['dongnghia', 'synonyms', 'synonym', 'tudongnghia'],
    jpAliases: ['類義語', '同義語']
  },
  {
    key: 'antonyms',
    header: 'TraiNghia',
    aliases: ['trainghia', 'antonyms', 'antonym', 'tutrainghia'],
    jpAliases: ['対義語', '反意語']
  },
  {
    key: 'relatedGrammar',
    header: 'NguPhapLienQuan',
    aliases: ['nguphaplienquan', 'nguphap', 'relatedgrammar', 'grammar', 'lienquannguphap'],
    jpAliases: ['関連文法', '文法']
  }
];

export const VocabIO = {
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

    for (const col of VOCAB_COLUMNS) {
      if (norm && col.aliases.includes(norm)) return col.key;
      if (col.jpAliases && col.jpAliases.includes(raw)) return col.key;
    }
    return null;
  },

  makeDuplicateKey(item) {
    return `${String(item.kanji || '').trim().toLowerCase()}||${String(item.reading || '').trim().toLowerCase()}`;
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
      const rounded = Math.round(avg);
      if (rounded === VOCAB_COLUMNS.length - 1 || rounded === VOCAB_COLUMNS.length - 2) {
        score += 150;
      }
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
        VOCAB_COLUMNS.forEach((col) => {
          const colIdx = headerIndexMap[col.key];
          obj[col.key] =
            colIdx !== undefined && r[colIdx] !== undefined
              ? String(r[colIdx]).trim()
              : '';
        });
      } else {
        VOCAB_COLUMNS.forEach((col, colIdx) => {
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

  toSheetRows(items) {
    return items.map((item) => ({
      Kanji: item.kanji || '',
      CachDoc: item.reading || '',
      LoaiTu: item.pos || '',
      YNghia: item.meaning || '',
      CumTu: item.extra || '',
      DongNghia: item.synonyms || '',
      TraiNghia: item.antonyms || '',
      NguPhapLienQuan: item.relatedGrammar || ''
    }));
  },

  csvEscape(val = '') {
    const str = String(val ?? '');
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  },

  exportCSV(items, filename) {
    const headers = VOCAB_COLUMNS.map((c) => c.header);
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
      header: VOCAB_COLUMNS.map((c) => c.header)
    });
    ws['!cols'] = [
      { wch: 16 },
      { wch: 18 },
      { wch: 24 },
      { wch: 34 },
      { wch: 30 },
      { wch: 24 },
      { wch: 24 },
      { wch: 28 }
    ];
    const wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'TuVung');
    window.XLSX.writeFile(wb, filename);
  },

  exportJSON(items, filename) {
    const payload = {
      app: 'OnTapTongHop',
      type: 'tuvung_backup',
      exportedAt: new Date().toISOString(),
      count: items.length,
      items
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;'
    });
    this.triggerDownload(blob, filename);
  },

  getSampleRows() {
    return [
      {
        kanji: '挑戦',
        reading: 'ちょうせん',
        pos: 'Danh từ / Động từ nhóm 3 (～する)',
        meaning: 'Thử thách, thách thức',
        extra: '新しいことに挑戦する (thử thách điều mới mẻ)',
        synonyms: 'チャレンジ',
        antonyms: '諦め (あきらめ) - từ bỏ',
        relatedGrammar: '～に挑む / ～てみる'
      },
      {
        kanji: '',
        reading: 'うっかり',
        pos: 'Phó từ / Động từ nhóm 3 (～する)',
        meaning: 'Lơ đễnh, vô ý, quên khuấy đi',
        extra: 'うっかり忘れる (lỡ quên mất)',
        synonyms: 'つい',
        antonyms: 'しっかり - cẩn thận, chắc chắn',
        relatedGrammar: 'V-てしまう (lỡ làm mất rồi)'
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
        throw new Error('Tệp JSON không đúng cấu trúc sao lưu Từ vựng.');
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
   * Mở hộp thoại Nhập file (.xlsx / .xls / .csv / .json)
   * - Excel / CSV: đảo ngược dòng cuối file (mới nhất) lên đầu (d, c, b, a -> e); từ mới hẹn Lv 0 (5 phút).
   * - JSON Backup: giữ nguyên thứ tự lưu trữ trong tệp.
   */
  openImportModal(onSuccess) {
    let parsedState = null;

    openIOModal({
      title: '📥 Nhập file Từ vựng (.xlsx / .csv / .json)',
      bodyHtml: `
        <div class="io-template-bar">
          <div style="line-height: 1.45;">
            <strong>📋 8 cột chuẩn:</strong>
            <span style="color: var(--shell-text-muted);">Kanji · CachDoc · LoaiTu · YNghia · CumTu · DongNghia · TraiNghia · NguPhapLienQuan</span>
          </div>
          <div style="display: flex; gap: 6px; flex-wrap: wrap;">
            <button type="button" class="shell-secondary-btn" id="io-dl-tpl-xlsx" style="padding: 5px 10px; font-size: 0.78rem;">📄 Mẫu Excel</button>
            <button type="button" class="shell-secondary-btn" id="io-dl-tpl-csv" style="padding: 5px 10px; font-size: 0.78rem;">📄 Mẫu CSV</button>
          </div>
        </div>

        <div class="io-dropzone" id="io-dropzone">
          <input type="file" id="io-file-input" accept=".xlsx,.xls,.csv,.json" style="display: none;">
          <div class="io-dropzone-icon">📂</div>
          <div class="io-dropzone-title" id="io-dropzone-title">Bấm chọn tệp hoặc kéo thả file vào đây</div>
          <div class="io-dropzone-sub">Hỗ trợ Excel (.xlsx, .xls), CSV UTF-8 (7 hoặc 8 cột, có/không tiêu đề) &amp; Backup (.json)</div>
        </div>

        <div class="form-field">
          <label class="form-label">
            <span>Cách xử lý nếu gặp từ trùng (theo Kanji + Cách đọc)</span>
          </label>
          <select class="form-select" id="io-dup-mode">
            <option value="skip" selected>⏭️ Giữ nội dung cũ &amp; xếp lên đầu theo file (An toàn, giữ nguyên tiến độ)</option>
            <option value="update">🔄 Cập nhật đè nội dung &amp; xếp lên đầu theo file (Giữ Lv &amp; SRS)</option>
            <option value="append">➕ Thêm mới tất cả lên đầu theo file (Không kiểm tra trùng)</option>
          </select>
        </div>

        <div id="io-preview-area" style="display: none; flex-direction: column; gap: 10px;"></div>
      `,
      footerHtml: `
        <button type="button" class="shell-secondary-btn" id="io-modal-cancel">Hủy</button>
        <button type="button" class="shell-action-btn" id="io-confirm-import" disabled>📥 Tiến hành nhập</button>
      `,
      afterRender: (bodyEl, footerEl) => {
        const dropzone = bodyEl.querySelector('#io-dropzone');
        const fileInput = bodyEl.querySelector('#io-file-input');
        const dropTitle = bodyEl.querySelector('#io-dropzone-title');
        const dupSelect = bodyEl.querySelector('#io-dup-mode');
        const previewArea = bodyEl.querySelector('#io-preview-area');
        const confirmBtn = footerEl.querySelector('#io-confirm-import');

        bodyEl.querySelector('#io-dl-tpl-xlsx').addEventListener('click', () => {
          this.exportExcel(this.getSampleRows(), 'Mau_Nhap_TuVung_8Cot.xlsx');
          showToast('Đã tải xuống file mẫu Excel (.xlsx)!');
        });

        bodyEl.querySelector('#io-dl-tpl-csv').addEventListener('click', () => {
          this.exportCSV(this.getSampleRows(), 'Mau_Nhap_TuVung_8Cot.csv');
          showToast('Đã tải xuống file mẫu CSV (.csv)!');
        });

        const updatePreview = () => {
          if (!parsedState) return;
          const existingList = getVocabList();
          const existingKeySet = new Set(existingList.map((x) => this.makeDuplicateKey(x)));
          const existingIdSet = new Set(existingList.map((x) => x.id));
          const dupMode = dupSelect.value;

          const validRows = [];
          let invalidCount = 0;
          let duplicateCount = 0;

          parsedState.rows.forEach((r) => {
            const hasWord = Boolean((r.kanji || '').trim() || (r.reading || '').trim());
            const hasMeaning = Boolean((r.meaning || '').trim());
            if (!hasWord || !hasMeaning) {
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
                     💾 <strong>Khôi phục JSON Backup:</strong> Giữ nguyên thứ tự lưu trữ trong tệp JSON.
                   </div>`
                : `<div style="font-size: 0.81rem; color: var(--shell-text-muted); background: var(--shell-surface-soft); border: 1px solid var(--shell-border); padding: 8px 12px; border-radius: 10px;">
                     ⬆️ <strong>Thứ tự hiển thị (mới nhất lên đầu):</strong> File <code>a → b → c → d</code> sẽ xếp thành <strong><code>d → c → b → a</code></strong>; từ không có trong file tự lùi xuống cuối.
                   </div>`
              : '';

          previewArea.style.display = 'flex';
          previewArea.innerHTML = `
            <div class="io-stat-pills">
              <span class="io-stat-pill ok">✅ Hợp lệ: ${validRows.length}</span>
              ${duplicateCount > 0 ? `<span class="io-stat-pill dup">⚠️ Trùng trong kho: ${duplicateCount}</span>` : ''}
              ${invalidCount > 0 ? `<span class="io-stat-pill err">✕ Thiếu từ/nghĩa: ${invalidCount}</span>` : ''}
              ${!parsedState.isJsonBackup && !parsedState.hasHeader && validRows.length > 0 ? `<span class="io-stat-pill">📋 Không tiêu đề · Tự khớp 8 cột</span>` : ''}
              ${parsedState.isJsonBackup ? `<span class="io-stat-pill">💾 Khôi phục JSON Backup</span>` : ''}
            </div>

            ${orderNote}

            ${
              validRows.length > 0
                ? `
              <div class="io-preview-wrap">
                <table class="io-preview-table">
                  <thead>
                    <tr>
                      <th>Kanji</th>
                      <th>Cách đọc</th>
                      <th>Loại từ</th>
                      <th>Ý nghĩa</th>
                      <th>Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${displayRows
                      .slice(0, 5)
                      .map(
                        (r) => `
                      <tr>
                        <td><strong>${escapeHTML(r.kanji || '—')}</strong></td>
                        <td style="color: var(--shell-reading-color); font-weight: 700;">${escapeHTML(r.reading || '—')}</td>
                        <td>${escapeHTML(r.pos || '—')}</td>
                        <td><div class="multiline-text" style="font-size: 0.81rem;">${escapeHTML(r.meaning)}</div></td>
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
                  ? `<div style="font-size: 0.78rem; color: var(--shell-text-muted); text-align: right;">... đang xem trước 5 từ đầu danh sách (còn ${validRows.length - 5} dòng khác)</div>`
                  : ''
              }
            `
                : `<div style="font-size: 0.85rem; color: var(--shell-danger);">Không tìm thấy dòng hợp lệ nào (cần có ít nhất Kanji hoặc Cách đọc, kèm Ý nghĩa).</div>`
            }
          `;

          parsedState.validRows = validRows;
          confirmBtn.disabled = validRows.length === 0;

          if (validRows.length === 0) {
            confirmBtn.textContent = '📥 Không có mục hợp lệ để nhập';
          } else if (dupMode === 'skip' && newCount === 0) {
            confirmBtn.textContent = `⬆️ Sắp xếp lại theo file (${duplicateCount} từ)`;
          } else if (dupMode === 'skip' && duplicateCount > 0) {
            confirmBtn.textContent = `📥 Nhập ${newCount} mới & xếp lại ${duplicateCount} từ`;
          } else {
            confirmBtn.textContent = `📥 Tiến hành nhập (${validRows.length} từ)`;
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
          const list = getVocabList();
          const keyToOldItem = new Map(list.map((item) => [this.makeDuplicateKey(item), item]));
          const idToOldItem = new Map(list.map((item) => [item.id, item]));
          const usedIds = new Set(list.map((item) => item.id));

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
            kanji: (r.kanji || '').trim(),
            reading: (r.reading || '').trim(),
            pos: (r.pos || '').trim(),
            meaning: (r.meaning || '').trim(),
            extra: (r.extra || '').trim(),
            synonyms: (r.synonyms || '').trim(),
            antonyms: (r.antonyms || '').trim(),
            relatedGrammar: (r.relatedGrammar || '').trim(),
            ...(parsedState.isJsonBackup
              ? {
                  synonymIds: Array.isArray(r.synonymIds) ? r.synonymIds : old.synonymIds,
                  antonymIds: Array.isArray(r.antonymIds) ? r.antonymIds : old.antonymIds,
                  relatedGrammarIds: Array.isArray(r.relatedGrammarIds)
                    ? r.relatedGrammarIds
                    : old.relatedGrammarIds,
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
                : createId('tv');
            usedIds.add(candidateId);

            if (parsedState.isJsonBackup) {
              const lv = clampLevel(r.level ?? 0);
              return {
                id: candidateId,
                kanji: (r.kanji || '').trim(),
                reading: (r.reading || '').trim(),
                pos: (r.pos || '').trim(),
                meaning: (r.meaning || '').trim(),
                extra: (r.extra || '').trim(),
                synonyms: (r.synonyms || '').trim(),
                synonymIds: Array.isArray(r.synonymIds) ? r.synonymIds : [],
                antonyms: (r.antonyms || '').trim(),
                antonymIds: Array.isArray(r.antonymIds) ? r.antonymIds : [],
                relatedGrammar: (r.relatedGrammar || '').trim(),
                relatedGrammarIds: Array.isArray(r.relatedGrammarIds)
                  ? r.relatedGrammarIds
                  : [],
                level: lv,
                nextReviewAt:
                  r.nextReviewAt !== undefined ? r.nextReviewAt : calcNextReviewAt(lv),
                correctCount: Number.isFinite(r.correctCount) ? r.correctCount : 0,
                wrongCount: Number.isFinite(r.wrongCount) ? r.wrongCount : 0
              };
            }

            return {
              id: candidateId,
              kanji: (r.kanji || '').trim(),
              reading: (r.reading || '').trim(),
              pos: (r.pos || '').trim(),
              meaning: (r.meaning || '').trim(),
              extra: (r.extra || '').trim(),
              synonyms: (r.synonyms || '').trim(),
              synonymIds: [],
              antonyms: (r.antonyms || '').trim(),
              antonymIds: [],
              relatedGrammar: (r.relatedGrammar || '').trim(),
              relatedGrammarIds: [],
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

          saveVocabList(finalList);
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
   * Mở hộp thoại Xuất file (.xlsx / .csv / .json) — chuẩn 8 cột mới (CumTu + NguPhapLienQuan)
   */
  openExportModal(selectedIds = new Set()) {
    const allItems = getVocabList();
    const selectedCount = allItems.filter((i) => selectedIds.has(i.id)).length;

    if (allItems.length === 0) {
      showToast('⚠️ Kho từ vựng đang trống, chưa có dữ liệu để xuất!');
      return;
    }

    openIOModal({
      title: '📤 Xuất dữ liệu Từ vựng',
      bodyHtml: `
        ${
          selectedCount > 0
            ? `
          <div class="quiz-option-row" style="margin: 0;">
            <label class="quiz-checkbox-label">
              <input type="checkbox" id="io-export-only-selected" checked>
              <span>Chỉ xuất <strong>${selectedCount} từ đang tick chọn</strong> (bỏ tick để xuất toàn bộ ${allItems.length} từ)</span>
            </label>
          </div>
        `
            : `
          <div style="font-size: 0.86rem; color: var(--shell-text-muted);">
            Sẵn sàng xuất toàn bộ <strong>${allItems.length} từ vựng</strong>. Hãy chọn định dạng bạn cần:
          </div>
        `
        }

        <div class="io-export-grid">
          <button type="button" class="io-export-card" id="io-exp-xlsx">
            <div>
              <div class="io-export-card-title">📊 Xuất Excel chuẩn 8 cột (.xlsx)</div>
              <div class="io-export-card-desc">Gồm: Kanji, CachDoc, LoaiTu, YNghia, CumTu, DongNghia, TraiNghia, NguPhapLienQuan — mở chỉnh sửa ngay trên Excel / Google Sheets.</div>
            </div>
            <span class="io-export-badge">.XLSX</span>
          </button>

          <button type="button" class="io-export-card" id="io-exp-csv">
            <div>
              <div class="io-export-card-title">📄 Xuất bảng tính CSV (.csv UTF-8)</div>
              <div class="io-export-card-desc">Đúng 8 cột chuẩn kèm UTF-8 BOM giúp mở trên Excel không bị lỗi font tiếng Nhật &amp; tiếng Việt.</div>
            </div>
            <span class="io-export-badge">.CSV</span>
          </button>

          <button type="button" class="io-export-card" id="io-exp-json">
            <div>
              <div class="io-export-card-title">💾 Sao lưu toàn bộ dữ liệu (.json)</div>
              <div class="io-export-card-desc">Giữ nguyên 100% cấp độ Lv, lịch hẹn SRS, số lần sai và toàn bộ chip liên kết 🔗 (Đồng/Trái nghĩa &amp; Ngữ pháp liên quan).</div>
            </div>
            <span class="io-export-badge">.JSON</span>
          </button>
        </div>
      `,
      afterRender: (bodyEl) => {
        const getTargetItems = () => {
          const chk = bodyEl.querySelector('#io-export-only-selected');
          if (chk && chk.checked) {
            return allItems.filter((i) => selectedIds.has(i.id));
          }
          return allItems;
        };

        const stamp = this.formatDateStamp();

        bodyEl.querySelector('#io-exp-xlsx').addEventListener('click', () => {
          const items = getTargetItems();
          this.exportExcel(items, `TuVung_${stamp}.xlsx`);
          closeIOModal();
          showToast(`📊 Đã xuất ${items.length} từ ra file Excel (.xlsx)!`);
        });

        bodyEl.querySelector('#io-exp-csv').addEventListener('click', () => {
          const items = getTargetItems();
          this.exportCSV(items, `TuVung_${stamp}.csv`);
          closeIOModal();
          showToast(`📄 Đã xuất ${items.length} từ ra file CSV (.csv)!`);
        });

        bodyEl.querySelector('#io-exp-json').addEventListener('click', () => {
          const items = getTargetItems();
          this.exportJSON(items, `TuVung_Backup_${stamp}.json`);
          closeIOModal();
          showToast(`💾 Đã sao lưu ${items.length} từ ra file JSON!`);
        });
      }
    });
  }
};
