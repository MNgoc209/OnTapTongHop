import { Storage } from '../../js/storage.js';
import { clampLevel } from '../../js/srs.js';
import { notifyDataChanged } from '../../js/ui.js';

/**
 * Chuẩn hóa dữ liệu & tự động dọn sạch các liên kết chết:
 * - Đồng nghĩa / Trái nghĩa: chỉ giữ các ID từ vựng còn tồn tại & khác chính nó
 * - Ngữ pháp liên quan (1 chiều): chỉ giữ các ID mẫu ngữ pháp còn tồn tại trong kho Ngữ pháp
 */
export function sanitizeVocabList(list) {
  if (!Array.isArray(list)) return [];
  const validIds = new Set(list.map((item) => item.id));

  const savedGrammar = Storage.load('nguphap', 'items', []);
  const validGrammarIds = Array.isArray(savedGrammar)
    ? new Set(savedGrammar.map((g) => g.id))
    : new Set();

  return list.map((item) => ({
    ...item,
    kanji: String(item.kanji || ''),
    reading: String(item.reading || ''),
    pos: String(item.pos || ''),
    meaning: String(item.meaning || ''),
    extra: String(item.extra || ''),
    synonyms: String(item.synonyms || ''),
    synonymIds: Array.isArray(item.synonymIds)
      ? [...new Set(item.synonymIds.filter((id) => id !== item.id && validIds.has(id)))]
      : [],
    antonyms: String(item.antonyms || ''),
    antonymIds: Array.isArray(item.antonymIds)
      ? [...new Set(item.antonymIds.filter((id) => id !== item.id && validIds.has(id)))]
      : [],
    relatedGrammar: String(item.relatedGrammar || ''),
    relatedGrammarIds: Array.isArray(item.relatedGrammarIds)
      ? [...new Set(item.relatedGrammarIds.filter((id) => validGrammarIds.has(id)))]
      : [],
    correctCount: Number.isFinite(item.correctCount) ? item.correctCount : 0,
    wrongCount: Number.isFinite(item.wrongCount) ? item.wrongCount : 0
  }));
}

/**
 * Lấy toàn bộ danh sách từ vựng từ bộ nhớ cục bộ
 * - Nếu máy đã có dữ liệu: giữ nguyên 100%
 * - Nếu mở mới hoàn toàn: trả về mảng rỗng [] (không tạo data mẫu)
 */
export function getVocabList() {
  const saved = Storage.load('tuvung', 'items', null);
  if (!Array.isArray(saved)) {
    return [];
  }
  return sanitizeVocabList(saved);
}

/**
 * Lưu danh sách từ vựng (tự dọn liên kết chết trước khi lưu) và báo cập nhật Sidebar
 */
export function saveVocabList(list) {
  const cleaned = sanitizeVocabList(list);
  Storage.save('tuvung', 'items', cleaned);
  notifyDataChanged();
}

/**
 * Đồng bộ liên kết 2 chiều cho Đồng nghĩa / Trái nghĩa khi người dùng bật Switch 2 chiều
 * (Liên kết Ngữ pháp liên quan luôn là 1 chiều từ Từ vựng -> Ngữ pháp)
 */
export function syncBidirectionalLinks(list, sourceId, synIds = [], antIds = []) {
  const synSet = new Set(synIds);
  const antSet = new Set(antIds);

  return list.map((item) => {
    if (item.id === sourceId) return item;
    const nextSyn = Array.isArray(item.synonymIds) ? [...item.synonymIds] : [];
    const nextAnt = Array.isArray(item.antonymIds) ? [...item.antonymIds] : [];

    if (synSet.has(item.id) && !nextSyn.includes(sourceId)) {
      nextSyn.push(sourceId);
    }
    if (antSet.has(item.id) && !nextAnt.includes(sourceId)) {
      nextAnt.push(sourceId);
    }
    return { ...item, synonymIds: nextSyn, antonymIds: nextAnt };
  });
}

/**
 * Lọc các từ đủ điều kiện Luyện đọc Kanji:
 * - Chưa thuộc hẳn (Lv < 9)
 * - Có cả mặt chữ Kanji và Cách đọc (Kana)
 */
export function getKanjiPracticeEligible(list) {
  return list.filter(
    (item) =>
      clampLevel(item.level) < 9 &&
      Boolean((item.kanji || '').trim()) &&
      Boolean((item.reading || '').trim())
  );
}
