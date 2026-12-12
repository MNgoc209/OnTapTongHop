import { Storage } from './storage.js';
import { getReviewTimeStatus } from './srs.js';
import { initUI } from './ui.js';
import { HomeModule } from '../modules/home/home.js';
import {
  getVocabList,
  getKanjiPracticeEligible
} from '../modules/tuvung/tuvung-data.js';
import { TuVungListModule } from '../modules/tuvung/tuvung-list.js';
import { TuVungReadingModule } from '../modules/tuvung/tuvung-reading.js';
import { TuVungReviewModule } from '../modules/tuvung/tuvung-review.js';
import { getGrammarList } from '../modules/nguphap/nguphap-data.js';
import { NguPhapListModule } from '../modules/nguphap/nguphap-list.js';
import { NguPhapReviewModule } from '../modules/nguphap/nguphap-review.js';

const ROUTES = {
  home: HomeModule,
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
const vocabFontButtons = document.querySelectorAll('[data-vocab-font-btn]');
const brandIcon = document.getElementById('shell-brand-icon');
const pillLabel = document.getElementById('shell-pill-label');

let currentModule = null;
let currentRoute = 'home';

function updateSidebarCounts() {
  const vocab = getVocabList();
  const grammar = getGrammarList();

  const tvBadge = document.getElementById('nav-count-tuvung');
  const npBadge = document.getElementById('nav-count-nguphap');
  const dueBadge = document.getElementById('nav-due-tuvung');

  if (tvBadge) tvBadge.textContent = vocab.length;
  if (npBadge) npBadge.textContent = grammar.length;

  if (dueBadge) {
    const dueCount = getKanjiPracticeEligible(vocab).filter(
      (i) => getReviewTimeStatus(i).isDue
    ).length;
    dueBadge.textContent = dueCount;
    dueBadge.style.display = dueCount > 0 ? 'inline-block' : 'none';
  }
}

function closeMobileMenu() {
  sidebar.classList.remove('open');
  overlay.classList.remove('open');
}

export function navigateTo(routeName) {
  currentRoute = routeName;
  const targetModule = ROUTES[routeName] || ROUTES.home;

  if (currentModule && typeof currentModule.unmount === 'function') {
    currentModule.unmount();
  }

  appContent.innerHTML = '';
  pageTitle.textContent = targetModule.title;
  targetModule.mount(appContent, navigateTo);
  currentModule = targetModule;

  routeButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.route === routeName);
  });

  parentGroups.forEach((group) => {
    const hasActiveChild = Boolean(
      group.querySelector(`[data-route="${routeName}"]`)
    );
    const parentBtn = group.querySelector('.shell-nav-parent');
    if (parentBtn) parentBtn.classList.toggle('has-active', hasActiveChild);
    if (hasActiveChild) group.classList.add('open');
  });

  closeMobileMenu();
}

function applyTheme(theme) {
  const safeTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', safeTheme);
  if (themeToggle) {
    themeToggle.textContent =
      safeTheme === 'dark' ? '☀️ Chế độ Sáng' : '🌙 Chế độ Tối';
  }
  Storage.save('chung', 'theme', safeTheme);
}

function applyPalette(palette, shouldRerender = true) {
  const safePalette = palette === 'pink' ? 'pink' : 'rainbow';
  document.documentElement.setAttribute('data-palette', safePalette);

  paletteButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.paletteBtn === safePalette);
  });

  if (brandIcon) {
    brandIcon.textContent = safePalette === 'rainbow' ? '🌈' : '🌸';
  }
  if (pillLabel) {
    pillLabel.textContent =
      safePalette === 'rainbow'
        ? 'App Shell • Cầu vồng Pastel'
        : 'App Shell • Hồng Pastel';
  }

  Storage.save('chung', 'palette', safePalette);

  if (shouldRerender && currentRoute === 'home') {
    navigateTo('home');
  }
}

/**
 * Chỉnh cỡ chữ riêng cho khu vực Từ vựng:
 * - 'sm' (A-): Cỡ gọn (cỡ gốc ban đầu)
 * - 'md' (A):  Cỡ vừa (mặc định đã nâng thoáng dễ đọc)
 * - 'lg' (A+): Cỡ lớn
 */
function applyVocabFont(size) {
  const safeSize = ['sm', 'md', 'lg'].includes(size) ? size : 'md';
  document.documentElement.setAttribute('data-vocab-font', safeSize);

  vocabFontButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.vocabFontBtn === safeSize);
  });

  Storage.save('chung', 'vocab_font', safeSize);
}

// --- Gắn sự kiện điều hướng & giao diện ---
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
  btn.addEventListener('click', () =>
    applyPalette(btn.dataset.paletteBtn, true)
  );
});

vocabFontButtons.forEach((btn) => {
  btn.addEventListener('click', () => applyVocabFont(btn.dataset.vocabFontBtn));
});

window.addEventListener('ontap:data-changed', updateSidebarCounts);

// --- Khởi chạy ứng dụng ---
initUI();
updateSidebarCounts();
applyTheme(Storage.load('chung', 'theme', 'light'));
applyPalette(Storage.load('chung', 'palette', 'rainbow'), false);
applyVocabFont(Storage.load('chung', 'vocab_font', 'md'));
navigateTo('home');
