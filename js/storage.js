// Tiền tố chung cho toàn bộ ứng dụng (có thể đổi nếu bạn tạo nhiều dự án cùng tên miền)
const APP_PREFIX = 'ontap_tonghop_';

export const Storage = {
  /**
   * Lưu dữ liệu vào bộ nhớ trình duyệt theo phân vùng module
   * @param {string} moduleName - Tên phân vùng (ví dụ: 'chung', 'nguphap', 'tuvung')
   * @param {string} key - Tên khóa dữ liệu
   * @param {any} value - Giá trị cần lưu (tự động chuyển thành chuỗi JSON)
   */
  save(moduleName, key, value) {
    try {
      localStorage.setItem(`${APP_PREFIX}${moduleName}_${key}`, JSON.stringify(value));
    } catch (err) {
      console.warn('Không thể lưu dữ liệu vào localStorage:', err);
    }
  },

  /**
   * Đọc dữ liệu từ bộ nhớ trình duyệt
   * @param {string} moduleName - Tên phân vùng
   * @param {string} key - Tên khóa dữ liệu
   * @param {any} defaultValue - Giá trị mặc định trả về nếu chưa có dữ liệu
   */
  load(moduleName, key, defaultValue = null) {
    try {
      const raw = localStorage.getItem(`${APP_PREFIX}${moduleName}_${key}`);
      return raw === null ? defaultValue : JSON.parse(raw);
    } catch (err) {
      console.warn('Không thể đọc dữ liệu từ localStorage:', err);
      return defaultValue;
    }
  },

  /**
   * Xóa một khóa dữ liệu cụ thể
   */
  remove(moduleName, key) {
    try {
      localStorage.removeItem(`${APP_PREFIX}${moduleName}_${key}`);
    } catch (err) {
      console.warn('Không thể xóa dữ liệu từ localStorage:', err);
    }
  }
};
