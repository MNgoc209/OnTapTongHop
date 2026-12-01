import { Storage } from './storage.js';
import { getReviewTimeStatus } from './srs.js';
import { initUI } from './ui.js';

// Nạp các module giao diện (sẽ tạo ở Chặng 2 & Chặng 3)
import { HomeModule } from '../modules/home/home.js';
import { TuVungListModule } from '../modules/tuvung/tuvung-list.js';
import { TuVungReadingModule } from '../modules/tuvung/tuvung-reading.js';
import { TuVungReviewModule } from '../modules/tuvung/tuvung-review.js';
import { NguPhapListModule } from '../modules/nguphap/nguphap-list.js';
import { NguPhapReviewModule } from '../modules/nguphap/nguphap-review.js';

// Nạp hàm đọc dữ liệu để cập nhật số đếm trên Sidebar
import { getVocabList, getKanjiPracticeEligible } from '../modules/tuvung/tuvung-data.js';
import { getGrammarList } from '../modules/nguphap/nguphap-data.js';

// Bản đồ 6 đường dẫn của ứng dụng
const ROUTES = {
  'home': HomeModule,
  'tuvung-list': TuVungListModule,
  'tuvung-reading': TuVungReadingModule,
  'tuvung-review': TuVungReviewModule,
  'nguphap-list': NguPhapListModule,
  'nguphap-review': NguPhapReviewModule
};

const appContent = document.getElementById('app-content');
const pageTitle = document.getElementById('shell-page-title');
const routeButtons = document.querySelectorAll('[data-route]');
const parentGroups = document.querySelectorAll('.shell-nav-group');
const sidebar = document.getElementById('shell-sidebar');
const overlay = document.getElementById('shell-overlay');
const menuToggle = document.getElementById('shell-menu-toggle');
const themeToggle = document.getElementById('shell-theme-toggle');
const paletteButtons = document.querySelectorAll('[data-palette-btn]');
const brandIcon = document.getElementById('shell-brand-icon');
const pillLabel = document.getElementById('shell-pill-label');

let currentModule = null;
let currentRoute = 'home';

/**
 * Cập nhật tổng số từ vựng, số ngữ pháp và số từ đến giờ luyện đọc trên Sidebar
 */
function updateSidebarCounts() {
  const vocab = getVocabList();
  const grammar = getGrammarList();

  const tvBadge = document.getElementById('nav-count-tuvung');
  const npBadge = document.getElementById('nav-count-nguphap');
  const dueBadge = document.getElementById('nav-due-tuvung');

  if (tvBadge) tvBadge.textContent = vocab.length;
  if (npBadge) npBadge.textContent = grammar.length;

  if (dueBadge) {
    const dueCount = getKanjiPracticeEligible(vocab).filter((i) => getReviewTimeStatus(i).isDue).length;
    dueBadge.textContent = dueCount;
    dueBadge.style.display = dueCount > 0 ? 'inline-block' : 'none';
  }
}

/**
 * Chuyển sang một trang con bất kỳ
 */
function navigateTo(routeName) {
  currentRoute = routeName;
  const targetModule = ROUTES[routeName] || ROUTES.home;

  // Dọn dẹp module cũ nếu có hàm unmount
  if (currentModule && typeof currentModule.unmount === 'function') {
    currentModule.unmount();
  }

  appContent.innerHTML = '';
  pageTitle.textContent = targetModule.title;
  targetModule.mount(appContent, navigateTo);
  currentModule = targetModule;

  // Đánh dấu mục con đang chọn
  routeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === routeName);
  });

  // Đánh dấu mục cha và tự mở nhánh chứa trang đang xem
  parentGroups.forEach((group) => {
    const hasActiveChild = Boolean(group.querySelector(`[data-route="${routeName}"]`));
    const parentBtn = group.querySelector('.shell-nav-parent');
    parentBtn.classList.toggle('has-active', hasActiveChild);
    if (hasActiveChild) group.classList.add('open');
  });

  closeMobileMenu();
}

function closeMobileMenu() {
  sidebar.classList.remove('open');
  overlay.classList.remove('open');
}

/**
 * Áp dụng chế độ Sáng ('light') hoặc Tối ('dark')
 */
function applyTheme(theme) {
  const safeTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', safeTheme);
  themeToggle.textContent = safeTheme === 'dark' ? '☀️ Chế độ Sáng' : '🌙 Chế độ Tối';
  Storage.save('chung', 'theme', safeTheme);
}

/**
 * Áp dụng bộ màu Cầu vồng Pastel ('rainbow' - mặc định) hoặc Hồng Pastel ('pink')
 */
function applyPalette(palette, shouldRerender = true) {
  const safePalette = palette === 'pink' ? 'pink' : 'rainbow';
  document.documentElement.setAttribute('data-palette', safePalette);

  paletteButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.paletteBtn === safePalette);
  });

  brandIcon.textContent = safePalette === 'rainbow' ? '🌈' : '🌸';
  pillLabel.textContent = safePalette === 'rainbow'
    ? 'App Shell • Cầu vồng Pastel'
    : 'App Shell • Hồng Pastel';

  Storage.save('chung', 'palette', safePalette);

  if (shouldRerender && currentRoute === 'home') {
    navigateTo('home');
  }
}

// --- Gắn sự kiện tương tác ---
routeButtons.forEach((btn) => {
  btn.addEventListener('click', () => navigateTo(btn.dataset.route));
});

document.querySelectorAll('[data-toggle-group]').forEach((btn) => {
  btn.addEventListener('click', () => {
    btn.closest('.shell-nav-group').classList.toggle('open');
  });
});

menuToggle.addEventListener('click', () => {
  sidebar.classList.toggle('open');
  overlay.classList.toggle('open');
});
overlay.addEventListener('click', closeMobileMenu);

themeToggle.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

paletteButtons.forEach((btn) => {
  btn.addEventListener('click', () => applyPalette(btn.dataset.paletteBtn, true));
});

// Tự động cập nhật số đếm Sidebar mỗi khi dữ liệu Từ vựng / Ngữ pháp thay đổi
window.addEventListener('ontap:data-changed', updateSidebarCounts);

// --- Khởi chạy ứng dụng ---
initUI();
updateSidebarCounts();
applyTheme(Storage.load('chung', 'theme', 'light'));
applyPalette(Storage.load('chung', 'palette', 'rainbow'), false);
navigateTo('home');
