const { test, expect } = require('@playwright/test');

test.describe('Kiểm thử ứng dụng Ôn Tập Tổng Hợp', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('1. Kho khởi tạo trống hoàn toàn (không có data mẫu) & đổi Theme mượt', async ({ page }) => {
    await expect(page.locator('#shell-page-title')).toContainText('Trang chủ');
    await expect(page.locator('#nav-count-tuvung')).toHaveText('0');
    await expect(page.locator('#nav-count-nguphap')).toHaveText('0');

    // Mặc định là Cầu vồng Pastel + Sáng
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'rainbow');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Đổi sang Hồng Pastel + Chế độ Tối
    await page.click('[data-palette-btn="pink"]');
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'pink');

    await page.click('#shell-theme-toggle');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('2. Từ vựng: Thêm mới, đổi nhanh Lv, Chọn tất cả & Xóa hết', async ({ page }) => {
    await page.click('[data-route="tuvung-list"]');
    await expect(page.locator('#view-tuvung-list .empty-state')).toBeVisible();

    // Thêm từ 1
    await page.click('#tv-add-btn');
    await page.fill('input[name="kanji"]', '確認');
    await page.fill('input[name="reading"]', 'かくにん');
    await page.fill('textarea[name="meaning"]', 'Xác nhận, kiểm tra lại');
    await page.click('#crud-modal-submit');

    // Thêm từ 2 (xếp xuống cuối)
    await page.click('#tv-add-btn');
    await page.fill('input[name="kanji"]', '準備');
    await page.fill('input[name="reading"]', 'じゅんび');
    await page.fill('textarea[name="meaning"]', 'Chuẩn bị');
    await page.click('#crud-modal-submit');

    const lastCard = page.locator('#view-tuvung-list .study-card').last();
    await expect(lastCard).toContainText('準備');

    // Đổi nhanh sang Lv 3
    await lastCard.locator('[data-quick-lv-id]').click();
    await page.locator('.quick-level-menu .custom-select-option').nth(3).click();
    await expect(lastCard).toContainText('Lv 3');

    // Bấm Chọn tất cả -> Xóa hết
    await page.click('#tv-select-all');
    await expect(page.locator('#tv-bulk-delete')).toContainText('Xóa (2)');
    await page.click('#tv-bulk-delete');
    await page.click('#confirm-ok');

    await expect(page.locator('#view-tuvung-list .study-card')).toHaveCount(0);
    await expect(page.locator('#nav-count-tuvung')).toHaveText('0');
  });

  test('3. Ngữ pháp: Thêm mới, mở hộp thoại Xuất file, Chọn tất cả & Xóa hết', async ({ page }) => {
    await page.click('[data-route="nguphap-list"]');
    await expect(page.locator('#view-nguphap-list .empty-state')).toBeVisible();

    await page.click('#np-add-btn');
    await page.fill('input[name="pattern"]', '～に違いない');
    await page.fill('textarea[name="meaning"]', 'Chắc chắn là...');
    await page.fill('textarea[name="formation"]', 'Thể thường ＋ に違いない');
    await page.fill('textarea[name="notes"]', 'Suy đoán có độ chắc chắn cao.');
    await page.click('#crud-modal-submit');

    const firstCard = page.locator('#view-nguphap-list .study-card').first();
    await expect(firstCard).toContainText('～に違いない');

    // Mở hộp thoại Xuất file Ngữ pháp (kiểm tra đủ 3 nút XLSX / CSV / JSON)
    await page.click('#np-export-btn');
    await expect(page.locator('#np-io-exp-xlsx')).toBeVisible();
    await expect(page.locator('#np-io-exp-csv')).toBeVisible();
    await expect(page.locator('#np-io-exp-json')).toBeVisible();
    await page.click('#io-modal-close');

    // Chọn tất cả -> Xóa hết
    await page.click('#np-select-all');
    await page.click('#np-bulk-delete');
    await page.click('#confirm-ok');
    await expect(page.locator('#view-nguphap-list .study-card')).toHaveCount(0);
  });

  test('4. Mở được các màn hình Luyện đọc & Ôn tập Match khi kho trống', async ({ page }) => {
    await page.click('[data-route="tuvung-reading"]');
    await expect(page.locator('#btn-start-all')).toBeVisible();

    await page.click('[data-route="tuvung-review"]');
    await expect(page.locator('#btn-start-match')).toBeVisible();

    await page.click('[data-route="nguphap-review"]');
    await expect(page.locator('#btn-start-gm-match')).toBeVisible();
  });
});
