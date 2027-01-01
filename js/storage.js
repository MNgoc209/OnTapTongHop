/**
 * Quản lý lưu trữ cục bộ (localStorage) cho toàn bộ ứng dụng OnTapTongHop
 * - Tương thích 100% với dữ liệu hiện có trên máy
 * - Tự phát tín hiệu khi dữ liệu học tập hoặc giao diện thay đổi để CloudSync tự động đồng bộ
 */

const PREFIX = 'ontap_tonghop_';

// Danh sách các khóa được phép đồng bộ lên tài khoản đám mây
const SYNCABLE_KEYS = new Set([
  'tuvung:items',
  'nguphap:items',
  'phantich:items',
  'chung:theme',
  'chung:palette',
  'chung:snow',
  'chung:vocab_font',
  'chung:furigana'
]);

// Danh sách 5 bộ màu hợp lệ của ứng dụng
const ALLOWED_PALETTES = [
  'pink',
  'rainbow',
  'xmas-snow',
  'xmas-berry',
  'blue-floral'
];

// Danh sách 3 cỡ chữ Từ vựng hợp lệ
const ALLOWED_FONTS = ['sm', 'md', 'lg'];

/**
 * Tạo khóa lưu trữ chuẩn hóa trong localStorage
 */
function buildKey(moduleName, key) {
  return `${PREFIX}${moduleName}_${key}`;
}

/**
 * Tìm lại dữ liệu cũ nếu trước đó trình duyệt lưu dưới prefix khác (chống mất dữ liệu)
 */
function findLegacyKey(moduleName, key) {
  const suffix = `_${moduleName}_${key}`;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.endsWith(suffix) && !k.includes('_cloud_')) {
        return k;
      }
    }
  } catch {
    // Bỏ qua nếu môi trường không cho phép duyệt localStorage
  }
  return null;
}

export const Storage = {
  /**
   * Đọc giá trị từ localStorage (ưu tiên khóa chuẩn, có fallback đọc khóa cũ)
   */
  load(moduleName, key, defaultValue = null) {
    try {
      const fullKey = buildKey(moduleName, key);
      let raw = localStorage.getItem(fullKey);

      if (raw === null && moduleName !== 'cloud') {
        const legacyKey = findLegacyKey(moduleName, key);
        if (legacyKey) {
          raw = localStorage.getItem(legacyKey);
        }
      }

      if (raw === null) return defaultValue;
      return JSON.parse(raw);
    } catch (err) {
      console.warn(`[Storage] Lỗi đọc ${moduleName}/${key}:`, err);
      return defaultValue;
    }
  },

  /**
   * Lưu giá trị vào localStorage.
   * - Truyền { silent: true } khi dữ liệu được kéo từ đám mây về để tránh tự đẩy ngược lại lên mây.
   */
  save(moduleName, key, value, options = {}) {
    try {
      const fullKey = buildKey(moduleName, key);
      localStorage.setItem(fullKey, JSON.stringify(value));

      const pairId = `${moduleName}:${key}`;
      if (!options.silent && SYNCABLE_KEYS.has(pairId)) {
        window.dispatchEvent(
          new CustomEvent('ontap:storage-changed', {
            detail: { moduleName, key, pairId, timestamp: Date.now() }
          })
        );
      }
      return true;
    } catch (err) {
      console.error(`[Storage] Lỗi ghi ${moduleName}/${key}:`, err);
      return false;
    }
  },

  /**
   * Xóa một khóa khỏi localStorage
   */
  remove(moduleName, key) {
    try {
      localStorage.removeItem(buildKey(moduleName, key));
      return true;
    } catch (err) {
      console.warn(`[Storage] Lỗi xóa ${moduleName}/${key}:`, err);
      return false;
    }
  },

  /**
   * Đọc nhanh toàn bộ gói cài đặt giao diện hiện tại trên máy
   */
  getPrefs() {
    const palette = this.load('chung', 'palette', 'rainbow');
    const theme = this.load('chung', 'theme', 'light');
    const snow = this.load('chung', 'snow', 'on');
    const vocabFont = this.load('chung', 'vocab_font', 'md');
    const furigana = this.load('chung', 'furigana', 'on');

    return {
      palette: ALLOWED_PALETTES.includes(palette) ? palette : 'rainbow',
      theme: theme === 'dark' ? 'dark' : 'light',
      snow: snow === 'off' ? 'off' : 'on',
      vocabFont: ALLOWED_FONTS.includes(vocabFont) ? vocabFont : 'md',
      furigana: furigana === 'off' ? 'off' : 'on'
    };
  },

  /**
   * Áp dụng gói cài đặt giao diện (mặc định silent để không tạo vòng lặp đồng bộ)
   */
  savePrefs(prefs = {}, options = { silent: true }) {
    if (prefs.palette) this.save('chung', 'palette', prefs.palette, options);
    if (prefs.theme) this.save('chung', 'theme', prefs.theme, options);
    if (prefs.snow) this.save('chung', 'snow', prefs.snow, options);
    if (prefs.vocabFont) this.save('chung', 'vocab_font', prefs.vocabFont, options);
    if (prefs.furigana) this.save('chung', 'furigana', prefs.furigana, options);
  }
};