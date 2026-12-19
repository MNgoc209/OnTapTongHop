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

const PALETTE_META = {
  pink: {
    icon: '🌸',
    pill: 'App Shell • Hồng Pastel',
    isXmas: false
  },
  rainbow: {
    icon: '🌈',
    pill: 'App Shell • Cầu vồng Pastel',
    isXmas: false
  },
  'xmas-snow': {
    icon: '❄️',
    pill: 'App Shell • Tuyết Hồng Noel',
    isXmas: true
  },
  'xmas-berry': {
    icon: '🍓',
    pill: 'App Shell • Noel Kẹo Dâu',
    isXmas: true
  }
};

// Cấu hình màu & hình dáng bông tuyết (tối ưu 16 hạt trong trẻo, nhẹ máy cho 2 theme Noel Hồng)
const SNOW_CONFIG = {
  'xmas-snow': {
    count: 16,
    symbols: ['❄', '❅', '❆', '✦', '•'],
    colors: ['#ffffff', '#ffffff', '#dff4ff', '#ffe8f2']
  },
  'xmas-berry': {
    count: 16,
    symbols: ['❄', '❅', '✦', '✧', '•'],
    colors: ['#ffffff', '#ffffff', '#ffc2da', '#a3ebd0', '#ffe694']
  }
};

const appContent = document.getElementById('app-content');
const pageTitle = document.getElementById('shell-page-title');
const routeButtons = document.querySelectorAll('[data-route]');
const parentGroups = document.querySelectorAll('.shell-nav-group');
const sidebar = document.getElementById('shell-sidebar');
const overlay = document.getElementById('shell-overlay');
const menuToggle = document.getElementById('shell-menu-toggle');
const snowLayer = document.getElementById('xmas-snow-layer');

// Lấy đồng bộ toàn bộ nút ở cả Sidebar lẫn bảng chọn nhanh trên Topbar
const themeToggleButtons = document.querySelectorAll('[data-theme-toggle]');
const snowToggleButtons = document.querySelectorAll('[data-snow-toggle]');
const paletteButtons = document.querySelectorAll('[data-palette-btn]');
const vocabFontButtons = document.querySelectorAll('[data-vocab-font-btn]');

const brandIcon = document.getElementById('shell-brand-icon');
const pillLabel = document.getElementById('shell-pill-label');

// Bảng chọn Theme nhanh ở góc trên bên phải Topbar
const quickThemeWrap = document.getElementById('shell-theme-quick-wrap');
const quickThemeBtn = document.getElementById('shell-theme-quick-btn');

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
  if (sidebar) sidebar.classList.remove('open');
  if (overlay) overlay.classList.remove('open');
}

function closeQuickThemePopover() {
  if (!quickThemeWrap) return;
  quickThemeWrap.classList.remove('open');
  if (quickThemeBtn) {
    quickThemeBtn.setAttribute('aria-expanded', 'false');
  }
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
  closeQuickThemePopover();
}

/**
 * Tạo / dọn lớp bông tuyết rơi nhẹ cho 2 theme Giáng sinh Hồng.
 * Tự động xóa sạch node khi tắt tuyết hoặc đổi sang theme thường để tiết kiệm hiệu năng.
 */
function syncSnowEffect() {
  if (!snowLayer) return;

  const palette = document.documentElement.getAttribute('data-palette') || 'rainbow';
  const snowState = document.documentElement.getAttribute('data-snow') || 'on';
  const cfg = SNOW_CONFIG[palette];
  const prefersReducedMotion =
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!cfg || snowState !== 'on' || prefersReducedMotion) {
    snowLayer.innerHTML = '';
    delete snowLayer.dataset.renderedPalette;
    return;
  }

  if (
    snowLayer.dataset.renderedPalette === palette &&
    snowLayer.childElementCount > 0
  ) {
    return;
  }

  const fragment = document.createDocumentFragment();
  for (let i = 0; i < cfg.count; i++) {
    const flake = document.createElement('span');
    flake.className = 'xmas-flake';
    flake.textContent = cfg.symbols[i % cfg.symbols.length];

    // Trải đều ngang màn hình, rơi chậm & ít lắc ngang để giữ cảm giác êm dịu, nhẹ GPU
    const baseLeft = ((i + 0.5) / cfg.count) * 96 + 2;
    const jitter = (Math.random() - 0.5) * 3.2;
    const left = Math.max(1, Math.min(99, baseLeft + jitter)).toFixed(2);

    const size = (10 + Math.random() * 9).toFixed(1);
    const duration = (13 + Math.random() * 10).toFixed(2);
    const delay = (-Math.random() * 20).toFixed(2);
    const drift = ((Math.random() - 0.5) * 26).toFixed(1);
    const opacity = (0.55 + Math.random() * 0.34).toFixed(2);
    const color = cfg.colors[i % cfg.colors.length];

    flake.style.setProperty('--flake-left', `${left}%`);
    flake.style.setProperty('--flake-size', `${size}px`);
    flake.style.setProperty('--flake-duration', `${duration}s`);
    flake.style.setProperty('--flake-delay', `${delay}s`);
    flake.style.setProperty('--flake-drift', `${drift}px`);
    flake.style.setProperty('--flake-opacity', opacity);
    flake.style.setProperty('--flake-color', color);

    fragment.appendChild(flake);
  }

  snowLayer.innerHTML = '';
  snowLayer.appendChild(fragment);
  snowLayer.dataset.renderedPalette = palette;
}

function applyTheme(theme) {
  const safeTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', safeTheme);

  const label = safeTheme === 'dark' ? '☀️ Chế độ Sáng' : '🌙 Chế độ Tối';
  themeToggleButtons.forEach((btn) => {
    btn.textContent = label;
  });

  Storage.save('chung', 'theme', safeTheme);
}

function applyPalette(palette, shouldRerender = true) {
  const safePalette = PALETTE_META[palette] ? palette : 'rainbow';
  const meta = PALETTE_META[safePalette];

  document.documentElement.setAttribute('data-palette', safePalette);

  paletteButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.paletteBtn === safePalette);
  });

  if (brandIcon) {
    brandIcon.textContent = meta.icon;
  }
  if (pillLabel) {
    pillLabel.textContent = meta.pill;
  }

  Storage.save('chung', 'palette', safePalette);
  syncSnowEffect();

  if (shouldRerender && currentRoute === 'home') {
    navigateTo('home');
  }
}

function applySnow(snowState) {
  const safeSnow = snowState === 'off' ? 'off' : 'on';
  document.documentElement.setAttribute('data-snow', safeSnow);

  const isOn = safeSnow === 'on';
  snowToggleButtons.forEach((btn) => {
    btn.textContent = isOn ? '❄️ Tuyết rơi: Bật' : '❄️ Tuyết rơi: Tắt';
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    btn.classList.toggle('is-off', !isOn);
  });

  Storage.save('chung', 'snow', safeSnow);
  syncSnowEffect();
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

if (menuToggle) {
  menuToggle.addEventListener('click', () => {
    sidebar.classList.toggle('open');
    overlay.classList.toggle('open');
  });
}

if (overlay) {
  overlay.addEventListener('click', closeMobileMenu);
}

themeToggleButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme') || 'light';
    applyTheme(current === 'dark' ? 'light' : 'dark');
  });
});

paletteButtons.forEach((btn) => {
  btn.addEventListener('click', () =>
    applyPalette(btn.dataset.paletteBtn, true)
  );
});

snowToggleButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-snow') || 'on';
    applySnow(current === 'on' ? 'off' : 'on');
  });
});

vocabFontButtons.forEach((btn) => {
  btn.addEventListener('click', () => applyVocabFont(btn.dataset.vocabFontBtn));
});

// Bật / tắt bảng chọn Theme nhanh trên Topbar
if (quickThemeBtn && quickThemeWrap) {
  quickThemeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = quickThemeWrap.classList.toggle('open');
    quickThemeBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  });

  document.addEventListener('click', (e) => {
    if (!quickThemeWrap.contains(e.target)) {
      closeQuickThemePopover();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeQuickThemePopover();
    }
  });
}

window.addEventListener('ontap:data-changed', updateSidebarCounts);

// --- Khởi chạy ứng dụng (mặc định Cầu vồng, tự khôi phục lựa chọn gần nhất) ---
initUI();
updateSidebarCounts();
applyTheme(Storage.load('chung', 'theme', 'light'));
applySnow(Storage.load('chung', 'snow', 'on'));
applyPalette(Storage.load('chung', 'palette', 'rainbow'), false);
applyVocabFont(Storage.load('chung', 'vocab_font', 'md'));
navigateTo('home');