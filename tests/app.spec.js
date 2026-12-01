const { test, expect } = require('@playwright/test');

test.describe('Kiểm thử cơ bản ứng dụng Ôn Tập Tổng Hợp', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Đảm bảo kho dữ liệu sạch theo seed mặc định trước mỗi ca kiểm thử
    await page.evaluate(() => localStorage.clear());
    await page.reload();
  });

  test('1. Tải Trang chủ thành công và đổi được Theme / Chế độ Tối', async ({ page }) => {
    await expect(page.locator('#shell-page-title')).toContainText('Trang chủ');

    // Mặc định là Cầu vồng Pastel + Sáng
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'rainbow');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

    // Đổi sang Hồng Pastel + Chế độ Tối
    await page.click('[data-palette-btn="pink"]');
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'pink');

    await page.click('#shell-theme-toggle');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('2. Thêm Từ vựng mới (xếp xuống cuối) & đổi nhanh Level trên thẻ', async ({ page }) => {
    await page.click('[data-route="tuvung-list"]');
    await expect(page.locator('#shell-page-title')).toContainText('Từ vựng / Danh sách');

    // Mở Modal thêm từ vựng mới
    await page.click('#tv-add-btn');
    await expect(page.locator('#crud-modal')).toHaveClass(/open/);

    await page.fill('input[name="kanji"]', '確認');
    await page.fill('input[name="reading"]', 'かくにん');
    await page.fill('textarea[name="meaning"]', 'Xác nhận, kiểm tra lại');
    await page.click('#crud-modal-submit');

    // Từ vựng mới thêm trên web phải nằm ở thẻ cuối cùng
    const lastCard = page.locator('#view-tuvung-list .study-card').last();
    await expect(lastCard).toContainText('確認');
    await expect(lastCard).toContainText('Lv 0');

    // Bấm vào huy hiệu Lv trên thẻ để đổi nhanh sang Lv 3
    await lastCard.locator('[data-quick-lv-id]').click();
    await page.locator('.quick-level-menu .custom-select-option').nth(3).click();
    await expect(lastCard).toContainText('Lv 3');
  });

  test('3. Thêm Ngữ pháp mới (hiển thị lên đầu) & có mục Chú thích thêm', async ({ page }) => {
    await page.click('[data-route="nguphap-list"]');
    await expect(page.locator('#shell-page-title')).toContainText('Ngữ pháp / Danh sách');

    await page.click('#np-add-btn');
    await expect(page.locator('#crud-modal')).toHaveClass(/open/);

    await page.fill('input[name="pattern"]', '～に違いない');
    await page.fill('textarea[name="meaning"]', 'Chắc chắn là...');
    await page.fill('textarea[name="formation"]', 'Thể thường ＋ に違いない');
    await page.fill('textarea[name="notes"]', 'Diễn tả suy đoán có độ chắc chắn cao của người nói.');
    await page.click('#crud-modal-submit');

    // Ngữ pháp mới thêm trên web phải nằm ở thẻ đầu tiên
    const firstCard = page.locator('#view-nguphap-list .study-card').first();
    await expect(firstCard).toContainText('～に違いない');
    await expect(firstCard).toContainText('Chú thích');
  });

  test('4. Mở được các màn hình Luyện đọc & Ôn tập Match (Từ vựng + Ngữ pháp)', async ({ page }) => {
    // Luyện đọc Từ vựng
    await page.click('[data-route="tuvung-reading"]');
    await expect(page.locator('#btn-start-all')).toBeVisible();

    // Ôn tập Match Từ vựng
    await page.click('[data-route="tuvung-review"]');
    await expect(page.locator('#btn-start-match')).toBeVisible();

    // Ôn tập Match Ngữ pháp
    await page.click('[data-route="nguphap-review"]');
    await expect(page.locator('#btn-start-gm-match')).toBeVisible();
  });
});
