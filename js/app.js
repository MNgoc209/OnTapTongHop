import { Storage } from './storage.js';
import { getReviewTimeStatus, escapeHTML } from './srs.js';
import { initUI } from './ui.js';
import { CloudSync } from './cloud.js';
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
import { getSentenceList } from '../modules/phantich/phantich-data.js';
import { PhanTichListModule } from '../modules/phantich/phantich-list.js';

const ROUTES = {
  home: HomeModule,
  'tuvung-list': TuVungListModule,
  'tuvung-reading': TuVungReadingModule,
  'tuvung-review': TuVungReviewModule,
  'nguphap-list': NguPhapListModule,
  'nguphap-review': NguPhapReviewModule,
  'phantich-list': PhanTichListModule
};

// Thông tin nhận diện cho 5 bộ màu (kèm nhãn riêng cho nút hiệu ứng rơi)
const PALETTE_META = {
  pink: {
    icon: '🌸',
    pill: 'App Shell • Hồng Pastel',
    snowOnLabel: '❄️ Tuyết rơi: Bật',
    snowOffLabel: '❄️ Tuyết rơi: Tắt'
  },
  rainbow: {
    icon: '🌈',
    pill: 'App Shell • Cầu vồng Pastel',
    snowOnLabel: '❄️ Tuyết rơi: Bật',
    snowOffLabel: '❄️ Tuyết rơi: Tắt'
  },
  'xmas-snow': {
    icon: '❄️',
    pill: 'App Shell • Tuyết Hồng Noel',
    snowOnLabel: '❄️ Tuyết rơi: Bật',
    snowOffLabel: '❄️ Tuyết rơi: Tắt'
  },
  'xmas-berry': {
    icon: '🍓',
    pill: 'App Shell • Noel Kẹo Dâu',
    snowOnLabel: '❄️ Tuyết rơi: Bật',
    snowOffLabel: '❄️ Tuyết rơi: Tắt'
  },
  'blue-floral': {
    icon: '💐',
    pill: 'App Shell • Hoa Xanh',
    snowOnLabel: '✿ Hoa & Tuyết rơi: Bật',
    snowOffLabel: '✿ Hoa & Tuyết rơi: Tắt'
  }
};

// Cấu hình hạt rơi tối ưu 16 phần tử trên GPU cho Noel Hồng & Hoa Xanh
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
  },
  'blue-floral': {
    count: 16,
    symbols: ['✦', '❄', '•', '✿', '✧', '•'],
    colors: ['#ffffff', '#dff3ff', '#b5e3ff', '#c9fff4', '#ffffff']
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
const furiganaToggleButtons = document.querySelectorAll('[data-furigana-toggle]');

const brandIcon = document.getElementById('shell-brand-icon');
const pillLabel = document.getElementById('shell-pill-label');

// Bảng chọn Theme nhanh ở góc trên bên phải Topbar
const quickThemeWrap = document.getElementById('shell-theme-quick-wrap');
const quickThemeBtn = document.getElementById('shell-theme-quick-btn');

// Cụm nút & bảng quản lý Tài khoản Google / Đồng bộ đám mây trên Topbar
const cloudWrap = document.getElementById('shell-cloud-wrap');
const cloudBtn = document.getElementById('shell-cloud-btn');
const cloudDot = document.getElementById('shell-cloud-dot');
const cloudAvatarSlot = document.getElementById('shell-cloud-avatar-slot');
const cloudLabel = document.getElementById('shell-cloud-label');
const cloudPopover = document.getElementById('shell-cloud-popover');

let currentModule = null;
let currentRoute = 'home';

/**
 * Cập nhật số lượng từ vựng, ngữ pháp, câu phân tích và số từ đến hạn ôn trên Sidebar
 */
function updateSidebarCounts() {
  const vocab = getVocabList();
  const grammar = getGrammarList();
  const sentences = getSentenceList();

  const tvBadge = document.getElementById('nav-count-tuvung');
  const npBadge = document.getElementById('nav-count-nguphap');
  const ptBadge = document.getElementById('nav-count-phantich');
  const dueBadge = document.getElementById('nav-due-tuvung');

  if (tvBadge) tvBadge.textContent = vocab.length;
  if (npBadge) npBadge.textContent = grammar.length;
  if (ptBadge) ptBadge.textContent = sentences.length;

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

function closeCloudPopover() {
  if (!cloudWrap) return;
  cloudWrap.classList.remove('open');
  if (cloudBtn) {
    cloudBtn.setAttribute('aria-expanded', 'false');
  }
}

/**
 * Lấy chữ cái đầu làm ảnh đại diện dự phòng khi tài khoản Google không có ảnh hoặc lỗi tải ảnh
 */
function getUserInitial(user) {
  const source = (user?.displayName || user?.email || 'G').trim();
  return source ? source[0].toUpperCase() : 'G';
}

/**
 * Cập nhật giao diện nút Tài khoản Google & bảng Popover đồng bộ trên Topbar
 */
function renderCloudUI(state) {
  if (!cloudWrap || !cloudBtn || !cloudPopover) return;
  const safeState = state || CloudSync.getState();
  const status = safeState.status || 'idle';

  if (cloudDot) {
    cloudDot.className = `cloud-status-dot is-${status}`;
  }

  cloudBtn.classList.toggle('has-conflict', status === 'conflict');
  cloudBtn.classList.toggle('has-error', status === 'error');

  if (safeState.signedIn && safeState.user) {
    const user = safeState.user;
    const initial = escapeHTML(getUserInitial(user));
    const displayName = user.displayName || user.email || 'Tài khoản Google';
    const shortName = displayName.split(/\s+/)[0] || displayName;

    cloudBtn.title = `${user.email || displayName} — ${safeState.message}`;

    if (cloudAvatarSlot) {
      if (user.photoURL) {
        cloudAvatarSlot.innerHTML = `<img class="shell-cloud-avatar" src="${escapeHTML(user.photoURL)}" alt="" referrerpolicy="no-referrer" />`;
        const img = cloudAvatarSlot.querySelector('img');
        if (img) {
          img.addEventListener('error', () => {
            cloudAvatarSlot.innerHTML = `<span class="shell-cloud-avatar-fallback">${initial}</span>`;
          });
        }
      } else {
        cloudAvatarSlot.innerHTML = `<span class="shell-cloud-avatar-fallback">${initial}</span>`;
      }
    }

    if (cloudLabel) {
      cloudLabel.textContent =
        status === 'conflict' ? 'Lệch dữ liệu' : shortName;
    }

    const boxStatusCls =
      status === 'conflict'
        ? 'is-conflict'
        : status === 'error'
          ? 'is-error'
          : '';
    const isBusy = status === 'syncing' || status === 'connecting';

    cloudPopover.innerHTML = `
      <div class="cloud-profile-row">
        <div id="cloud-profile-avatar-wrap">
          ${
            user.photoURL
              ? `<img class="cloud-profile-avatar" src="${escapeHTML(user.photoURL)}" alt="" referrerpolicy="no-referrer" />`
              : `<span class="cloud-profile-avatar-fallback">${initial}</span>`
          }
        </div>
        <div class="cloud-profile-info">
          <div class="cloud-profile-name">${escapeHTML(displayName)}</div>
          <div class="cloud-profile-email">${escapeHTML(user.email || '')}</div>
        </div>
      </div>

      <div class="cloud-status-box ${boxStatusCls}">
        <span class="cloud-status-dot is-${status}" aria-hidden="true"></span>
        <span>${escapeHTML(safeState.message)}</span>
      </div>

      <div class="cloud-popover-actions">
        ${
          safeState.hasConflict
            ? `
          <button type="button" class="shell-action-btn" id="cloud-resolve-btn">
            ⚠️ Chọn bản dữ liệu giữ lại
          </button>
        `
            : `
          <button type="button" class="shell-action-btn" id="cloud-sync-now-btn" ${isBusy ? 'disabled' : ''}>
            ${isBusy ? '⏳ Đang đồng bộ...' : '🔄 Đồng bộ ngay'}
          </button>
        `
        }
        <button type="button" class="shell-secondary-btn" id="cloud-signout-btn">
          🚪 Đăng xuất
        </button>
      </div>

      <p class="cloud-popover-note">
        Tự động đồng bộ Từ vựng, Ngữ pháp, Phân tích câu &amp; Cài đặt giao diện mỗi khi có thay đổi.
      </p>
    `;

    const profileImg = cloudPopover.querySelector('.cloud-profile-avatar');
    const profileAvatarWrap = cloudPopover.querySelector(
      '#cloud-profile-avatar-wrap'
    );
    if (profileImg && profileAvatarWrap) {
      profileImg.addEventListener('error', () => {
        profileAvatarWrap.innerHTML = `<span class="cloud-profile-avatar-fallback">${initial}</span>`;
      });
    }

    cloudPopover
      .querySelector('#cloud-resolve-btn')
      ?.addEventListener('click', () => {
        closeCloudPopover();
        CloudSync.openConflictDialog();
      });

    cloudPopover
      .querySelector('#cloud-sync-now-btn')
      ?.addEventListener('click', () => {
        closeCloudPopover();
        CloudSync.syncNow();
      });

    cloudPopover
      .querySelector('#cloud-signout-btn')
      ?.addEventListener('click', () => {
        closeCloudPopover();
        CloudSync.signOut();
      });
  } else {
    const isConnecting = status === 'connecting';
    cloudBtn.title =
      'Đăng nhập Google để đồng bộ dữ liệu giữa các thiết bị';

    if (cloudAvatarSlot) {
      cloudAvatarSlot.textContent = safeState.online ? '☁️' : '📡';
    }
    if (cloudLabel) {
      cloudLabel.textContent = isConnecting ? 'Đang kết nối...' : 'Đăng nhập';
    }

    cloudPopover.innerHTML = `
      <div class="cloud-status-box ${status === 'error' ? 'is-error' : ''}">
        <span class="cloud-status-dot is-${status}" aria-hidden="true"></span>
        <span>${escapeHTML(safeState.message)}</span>
      </div>
      <div class="cloud-popover-actions">
        <button type="button" class="shell-action-btn" id="cloud-signin-btn" ${isConnecting ? 'disabled' : ''}>
          ${isConnecting ? '⏳ Đang mở Google...' : '☁️ Đăng nhập bằng Google'}
        </button>
      </div>
      <p class="cloud-popover-note">
        Chưa đăng nhập vẫn dùng và lưu offline bình thường trên máy này.
      </p>
    `;

    cloudPopover
      .querySelector('#cloud-signin-btn')
      ?.addEventListener('click', () => {
        closeCloudPopover();
        CloudSync.signIn();
      });
  }
}

/**
 * Chuyển đổi màn hình giữa các module
 */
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
  closeCloudPopover();
}

/**
 * Cập nhật chữ & trạng thái của nút bật/tắt hiệu ứng rơi theo bộ màu hiện tại
 */
function updateSnowToggleLabels() {
  const palette =
    document.documentElement.getAttribute('data-palette') || 'rainbow';
  const snowState =
    document.documentElement.getAttribute('data-snow') || 'on';
  const meta = PALETTE_META[palette] || PALETTE_META.rainbow;
  const isOn = snowState === 'on';

  snowToggleButtons.forEach((btn) => {
    btn.textContent = isOn ? meta.snowOnLabel : meta.snowOffLabel;
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    btn.classList.toggle('is-off', !isOn);
  });
}

/**
 * Tạo / dọn lớp hạt rơi nhẹ (Tuyết cho Noel Hồng, Hoa & Sao/Tuyết cho Hoa Xanh).
 * Tự động xóa sạch node khi tắt hiệu ứng hoặc đổi sang theme thường để tiết kiệm hiệu năng.
 */
function syncSnowEffect() {
  if (!snowLayer) return;

  const palette =
    document.documentElement.getAttribute('data-palette') || 'rainbow';
  const snowState =
    document.documentElement.getAttribute('data-snow') || 'on';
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
    snowLayer.childElementCount === cfg.count
  ) {
    return;
  }

  const fragment = document.createDocumentFragment();
  for (let i = 0; i < cfg.count; i++) {
    const flake = document.createElement('span');
    flake.className = 'xmas-flake';
    flake.textContent = cfg.symbols[i % cfg.symbols.length];

    const left = (((i + 0.5) / cfg.count) * 96 + ((i * 19) % 7) - 3).toFixed(2);
    const size = 10 + ((i * 5) % 9);
    const duration = (11 + ((i * 3) % 9)).toFixed(1);
    const delay = (-((i * 2.1) % 14)).toFixed(1);
    const drift = (i % 2 === 0 ? 1 : -1) * (10 + ((i * 3) % 14));
    const opacity = (0.55 + ((i * 7) % 35) / 100).toFixed(2);
    const color = cfg.colors[i % cfg.colors.length];

    flake.style.setProperty(
      '--flake-left',
      `${Math.max(1, Math.min(98, Number(left)))}%`
    );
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

function applyTheme(theme, persist = true) {
  const safeTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', safeTheme);

  const label = safeTheme === 'dark' ? '☀️ Chế độ Sáng' : '🌙 Chế độ Tối';
  themeToggleButtons.forEach((btn) => {
    btn.textContent = label;
  });

  if (persist) {
    Storage.save('chung', 'theme', safeTheme);
  }
}

function applyPalette(palette, shouldRerender = true, persist = true) {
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

  if (persist) {
    Storage.save('chung', 'palette', safePalette);
  }
  updateSnowToggleLabels();
  syncSnowEffect();

  if (shouldRerender && currentRoute === 'home') {
    navigateTo('home');
  }
}

function applySnow(snowState, persist = true) {
  const safeSnow = snowState === 'off' ? 'off' : 'on';
  document.documentElement.setAttribute('data-snow', safeSnow);

  updateSnowToggleLabels();

  if (persist) {
    Storage.save('chung', 'snow', safeSnow);
  }
  syncSnowEffect();
}

/**
 * Chỉnh cỡ chữ riêng cho khu vực Từ vựng:
 * - 'sm' (A-): Cỡ gọn (cỡ gốc ban đầu)
 * - 'md' (A):  Cỡ vừa (mặc định đã nâng thoáng dễ đọc)
 * - 'lg' (A+): Cỡ lớn
 */
function applyVocabFont(size, persist = true) {
  const safeSize = ['sm', 'md', 'lg'].includes(size) ? size : 'md';
  document.documentElement.setAttribute('data-vocab-font', safeSize);

  vocabFontButtons.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.vocabFontBtn === safeSize);
  });

  if (persist) {
    Storage.save('chung', 'vocab_font', safeSize);
  }
}

/**
 * Bật / tắt hiển thị phiên âm Furigana nhỏ trên đầu Kanji (Kiểu 1):
 * - 'on': Hiện phiên âm trên đầu Kanji ở Từ vựng, Ngữ pháp & Phân tích câu
 * - 'off': Ẩn phiên âm trên đầu Kanji để tự kiểm tra đọc (giữ nguyên cách đọc màu cạnh tiêu đề từ vựng)
 */
function applyFurigana(state, persist = true) {
  const safeState = state === 'off' ? 'off' : 'on';
  const isOn = safeState === 'on';

  document.documentElement.setAttribute('data-furigana', safeState);

  furiganaToggleButtons.forEach((btn) => {
    btn.textContent = isOn ? 'あ Phiên âm: Hiện' : 'あ Phiên âm: Ẩn';
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    btn.classList.toggle('is-off', !isOn);
  });

  if (persist) {
    Storage.save('chung', 'furigana', safeState);
  }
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

furiganaToggleButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const current =
      document.documentElement.getAttribute('data-furigana') || 'on';
    applyFurigana(current === 'on' ? 'off' : 'on');
  });
});

// Bật / tắt bảng chọn Theme nhanh trên Topbar
if (quickThemeBtn && quickThemeWrap) {
  quickThemeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeCloudPopover();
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

// Bật / tắt bảng quản lý Tài khoản Google & Đồng bộ đám mây trên Topbar
if (cloudBtn && cloudWrap) {
  cloudBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    closeQuickThemePopover();
    const isOpen = cloudWrap.classList.toggle('open');
    cloudBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  });

  document.addEventListener('click', (e) => {
    if (!cloudWrap.contains(e.target)) {
      closeCloudPopover();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeCloudPopover();
    }
  });
}

window.addEventListener('ontap:data-changed', updateSidebarCounts);

window.addEventListener('ontap:cloud-state', (e) => {
  renderCloudUI(e.detail);
});

// Tự áp dụng bộ màu/cỡ chữ/phiên âm & vẽ lại màn hình hiện tại ngay khi vừa tải dữ liệu từ đám mây về
window.addEventListener('ontap:cloud-pulled', (e) => {
  const prefs = e.detail?.prefs || Storage.getPrefs();
  applyTheme(prefs.theme, false);
  applyPalette(prefs.palette, false, false);
  applySnow(prefs.snow, false);
  applyVocabFont(prefs.vocabFont, false);
  applyFurigana(prefs.furigana, false);
  updateSidebarCounts();
  navigateTo(currentRoute);
});

// --- Khởi chạy ứng dụng (mặc định Cầu vồng, tự khôi phục lựa chọn gần nhất) ---
initUI();
updateSidebarCounts();
applyTheme(Storage.load('chung', 'theme', 'light'), false);
applyPalette(Storage.load('chung', 'palette', 'rainbow'), false, false);
applySnow(Storage.load('chung', 'snow', 'on'), false);
applyVocabFont(Storage.load('chung', 'vocab_font', 'md'), false);
applyFurigana(Storage.load('chung', 'furigana', 'on'), false);
navigateTo('home');
renderCloudUI(CloudSync.getState());
CloudSync.init();