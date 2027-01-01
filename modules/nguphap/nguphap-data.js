import { Storage } from '../../js/storage.js';
import { escapeHTML, applyFuriganaRuby } from '../../js/srs.js';
import { notifyDataChanged } from '../../js/ui.js';

/**
 * Chuẩn hóa dữ liệu Ngữ pháp & tự động dọn sạch các liên kết chết
 * Tương thích 100% với dữ liệu cũ (tự bổ sung giá trị rỗng cho các trường mới)
 */
export function sanitizeGrammarList(list) {
  if (!Array.isArray(list)) return [];
  const validIds = new Set(list.map((item) => item.id));

  return list.map((item) => ({
    ...item,
    pattern: String(item.pattern || ''),
    group: String(item.group || ''),
    levelStyle: String(item.levelStyle || ''),
    meaning: String(item.meaning || ''),
    formation: String(item.formation || ''),
    notes: String(item.notes || ''),
    usage: String(item.usage || ''),
    caution: String(item.caution || ''),
    examples: String(item.examples || ''),
    distinction: String(item.distinction || ''),
    distinctionIds: Array.isArray(item.distinctionIds)
      ? [...new Set(item.distinctionIds.filter((id) => id !== item.id && validIds.has(id)))]
      : [],
    similar: String(item.similar || ''),
    similarIds: Array.isArray(item.similarIds)
      ? [...new Set(item.similarIds.filter((id) => id !== item.id && validIds.has(id)))]
      : [],
    passage: String(item.passage || ''),
    correctCount: Number.isFinite(item.correctCount) ? item.correctCount : 0,
    wrongCount: Number.isFinite(item.wrongCount) ? item.wrongCount : 0
  }));
}

/**
 * Lấy toàn bộ danh sách mẫu ngữ pháp từ bộ nhớ cục bộ
 * - Nếu máy đã có dữ liệu: giữ nguyên 100%
 * - Nếu mở mới hoàn toàn: trả về mảng rỗng [] (không tạo data mẫu)
 */
export function getGrammarList() {
  const saved = Storage.load('nguphap', 'items', null);
  if (!Array.isArray(saved)) {
    return [];
  }
  return sanitizeGrammarList(saved);
}

/**
 * Lưu danh sách mẫu ngữ pháp (tự dọn liên kết chết) và báo cập nhật số đếm trên Sidebar
 */
export function saveGrammarList(list) {
  const cleaned = sanitizeGrammarList(list);
  Storage.save('nguphap', 'items', cleaned);
  notifyDataChanged();
}

/**
 * Đồng bộ liên kết 2 chiều ĐỘC LẬP cho từng nhóm (Phân biệt / Mẫu tương tự):
 * - Nếu syncDist bật:
 *   + Gắn ngược sourceId vào distinctionIds của các mẫu đang chọn (distIds)
 *   + Tự động GỠ sourceId khỏi distinctionIds của các mẫu vừa bị xóa chip (có trong prevDistIds nhưng không còn trong distIds)
 * - Nếu syncSim bật:
 *   + Tương tự cho similarIds (gắn ngược & tự gỡ chiều ngược lại)
 */
export function syncGrammarBidirectionalLinks(
  list,
  sourceId,
  {
    distIds = [],
    prevDistIds = [],
    syncDist = false,
    simIds = [],
    prevSimIds = [],
    syncSim = false
  } = {}
) {
  if (!syncDist && !syncSim) return list;

  const distSet = new Set(distIds);
  const removedDistSet = new Set(prevDistIds.filter((id) => !distSet.has(id)));

  const simSet = new Set(simIds);
  const removedSimSet = new Set(prevSimIds.filter((id) => !simSet.has(id)));

  return list.map((item) => {
    if (item.id === sourceId) return item;

    let nextDist = Array.isArray(item.distinctionIds) ? [...item.distinctionIds] : [];
    let nextSim = Array.isArray(item.similarIds) ? [...item.similarIds] : [];
    let changed = false;

    if (syncDist) {
      if (distSet.has(item.id) && !nextDist.includes(sourceId)) {
        nextDist.push(sourceId);
        changed = true;
      } else if (removedDistSet.has(item.id) && nextDist.includes(sourceId)) {
        nextDist = nextDist.filter((id) => id !== sourceId);
        changed = true;
      }
    }

    if (syncSim) {
      if (simSet.has(item.id) && !nextSim.includes(sourceId)) {
        nextSim.push(sourceId);
        changed = true;
      } else if (removedSimSet.has(item.id) && nextSim.includes(sourceId)) {
        nextSim = nextSim.filter((id) => id !== sourceId);
        changed = true;
      }
    }

    return changed
      ? { ...item, distinctionIds: nextDist, similarIds: nextSim }
      : item;
  });
}

/**
 * Chuẩn hóa văn bản chứa định dạng `Kanji (hiragana)` & ký hiệu Markdown để tìm kiếm chính xác:
 * VD: "散々 (さんざん) 悩んだ (なやんだ)**あげく**" -> "散々悩んだあげく"
 */
export function stripFurigana(text = '') {
  return String(text || '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s*[\(（][\u3040-\u309f\u30a0-\u30ffー・\s]+[\)）]/g, '')
    .replace(/([一-龯々ぁ-んァ-ヶー])\s+(?=[一-龯々ぁ-んァ-ヶー])/g, '$1');
}

/**
 * Định dạng inline Markdown an toàn (đã escape HTML trước khi chuyển đổi):
 * - `code` -> <code class="gm-md-code">...</code> (có hỗ trợ Furigana `<ruby>` bên trong)
 * - Kanji (hiragana) -> <ruby class="jp-ruby">Kanji<rt>hiragana</rt></ruby>
 * - **bold** -> <strong class="gm-md-bold">...</strong>
 * - *italic* -> <em class="gm-md-em">...</em>
 * - <br> -> xuống dòng an toàn (hữu ích trong các ô bảng Markdown)
 */
export function formatInlineMarkdown(rawText = '') {
  let html = escapeHTML(rawText);

  // Bảo vệ inline code trước để tránh bị xử lý dấu * bên trong (vẫn hỗ trợ đẩy phiên âm lên đầu Kanji)
  const codeTokens = [];
  html = html.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push(`<code class="gm-md-code">${applyFuriganaRuby(code)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });

  // Cho phép thẻ <br> / <br/> an toàn để xuống dòng ngay trong ô bảng phân biệt
  html = html.replace(/&lt;br\s*\/?&gt;/gi, '<br>');

  // Chuyển `Kanji (hiragana)` sang `<ruby>` trước khi xử lý bold/italic để tự gọn khoảng trắng liền trước `**...**`
  html = applyFuriganaRuby(html);

  // In đậm **...**
  html = html.replace(/\*\*([^*\n]+?)\*\*/g, '<strong class="gm-md-bold">$1</strong>');

  // In nghiêng *...*
  html = html.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em class="gm-md-em">$2</em>');

  // Khôi phục inline code
  html = html.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)] || '');

  return html;
}

/**
 * Tách 1 dòng bảng Markdown `| A | B | C |` thành mảng các ô
 */
function splitMdTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function isMdTableSeparator(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = splitMdTableRow(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

function isMdTableRow(line) {
  const trimmed = line.trim();
  return trimmed.includes('|') && splitMdTableRow(trimmed).length >= 2;
}

/**
 * Render Markdown gọn nhẹ & an toàn cho nội dung Ngữ pháp:
 * - Hỗ trợ Bảng Markdown (| Mẫu câu | Sắc thái | Điểm khác biệt |)
 * - Hỗ trợ Furigana `<ruby>`, in đậm **...**, in nghiêng *...*, inline `code`
 * - Hỗ trợ danh sách gạch đầu dòng `- ` gọn gàng
 * - Giữ nguyên từng dòng trống khi người dùng nhấn Enter tạo khoảng cách (ở Cách chia, Ý nghĩa, Ví dụ...)
 */
export function renderGrammarMarkdown(rawText = '') {
  const text = String(rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!text) return '';

  const lines = text.split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    // 1. Nhận diện Bảng Markdown (dòng tiêu đề + dòng phân cách | --- | --- |)
    if (
      i + 1 < lines.length &&
      isMdTableRow(lines[i]) &&
      isMdTableSeparator(lines[i + 1])
    ) {
      const headers = splitMdTableRow(lines[i]);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim() !== '' && isMdTableRow(lines[i])) {
        bodyRows.push(splitMdTableRow(lines[i]));
        i++;
      }

      blocks.push(`
        <div class="gm-md-table-wrap">
          <table class="gm-md-table">
            <thead>
              <tr>${headers.map((h) => `<th>${formatInlineMarkdown(h)}</th>`).join('')}</tr>
            </thead>
            <tbody>
              ${bodyRows
                .map(
                  (row) =>
                    `<tr>${headers
                      .map((_, colIdx) => `<td>${formatInlineMarkdown(row[colIdx] || '')}</td>`)
                      .join('')}</tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `);
      continue;
    }

    // 2. Dòng trống -> giữ đúng từng dòng trống người dùng bấm Enter để tạo khoảng cách rõ ràng
    if (lines[i].trim() === '') {
      if (blocks.length > 0) {
        blocks.push('<div class="gm-md-spacer" aria-hidden="true"></div>');
      }
      i++;
      continue;
    }

    // 3. Nhóm danh sách gạch đầu dòng (- / •)
    if (/^\s*[-•]\s+/.test(lines[i])) {
      const items = [];
      while (i < lines.length && /^\s*[-•]\s+/.test(lines[i])) {
        const match = lines[i].match(/^(\s*)[-•]\s+(.*)$/);
        const indentSpaces = match ? match[1].length : 0;
        const content = match ? match[2] : lines[i].trim();
        const isNested = indentSpaces >= 2;
        items.push(
          `<li class="${isNested ? 'gm-md-li-sub' : ''}">${formatInlineMarkdown(content)}</li>`
        );
        i++;
      }
      blocks.push(`<ul class="gm-md-list">${items.join('')}</ul>`);
      continue;
    }

    // 4. Dòng văn bản bình thường
    blocks.push(`<div class="gm-md-line">${formatInlineMarkdown(lines[i])}</div>`);
    i++;
  }

  return `<div class="gm-md-content">${blocks.join('')}</div>`;
}