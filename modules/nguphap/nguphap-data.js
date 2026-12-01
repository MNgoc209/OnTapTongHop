import { Storage } from '../../js/storage.js';
import { HOUR_MS, DAY_MS } from '../../js/srs.js';
import { notifyDataChanged } from '../../js/ui.js';

/**
 * Bộ dữ liệu mẫu khởi tạo lần đầu cho Ngữ pháp
 * (Chỉ dùng khi localStorage chưa có dữ liệu ngữ pháp nào)
 */
function buildSeedGrammar() {
  const now = Date.now();
  return [
    {
      id: 'np_1',
      pattern: '～わけにはいかない',
      group: 'N2 · Bắt buộc / Xã hội',
      meaning: 'Không thể làm... (vì lý do đạo đức, trách nhiệm hoặc hoàn cảnh xã hội)',
      formation: 'Vる / Vない ＋ わけにはいかない',
      notes: 'Khi đi với thể phủ định (Vないわけにはいかない) mang nghĩa: không thể không làm.',
      usage: '• Diễn tả cảm giác "muốn làm nhưng lương tâm / phép lịch sự / trách nhiệm không cho phép".\n• Mang sắc thái chủ quan từ người nói.',
      examples: '1. 約束したのだから、行かないわけにはいかない。\n→ Đã hứa rồi nên không thể không đi.',
      distinction: 'Khác với ～ざるを得ない (bị ép bởi hoàn cảnh bên ngoài, dù không muốn vẫn phải làm).',
      distinctionIds: ['np_4'],
      similar: '～ないわけにはいかない (không thể không làm)',
      similarIds: ['np_4'],
      level: 4,
      nextReviewAt: now + 14 * HOUR_MS,
      correctCount: 3,
      wrongCount: 0
    },
    {
      id: 'np_4',
      pattern: '～ざるを得ない',
      group: 'N2 · Bắt buộc / Bất đắc dĩ',
      meaning: 'Đành phải..., buộc phải... (dù không muốn nhưng hoàn cảnh bắt buộc)',
      formation: 'Vない (bỏ ない) ＋ ざるを得ない\n※ する → せざるを得ない',
      notes: 'Thường dùng trong văn viết hoặc tình huống trang trọng.',
      usage: 'Diễn tả việc không còn lựa chọn nào khác nên đành phải làm, thường đi kèm cảm giác miễn cưỡng.',
      examples: '台風が近づいているので、旅行を中止せざるを得ない。\n→ Vì bão đang đến gần nên đành phải hủy chuyến du lịch.',
      distinction: 'Nhấn mạnh yếu tố bất khả kháng hơn ～わけにはいかない.',
      distinctionIds: ['np_1'],
      similar: '～しかない / ～よりほかない',
      similarIds: ['np_1'],
      level: 2,
      nextReviewAt: now - 30 * 60 * 1000,
      correctCount: 1,
      wrongCount: 2
    },
    {
      id: 'np_2',
      pattern: '～をめぐって',
      group: 'N2 · Đối tượng tranh luận',
      meaning: 'Xoay quanh (một vấn đề đang gây tranh cãi, bàn luận)',
      formation: 'N ＋ をめぐって / をめぐる ＋ N',
      notes: 'Khi bổ nghĩa cho danh từ phía sau thì đổi thành ～をめぐる ＋ N.',
      usage: 'Thường đi cùng các động từ chỉ sự tranh luận, đối lập hoặc cạnh tranh.',
      examples: '新しい法律をめぐって、激しい議論が続いている。\n→ Cuộc tranh luận gay gắt vẫn đang tiếp diễn xoay quanh bộ luật mới.',
      distinction: 'Khác với ～について (chỉ đơn thuần là "về vấn đề...", không nhất thiết có tranh cãi).',
      distinctionIds: [],
      similar: '～に関して / ～について',
      similarIds: [],
      level: 3,
      nextReviewAt: now - 60 * 1000,
      correctCount: 2,
      wrongCount: 5 // Mẫu hay sai để test bộ lọc & Dashboard
    },
    {
      id: 'np_3',
      pattern: '～てたまらない',
      group: 'N2 · Cảm xúc mãnh liệt',
      meaning: 'Vô cùng, không chịu nổi (cảm xúc, cảm giác dâng trào tự nhiên)',
      formation: 'Vて / Aい(くて) / Aな(で) ＋ たまらない',
      notes: 'Chủ ngữ thường là ngôi thứ nhất (bản thân người nói).',
      usage: 'Dùng cho cảm giác thể chất (đau, nóng, buồn ngủ) hoặc cảm xúc (nhớ, vui, lo lắng).',
      examples: '家族に会いたくてたまらない。\n→ Nhớ gia đình không chịu nổi.',
      distinction: 'Có thể dùng cho cả cảm giác thể chất (đau, đói), trong khi ～てならない thiên về cảm xúc/suy nghĩ tự nhiên.',
      distinctionIds: ['np_5'],
      similar: '～てしょうがない / ～てしかたがない',
      similarIds: ['np_5'],
      level: 9,
      nextReviewAt: null,
      correctCount: 7,
      wrongCount: 0
    },
    {
      id: 'np_5',
      pattern: '～てならない',
      group: 'N2 · Cảm xúc tự nhiên',
      meaning: 'Vô cùng..., cứ cảm thấy... không thôi',
      formation: 'Vて / Aい(くて) / Aな(で) ＋ ならない',
      notes: 'Sắc thái trang trọng hơn ～てたまらない.',
      usage: 'Dùng khi cảm xúc, suy nghĩ hoặc cảm giác tự nhiên trào dâng mà không kiềm chế được (thường không dùng cho mong muốn chủ động kiểu ăn/uống).',
      examples: '試験の結果が気になってならない。\n→ Cứ lo lắng về kết quả kỳ thi không thôi.',
      distinction: 'Ít dùng với cảm giác sinh lý trực tiếp như đói/khát so với ～てたまらない.',
      distinctionIds: ['np_3'],
      similar: '～てたまらない',
      similarIds: ['np_3'],
      level: 5,
      nextReviewAt: now + 3 * DAY_MS,
      correctCount: 5,
      wrongCount: 0
    }
  ];
}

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
 */
export function getGrammarList() {
  const saved = Storage.load('nguphap', 'items', null);
  if (saved === null) {
    const seed = sanitizeGrammarList(buildSeedGrammar());
    Storage.save('nguphap', 'items', seed);
    return seed;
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
