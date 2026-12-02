import { Storage } from '../../js/storage.js';
import { notifyDataChanged } from '../../js/ui.js';

/**
 * Chuẩn hóa dữ liệu Ngữ pháp & tự động dọn sạch các liên kết chết
 * (Tự tương thích dữ liệu cũ chưa có notes, distinction, similar, similarIds, distinctionIds)
 */
export function sanitizeGrammarList(list) {
  if (!Array.isArray(list)) return [];
  const validIds = new Set(list.map((item) => item.id));

  return list.map((item) => ({
    ...item,
    pattern: String(item.pattern || ''),
    group: String(item.group || ''),
    meaning: String(item.meaning || ''),
    formation: String(item.formation || ''),
    notes: String(item.notes || ''),
    usage: String(item.usage || ''),
    examples: String(item.examples || ''),
    distinction: String(item.distinction || ''),
    distinctionIds: Array.isArray(item.distinctionIds)
      ? [...new Set(item.distinctionIds.filter((id) => id !== item.id && validIds.has(id)))]
      : [],
    similar: String(item.similar || ''),
    similarIds: Array.isArray(item.similarIds)
      ? [...new Set(item.similarIds.filter((id) => id !== item.id && validIds.has(id)))]
      : [],
    correctCount: Number.isFinite(item.correctCount) ? item.correctCount : 0,
    wrongCount: Number.isFinite(item.wrongCount) ? item.wrongCount : 0
  }));
}

/**
 * Lấy toàn bộ danh sách mẫu ngữ pháp từ bộ nhớ cục bộ
 * - Nếu máy đã có dữ liệu: giữ nguyên 100%
 * - Nếu mở mới hoàn toàn (chưa có dữ liệu): trả về mảng rỗng [] (không tạo data mẫu)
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
 * Đồng bộ liên kết 2 chiều khi người dùng bật Switch "Tự động liên kết 2 chiều" trong form Ngữ pháp
 */
export function syncGrammarBidirectionalLinks(
  list,
  sourceId,
  similarIds = [],
  distinctionIds = []
) {
  const simSet = new Set(similarIds);
  const distSet = new Set(distinctionIds);

  return list.map((item) => {
    if (item.id === sourceId) return item;
    const nextSim = Array.isArray(item.similarIds) ? [...item.similarIds] : [];
    const nextDist = Array.isArray(item.distinctionIds) ? [...item.distinctionIds] : [];

    if (simSet.has(item.id) && !nextSim.includes(sourceId)) {
      nextSim.push(sourceId);
    }
    if (distSet.has(item.id) && !nextDist.includes(sourceId)) {
      nextDist.push(sourceId);
    }

    return {
      ...item,
      similarIds: nextSim,
      distinctionIds: nextDist
    };
  });
}
