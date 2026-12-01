import { Storage } from '../../js/storage.js';
import { HOUR_MS, DAY_MS, clampLevel } from '../../js/srs.js';
import { notifyDataChanged } from '../../js/ui.js';

/**
 * Bộ dữ liệu mẫu khởi tạo lần đầu (khi kho localStorage chưa có gì)
 * Đã gắn sẵn vài cặp liên kết Đồng nghĩa / Trái nghĩa để dùng thử ngay
 */
function buildSeedVocab() {
  const now = Date.now();
  return [
    {
      id: 'tv_2',
      kanji: '慌ただしい',
      reading: 'あわただしい',
      pos: 'Tính từ đuôi い',
      meaning: 'Bận tối mắt tối mũi, vội vã, tất bật',
      extra: 'Thường dùng mô tả nhịp sống, ngày cuối năm hoặc buổi sáng bận rộn.',
      synonyms: 'せわしない (vội vàng, tất tả)',
      synonymIds: ['tv_9'],
      antonyms: '落ち着いた - điềm tĩnh',
      antonymIds: ['tv_10'],
      level: 0,
      nextReviewAt: now - 20 * 60 * 1000,
      correctCount: 1,
      wrongCount: 6 // Mẫu Từ hay sai (>= 5 lần)
    },
    {
      id: 'tv_9',
      kanji: '忙しい',
      reading: 'いそがしい',
      pos: 'Tính từ đuôi い',
      meaning: 'Bận rộn (công việc, lịch trình dày đặc)',
      extra: '• 仕事で忙しい (bận việc)\n• 毎日忙しく過ごしている (trải qua mỗi ngày bận rộn)',
      synonyms: '',
      synonymIds: ['tv_2'],
      antonyms: '暇 (ひま) - rảnh rỗi',
      antonymIds: ['tv_10'],
      level: 5,
      nextReviewAt: now + 3 * DAY_MS,
      correctCount: 7,
      wrongCount: 0
    },
    {
      id: 'tv_10',
      kanji: '',
      reading: 'のんびり',
      pos: 'Phó từ / Động từ nhóm 3 (～する)',
      meaning: 'Thư thả, thong dong, thoải mái không vội vàng',
      extra: '休日に家でのんびり過ごす (dành ngày nghỉ thư thả ở nhà).',
      synonyms: 'ゆったり (khoan thai, thong thả)',
      synonymIds: [],
      antonyms: '',
      antonymIds: ['tv_2', 'tv_9'],
      level: 6,
      nextReviewAt: now + 6 * DAY_MS,
      correctCount: 6,
      wrongCount: 0
    },
    {
      id: 'tv_1',
      kanji: '感覚',
      reading: 'かんかく',
      pos: 'Danh từ / Động từ nhóm 3 (Tự động từ)',
      meaning: 'Cảm giác (qua các giác quan), độ nhạy bén',
      extra: '• 感覚が鋭い (cảm giác nhạy bén)\n• 時間感覚 (cảm giác về thời gian)',
      synonyms: '感じ (かんじ) - cảm nhận\nセンス - gu, cảm quan',
      synonymIds: [],
      antonyms: '無感覚 (むかんかく) - vô cảm, tê liệt',
      antonymIds: [],
      level: 6,
      nextReviewAt: now + 7 * DAY_MS,
      correctCount: 8,
      wrongCount: 1
    },
    {
      id: 'tv_3',
      kanji: '敬う',
      reading: 'うやまう',
      pos: 'Động từ nhóm 1 (Tha động từ)',
      meaning: 'Kính trọng, tôn kính',
      extra: 'Chú ý chữ 敬 đọc là うやま (hay nhầm với けい).',
      synonyms: '尊敬する (そんけいする)',
      synonymIds: [],
      antonyms: '軽蔑する (けいべつする) - khinh thường',
      antonymIds: [],
      level: 0,
      nextReviewAt: now - 10 * 60 * 1000,
      correctCount: 2,
      wrongCount: 5 // Mẫu Từ hay sai (>= 5 lần)
    },
    {
      id: 'tv_4',
      kanji: '僅か',
      reading: 'わずか',
      pos: 'Tính từ đuôi な / Phó từ',
      meaning: 'Chỉ một chút, ít ỏi, hiếm hoi',
      extra: '僅かな時間 (khoảng thời gian ít ỏi)',
      synonyms: '少ししかない',
      synonymIds: [],
      antonyms: 'たくさん - nhiều',
      antonymIds: [],
      level: 2,
      nextReviewAt: now + 3 * HOUR_MS,
      correctCount: 4,
      wrongCount: 2
    },
    {
      id: 'tv_5',
      kanji: '偶然',
      reading: 'ぐうぜん',
      pos: 'Danh từ / Tính từ đuôi な / Phó từ',
      meaning: 'Ngẫu nhiên, tình cờ, bất ngờ',
      extra: '偶然出会う (tình cờ gặp gỡ)',
      synonyms: 'ばったり\nたまたま',
      synonymIds: [],
      antonyms: '必然 (ひつぜん) - tất yếu',
      antonymIds: [],
      level: 4,
      nextReviewAt: now + 18 * HOUR_MS,
      correctCount: 5,
      wrongCount: 0
    },
    {
      id: 'tv_6',
      kanji: '', // Từ không có Kanji (vẫn lưu & hiển thị bình thường)
      reading: 'しょっちゅう',
      pos: 'Phó từ',
      meaning: 'Thường xuyên, luôn luôn, hay xảy ra',
      extra: 'Hay dùng trong văn nói hằng ngày.',
      synonyms: '何度も (なんども)\nたびたび',
      synonymIds: ['tv_7'],
      antonyms: 'めったに～ない - hiếm khi',
      antonymIds: [],
      level: 8,
      nextReviewAt: now + 13 * DAY_MS,
      correctCount: 9,
      wrongCount: 0
    },
    {
      id: 'tv_7',
      kanji: '常に',
      reading: 'つねに',
      pos: 'Phó từ',
      meaning: 'Luôn luôn, thường xuyên (trang trọng hơn いつも)',
      extra: '',
      synonyms: 'いつも',
      synonymIds: ['tv_6'],
      antonyms: 'たまに - thỉnh thoảng',
      antonymIds: [],
      level: 9,
      nextReviewAt: null,
      correctCount: 10,
      wrongCount: 0
    },
    {
      id: 'tv_8',
      kanji: '果たして',
      reading: 'はたして',
      pos: 'Phó từ',
      meaning: 'Quả nhiên, thật sự là, liệu có chắc là...?',
      extra: 'Thường đi cùng câu nghi vấn (～だろうか / ～か).',
      synonyms: '本当に (ほんとうに)',
      synonymIds: [],
      antonyms: '',
      antonymIds: [],
      level: 5,
      nextReviewAt: now + 3 * DAY_MS,
      correctCount: 6,
      wrongCount: 1
    }
  ];
}

/**
 * Chuẩn hóa dữ liệu & tự động dọn sạch các liên kết chết (ID không còn tồn tại hoặc tự trỏ chính mình)
 */
export function sanitizeVocabList(list) {
  if (!Array.isArray(list)) return [];
  const validIds = new Set(list.map((item) => item.id));
  return list.map((item) => ({
    ...item,
    synonymIds: Array.isArray(item.synonymIds)
      ? [...new Set(item.synonymIds.filter((id) => id !== item.id && validIds.has(id)))]
      : [],
    antonymIds: Array.isArray(item.antonymIds)
      ? [...new Set(item.antonymIds.filter((id) => id !== item.id && validIds.has(id)))]
      : [],
    correctCount: Number.isFinite(item.correctCount) ? item.correctCount : 0,
    wrongCount: Number.isFinite(item.wrongCount) ? item.wrongCount : 0
  }));
}

/**
 * Lấy toàn bộ danh sách từ vựng từ bộ nhớ cục bộ (tự tương thích dữ liệu cũ chưa có synonymIds/antonymIds)
 */
export function getVocabList() {
  const saved = Storage.load('tuvung', 'items', null);
  if (saved === null) {
    const seed = sanitizeVocabList(buildSeedVocab());
    Storage.save('tuvung', 'items', seed);
    return seed;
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
 * Đồng bộ liên kết 2 chiều khi người dùng bật Switch "Liên kết 2 chiều" trong form Thêm/Sửa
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
