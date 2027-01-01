import { Storage } from './storage.js';
import { escapeHTML } from './srs.js';
import {
  openIOModal,
  closeIOModal,
  showToast,
  notifyDataChanged
} from './ui.js';

// Phiên bản Firebase Modular SDK v13.5.1 (CDN chính chủ, không cần build)
const FIREBASE_VERSION = '13.5.1';
const FIREBASE_CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;

// Cấu hình dự án Firebase của OnTapTongHop
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCp1WMo8mwhikcua4zGMFLzO64Bh_orhoM',
  authDomain: 'ontap-tonghop.firebaseapp.com',
  projectId: 'ontap-tonghop',
  storageBucket: 'ontap-tonghop.firebasestorage.app',
  messagingSenderId: '1043287420049',
  appId: '1:1043287420049:web:777200a1f0a9e802c62330'
};

// Ngưỡng an toàn kích thước tài liệu Firestore (~950 KB / giới hạn 1 MiB)
const MAX_DOC_BYTES = 950 * 1024;
// Thời gian chờ gom thay đổi trước khi tự động đẩy lên mây (ms)
const AUTO_SYNC_DEBOUNCE_MS = 1800;

// Nhãn hiển thị gọn cho cài đặt giao diện trong hộp thoại so sánh lệch dữ liệu
const PALETTE_LABELS = {
  pink: '🌸 Hồng',
  rainbow: '🌈 Cầu vồng',
  'xmas-snow': '❄️ Tuyết hồng',
  'xmas-berry': '🍓 Noel kẹo',
  'blue-floral': '💐 Hoa Xanh'
};

let sdk = null;
let sdkLoadPromise = null;
let firebaseApp = null;
let auth = null;
let db = null;

let currentUser = null;
let syncStatus = 'idle'; // 'idle' | 'connecting' | 'syncing' | 'synced' | 'conflict' | 'offline' | 'error'
let statusMessage = 'Chưa đăng nhập (lưu trên máy)';
let lastSyncedAt = null;
let syncTimer = null;
let isSyncRunning = false;
let pendingConflict = null;
let initialized = false;

/**
 * Đọc / ghi siêu dữ liệu đồng bộ cục bộ (theo từng tài khoản UID)
 */
function loadCloudMeta() {
  const meta = Storage.load('cloud', 'meta', null);
  if (meta && typeof meta === 'object') {
    if (!meta.deviceId) meta.deviceId = createDeviceId();
    if (!meta.byUid || typeof meta.byUid !== 'object') meta.byUid = {};
    return meta;
  }
  const fresh = { deviceId: createDeviceId(), byUid: {} };
  Storage.save('cloud', 'meta', fresh, { silent: true });
  return fresh;
}

function saveCloudMeta(meta) {
  Storage.save('cloud', 'meta', meta, { silent: true });
}

function getUidMeta(uid) {
  const meta = loadCloudMeta();
  return meta.byUid[uid] || {
    lastSyncedHash: null,
    lastSyncedRevision: 0,
    lastSyncedAt: null,
    dirty: false
  };
}

function updateUidMeta(uid, patch) {
  const meta = loadCloudMeta();
  meta.byUid[uid] = {
    ...(meta.byUid[uid] || {
      lastSyncedHash: null,
      lastSyncedRevision: 0,
      lastSyncedAt: null,
      dirty: false
    }),
    ...patch
  };
  saveCloudMeta(meta);
  return meta.byUid[uid];
}

function createDeviceId() {
  return `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Chuẩn hóa chuỗi JSON theo thứ tự khóa ổn định để tính mã băm chính xác
 */
function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
    .join(',')}}`;
}

/**
 * Tính mã băm nhẹ (FNV-1a 2 lớp) cho gói dữ liệu để nhận biết có thay đổi thực sự hay không.
 * - Chỉ đưa `sentences` vào payload băm khi có ít nhất 1 câu phân tích để giữ nguyên mã băm cũ
 *   cho các tài khoản vừa nâng cấp (tránh báo lệch dữ liệu giả).
 */
function computeSnapshotHash(snapshot) {
  const sentences = Array.isArray(snapshot.sentences) ? snapshot.sentences : [];
  const payload = {
    vocab: Array.isArray(snapshot.vocab) ? snapshot.vocab : [],
    grammar: Array.isArray(snapshot.grammar) ? snapshot.grammar : [],
    prefs: snapshot.prefs || {}
  };
  if (sentences.length > 0) {
    payload.sentences = sentences;
  }

  const text = stableStringify(payload);

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i & 0xff) << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/**
 * Đọc toàn bộ ảnh chụp dữ liệu hiện tại trên máy (Từ vựng + Ngữ pháp + Phân tích câu + Giao diện)
 */
function getLocalSnapshot() {
  const vocab = Storage.load('tuvung', 'items', []);
  const grammar = Storage.load('nguphap', 'items', []);
  const sentences = Storage.load('phantich', 'items', []);
  const prefs = Storage.getPrefs();

  const snapshot = {
    vocab: Array.isArray(vocab) ? vocab : [],
    grammar: Array.isArray(grammar) ? grammar : [],
    sentences: Array.isArray(sentences) ? sentences : [],
    prefs
  };

  return {
    ...snapshot,
    hash: computeSnapshotHash(snapshot)
  };
}

/**
 * Chuẩn hóa gói dữ liệu đọc từ Firestore
 */
function normalizeRemoteDoc(rawDoc) {
  if (!rawDoc || typeof rawDoc !== 'object') return null;

  const vocab = Array.isArray(rawDoc.vocab) ? rawDoc.vocab : [];
  const grammar = Array.isArray(rawDoc.grammar) ? rawDoc.grammar : [];
  const sentences = Array.isArray(rawDoc.sentences) ? rawDoc.sentences : [];
  const rawPrefs = rawDoc.prefs && typeof rawDoc.prefs === 'object' ? rawDoc.prefs : {};

  const allowedPalettes = ['pink', 'rainbow', 'xmas-snow', 'xmas-berry', 'blue-floral'];
  const allowedFonts = ['sm', 'md', 'lg'];
  const prefs = {
    palette: allowedPalettes.includes(rawPrefs.palette) ? rawPrefs.palette : 'rainbow',
    theme: rawPrefs.theme === 'dark' ? 'dark' : 'light',
    snow: rawPrefs.snow === 'off' ? 'off' : 'on',
    vocabFont: allowedFonts.includes(rawPrefs.vocabFont) ? rawPrefs.vocabFont : 'md',
    furigana: rawPrefs.furigana === 'off' ? 'off' : 'on'
  };

  const snapshot = { vocab, grammar, sentences, prefs };
  return {
    ...snapshot,
    hash: computeSnapshotHash(snapshot),
    revision: Number.isFinite(rawDoc.revision) ? rawDoc.revision : 1,
    updatedAt: Number.isFinite(rawDoc.updatedAt) ? rawDoc.updatedAt : Date.now(),
    deviceId: String(rawDoc.deviceId || '')
  };
}

/**
 * Kiểm tra gói dữ liệu có chứa từ vựng, ngữ pháp hoặc câu phân tích nào không
 */
function hasStudyData(snapshot) {
  return (
    (snapshot?.vocab?.length || 0) > 0 ||
    (snapshot?.grammar?.length || 0) > 0 ||
    (snapshot?.sentences?.length || 0) > 0
  );
}

/**
 * Định dạng thời gian gọn dễ đọc (HH:mm DD/MM)
 */
function formatSyncTime(ts) {
  if (!ts) return 'Chưa có';
  try {
    const d = new Date(ts);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const mo = String(d.getMonth() + 1).padStart(2, '0');
    return `${hh}:${mm} ${dd}/${mo}`;
  } catch {
    return 'Vừa xong';
  }
}

/**
 * Phát sự kiện cập nhật trạng thái đồng bộ ra giao diện (Topbar / Popover)
 */
function emitCloudState() {
  window.dispatchEvent(
    new CustomEvent('ontap:cloud-state', {
      detail: CloudSync.getState()
    })
  );
}

function setStatus(nextStatus, nextMessage) {
  syncStatus = nextStatus;
  if (typeof nextMessage === 'string') {
    statusMessage = nextMessage;
  }
  emitCloudState();
}

/**
 * Nạp động Firebase SDK v13.5.1 có bọc try/catch (offline hoàn toàn vẫn chạy web bình thường)
 */
async function ensureFirebaseLoaded() {
  if (sdk && auth && db) return sdk;
  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = (async () => {
    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(`${FIREBASE_CDN}/firebase-app.js`),
        import(`${FIREBASE_CDN}/firebase-auth.js`),
        import(`${FIREBASE_CDN}/firebase-firestore.js`)
      ]);

      firebaseApp =
        appMod.getApps().length > 0
          ? appMod.getApp()
          : appMod.initializeApp(FIREBASE_CONFIG);

      auth = authMod.getAuth(firebaseApp);
      db = fsMod.getFirestore(firebaseApp);

      sdk = { appMod, authMod, fsMod };
      return sdk;
    } catch (err) {
      sdkLoadPromise = null;
      throw err;
    }
  })();

  return sdkLoadPromise;
}

/**
 * Lấy tham chiếu tài liệu đồng bộ chính của người dùng trong Firestore: users/{uid}/sync/main
 */
function getUserSyncDocRef(uid) {
  return sdk.fsMod.doc(db, 'users', uid, 'sync', 'main');
}

/**
 * Áp dụng gói dữ liệu về máy (silent = true để tránh kích hoạt vòng lặp đẩy ngược lên mây)
 */
function applySnapshotToLocal(snapshot) {
  const sentences = Array.isArray(snapshot.sentences) ? snapshot.sentences : [];
  Storage.save('tuvung', 'items', snapshot.vocab, { silent: true });
  Storage.save('nguphap', 'items', snapshot.grammar, { silent: true });
  Storage.save('phantich', 'items', sentences, { silent: true });
  Storage.savePrefs(snapshot.prefs, { silent: true });

  notifyDataChanged();
  window.dispatchEvent(
    new CustomEvent('ontap:cloud-pulled', {
      detail: {
        prefs: snapshot.prefs,
        vocabCount: snapshot.vocab.length,
        grammarCount: snapshot.grammar.length,
        sentenceCount: sentences.length
      }
    })
  );
}

/**
 * Đẩy gói dữ liệu lên Firestore và cập nhật siêu dữ liệu đồng bộ
 */
async function pushSnapshotToCloud(uid, snapshot, baseRevision = 0) {
  const now = Date.now();
  const nextRevision = (Number(baseRevision) || 0) + 1;
  const meta = loadCloudMeta();

  const payload = {
    schemaVersion: 1,
    vocab: snapshot.vocab,
    grammar: snapshot.grammar,
    sentences: Array.isArray(snapshot.sentences) ? snapshot.sentences : [],
    prefs: snapshot.prefs,
    hash: snapshot.hash,
    revision: nextRevision,
    updatedAt: now,
    deviceId: meta.deviceId
  };

  // Kiểm tra kích thước trước khi ghi Firestore
  const byteSize = new Blob([JSON.stringify(payload)]).size;
  if (byteSize > MAX_DOC_BYTES) {
    throw new Error('DATA_TOO_LARGE');
  }

  await sdk.fsMod.setDoc(getUserSyncDocRef(uid), payload);

  lastSyncedAt = now;
  pendingConflict = null;
  updateUidMeta(uid, {
    lastSyncedHash: snapshot.hash,
    lastSyncedRevision: nextRevision,
    lastSyncedAt: now,
    dirty: false
  });
  setStatus('synced', `Đã đồng bộ lúc ${formatSyncTime(now)}`);
}

/**
 * Chuẩn hóa khóa nhận diện câu phân tích trùng (bỏ furigana, dấu câu & khoảng trắng)
 */
function getSentenceDedupKey(item) {
  return String(item?.sentence || '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s*[\(（][\u3040-\u309f\u30a0-\u30ffー・\s]+[\)）]/g, '')
    .replace(/[\s\u3000、。！？「」『』.,!?]+/g, '')
    .toLowerCase();
}

/**
 * Gộp thông minh 2 câu phân tích trùng (ưu tiên bản đầy đủ nội dung hơn)
 */
function mergeSentencePair(localItem, remoteItem) {
  const localScore =
    (localItem.chunks?.length || 0) +
    (localItem.tokens?.length || 0) +
    (localItem.notes?.length || 0);
  const remoteScore =
    (remoteItem.chunks?.length || 0) +
    (remoteItem.tokens?.length || 0) +
    (remoteItem.notes?.length || 0);

  const preferRemote =
    remoteScore > localScore ||
    (remoteScore === localScore &&
      (Number(remoteItem.createdAt) || 0) > (Number(localItem.createdAt) || 0));

  const primary = preferRemote ? remoteItem : localItem;
  const secondary = preferRemote ? localItem : remoteItem;

  return {
    ...secondary,
    ...primary,
    subtag: primary.subtag || secondary.subtag || '',
    translation: primary.translation || secondary.translation || '',
    id: localItem.id
  };
}

/**
 * Gộp thông minh 2 mục trùng (ưu tiên bản có tiến độ cao hơn, giữ văn bản đầy đủ & gộp chip liên kết)
 */
function mergePairItem(localItem, remoteItem, linkFields = []) {
  const localAttempts = (localItem.correctCount || 0) + (localItem.wrongCount || 0);
  const remoteAttempts = (remoteItem.correctCount || 0) + (remoteItem.wrongCount || 0);
  const localLv = Number(localItem.level) || 0;
  const remoteLv = Number(remoteItem.level) || 0;

  // Chọn bản có tiến độ học tập cao hơn làm bản chính (ưu tiên số lượt ôn -> cấp độ)
  const preferRemote =
    remoteAttempts > localAttempts ||
    (remoteAttempts === localAttempts && remoteLv > localLv);

  const primary = preferRemote ? remoteItem : localItem;
  const secondary = preferRemote ? localItem : remoteItem;

  const merged = { ...secondary, ...primary };

  // Không để chuỗi rỗng của bản chính ghi đè mất nội dung đã ghi ở bản phụ
  Object.keys(secondary).forEach((key) => {
    if (typeof secondary[key] === 'string' && secondary[key].trim()) {
      if (!merged[key] || !String(merged[key]).trim()) {
        merged[key] = secondary[key];
      }
    }
  });

  // Giữ thống kê học tập cao nhất để không bị mất tiến độ
  merged.correctCount = Math.max(
    Number(localItem.correctCount) || 0,
    Number(remoteItem.correctCount) || 0
  );
  merged.wrongCount = Math.max(
    Number(localItem.wrongCount) || 0,
    Number(remoteItem.wrongCount) || 0
  );
  merged.level = preferRemote ? remoteLv : localLv;
  merged.nextReviewAt = primary.nextReviewAt || secondary.nextReviewAt;

  // Gộp mảng chip liên kết (không trùng lặp)
  linkFields.forEach((field) => {
    const a = Array.isArray(localItem[field]) ? localItem[field] : [];
    const b = Array.isArray(remoteItem[field]) ? remoteItem[field] : [];
    merged[field] = [...new Set([...a, ...b])];
  });

  // Giữ ID của bản trên máy để ổn định tham chiếu cục bộ
  merged.id = localItem.id;
  return merged;
}

/**
 * Gộp thông minh toàn bộ kho Từ vựng, Ngữ pháp, Phân tích câu và Cài đặt giao diện giữa Máy và Đám mây
 */
function mergeSnapshots(localSnap, remoteSnap) {
  // 1. Gộp Ngữ pháp trước để có bảng ánh xạ ID cho mục Ngữ pháp liên quan bên Từ vựng
  const grammarIdRemap = new Map();
  const grammarList = [];
  const grammarById = new Map();
  const grammarByKey = new Map();

  const getGrammarKey = (g) => String(g.pattern || '').trim().toLowerCase();

  localSnap.grammar.forEach((item) => {
    const copy = { ...item };
    grammarList.push(copy);
    grammarById.set(copy.id, grammarList.length - 1);
    const key = getGrammarKey(copy);
    if (key && !grammarByKey.has(key)) grammarByKey.set(key, grammarList.length - 1);
  });

  remoteSnap.grammar.forEach((rItem) => {
    let idx = grammarById.get(rItem.id);
    if (idx === undefined) {
      const key = getGrammarKey(rItem);
      if (key && grammarByKey.has(key)) idx = grammarByKey.get(key);
    }

    if (idx !== undefined) {
      const kept = grammarList[idx];
      if (rItem.id !== kept.id) grammarIdRemap.set(rItem.id, kept.id);
      grammarList[idx] = mergePairItem(kept, rItem, ['distinctionIds', 'similarIds']);
    } else {
      const copy = { ...rItem };
      grammarList.push(copy);
      grammarById.set(copy.id, grammarList.length - 1);
      const key = getGrammarKey(copy);
      if (key && !grammarByKey.has(key)) grammarByKey.set(key, grammarList.length - 1);
    }
  });

  const validGrammarIds = new Set(grammarList.map((g) => g.id));
  const cleanedGrammar = grammarList.map((g) => ({
    ...g,
    distinctionIds: [
      ...new Set(
        (Array.isArray(g.distinctionIds) ? g.distinctionIds : [])
          .map((id) => grammarIdRemap.get(id) || id)
          .filter((id) => id !== g.id && validGrammarIds.has(id))
      )
    ],
    similarIds: [
      ...new Set(
        (Array.isArray(g.similarIds) ? g.similarIds : [])
          .map((id) => grammarIdRemap.get(id) || id)
          .filter((id) => id !== g.id && validGrammarIds.has(id))
      )
    ]
  }));

  // 2. Gộp Từ vựng (khớp theo ID hoặc theo cặp Kanji + Cách đọc)
  const vocabIdRemap = new Map();
  const vocabList = [];
  const vocabById = new Map();
  const vocabByKey = new Map();

  const getVocabKey = (v) => {
    const k = String(v.kanji || '').trim();
    const r = String(v.reading || '').trim();
    return k || r ? `${k}|${r}`.toLowerCase() : '';
  };

  localSnap.vocab.forEach((item) => {
    const copy = { ...item };
    vocabList.push(copy);
    vocabById.set(copy.id, vocabList.length - 1);
    const key = getVocabKey(copy);
    if (key && !vocabByKey.has(key)) vocabByKey.set(key, vocabList.length - 1);
  });

  remoteSnap.vocab.forEach((rItem) => {
    let idx = vocabById.get(rItem.id);
    if (idx === undefined) {
      const key = getVocabKey(rItem);
      if (key && vocabByKey.has(key)) idx = vocabByKey.get(key);
    }

    if (idx !== undefined) {
      const kept = vocabList[idx];
      if (rItem.id !== kept.id) vocabIdRemap.set(rItem.id, kept.id);
      vocabList[idx] = mergePairItem(kept, rItem, [
        'synonymIds',
        'antonymIds',
        'relatedGrammarIds'
      ]);
    } else {
      const copy = { ...rItem };
      vocabList.push(copy);
      vocabById.set(copy.id, vocabList.length - 1);
      const key = getVocabKey(copy);
      if (key && !vocabByKey.has(key)) vocabByKey.set(key, vocabList.length - 1);
    }
  });

  const validVocabIds = new Set(vocabList.map((v) => v.id));
  const cleanedVocab = vocabList.map((v) => ({
    ...v,
    synonymIds: [
      ...new Set(
        (Array.isArray(v.synonymIds) ? v.synonymIds : [])
          .map((id) => vocabIdRemap.get(id) || id)
          .filter((id) => id !== v.id && validVocabIds.has(id))
      )
    ],
    antonymIds: [
      ...new Set(
        (Array.isArray(v.antonymIds) ? v.antonymIds : [])
          .map((id) => vocabIdRemap.get(id) || id)
          .filter((id) => id !== v.id && validVocabIds.has(id))
      )
    ],
    relatedGrammarIds: [
      ...new Set(
        (Array.isArray(v.relatedGrammarIds) ? v.relatedGrammarIds : [])
          .map((id) => grammarIdRemap.get(id) || id)
          .filter((id) => validGrammarIds.has(id))
      )
    ]
  }));

  // 3. Gộp danh sách Phân tích câu (khớp theo ID hoặc câu gốc bỏ furigana)
  const sentenceList = [];
  const sentenceById = new Map();
  const sentenceByKey = new Map();

  (Array.isArray(localSnap.sentences) ? localSnap.sentences : []).forEach((item) => {
    const copy = { ...item };
    sentenceList.push(copy);
    sentenceById.set(copy.id, sentenceList.length - 1);
    const key = getSentenceDedupKey(copy);
    if (key && !sentenceByKey.has(key)) {
      sentenceByKey.set(key, sentenceList.length - 1);
    }
  });

  (Array.isArray(remoteSnap.sentences) ? remoteSnap.sentences : []).forEach((rItem) => {
    let idx = sentenceById.get(rItem.id);
    if (idx === undefined) {
      const key = getSentenceDedupKey(rItem);
      if (key && sentenceByKey.has(key)) idx = sentenceByKey.get(key);
    }

    if (idx !== undefined) {
      sentenceList[idx] = mergeSentencePair(sentenceList[idx], rItem);
    } else {
      const copy = { ...rItem };
      sentenceList.push(copy);
      sentenceById.set(copy.id, sentenceList.length - 1);
      const key = getSentenceDedupKey(copy);
      if (key && !sentenceByKey.has(key)) {
        sentenceByKey.set(key, sentenceList.length - 1);
      }
    }
  });

  // 4. Cài đặt giao diện: giữ nguyên giao diện hiện tại người dùng đang mở trên máy
  const prefs = { ...remoteSnap.prefs, ...localSnap.prefs };
  const merged = {
    vocab: cleanedVocab,
    grammar: cleanedGrammar,
    sentences: sentenceList,
    prefs
  };

  return {
    ...merged,
    hash: computeSnapshotHash(merged)
  };
}

/**
 * Mở hộp thoại hỏi người dùng chọn phương án khi Máy và Đám mây đang lệch dữ liệu
 */
function showConflictDialog(conflict) {
  if (!conflict || !currentUser) return;
  const { localSnap, remoteSnap } = conflict;
  const localSentCount = localSnap.sentences?.length || 0;
  const remoteSentCount = remoteSnap.sentences?.length || 0;

  const localThemeText = `${PALETTE_LABELS[localSnap.prefs.palette] || localSnap.prefs.palette} · ${
    localSnap.prefs.theme === 'dark' ? 'Tối' : 'Sáng'
  }`;
  const remoteThemeText = `${PALETTE_LABELS[remoteSnap.prefs.palette] || remoteSnap.prefs.palette} · ${
    remoteSnap.prefs.theme === 'dark' ? 'Tối' : 'Sáng'
  }`;

  const bodyHtml = `
    <p style="margin: 0; font-size: 0.9rem; line-height: 1.55; color: var(--shell-text-muted);">
      Phát hiện dữ liệu trên <strong>máy này</strong> và trên <strong>tài khoản Google</strong> đang khác nhau. Hãy chọn cách xử lý bạn muốn:
    </p>

    <div class="cloud-conflict-compare">
      <div class="cloud-compare-card">
        <div class="cloud-compare-head">💻 Bản trên máy này</div>
        <div class="cloud-compare-stats">
          <span>📝 <strong>${localSnap.vocab.length}</strong> từ vựng</span>
          <span>📘 <strong>${localSnap.grammar.length}</strong> ngữ pháp</span>
          <span>🔬 <strong>${localSentCount}</strong> phân tích câu</span>
        </div>
        <div class="cloud-compare-meta">Giao diện: ${escapeHTML(localThemeText)}</div>
      </div>

      <div class="cloud-compare-card is-cloud">
        <div class="cloud-compare-head">☁️ Bản trên đám mây</div>
        <div class="cloud-compare-stats">
          <span>📝 <strong>${remoteSnap.vocab.length}</strong> từ vựng</span>
          <span>📘 <strong>${remoteSnap.grammar.length}</strong> ngữ pháp</span>
          <span>🔬 <strong>${remoteSentCount}</strong> phân tích câu</span>
        </div>
        <div class="cloud-compare-meta">
          Cập nhật: ${escapeHTML(formatSyncTime(remoteSnap.updatedAt))} · ${escapeHTML(remoteThemeText)}
        </div>
      </div>
    </div>

    <div class="io-export-grid">
      <button type="button" class="io-export-card cloud-choice-card is-recommended" id="cloud-resolve-merge">
        <div>
          <div class="io-export-card-title">🔀 Gộp cả 2 bản lại với nhau</div>
          <div class="io-export-card-desc">
            Giữ toàn bộ từ vựng, ngữ pháp &amp; phân tích câu ở cả 2 bên, tự loại trùng và giữ mức tiến độ cao hơn.
          </div>
        </div>
        <span class="io-export-badge">Khuyên dùng</span>
      </button>

      <button type="button" class="io-export-card cloud-choice-card" id="cloud-resolve-local">
        <div>
          <div class="io-export-card-title">⬆️ Giữ bản trên máy (đẩy đè lên mây)</div>
          <div class="io-export-card-desc">
            Thay thế dữ liệu trên tài khoản Google bằng đúng dữ liệu hiện có trên máy này.
          </div>
        </div>
        <span class="io-export-badge">Đẩy lên</span>
      </button>

      <button type="button" class="io-export-card cloud-choice-card" id="cloud-resolve-remote">
        <div>
          <div class="io-export-card-title">⬇️ Dùng bản trên mây (tải đè về máy)</div>
          <div class="io-export-card-desc">
            Thay thế dữ liệu cục bộ trên máy này bằng bản đang lưu trên tài khoản Google.
          </div>
        </div>
        <span class="io-export-badge">Tải về</span>
      </button>
    </div>
  `;

  openIOModal({
    title: '⚠️ Phát hiện lệch dữ liệu đồng bộ',
    bodyHtml,
    footerHtml: `
      <button type="button" class="shell-secondary-btn" id="io-modal-cancel">
        Để sau (tạm dừng đồng bộ)
      </button>
    `,
    afterRender: (bodyEl) => {
      const runChoice = async (mode) => {
        if (!currentUser) return;
        const uid = currentUser.uid;
        closeIOModal();
        setStatus('syncing', 'Đang xử lý đồng bộ...');

        try {
          if (mode === 'merge') {
            const merged = mergeSnapshots(localSnap, remoteSnap);
            applySnapshotToLocal(merged);
            await pushSnapshotToCloud(uid, merged, remoteSnap.revision);
            const sentSuffix =
              merged.sentences.length > 0
                ? ` · ${merged.sentences.length} câu phân tích`
                : '';
            showToast(
              `🔀 Đã gộp thành công (${merged.vocab.length} từ · ${merged.grammar.length} ngữ pháp${sentSuffix})!`
            );
          } else if (mode === 'local') {
            await pushSnapshotToCloud(uid, localSnap, remoteSnap.revision);
            showToast('⬆️ Đã đẩy bản trên máy lên tài khoản!');
          } else if (mode === 'remote') {
            applySnapshotToLocal(remoteSnap);
            lastSyncedAt = remoteSnap.updatedAt || Date.now();
            pendingConflict = null;
            updateUidMeta(uid, {
              lastSyncedHash: remoteSnap.hash,
              lastSyncedRevision: remoteSnap.revision,
              lastSyncedAt,
              dirty: false
            });
            setStatus('synced', `Đã tải từ mây (${formatSyncTime(lastSyncedAt)})`);
            showToast('⬇️ Đã tải bản trên mây về máy!');
          }
        } catch (err) {
          handleSyncError(err);
        }
      };

      bodyEl
        .querySelector('#cloud-resolve-merge')
        ?.addEventListener('click', () => runChoice('merge'));
      bodyEl
        .querySelector('#cloud-resolve-local')
        ?.addEventListener('click', () => runChoice('local'));
      bodyEl
        .querySelector('#cloud-resolve-remote')
        ?.addEventListener('click', () => runChoice('remote'));
    }
  });
}

/**
 * Chuyển lỗi Firebase sang thông báo tiếng Việt dễ hiểu
 */
function handleSyncError(err) {
  console.error('[CloudSync] Lỗi đồng bộ:', err);
  const code = err?.code || err?.message || '';

  if (!navigator.onLine || code === 'unavailable') {
    setStatus('offline', 'Đang ngoại tuyến (đã lưu trên máy)');
    showToast('📡 Mất kết nối mạng — dữ liệu vẫn đang được lưu an toàn trên máy.');
    return;
  }

  if (code === 'permission-denied') {
    setStatus('error', 'Thiếu quyền Firestore Rules');
    showToast('⚠️ Chưa có quyền ghi Firestore — kiểm tra lại tab Rules và bấm Publish!');
    return;
  }

  if (code === 'DATA_TOO_LARGE') {
    setStatus('error', 'Dữ liệu vượt giới hạn 1 MiB');
    showToast('⚠️ Kho dữ liệu quá lớn (>950KB), hãy xuất file dự phòng nhé!');
    return;
  }

  setStatus('error', 'Lỗi đồng bộ, bấm để thử lại');
  showToast('⚠️ Đồng bộ chưa thành công, bạn bấm thử lại sau nhé.');
}

/**
 * Chu trình đồng bộ hai chiều thông minh (tự nhận biết đẩy / kéo / hỏi khi lệch)
 */
async function performSync({ interactive = false, reason = 'manual' } = {}) {
  if (!currentUser) return;
  if (!navigator.onLine) {
    setStatus('offline', 'Đang ngoại tuyến (đã lưu trên máy)');
    return;
  }
  if (isSyncRunning) return;

  // Nếu đang có xung đột chưa chọn phương án, không tự đẩy đè trong nền
  if (pendingConflict && !interactive) {
    setStatus('conflict', 'Lệch dữ liệu — bấm để chọn bản giữ lại');
    return;
  }

  isSyncRunning = true;
  setStatus('syncing', 'Đang đồng bộ...');

  try {
    await ensureFirebaseLoaded();
    const uid = currentUser.uid;
    const localSnap = getLocalSnapshot();
    const uidMeta = getUidMeta(uid);

    const docSnap = await sdk.fsMod.getDoc(getUserSyncDocRef(uid));

    // Trường hợp 1: Tài khoản trên mây chưa có dữ liệu lần nào -> đẩy bản trên máy lên
    if (!docSnap.exists()) {
      await pushSnapshotToCloud(uid, localSnap, 0);
      if (interactive || reason === 'login') {
        showToast('☁️ Đã sao lưu dữ liệu máy lên tài khoản Google!');
      }
      return;
    }

    const remoteSnap = normalizeRemoteDoc(docSnap.data());

    // Trường hợp 2: Bản trên máy và bản trên mây giống hệt nhau
    if (remoteSnap.hash === localSnap.hash) {
      lastSyncedAt = remoteSnap.updatedAt || Date.now();
      pendingConflict = null;
      updateUidMeta(uid, {
        lastSyncedHash: localSnap.hash,
        lastSyncedRevision: remoteSnap.revision,
        lastSyncedAt,
        dirty: false
      });
      setStatus('synced', `Đã đồng bộ lúc ${formatSyncTime(lastSyncedAt)}`);
      if (interactive) {
        showToast('✅ Dữ liệu trên máy và đám mây đã khớp nhau!');
      }
      return;
    }

    // Trường hợp 3: Máy mới mở hoàn toàn (trống dữ liệu & chưa từng đồng bộ) -> tự tải bản mây về
    if (!uidMeta.lastSyncedHash && !hasStudyData(localSnap) && hasStudyData(remoteSnap)) {
      applySnapshotToLocal(remoteSnap);
      lastSyncedAt = remoteSnap.updatedAt || Date.now();
      pendingConflict = null;
      updateUidMeta(uid, {
        lastSyncedHash: remoteSnap.hash,
        lastSyncedRevision: remoteSnap.revision,
        lastSyncedAt,
        dirty: false
      });
      setStatus('synced', `Đã tải từ mây (${formatSyncTime(lastSyncedAt)})`);
      const sentPart =
        remoteSnap.sentences.length > 0
          ? ` & ${remoteSnap.sentences.length} câu phân tích`
          : '';
      showToast(
        `☁️ Đã tải ${remoteSnap.vocab.length} từ, ${remoteSnap.grammar.length} ngữ pháp${sentPart} từ tài khoản!`
      );
      return;
    }

    // Trường hợp 4: Máy KHÔNG sửa gì kể từ lần đồng bộ trước, chỉ mây thay đổi -> tự kéo bản mây về
    if (uidMeta.lastSyncedHash && localSnap.hash === uidMeta.lastSyncedHash && !uidMeta.dirty) {
      applySnapshotToLocal(remoteSnap);
      lastSyncedAt = remoteSnap.updatedAt || Date.now();
      pendingConflict = null;
      updateUidMeta(uid, {
        lastSyncedHash: remoteSnap.hash,
        lastSyncedRevision: remoteSnap.revision,
        lastSyncedAt,
        dirty: false
      });
      setStatus('synced', `Đã cập nhật từ mây (${formatSyncTime(lastSyncedAt)})`);
      if (interactive || reason === 'login') {
        showToast('⬇️ Đã cập nhật dữ liệu mới nhất từ đám mây!');
      }
      return;
    }

    // Trường hợp 5: Mây KHÔNG đổi kể từ lần đồng bộ trước, chỉ máy sửa -> tự đẩy lên mây
    if (uidMeta.lastSyncedHash && remoteSnap.hash === uidMeta.lastSyncedHash) {
      await pushSnapshotToCloud(uid, localSnap, remoteSnap.revision);
      if (interactive) {
        showToast('⬆️ Đã đồng bộ thay đổi lên đám mây!');
      }
      return;
    }

    // Trường hợp 6: Cả 2 bên đều khác nhau (lần đầu đăng nhập máy có sẵn dữ liệu, hoặc sửa ở 2 máy) -> HỎI NGƯỜI DÙNG
    pendingConflict = { localSnap, remoteSnap };
    setStatus('conflict', 'Lệch dữ liệu — bấm để chọn phương án');
    showConflictDialog(pendingConflict);
  } catch (err) {
    handleSyncError(err);
  } finally {
    isSyncRunning = false;
  }
}

/**
 * Lên lịch tự động đồng bộ ngầm sau khi người dùng thêm/sửa/xóa/ôn tập hoặc đổi theme
 */
function scheduleAutoSync() {
  if (!currentUser) return;
  updateUidMeta(currentUser.uid, { dirty: true });

  if (!navigator.onLine) {
    setStatus('offline', 'Đang ngoại tuyến (chờ có mạng để đồng bộ)');
    return;
  }

  if (pendingConflict) {
    setStatus('conflict', 'Lệch dữ liệu — bấm để chọn phương án');
    return;
  }

  clearTimeout(syncTimer);
  setStatus('syncing', 'Đang chuẩn bị đồng bộ...');
  syncTimer = setTimeout(() => {
    performSync({ interactive: false, reason: 'auto' });
  }, AUTO_SYNC_DEBOUNCE_MS);
}

export const CloudSync = {
  /**
   * Trả về trạng thái hiện tại để giao diện Topbar vẽ nút đăng nhập / hồ sơ
   */
  getState() {
    return {
      signedIn: Boolean(currentUser),
      user: currentUser
        ? {
            uid: currentUser.uid,
            displayName: currentUser.displayName || 'Tài khoản Google',
            email: currentUser.email || '',
            photoURL: currentUser.photoURL || ''
          }
        : null,
      status: syncStatus,
      message: statusMessage,
      lastSyncedAt,
      hasConflict: Boolean(pendingConflict),
      online: navigator.onLine
    };
  },

  /**
   * Khởi tạo bộ lắng nghe đồng bộ & khôi phục phiên đăng nhập Google (nếu có)
   */
  async init() {
    if (initialized) return;
    initialized = true;

    // Lắng nghe mọi thay đổi trong Storage để tự động đồng bộ ngầm
    window.addEventListener('ontap:storage-changed', () => {
      scheduleAutoSync();
    });

    // Khi máy có mạng trở lại -> tự đồng bộ nếu đã đăng nhập
    window.addEventListener('online', () => {
      if (currentUser) {
        const uidMeta = getUidMeta(currentUser.uid);
        if (uidMeta.dirty || syncStatus === 'offline') {
          performSync({ interactive: false, reason: 'reconnect' });
        }
      } else {
        setStatus('idle', 'Chưa đăng nhập (lưu trên máy)');
      }
    });

    window.addEventListener('offline', () => {
      setStatus(
        'offline',
        currentUser
          ? 'Đang ngoại tuyến (tự đồng bộ khi có mạng)'
          : 'Đang ngoại tuyến (lưu trên máy)'
      );
    });

    if (!navigator.onLine) {
      setStatus('offline', 'Đang ngoại tuyến (lưu trên máy)');
      return;
    }

    try {
      await ensureFirebaseLoaded();

      // Hoàn tất phiên đăng nhập nếu trình duyệt vừa dùng chế độ redirect (trên điện thoại)
      try {
        await sdk.authMod.getRedirectResult(auth);
      } catch (redirectErr) {
        console.warn('[CloudSync] Redirect auth notice:', redirectErr);
      }

      // Theo dõi trạng thái đăng nhập Google
      sdk.authMod.onAuthStateChanged(auth, (user) => {
        const prevUid = currentUser?.uid || null;
        currentUser = user || null;
        clearTimeout(syncTimer);

        if (!currentUser) {
          pendingConflict = null;
          lastSyncedAt = null;
          setStatus(
            navigator.onLine ? 'idle' : 'offline',
            'Chưa đăng nhập (lưu trên máy)'
          );
          return;
        }

        const uidMeta = getUidMeta(currentUser.uid);
        lastSyncedAt = uidMeta.lastSyncedAt || null;
        emitCloudState();

        if (prevUid !== currentUser.uid) {
          performSync({ interactive: false, reason: 'login' });
        }
      });
    } catch (err) {
      console.warn('[CloudSync] Không nạp được Firebase SDK (chạy chế độ offline):', err);
      setStatus('offline', 'Chế độ cục bộ (không kết nối đám mây)');
    }
  },

  /**
   * Đăng nhập bằng tài khoản Google (ưu tiên Popup, tự dự phòng Redirect nếu bị chặn popup)
   */
  async signIn() {
    if (!navigator.onLine) {
      showToast('📡 Cần kết nối mạng để đăng nhập tài khoản Google!');
      return;
    }

    setStatus('connecting', 'Đang kết nối Google...');

    try {
      await ensureFirebaseLoaded();
      const provider = new sdk.authMod.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      try {
        await sdk.authMod.signInWithPopup(auth, provider);
      } catch (popupErr) {
        const code = popupErr?.code || '';
        if (
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment'
        ) {
          showToast('🔄 Đang chuyển sang trang đăng nhập Google...');
          await sdk.authMod.signInWithRedirect(auth, provider);
          return;
        }
        throw popupErr;
      }
    } catch (err) {
      const code = err?.code || '';
      if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request'
      ) {
        setStatus('idle', 'Chưa đăng nhập (lưu trên máy)');
        return;
      }
      if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname || 'domain hiện tại';
        setStatus('error', 'Domain chưa được cấp phép');
        showToast(
          `⚠️ Hãy thêm "${host}" vào Authentication → Settings → Authorized domains trên Firebase!`
        );
        return;
      }
      console.error('[CloudSync] Lỗi đăng nhập Google:', err);
      setStatus('error', 'Đăng nhập không thành công');
      showToast('⚠️ Không thể đăng nhập Google lúc này, bạn thử lại nhé!');
    }
  },

  /**
   * Đăng xuất khỏi tài khoản Google (giữ nguyên toàn bộ dữ liệu hiện tại trên máy để học offline)
   */
  async signOut() {
    try {
      clearTimeout(syncTimer);
      pendingConflict = null;
      if (sdk && auth) {
        await sdk.authMod.signOut(auth);
      }
      currentUser = null;
      lastSyncedAt = null;
      setStatus('idle', 'Đã đăng xuất (dữ liệu vẫn giữ trên máy)');
      showToast('👋 Đã đăng xuất — dữ liệu hiện tại vẫn được giữ nguyên trên máy.');
    } catch (err) {
      console.error('[CloudSync] Lỗi đăng xuất:', err);
      showToast('⚠️ Có lỗi khi đăng xuất, bạn thử lại nhé!');
    }
  },

  /**
   * Bấm nút "Đồng bộ ngay" thủ công
   */
  async syncNow() {
    if (!currentUser) {
      await this.signIn();
      return;
    }
    clearTimeout(syncTimer);
    if (pendingConflict) {
      showConflictDialog(pendingConflict);
      return;
    }
    await performSync({ interactive: true, reason: 'manual' });
  },

  /**
   * Mở lại hộp thoại chọn phương án nếu đang có trạng thái lệch dữ liệu
   */
  openConflictDialog() {
    if (pendingConflict) {
      showConflictDialog(pendingConflict);
    }
  }
};