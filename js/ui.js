import { LEVEL_CONFIG, clampLevel, escapeHTML } from './srs.js';

let crudModal, crudTitle, crudBody, crudForm;
let confirmModal, confirmMsg;
let qvModal, qvTitle, qvBody, qvBackBtn, qvJumpBtn;
let ioModal, ioTitle, ioBody, ioFooter;

let currentFormSubmitHandler = null;
let confirmCallback = null;
let qvBackCallback = null;
let qvJumpCallback = null;
let qvCloseCallback = null;
let toastTimer = null;

// Quản lý menu nổi đang mở (dùng chung cho cả Custom Select & Quick Level Menu)
let activeCustomSelect = null;

/**
 * Đóng menu Custom Select hoặc Quick Level Menu đang mở (nếu có)
 */
export function closeAllCustomSelects() {
  if (!activeCustomSelect) return;
  const { wrapper, menu, trigger } = activeCustomSelect;
  if (wrapper) wrapper.classList.remove('open');
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
  if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
  activeCustomSelect = null;
}

/**
 * Tạo nội dung hiển thị cho 1 lựa chọn (tự gắn huy hiệu màu pastel Lv 0 – Lv 9 ★)
 */
function buildOptionContentHtml(optionEl, isLevelSelect) {
  const rawText = optionEl.textContent || '';
  if (isLevelSelect) {
    const lv = parseInt(optionEl.value, 10);
    if (!Number.isNaN(lv) && lv >= 0 && lv <= 9) {
      const badgeText = lv === 9 ? 'Lv 9 ★' : `Lv ${lv}`;
      const desc = rawText.includes('—')
        ? rawText.split('—').slice(1).join('—').trim()
        : rawText;
      return `
        <span class="cs-option-inner">
          <span class="level-pill lv-${lv} cs-lv-pill">${badgeText}</span>
          <span class="cs-option-text">${escapeHTML(desc)}</span>
        </span>
      `;
    }
  }
  return `<span class="cs-option-text">${escapeHTML(rawText)}</span>`;
}

/**
 * Nâng cấp toàn bộ thẻ <select> trong một vùng chứa thành Custom Dropdown Pastel
 */
export function enhanceSelects(rootEl) {
  if (!rootEl) return;

  rootEl.querySelectorAll('select:not([data-cs-enhanced])').forEach((selectEl) => {
    selectEl.dataset.csEnhanced = '1';
    selectEl.classList.add('custom-select-native');
    selectEl.tabIndex = -1;

    const isLevelSelect = selectEl.name === 'level';

    const wrapper = document.createElement('div');
    wrapper.className = 'custom-select';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-select-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');

    const updateTrigger = () => {
      const selectedOpt = selectEl.options[selectEl.selectedIndex] || selectEl.options[0];
      const labelHtml = selectedOpt
        ? buildOptionContentHtml(selectedOpt, isLevelSelect)
        : '<span class="cs-option-text">—</span>';
      trigger.innerHTML = `
        <span class="custom-select-value">${labelHtml}</span>
        <span class="custom-select-arrow" aria-hidden="true"></span>
      `;
    };

    const openMenu = () => {
      if (activeCustomSelect && activeCustomSelect.selectEl === selectEl) {
        closeAllCustomSelects();
        return;
      }
      closeAllCustomSelects();

      const menu = document.createElement('div');
      menu.className = 'custom-select-menu';
      menu.setAttribute('role', 'listbox');

      Array.from(selectEl.options).forEach((opt, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `custom-select-option ${idx === selectEl.selectedIndex ? 'is-selected' : ''}`;
        btn.setAttribute('role', 'option');
        btn.setAttribute('aria-selected', idx === selectEl.selectedIndex ? 'true' : 'false');
        btn.innerHTML = `
          ${buildOptionContentHtml(opt, isLevelSelect)}
          <span class="cs-check">${idx === selectEl.selectedIndex ? '✓' : ''}</span>
        `;

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          selectEl.selectedIndex = idx;
          selectEl.dispatchEvent(new Event('change', { bubbles: true }));
          updateTrigger();
          closeAllCustomSelects();
          trigger.focus();
        });

        menu.appendChild(btn);
      });

      document.body.appendChild(menu);

      const rect = trigger.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 14;
      const spaceAbove = rect.top - 14;
      const openUp = spaceBelow < 200 && spaceAbove > spaceBelow;
      const maxH = Math.min(280, Math.max(130, openUp ? spaceAbove : spaceBelow));

      menu.style.left = `${rect.left}px`;
      menu.style.width = `${rect.width}px`;
      menu.style.maxHeight = `${maxH}px`;

      if (openUp) {
        menu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
        menu.style.top = 'auto';
        menu.classList.add('open-up');
      } else {
        menu.style.top = `${rect.bottom + 6}px`;
        menu.style.bottom = 'auto';
      }

      wrapper.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      activeCustomSelect = { selectEl, wrapper, trigger, menu };

      const selectedBtn = menu.querySelector('.custom-select-option.is-selected');
      if (selectedBtn) {
        selectedBtn.scrollIntoView({ block: 'nearest' });
      }
    };

    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openMenu();
    });

    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = Math.min(
          selectEl.options.length - 1,
          Math.max(0, selectEl.selectedIndex + delta)
        );
        if (nextIdx !== selectEl.selectedIndex) {
          selectEl.selectedIndex = nextIdx;
          selectEl.dispatchEvent(new Event('change', { bubbles: true }));
          updateTrigger();
        }
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        openMenu();
      }
    });

    selectEl.addEventListener('change', updateTrigger);

    selectEl.parentNode.insertBefore(wrapper, selectEl);
    wrapper.appendChild(selectEl);
    wrapper.appendChild(trigger);
    updateTrigger();
  });
}

/**
 * Mở menu Pastel đổi nhanh Cấp độ (Lv 0 -> Lv 9 ★)
 * - Đổi 1 thẻ: truyền currentLevel là số 0..9
 * - Đổi hàng loạt nhiều thẻ: truyền currentLevel = null kèm options { title, align: 'left' }
 */
export function openQuickLevelMenu(
  anchorEl,
  currentLevel,
  onSelectLevel,
  options = {}
) {
  if (!anchorEl) return;

  // Bấm lại vào chính nút đang mở sẽ đóng menu
  if (activeCustomSelect && activeCustomSelect.trigger === anchorEl) {
    closeAllCustomSelects();
    return;
  }

  closeAllCustomSelects();
  const hasCurrent = currentLevel !== null && currentLevel !== undefined;
  const curLv = hasCurrent ? clampLevel(currentLevel) : null;
  const headingText = options.title || '⚡ Đổi nhanh cấp độ';
  const allowSame = Boolean(options.allowSame) || !hasCurrent;

  const menu = document.createElement('div');
  menu.className = 'custom-select-menu quick-level-menu';
  menu.setAttribute('role', 'listbox');
  menu.innerHTML = `<div class="quick-level-menu-head">${escapeHTML(headingText)}</div>`;

  LEVEL_CONFIG.forEach((cfg) => {
    const isCurrent = hasCurrent && cfg.lv === curLv;
    const badgeText = cfg.lv === 9 ? 'Lv 9 ★' : `Lv ${cfg.lv}`;
    const desc = cfg.label.includes('—')
      ? cfg.label.split('—').slice(1).join('—').trim()
      : cfg.label;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `custom-select-option ${isCurrent ? 'is-selected' : ''}`;
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', isCurrent ? 'true' : 'false');
    btn.innerHTML = `
      <span class="cs-option-inner">
        <span class="level-pill lv-${cfg.lv} cs-lv-pill">${badgeText}</span>
        <span class="cs-option-text">${escapeHTML(desc)}</span>
      </span>
      <span class="cs-check">${isCurrent ? '✓' : ''}</span>
    `;

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeAllCustomSelects();
      if ((allowSame || cfg.lv !== curLv) && typeof onSelectLevel === 'function') {
        onSelectLevel(cfg.lv);
      }
    });

    menu.appendChild(btn);
  });

  document.body.appendChild(menu);

  // Định vị bám sát nút kích hoạt, tự mở lên trên nếu sát mép dưới màn hình
  const rect = anchorEl.getBoundingClientRect();
  const menuWidth = Math.min(280, window.innerWidth - 24);
  const preferredLeft =
    options.align === 'left' ? rect.left : rect.right - menuWidth;
  const left = Math.max(
    12,
    Math.min(preferredLeft, window.innerWidth - menuWidth - 12)
  );
  const spaceBelow = window.innerHeight - rect.bottom - 14;
  const spaceAbove = rect.top - 14;
  const openUp = spaceBelow < 230 && spaceAbove > spaceBelow;
  const maxH = Math.min(340, Math.max(150, openUp ? spaceAbove : spaceBelow));

  menu.style.left = `${left}px`;
  menu.style.width = `${menuWidth}px`;
  menu.style.maxHeight = `${maxH}px`;

  if (openUp) {
    menu.style.bottom = `${window.innerHeight - rect.top + 6}px`;
    menu.style.top = 'auto';
    menu.classList.add('open-up');
  } else {
    menu.style.top = `${rect.bottom + 6}px`;
    menu.style.bottom = 'auto';
  }

  anchorEl.classList.add('open');
  anchorEl.setAttribute('aria-expanded', 'true');
  activeCustomSelect = { selectEl: null, wrapper: anchorEl, trigger: anchorEl, menu };

  const selectedBtn = menu.querySelector('.custom-select-option.is-selected');
  if (selectedBtn) {
    selectedBtn.scrollIntoView({ block: 'nearest' });
  }
}

/**
 * Khởi tạo sự kiện cho toàn bộ các hộp thoại dùng chung (được gọi 1 lần trong app.js)
 */
export function initUI() {
  crudModal = document.getElementById('crud-modal');
  crudTitle = document.getElementById('crud-modal-title');
  crudBody = document.getElementById('crud-modal-body');
  crudForm = document.getElementById('crud-modal-form');

  crudForm.addEventListener('submit', (e) => {
    e.preventDefault();
    closeAllCustomSelects();
    if (typeof currentFormSubmitHandler === 'function') {
      currentFormSubmitHandler(new FormData(crudForm), crudForm);
    }
  });

  document.getElementById('crud-modal-close').addEventListener('click', closeCrudModal);
  document.getElementById('crud-modal-cancel').addEventListener('click', closeCrudModal);
  crudModal.addEventListener('click', (e) => {
    if (e.target === crudModal) closeCrudModal();
  });

  confirmModal = document.getElementById('confirm-modal');
  confirmMsg = document.getElementById('confirm-message');

  document.getElementById('confirm-ok').addEventListener('click', () => {
    if (typeof confirmCallback === 'function') confirmCallback();
    closeConfirmModal();
  });
  document.getElementById('confirm-cancel').addEventListener('click', closeConfirmModal);
  document.getElementById('confirm-close').addEventListener('click', closeConfirmModal);
  confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) closeConfirmModal();
  });

  qvModal = document.getElementById('quickview-modal');
  qvTitle = document.getElementById('qv-modal-title');
  qvBody = document.getElementById('qv-modal-body');
  qvBackBtn = document.getElementById('qv-back-btn');
  qvJumpBtn = document.getElementById('qv-jump-btn');

  if (qvModal) {
    document.getElementById('qv-modal-close').addEventListener('click', closeQuickViewModal);
    document.getElementById('qv-close-btn').addEventListener('click', closeQuickViewModal);
    qvModal.addEventListener('click', (e) => {
      if (e.target === qvModal) closeQuickViewModal();
    });

    qvBackBtn.addEventListener('click', () => {
      if (typeof qvBackCallback === 'function') qvBackCallback();
    });

    qvJumpBtn.addEventListener('click', () => {
      if (typeof qvJumpCallback === 'function') qvJumpCallback();
    });
  }

  ioModal = document.getElementById('io-modal');
  ioTitle = document.getElementById('io-modal-title');
  ioBody = document.getElementById('io-modal-body');
  ioFooter = document.getElementById('io-modal-footer');

  if (ioModal) {
    document.getElementById('io-modal-close').addEventListener('click', closeIOModal);
    ioModal.addEventListener('click', (e) => {
      if (e.target === ioModal) closeIOModal();
    });
  }

  document.addEventListener('click', (e) => {
    if (!activeCustomSelect) return;
    if (
      (activeCustomSelect.wrapper && activeCustomSelect.wrapper.contains(e.target)) ||
      (activeCustomSelect.menu && activeCustomSelect.menu.contains(e.target))
    ) {
      return;
    }
    closeAllCustomSelects();
  });

  window.addEventListener('resize', closeAllCustomSelects);
  document.addEventListener(
    'scroll',
    (e) => {
      if (!activeCustomSelect) return;
      if (activeCustomSelect.menu && activeCustomSelect.menu.contains(e.target)) return;
      closeAllCustomSelects();
    },
    true
  );

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (activeCustomSelect) {
      const trig = activeCustomSelect.trigger;
      closeAllCustomSelects();
      if (trig) trig.focus();
      return;
    }
    if (confirmModal && confirmModal.classList.contains('open')) {
      closeConfirmModal();
    } else if (ioModal && ioModal.classList.contains('open')) {
      closeIOModal();
    } else if (qvModal && qvModal.classList.contains('open')) {
      closeQuickViewModal();
    } else if (crudModal && crudModal.classList.contains('open')) {
      closeCrudModal();
    }
  });
}

export function openCrudModal({ title, bodyHtml, onSubmit, afterRender = null }) {
  closeAllCustomSelects();
  crudTitle.textContent = title;
  crudBody.innerHTML = bodyHtml;
  crudBody.scrollTop = 0;
  currentFormSubmitHandler = onSubmit;
  crudModal.classList.add('open');

  enhanceSelects(crudBody);

  if (typeof afterRender === 'function') {
    afterRender(crudBody);
  }

  const firstInput = crudBody.querySelector(
    'input:not([type="hidden"]), textarea, .custom-select-trigger'
  );
  if (firstInput) setTimeout(() => firstInput.focus(), 60);
}

export function closeCrudModal() {
  closeAllCustomSelects();
  if (!crudModal) return;
  crudModal.classList.remove('open');
  currentFormSubmitHandler = null;
}

export function openQuickViewModal({
  title = '🔗 Xem nhanh từ liên kết',
  bodyHtml = '',
  showBack = false,
  onBack = null,
  onJump = null,
  onClose = null,
  jumpLabel = '📍 Đi tới thẻ trong danh sách →',
  afterRender = null
}) {
  if (!qvModal) return;
  closeAllCustomSelects();

  qvTitle.textContent = title;
  qvBody.innerHTML = bodyHtml;
  qvBody.scrollTop = 0;

  qvBackBtn.style.display = showBack ? 'inline-flex' : 'none';
  qvJumpBtn.style.display = typeof onJump === 'function' ? 'inline-flex' : 'none';
  qvJumpBtn.textContent = jumpLabel;

  qvBackCallback = onBack;
  qvJumpCallback = onJump;
  qvCloseCallback = onClose;

  qvModal.classList.add('open');

  if (typeof afterRender === 'function') {
    afterRender(qvBody);
  }
}

export function closeQuickViewModal() {
  closeAllCustomSelects();
  if (!qvModal || !qvModal.classList.contains('open')) return;
  qvModal.classList.remove('open');
  const cb = qvCloseCallback;
  qvBackCallback = null;
  qvJumpCallback = null;
  qvCloseCallback = null;
  if (typeof cb === 'function') cb();
}

export function openIOModal({ title, bodyHtml, footerHtml = null, afterRender = null }) {
  if (!ioModal) return;
  closeAllCustomSelects();

  ioTitle.textContent = title;
  ioBody.innerHTML = bodyHtml;
  ioBody.scrollTop = 0;
  ioFooter.innerHTML =
    footerHtml ||
    '<button type="button" class="shell-secondary-btn" id="io-modal-cancel">Đóng</button>';

  ioModal.classList.add('open');

  enhanceSelects(ioBody);

  const cancelBtn = ioFooter.querySelector('#io-modal-cancel');
  if (cancelBtn) cancelBtn.addEventListener('click', closeIOModal);

  if (typeof afterRender === 'function') {
    afterRender(ioBody, ioFooter);
  }
}

export function closeIOModal() {
  closeAllCustomSelects();
  if (!ioModal) return;
  ioModal.classList.remove('open');
}

export function openConfirmModal(message, onConfirm) {
  closeAllCustomSelects();
  confirmMsg.textContent = message;
  confirmCallback = onConfirm;
  confirmModal.classList.add('open');
}

export function closeConfirmModal() {
  if (!confirmModal) return;
  confirmModal.classList.remove('open');
  confirmCallback = null;
}

export function showToast(message) {
  const toast = document.getElementById('shell-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

export function notifyDataChanged() {
  window.dispatchEvent(new CustomEvent('ontap:data-changed'));
}