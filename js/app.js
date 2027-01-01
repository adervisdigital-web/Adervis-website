// Корень сайта вычисляем по фактическому адресу этого файла — так компоненты
// и их внутренние ссылки работают и в подпапке (GitHub Pages /Adervis-website/),
// и на домене целиком, без ручной подгонки путей под способ хостинга
const appScript = document.currentScript;
const rootPath = appScript
  ? new URL(appScript.getAttribute("src"), document.baseURI).pathname.replace(/js\/app(\.min)?\.js$/, "")
  : "/";

// Сайт всегда открывается с самого верха: отключаем восстановление позиции скролла
// браузером (иначе при перезагрузке/возврате страница открывается там, где её закрыли).
// Переход по якорю (#services и т.п.) не трогаем — он не является загрузкой страницы.
if ("scrollRestoration" in history) history.scrollRestoration = "manual";

// Отправка заявки уходит на серверный прокси, а НЕ напрямую в Telegram Bot API.
// Токен бота и chat_id хранятся секретами внутри воркера (см. serverless/telegram-proxy/),
// поэтому их нет в коде сайта и их нельзя вытащить из «Просмотра кода страницы».
// После деплоя воркера подставь сюда его адрес (…workers.dev/ или свой домен).
var LEAD_ENDPOINT = 'https://adervis-lead-proxy.adervis-digital.workers.dev/';

// Яндекс.Метрика — единый ID счётчика для целей (reachGoal)
var YM_ID = 110226682;

// Безопасно отправляет цель в Метрику (не падает, если ym ещё не загрузился)
function trackGoal(name, params) {
  try { if (window.ym) window.ym(YM_ID, 'reachGoal', name, params || {}); } catch (e) {}
}

// Блок «источник лида» для добавления в текст заявки в Telegram:
// страница, UTM-метки, реферер и последний просмотренный кейс — чтобы видеть,
// откуда пришёл клиент и что из портфолио его подтолкнуло оставить заявку.
function leadSourceText() {
  var lines = ['———'];
  try {
    lines.push('Страница: ' + (location.pathname || '/'));
    var q = new URLSearchParams(location.search);
    var utm = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']
      .filter(function (k) { return q.get(k); })
      .map(function (k) { return k.replace('utm_', '') + '=' + q.get(k); });
    if (utm.length) lines.push('UTM · ' + utm.join(' · '));
    if (document.referrer) lines.push('Переход с: ' + document.referrer);
    var lastCase = sessionStorage.getItem('adervis_last_case');
    if (lastCase) lines.push('Смотрел кейс: ' + lastCase);
  } catch (e) {}
  return lines.join('\n');
}

// Реальный трекинг кейсов (вместо выдуманной статистики на страницах):
// 1) запоминаем последний просмотренный кейс в sessionStorage — он попадёт
//    в текст заявки через leadSourceText(), если человек оставит её в течение
//    этой же сессии, даже на другой странице (например, дошёл до калькулятора);
// 2) клик по CTA «Заказать» на странице кейса — микроцель в Метрике с меткой
//    конкретного кейса, чтобы через какое-то время увидеть реальный CTR кейсов.
function initCaseTracking() {
  var m = location.pathname.match(/^\/cases\/([^/]+)\/?$/);
  if (!m) return;
  var slug = m[1];
  try { sessionStorage.setItem('adervis_last_case', slug); } catch (e) {}

  // Делегирование, а не привязка к одному узлу: разные шаблоны кейс-страниц
  // держат CTA «Заказать»/«Услуга: …» в разных местах (footer или mid-page).
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a.btn.primary') : null;
    if (a) trackGoal('case_cta_click', { case: slug });
  }, true);
}

// Показывает ошибку отправки с рабочими кнопками (Telegram / звонок), а не только текстом
function leadErrorToast() {
  trackGoal('lead_error');
  showToast('Не удалось отправить заявку. Напишите нам напрямую, ответим быстро:', 9000, [
    { label: 'Telegram', href: 'https://t.me/adervis_manager' },
    { label: 'Позвонить', href: 'tel:+79223018880' }
  ]);
}

// Клики по контактам (телефон / почта / Telegram) как микроцели в Метрике
function initContactGoals() {
  document.addEventListener('click', function (e) {
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a) return;
    var href = a.getAttribute('href') || '';
    if (href.indexOf('tel:') === 0) trackGoal('click_phone');
    else if (href.indexOf('mailto:') === 0) trackGoal('click_email');
    else if (/(^https?:)?\/\/t\.me\//i.test(href)) trackGoal('click_telegram');
  }, true);
}

// Копия заявки в Hub ADERVIS (рабочая программа студии): там она сразу
// становится лидом в воронке. Отправка «на всякий случай» — успех формы
// по-прежнему определяет Telegram-воркер, Hub на него не влияет.
var HUB_LEAD_ENDPOINT = 'https://mlsmybtspqqpsvbukbcj.supabase.co/functions/v1/site-lead';
function sendHubLead(fullText) {
  try {
    fetch(HUB_LEAD_ENDPOINT, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: fullText }) })
      .catch(function () {});
  } catch (e) {}
}

function sendTelegramMessage(text, onSuccess, onError, goalName) {
  var fullText = text + '\n\n' + leadSourceText();
  sendHubLead(fullText);
  fetch(LEAD_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: fullText })
  })
  .then(function(r) { return r.json(); })
  .then(function(data) {
    if (data.ok) {
      trackGoal('lead');                 // общая цель «оставлена заявка»
      if (goalName) trackGoal(goalName); // конкретный источник заявки
      if (onSuccess) onSuccess();
    }
    else { if (onError) onError(); }
  })
  .catch(function() { if (onError) onError(); });
}

// Оставляем openTgLink как fallback для совместимости
function openTgLink(url) {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function showToast(msg, duration = 4000, actions = null) {
  const existing = document.getElementById('adervis-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'adervis-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');

  const text = document.createElement('span');
  text.className = 'toast-text';
  text.textContent = msg;
  toast.appendChild(text);

  // Опциональные кнопки-действия (напр. резервный Telegram / звонок при ошибке)
  if (actions && actions.length) {
    const row = document.createElement('div');
    row.className = 'toast-actions';
    actions.forEach(a => {
      const link = document.createElement('a');
      link.className = 'toast-action';
      link.href = a.href;
      link.textContent = a.label;
      if (/^https?:/i.test(a.href)) { link.target = '_blank'; link.rel = 'noopener'; }
      row.appendChild(link);
    });
    toast.appendChild(row);
  }

  document.body.appendChild(toast);

  requestAnimationFrame(() => { toast.classList.add('is-visible'); });
  setTimeout(() => {
    toast.classList.remove('is-visible');
    setTimeout(() => toast.remove(), 400);
  }, duration);
}

// На странице одновременно звучит только одна дорожка (шапка, ИИ-звонок, демо озвучки)
// Немые фоновые ролики (autoplay muted) не трогаем: иначе каждый новый ролик при прокрутке
// навсегда останавливал предыдущие, и на страницах с несколькими роликами они стояли стоп-кадром
const audible = (m) => !m.muted && m.volume > 0;
document.addEventListener("play", (e) => {
  if (!(e.target instanceof HTMLMediaElement) || !audible(e.target)) return;
  document.querySelectorAll("audio, video").forEach((a) => { if (a !== e.target && !a.paused && audible(a)) a.pause(); });
}, true);

document.addEventListener("DOMContentLoaded", () => {
  // Открываем страницу с самого верха — кроме перехода по якорю (#contacts и т.п.)
  if (!window.location.hash) window.scrollTo(0, 0);

  // header.html/footer.html инлайнятся в каждую страницу на этапе сборки
  // (build/inline-components.js) — сразу видны в исходном HTML для поисковиков
  // и без JS; здесь только включаем их интерактивность
  const headerRoot = document.getElementById("header-placeholder");
  if (headerRoot) {
    initFloatingHeader(headerRoot);
    initMobileNav(headerRoot);
    markActiveNavLink(headerRoot);
    initThemeToggle(headerRoot);
    initMotionToggle(headerRoot);
    initVoiceHello(headerRoot);
    initDesktopDropdowns(headerRoot);

    // «Главная» на главной странице → прокрутка в начало без перезагрузки
    headerRoot.querySelectorAll(".pill-nav__link").forEach(link => {
      const normalHref = (link.getAttribute("href") || "")
        .replace(rootPath, "/").replace(/\/$/, "") || "/";
      if (normalHref !== "/") return;
      link.addEventListener("click", e => {
        const normalPath = window.location.pathname
          .replace(rootPath, "/").replace(/\/$/, "") || "/";
        if (normalPath !== "/") return; // другая страница — пусть браузер переходит
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: "smooth" });
        // закрыть мобильное меню если открыто
        const nav = headerRoot.querySelector("#siteNav");
        const backdrop = document.getElementById("navBackdrop");
        const toggle   = headerRoot.querySelector("#navToggle");
        if (nav)      nav.classList.remove("is-open");
        if (backdrop) backdrop.classList.remove("is-visible");
        if (toggle)   toggle.setAttribute("aria-expanded", "false");
      });
    });
  }

  const footerRoot = document.getElementById("footer-placeholder");
  if (footerRoot) {
    initBackToTop(footerRoot);
    initTickerDrag(footerRoot);
    initCookieBanner(footerRoot);
  }

  initServicesGrid();
  initHeroQuiz();
  initQuiz();
  initQuizPhone();
  initAiCall();
  initAiFormats();
  initAiVoiceDemo();
  initPfVideo();
  initProShotsTabs();
  initLeadSheet();
  initHeroTickerPause();
  initYtLite();
  initModal();
  initCtaDirChips();
  initVideoPoster();
  initScrollReveal();
  initStatCounters();
  initVideoCalculator();
  initSimpleCalculator("designCalc", "Заявка на дизайн с сайта ADERVIS");
  initSimpleCalculator("photoCalc", "Заявка на фотосъёмку с сайта ADERVIS");
  initSimpleCalculator("aiCalc", "Заявка на ИИ-контент с сайта ADERVIS");
  initLeadForm();
  initLeadMagnet();
  initFvsInlineImages();
  initScrollProgress();
  initCardSpotlight();
  initCustomCursor();
  initVkVideoApi();
  initVideoGallery();
  initReviewsSlider();
  initVideoThumbnails();
  initVideoReviewThumbnails(); // применяет data-thumb если задан вручную
  initVideoReviewsPlayer();
  initVimeoModal();
  initContactGoals();
  initCaseTracking();
});

function initQuiz() {
  const card = document.getElementById('quizCard');
  if (!card) return;

  const bar      = document.getElementById('quizBar');
  const summary  = document.getElementById('quizSummary');
  const stepNum  = document.getElementById('quizStepNum');
  const answers  = {};
  let current    = 1;
  const TOTAL    = 4;

  function goTo(n) {
    card.querySelectorAll('.quiz-step').forEach(s => s.classList.remove('is-active'));
    const next = card.querySelector(`[data-step="${n}"]`);
    if (next) {
      next.classList.add('is-active');
      // Переносим фокус на новый шаг — иначе смена шага незаметна для скринридера
      next.setAttribute('tabindex', '-1');
      next.focus();
    }
    current = n;

    const displayStep = Math.min(n, TOTAL);
    const pct = Math.round(((displayStep - 1) / TOTAL) * 100);
    if (bar) bar.style.width = pct + '%';
    if (stepNum) stepNum.textContent = String(displayStep).padStart(2, '0');

    if (n === 4) renderSummary();
    if (n === 5 && bar) bar.style.width = '100%';
    card.dispatchEvent(new CustomEvent('quiz:step', { detail: { step: n, answers: Object.assign({}, answers) } }));
  }

  function renderSummary() {
    if (!summary) return;
    summary.innerHTML = Object.values(answers)
      .map(v => `<span>${v}</span>`).join('');
  }

  // Кнопка «Назад»
  card.querySelectorAll('.quiz-back').forEach(btn => {
    btn.addEventListener('click', () => goTo(current - 1));
  });

  // Карточки направлений и выборы бюджета/срока
  card.querySelectorAll('.quiz-dc, .quiz-choice').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.key;
      const val = btn.dataset.val;
      card.querySelectorAll(`[data-key="${key}"]`)
          .forEach(b => b.classList.remove('is-selected'));
      btn.classList.add('is-selected');
      answers[key] = val;
      setTimeout(() => goTo(current + 1), 300);
    });
  });

  const submitBtn = document.getElementById('quizSubmit');
  if (submitBtn) {
    const quizNameInput = document.getElementById('quizName');
    const quizContactInput = document.getElementById('quizContact');
    [quizNameInput, quizContactInput].forEach(inp => {
      if (inp) inp.addEventListener('input', () => clearFieldError(inp));
    });

    submitBtn.addEventListener('click', () => {
      const name    = (quizNameInput?.value || '').trim();
      const contact = (quizContactInput?.value || '').trim();
      // Без контакта заявку не обработать — контакт обязателен, имя желательно
      if (!contact) {
        if (quizContactInput) showFieldError(quizContactInput, 'Укажите телефон, e-mail или Telegram, чтобы мы ответили');
        quizContactInput?.focus();
        return;
      }
      const lines = [
        '📋 <b>КП-запрос с сайта ADERVIS</b>',
        '',
        answers.dir      ? `Направление: ${answers.dir}`   : null,
        answers.budget   ? `Бюджет: ${answers.budget}`     : null,
        answers.deadline ? `Срок: ${answers.deadline}`     : null,
        '',
        name    ? `Имя: ${name}`        : null,
        contact ? `Контакт: ${contact}` : null,
      ].filter(l => l !== null).join('\n');

      const origHTML = submitBtn.innerHTML;
      submitBtn.disabled = true;
      submitBtn.innerHTML = 'Отправляем...';
      sendTelegramMessage(lines,
        function() { submitBtn.innerHTML = origHTML; submitBtn.disabled = false; goTo(5); },
        function() {
          submitBtn.innerHTML = origHTML;
          submitBtn.disabled = false;
          leadErrorToast();
        },
        'lead_quiz'
      );
    });
  }
}

function initServicesGrid() {
  document.querySelectorAll('.s4-grid, .sv3-grid').forEach(grid => {
    const center = grid.querySelector('.s4-center');
    if (!center) return;
    grid.querySelectorAll('.s4-cell, .sv3-card').forEach(card => {
      const dir = [...card.classList]
        .find(c => c.startsWith('s4-cell--') || c.startsWith('sv3-card--'))
        ?.replace(/^(s4-cell--|sv3-card--)/, '');
      if (!dir) return;
      card.addEventListener('mouseenter', () => { center.dataset.hover = dir; });
      card.addEventListener('mouseleave', () => { delete center.dataset.hover; });
    });
  });
}

function initHeroQuiz() {
  const chips   = document.querySelectorAll('.hero-quiz__chip');
  const sendBtn = document.getElementById('heroQuizSend');

  // Десктоп: чипы + кнопка «Начать»
  if (chips.length) {
    if (sendBtn) sendBtn.disabled = true;

    chips.forEach(chip => {
      chip.addEventListener('click', () => {
        const wasActive = chip.classList.contains('is-active');
        chips.forEach(c => c.classList.remove('is-active'));
        if (!wasActive) chip.classList.add('is-active');
        if (sendBtn) sendBtn.disabled = wasActive;
      });
    });

    if (sendBtn) {
      sendBtn.addEventListener('click', () => {
        const active = document.querySelector('.hero-quiz__chip.is-active');
        openModal(active?.dataset.val || null, sendBtn);
      });
    }
  }

  // Мобайл: вертикальный список, один клик = попап
  document.querySelectorAll('.hero-quiz__list-item').forEach(item => {
    item.addEventListener('click', () => openModal(item.dataset.val || null, item));
  });
}

// initFloatingCta() (плавающая нижняя плашка «Обсудить проект» на мобильных) убрана
// по просьбе заказчика (2026-07-19) — раньше перекрывала контент внизу экрана.
// Реализация — в истории git, коммит перед этой правкой.

function syncCtaDirChips(val) {
  document.querySelectorAll('.cta-dir-chip').forEach(c => {
    c.classList.toggle('is-active', c.dataset.val === val);
  });
  const dirField = document.getElementById('lh-direction');
  if (dirField) dirField.value = val || '';
}

// ── Модальное окно быстрой заявки ──────────────────────────────────────────
let modalTrigger = null;

function openModal(direction, trigger) {
  const modal = document.getElementById('requestModal');
  if (!modal) return;
  modalTrigger = trigger || document.activeElement;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
  // Кадр задержки, чтобы браузер успел применить display:flex до перехода в opacity:1 —
  // иначе CSS-transition не сыграет
  requestAnimationFrame(() => { modal.classList.add('is-visible'); });

  // Синхронизируем направление если выбрано
  if (direction) {
    document.querySelectorAll('.modal-dir-chip').forEach(c => {
      c.classList.toggle('is-active', c.dataset.val === direction);
    });
    const field = document.getElementById('modal-direction');
    if (field) field.value = direction;
  }

  // Фокус на первый настоящий инпут после анимации (не на honeypot-поле website)
  setTimeout(() => {
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const title = document.getElementById('modalTitle');
    if (coarse && title) {
      title.setAttribute('tabindex', '-1');
      title.focus({ preventScroll: true });
      return;
    }
    const first = modal.querySelector('input[name="name"]');
    if (first) first.focus();
  }, 300);
}

function closeModal() {
  const modal = document.getElementById('requestModal');
  if (!modal) return;
  modal.classList.remove('is-visible');
  document.body.style.overflow = '';
  if (modalTrigger) { modalTrigger.focus(); modalTrigger = null; }
  // hidden ставим после анимации ухода, чтобы transition успел отыграть
  setTimeout(() => { modal.hidden = true; }, 250);
}

function initModal() {
  const modal    = document.getElementById('requestModal');
  const closeBtn = document.getElementById('modalClose');
  const form     = document.getElementById('modalForm');
  if (!modal) return;

  // Закрытие
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  document.addEventListener('keydown', (e) => {
    if (modal.hidden) return;
    if (e.key === 'Escape') { closeModal(); return; }
    if (e.key === 'Tab') {
      const focusables = modal.querySelectorAll('button, [href], input, textarea, select, [tabindex]:not([tabindex="-1"])');
      if (!focusables.length) return;
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // Чипы направления в модале
  const chips = modal.querySelectorAll('.modal-dir-chip');
  const modalTextarea = modal.querySelector('textarea[name="message"]');
  chips.forEach(chip => {
    chip.addEventListener('click', () => {
      const wasActive = chip.classList.contains('is-active');
      chips.forEach(c => c.classList.remove('is-active'));
      const newVal = wasActive ? null : chip.dataset.val;
      if (!wasActive) chip.classList.add('is-active');
      const field = document.getElementById('modal-direction');
      if (field) field.value = newVal || '';
      setTextareaHint(modalTextarea, newVal);
      // Синхронизируем с hero-чипами
      document.querySelectorAll('.hero-quiz__chip').forEach(c => {
        c.classList.toggle('is-active', c.dataset.val === newVal);
      });
    });
  });

  // Сброс ошибок при вводе в модале
  modal.querySelectorAll('.lead-input').forEach(inp => {
    inp.addEventListener('input', () => clearFieldError(inp));
  });
  const modalConsent = modal.querySelector('#modalConsent');
  if (modalConsent) {
    modalConsent.addEventListener('change', () => clearConsentError(modalConsent));
  }

  // Отправка формы через mailto (152-ФЗ согласие обязательно)
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const honeypot = form.querySelector('[name="website"]');
      if (honeypot && honeypot.value) return;
      const consent = form.querySelector('#modalConsent');
      if (!consent || !consent.checked) {
        if (consent) { showConsentError(consent); consent.focus(); }
        return;
      }
      const nameInput    = form.querySelector('[name="name"]');
      const contactInput = form.querySelector('[name="contact"]');
      const name      = (nameInput?.value || '').trim();
      const contact   = (contactInput?.value || '').trim();
      let hasError = false;
      if (!name && nameInput)    { showFieldError(nameInput,    'Пожалуйста, укажите имя'); hasError = true; }
      if (!contact && contactInput) { showFieldError(contactInput, 'Укажите телефон, email или Telegram'); hasError = true; }
      if (hasError) { (!name ? nameInput : contactInput)?.focus(); return; }
      const message   = (form.querySelector('[name="message"]')?.value || '').trim();
      const direction = (form.querySelector('[name="direction"]')?.value || '').trim();

      const dirLabels = { video: 'Видео', design: 'Дизайн', photo: 'Фото', ai: 'ИИ-контент' };
      const dirName   = dirLabels[direction] || '';
      const subjectDir = dirName ? ` · ${dirName}` : '';
      const lines = [
        `🔔 <b>Заявка с сайта ADERVIS${subjectDir}</b>`,
        '',
        `Имя: ${name}`,
        `Контакт: ${contact}`,
        dirName  ? `Направление: ${dirName}` : null,
        message  ? `Задача: ${message}` : null,
      ].filter(l => l !== null).join('\n');

      const submitBtn = form.querySelector('[type="submit"]');
      const origHTML = submitBtn ? submitBtn.innerHTML : '';
      if (submitBtn) { submitBtn.disabled = true; submitBtn.innerHTML = 'Отправляем...'; }
      sendTelegramMessage(lines,
        function() {
          if (submitBtn) { submitBtn.innerHTML = origHTML; submitBtn.disabled = false; }
          closeModal();
          showToast('✓ Заявка принята, ответим за 2 часа в рабочее время');
        },
        function() {
          if (submitBtn) { submitBtn.innerHTML = origHTML; submitBtn.disabled = false; }
          leadErrorToast();
        },
        'lead_hero'
      );
    });
  }
}

const DIR_HINTS = {
  video:  'Например: рекламный ролик 30 сек для производственной компании, бюджет около 150 000 ₽, срок: сентябрь',
  design: 'Например: логотип и брендбук для IT-компании, нужна айдентика с нуля, примерный бюджет 80 000 ₽',
  photo:  'Например: предметная съёмка 20 позиций для каталога, продукт: косметика, нужна белая студия',
  ai:     'Например: серия из 10 AI-визуалов для рекламной кампании в заданном стиле бренда',
};

function setTextareaHint(textarea, val) {
  if (!textarea) return;
  textarea.placeholder = DIR_HINTS[val] || 'Например: нужен ролик о компании к выставке в сентябре, бюджет около 150 000 ₽';
}

function initCtaDirChips() {
  const chips = document.querySelectorAll('.cta-dir-chip');
  if (!chips.length) return;
  const textarea = document.getElementById('lh-message');
  chips.forEach(chip => {
    chip.addEventListener('click', () => {
      const wasActive = chip.classList.contains('is-active');
      chips.forEach(c => { c.classList.remove('is-active'); c.setAttribute('aria-pressed', 'false'); });
      const newVal = wasActive ? null : chip.dataset.val;
      if (!wasActive) { chip.classList.add('is-active'); chip.setAttribute('aria-pressed', 'true'); }
      // Sync hero quiz chips
      document.querySelectorAll('.hero-quiz__chip').forEach(c => {
        c.classList.toggle('is-active', c.dataset.val === newVal);
      });
      // Update hero hint
      const hintEl = document.getElementById('heroQuizHint');
      if (hintEl) {
        const heroChip = newVal && document.querySelector(`.hero-quiz__chip[data-val="${newVal}"]`);
        hintEl.textContent = heroChip ? (heroChip.dataset.hint || '') : '';
      }
      const dirField = document.getElementById('lh-direction');
      if (dirField) dirField.value = newVal || '';
      setTextareaHint(textarea, newVal);
    });
  });
}

// Пауза анимации на всём сайте (WCAG 2.2.2 «Пауза, остановка, скрытие»).
// Ставит на паузу все БЕСКОНЕЧНЫЕ CSS-анимации (бегущие строки, фоны, пульсы),
// одноразовые появления не трогает. 3D-сцены читают html[data-motion] сами
// (window.adervisMotionOff в hero3d*.js). Анимации, которые CSS уже держит на
// паузе (оживают по наведению), не трогаем: их запускает сам человек.
window.adervisMotionOff = () =>
  document.documentElement.getAttribute("data-motion") === "off" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function initMotionToggle(headerRoot) {
  const html = document.documentElement;
  const buttons = document.querySelectorAll("[data-motion-toggle]");
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pausedByUs = new Set();
  const isInfinite = (a) => {
    const t = a.effect && a.effect.getTiming && a.effect.getTiming();
    return t && t.iterations === Infinity;
  };
  const pauseAll = () => {
    document.getAnimations().forEach(a => {
      if (isInfinite(a) && a.playState === "running") { a.pause(); pausedByUs.add(a); }
    });
  };
  const resumeAll = () => {
    pausedByUs.forEach(a => { try { a.play(); } catch (e) { /* элемент удалён */ } });
    pausedByUs.clear();
  };
  // Кнопка осталась только в мобильном меню, её текст меняет CSS по html[data-motion].
  // Ключ "adervis-motion2": старый "adervis-motion" сброшен, когда убрали кнопку из подвала (2026-11-24),
  // иначе на ПК у тех, кто раньше выключил анимацию, её нечем было бы включить.
  const sync = () => {};
  // Движение, которое не видно через getAnimations(): SVG-анимации (SMIL),
  // фоновое видео в iframe, автопрокрутка отзывов. Его страницы слушают это событие.
  const extras = (off) => {
    document.querySelectorAll("svg").forEach(svg => {
      if (svg.querySelector("animate, animateTransform, animateMotion") && svg.pauseAnimations) {
        if (off) svg.pauseAnimations(); else svg.unpauseAnimations();
      }
    });
    document.dispatchEvent(new CustomEvent("adervis:motion", { detail: { off } }));
  };
  const apply = (off, save) => {
    if (off) html.setAttribute("data-motion", "off"); else html.removeAttribute("data-motion");
    if (save) { try { localStorage.setItem("adervis-motion2", off ? "off" : "on"); } catch (e) { /* приватный режим */ } }
    sync(off);
    if (off) pauseAll(); else resumeAll();
    extras(off);
  };
  // При системном «уменьшить движение» CSS-анимации и так выключены — кнопка не нужна,
  // но SMIL, фоновое видео и автопрокрутку глушим и в этом случае
  if (reduced) { buttons.forEach(b => { b.hidden = true; }); extras(true); return; }
  // Новые анимации (бегущая строка после перетаскивания, появление блоков с пульсом)
  document.addEventListener("animationstart", () => { if (html.getAttribute("data-motion") === "off") pauseAll(); }, true);
  buttons.forEach(b => b.addEventListener("click", () => apply(html.getAttribute("data-motion") !== "off", true)));
  apply(html.getAttribute("data-motion") === "off", false);
  // Анимации, стартовавшие до этого скрипта
  window.addEventListener("load", () => { if (html.getAttribute("data-motion") === "off") pauseAll(); });
}

// Квиз КП: на экране телефона — КП, которое собирается из ответов. Направление даёт
// название и состав работ, бюджет — сумму, срок — дедлайн, имя — «Клиент», отправка — «Отправлено».
// Наведение на плитку направления на первом шаге — предпросмотр. Экран декоративный
// (aria-hidden): те же ответы человек видит в самом квизе.
function initQuizPhone() {
  const card = document.getElementById('quizCard');
  const phone = document.getElementById('kpPhone');
  if (!card || !phone || !phone.classList.contains('kp-live')) return;
  const $ = (id) => document.getElementById(id);
  const el = { pill: $('kplPill'), client: $('kplClient'), title: $('kplTitle'), budget: $('kplBudget'), list: $('kplList'), deadline: $('kplDeadline'), btn: $('kplBtn') };
  const DIRS = {
    'Видео':      { key: 'video',  title: 'Рекламный ролик',     items: ['Идея и сценарий', 'Съёмочный день', 'Монтаж и графика', 'Цвет и звук'] },
    'Дизайн':     { key: 'design', title: 'Фирменный стиль',     items: ['Логотип', 'Фирменный стиль', 'Брендбук', 'Носители и полиграфия'] },
    'Фото':       { key: 'photo',  title: 'Съёмка для каталога', items: ['Предметная съёмка', 'Свет и реквизит', 'Ретушь', 'Цветокоррекция'] },
    'ИИ-контент': { key: 'ai',     title: 'ИИ-контент',          items: ['Генерация визуалов', 'ИИ-видео', 'Озвучка', 'Арт-дирекшн и доработка'] },
  };
  const SK = '<i class="kpl__sk"></i>', SKS = '<i class="kpl__sk kpl__sk--s"></i>';
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const flash = (node) => { node.classList.remove('is-new'); void node.offsetWidth; node.classList.add('is-new'); };
  let ans = {}, preview = null, name = '';
  const render = (changed) => {
    const dirName = preview || ans.dir;
    const d = DIRS[dirName];
    phone.dataset.dir = d ? d.key : '';
    el.title.innerHTML = d ? esc(d.title) : SK;
    el.list.innerHTML = d ? d.items.map((x) => '<li><span class="kpl__ok">✓</span>' + esc(x) + '</li>').join('') : '<li>' + SK + '</li>'.repeat(1) + ('<li>' + SK + '</li>').repeat(3);
    el.budget.innerHTML = ans.budget ? esc(ans.budget) : SKS;
    el.deadline.innerHTML = ans.deadline ? esc(ans.deadline) : SKS;
    el.client.innerHTML = 'Клиент: ' + (name ? esc(name) : SKS);
    if (changed && el[changed]) flash(changed === 'title' ? el.list : el[changed]);
  };
  // ответы квиза
  card.addEventListener('quiz:step', (e) => {
    const prev = ans;
    ans = e.detail.answers || {};
    preview = null;
    const changed = ans.dir !== prev.dir ? 'title' : ans.budget !== prev.budget ? 'budget' : ans.deadline !== prev.deadline ? 'deadline' : null;
    if (e.detail.step >= 5) {
      phone.dataset.state = 'sent'; el.pill.textContent = 'Отправлено'; el.btn.textContent = 'КП отправлено ✓';
    } else {
      phone.dataset.state = 'draft'; el.pill.textContent = 'Черновик'; el.btn.textContent = 'Согласовать КП';
    }
    render(changed);
  });
  // предпросмотр направления по наведению/фокусу на первом шаге
  card.querySelectorAll('.quiz-dc').forEach((btn) => {
    const v = btn.dataset.val;
    const on = () => { if (!ans.dir || card.querySelector('.quiz-step.is-active[data-step="1"]')) { preview = v; render(); } };
    const off = () => { if (preview) { preview = null; render(); } };
    btn.addEventListener('mouseenter', on); btn.addEventListener('focus', on);
    btn.addEventListener('mouseleave', off); btn.addEventListener('blur', off);
  });
  // имя появляется по мере ввода
  const nameInput = document.getElementById('quizName');
  if (nameInput) nameInput.addEventListener('input', () => { name = nameInput.value.trim().slice(0, 24); render('client'); });
  render();
}

// Голосовое приветствие студии: кнопка ▶ в шапке. Играет только по нажатию,
// повторное нажатие — пауза. Субтитры под кнопкой меняются по ходу речи
// (тайминги — по паузам в файле assets/audio/about-adervis-v2.mp3).
// ═══ /ai/: ИИ-звонок, вкладки форматов, демо озвучки ═══
const aiStill = () => (window.adervisMotionOff ? window.adervisMotionOff() : window.matchMedia('(prefers-reduced-motion: reduce)').matches);

// Уровень громкости из <audio> для анимации (кольца, полоски). Только после жеста
// пользователя; если Web Audio недоступен, анимация просто не двигается.
function aiMeter(audio) {
  let ctx = null, an = null, buf = null, failed = false;
  // prime() вызываем прямо в обработчике нажатия: иначе iOS Safari держит
  // контекст приостановленным, и звук через него не идёт
  const prime = () => {
    if (an || failed) { if (ctx && ctx.state === 'suspended') ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { failed = true; return; }
      ctx = new AC();
      const src = ctx.createMediaElementSource(audio);
      an = ctx.createAnalyser(); an.fftSize = 256; an.smoothingTimeConstant = 0.7;
      src.connect(an); an.connect(ctx.destination);
      buf = new Uint8Array(an.frequencyBinCount);
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { failed = true; }
  };
  const read = () => {
    if (!an) return null;
    an.getByteFrequencyData(buf);
    return buf;
  };
  read.prime = prime;
  return read;
}

function initAiCall() {
  const root = document.getElementById('aiCall');
  if (!root) return;
  const audio = root.querySelector('#aiCallAudio');
  const orb = root.querySelector('#aiCallOrb');
  const cap = root.querySelector('#aiCallCap');
  const bars = [...root.querySelectorAll('#aiCallWave i')];
  const qs = [...root.querySelectorAll('[data-ai-q]')];
  const errBox = document.getElementById('aiCallErr');
  const TRACKS = {
    intro: { src: '/assets/audio/voice-ai.mp3', cues: VOICE_PAGES.ai.cues },
    price: { src: '/assets/audio/ai-call-price.mp3', cues: [[0, 'Обычно это дешевле классической съёмки.'], [2.96, 'Точную цену считаем после короткого брифа: на неё влияют объём, формат и ручная доработка.'], [10.22, 'Ориентир можно получить в калькуляторе ниже на этой странице.']] },
    time: { src: '/assets/audio/ai-call-time.mp3', cues: [[0, 'В среднем около недели от брифа до готового результата.'], [4.17, 'Генерация и отбор занимают дни, а не недели.'], [7.91, 'Если срочно, можно ускорить до двух-трёх рабочих дней.']] },
    rights: { src: '/assets/audio/ai-call-rights.mp3', cues: [[0, 'Да, можно.'], [0.85, 'Мы работаем с инструментами, условия которых допускают коммерческое применение, и обсуждаем это на старте проекта,'], [7.74, 'чтобы вы были уверены в результате.']] },
  };
  let track = null, raf = 0;
  const meter = aiMeter(audio);
  const keyOf = () => Object.keys(TRACKS).find((k) => TRACKS[k] === track);
  const sync = () => {
    const on = !audio.paused;
    root.dataset.state = on ? 'playing' : (track ? 'paused' : 'idle');
    orb.setAttribute('aria-pressed', String(on));
    const k = on && track ? keyOf() : null;
    qs.forEach((q) => q.setAttribute('aria-pressed', String(q.dataset.aiQ === k)));
  };
  // Субтитры — в одну строку: фразы режем на куски ≤ ~36 знаков, время делим пропорционально длине
  const HINT = cap.textContent;
  const chunked = new Map();
  const chunksOf = (t) => {
    if (chunked.has(t)) return chunked.get(t);
    const out = [];
    t.cues.forEach(([at, line], i) => {
      const end = i + 1 < t.cues.length ? t.cues[i + 1][0] : (audio.duration || at + line.length * 0.07);
      const parts = []; let cur = '';
      line.split(' ').forEach((w) => {
        const next = cur ? cur + ' ' + w : w;
        if (next.length > 36 && cur) { parts.push(cur); cur = w; }
        else { cur = next; if (/[,:;]$/.test(w) && cur.length > 18) { parts.push(cur); cur = ''; } }
      });
      if (cur) parts.push(cur);
      // короткий хвост («монтаж.») приклеиваем к предыдущему куску
      if (parts.length > 1 && parts[parts.length - 1].length < 14 && (parts[parts.length - 2] + ' ' + parts[parts.length - 1]).length <= 42) {
        parts.splice(-2, 2, parts[parts.length - 2] + ' ' + parts[parts.length - 1]);
      }
      const total = parts.reduce((n, x) => n + x.length, 0);
      let t0 = at;
      parts.forEach((x) => { out.push([t0, x]); t0 += (end - at) * x.length / total; });
    });
    if (audio.duration) chunked.set(t, out);
    return out;
  };
  const showCue = () => {
    if (!track) return;
    const list = chunksOf(track);
    let text = list[0][1];
    list.forEach(([at, line]) => { if (audio.currentTime >= at) text = line; });
    if (cap.textContent !== text) cap.textContent = text;
  };
  const resetViz = () => { orb.style.setProperty('--lvl', '0'); bars.forEach((b) => b.style.setProperty('--h', '0')); };
  const loop = () => {
    raf = 0;
    if (audio.paused) { resetViz(); return; }
    if (!aiStill()) {
      const d = meter();
      if (d) {
        let sum = 0; for (let i = 2; i < 48; i++) sum += d[i];
        orb.style.setProperty('--lvl', Math.min(1, sum / 46 / 150).toFixed(3));
        bars.forEach((b, i) => b.style.setProperty('--h', (d[3 + i * 5] / 255).toFixed(3)));
      }
    } else {
      orb.style.setProperty('--lvl', '0.25');
    }
    raf = requestAnimationFrame(loop);
  };
  const play = (key) => {
    meter.prime();
    if (errBox) errBox.textContent = '';
    const t = TRACKS[key];
    if (track !== t) { track = t; audio.src = t.src; }
    else if (audio.ended) audio.currentTime = 0;
    const p = audio.play();
    if (p && p.catch) p.catch(() => {
      sync();
      const msg = 'Не удалось включить звук. Проверьте громкость и попробуйте ещё раз.';
      cap.textContent = msg; if (errBox) errBox.textContent = msg;
    });
  };
  // Круг: ▶ — рассказ Ады (или продолжить начатый ответ), ⏸ — пауза
  orb.addEventListener('click', () => {
    if (!audio.paused) { audio.pause(); return; }
    play(!track || audio.ended ? 'intro' : keyOf());
  });
  qs.forEach((q) => q.addEventListener('click', () => {
    if (track === TRACKS[q.dataset.aiQ] && !audio.paused) { audio.pause(); return; }
    play(q.dataset.aiQ);
  }));
  audio.addEventListener('play', () => { sync(); showCue(); if (!raf) raf = requestAnimationFrame(loop); });
  audio.addEventListener('pause', sync);
  audio.addEventListener('timeupdate', showCue);
  audio.addEventListener('ended', () => { cap.textContent = HINT; resetViz(); sync(); });
  sync();
}

// Вкладки форматов (WAI-ARIA Tabs: стрелки, Home/End, автоматическая активация)
function initAiFormats() {
  const list = document.querySelector('.ai-fmt__tabs');
  if (!list) return;
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const select = (tab, focus) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
    if (list.scrollWidth > list.clientWidth) list.scrollTo({ left: tab.offsetLeft - 16, behavior: aiStill() ? 'auto' : 'smooth' });
    // уходя со вкладки «Голос» — остановить демо
    const va = document.getElementById('aiVoiceAudio');
    if (va && tab.id !== 'fmtTab-voice' && !va.paused) va.pause();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (e) => {
      let n = null;
      if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
      else if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
      else if (e.key === 'Home') n = tabs[0];
      else if (e.key === 'End') n = tabs[tabs.length - 1];
      if (n) { e.preventDefault(); select(n, true); }
    });
  });
  select(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0]);
}

// Демо озвучки: пять жанров дикторов (реклама, радио, трейлер, автоответчик, документальное) × RU / EN.
// Полоски-«волна» показывают, сколько проиграно; у каждого жанра свой рисунок волны.
function initAiVoiceDemo() {
  const root = document.getElementById('aiVoiceDemo');
  if (!root) return;
  const audio = root.querySelector('#aiVoiceAudio');
  const play = root.querySelector('#aiVoicePlay');
  const text = root.querySelector('#aiVoiceText');
  const kicker = root.querySelector('#aiVoiceKicker');
  const barsBox = root.querySelector('#aiVoiceBars');
  const langs = [...root.querySelectorAll('[data-lang]')];
  const styles = [...root.querySelectorAll('[data-style]')];
  const A = '../assets/audio/';
  // seed — рисунок волны: трейлер с паузами, радио плотное, телефон ровный
  const V = {
    ad: { name: 'Реклама', who: 'тёплый голос', seed: [1.7, 0.45, 0.25], ru: [A + 'ai-demo-ru.mp3', 12, 'Утро начинается с запаха свежей обжарки. Кофейня „Зерно“: капучино на овсяном и круассан за 290 рублей. До десяти утра. Заходите.'],
      en: [A + 'ai-demo-en.mp3', 11, 'Mornings start with the smell of fresh roast. Zerno coffee house: an oat cappuccino and a croissant for 290 roubles. Until ten a.m. Drop by.'] },
    radio: { name: 'Радиоэфир', who: 'утренний ведущий', seed: [2.3, 0.9, 0.45], ru: [A + 'ai-voice-radio-ru.mp3', 10, 'Доброе утро! На часах восемь, на дорогах пробки, а в эфире голос, которого вчера ещё не было. Его собрали в студии ADERVIS из обычного текста. Оставайтесь с нами!'],
      en: [A + 'ai-voice-radio-en.mp3', 11, 'Good morning! It’s eight o’clock, traffic is crawling, and on air is a voice that didn’t exist yesterday. ADERVIS built it from plain text. Stay tuned!'] },
    film: { name: 'Трейлер', who: 'низкий голос с паузами', seed: [0.9, 0.21, 0.08], ru: [A + 'ai-voice-film-ru.mp3', 22, 'В мире, где каждый ролик нужен ещё вчера… а диктор занят до пятницы… одна студия нашла другой путь. ADERVIS. Голос, рождённый из текста. Скоро на ваших экранах.'],
      en: [A + 'ai-voice-film-en.mp3', 22, 'In a world where every video was due yesterday… and the voice actor is booked till Friday… one studio found another way. ADERVIS. A voice born from text. Coming soon.'] },
    phone: { name: 'Автоответчик', who: 'голос в трубке', seed: [3.1, 1.3, 0.6], ru: [A + 'ai-voice-phone-ru.mp3', 16, 'Здравствуйте! Вы позвонили в студию ADERVIS. Чтобы заказать ролик, нажмите один. Чтобы узнать, человек ли с вами говорит, нажмите два. Или просто оставайтесь на линии: я никуда не тороплюсь.'],
      en: [A + 'ai-voice-phone-en.mp3', 16, 'Hello! You’ve reached ADERVIS studio. To order a video, press one. To find out whether you’re talking to a human, press two. Or just stay on the line. I’m in no hurry.'] },
    doc: { name: 'За кадром', who: 'документальное кино', seed: [1.2, 0.33, 0.18], ru: [A + 'ai-voice-doc-ru.mp3', 16, 'Целый период в истории Земли назван в честь Перми. Почти триста миллионов лет назад здесь плескалось тёплое море. А сегодня его раковины находят прямо в уральском камне.'],
      en: [A + 'ai-voice-doc-en.mp3', 15, 'An entire chapter of Earth’s history is named after Perm. Nearly three hundred million years ago, a warm sea splashed here. And today, its shells are found right inside Ural stone.'] },
  };
  let cur = 'ad', lang = 'ru';
  const N = 48;
  for (let i = 0; i < N; i++) barsBox.appendChild(document.createElement('i'));
  const bars = [...barsBox.children];
  const shape = (seed) => bars.forEach((b, i) => {
    const h = 0.2 + 0.8 * Math.abs(Math.sin(i * seed[0]) * Math.cos(i * seed[1]) + seed[2] * Math.sin(i * 0.31));
    b.style.height = Math.round(8 + Math.min(1, h) * 36) + 'px';
  });
  const paint = () => {
    const k = audio.duration ? audio.currentTime / audio.duration : 0;
    const on = Math.round(k * N);
    bars.forEach((b, i) => b.classList.toggle('is-on', i < on));
  };
  const apply = (autoplay) => {
    const v = V[cur], c = v[lang];
    const wasPlaying = !audio.paused;
    audio.pause(); audio.src = c[0]; audio.load();
    styles.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === cur)));
    langs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    text.textContent = '«' + c[2] + '»'; text.lang = lang;
    kicker.textContent = `${v.name} · ${v.who}, ${c[1]} с`;
    root.dataset.style = cur;
    play.setAttribute('aria-label', `Слушать: ${v.name.toLowerCase()}, ${lang === 'ru' ? 'на русском' : 'на английском'}`);
    shape(v.seed); paint();
    if (wasPlaying || autoplay) audio.play().catch(() => {});
  };
  langs.forEach((b) => b.addEventListener('click', () => { lang = b.dataset.lang; apply(false); }));
  // выбор жанра — сразу слушаем: это и есть демо
  styles.forEach((b) => b.addEventListener('click', () => { cur = b.dataset.style; apply(true); }));
  shape(V[cur].seed);
  play.addEventListener('click', () => {
    if (audio.paused) { if (audio.ended) audio.currentTime = 0; audio.play().catch(() => {}); }
    else audio.pause();
  });
  const st = () => { play.classList.toggle('is-playing', !audio.paused); play.setAttribute('aria-pressed', String(!audio.paused)); };
  audio.addEventListener('play', st);
  audio.addEventListener('pause', st);
  audio.addEventListener('timeupdate', paint);
  audio.addEventListener('ended', st);
}

// CRM-баннер на главной: промо-ролик. Пока блок на экране — тихий повтор (кнопка паузы рядом,
// WCAG 2.2.2); вне экрана — пауза. «Смотреть со звуком» — с начала, с голосом, субтитрами
// и обычными кнопками плеера. При «Остановить анимацию» сам ролик не запускается.
function initPfVideo() {
  const wrap = document.querySelector('.pf-vid');
  const v = document.getElementById('pfVideo');
  const sound = document.getElementById('pfVidSound');
  const toggle = document.getElementById('pfVidToggle');
  if (!wrap || !v || !sound || !toggle) return;
  let userPaused = false, inView = false, soundMode = false;
  const sync = () => {
    const paused = v.paused;
    wrap.classList.toggle('is-paused', paused);
    toggle.setAttribute('aria-pressed', String(paused));
  };
  const preview = () => {
    if (soundMode || userPaused || !inView || aiStill()) return;
    v.muted = true;
    const p = v.play(); if (p && p.catch) p.catch(() => {});
  };
  const captions = (on) => { if (v.textTracks && v.textTracks[0]) v.textTracks[0].mode = on ? 'showing' : 'hidden'; };
  captions(false);
  ['play', 'pause'].forEach((ev) => v.addEventListener(ev, sync));
  toggle.addEventListener('click', () => {
    if (v.paused) { userPaused = false; v.muted = true; v.play().catch(() => {}); }
    else { userPaused = true; v.pause(); }
  });
  sound.addEventListener('click', () => {
    soundMode = true; wrap.classList.add('is-sound');
    v.loop = false; v.muted = false; v.controls = true; v.currentTime = 0;
    captions(true);
    v.play().catch(() => {});
    v.focus();
  });
  v.addEventListener('ended', () => {
    if (!soundMode) return;
    soundMode = false; userPaused = true;
    wrap.classList.remove('is-sound');
    const had = document.activeElement === v || document.activeElement === document.body;
    v.controls = false; v.muted = true; v.loop = true; captions(false);
    sync(); if (had) sound.focus();
  });
  document.addEventListener('adervis:motion', () => { if (aiStill() && !soundMode) v.pause(); else preview(); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      inView = entries.some((e) => e.isIntersecting);
      if (inView) preview(); else if (!soundMode) v.pause();
    }, { threshold: 0.4 }).observe(wrap);
  }
  sync();
}

// /crm/: экраны программы — вкладками (WAI-ARIA Tabs). Без JS остаётся зигзаг из четырёх блоков.
function initProShotsTabs() {
  const box = document.getElementById('proShots');
  if (!box) return;
  const shots = [...box.querySelectorAll('.pro-shot')];
  if (shots.length < 2) return;
  const list = document.createElement('div');
  list.className = 'pro-tabs'; list.setAttribute('role', 'tablist'); list.setAttribute('aria-label', 'Экраны программы');
  const tabs = shots.map((shot, i) => {
    const label = (shot.querySelector('.pro-shot__eyebrow') || {}).textContent || ('Экран ' + (i + 1));
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pro-tab'; b.id = 'proTab' + i; b.textContent = label.trim();
    b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'proShot' + i);
    shot.id = 'proShot' + i; shot.setAttribute('role', 'tabpanel'); shot.setAttribute('aria-labelledby', b.id); shot.tabIndex = 0;
    shot.classList.add('is-visible');
    list.appendChild(b);
    return b;
  });
  const select = (i, focus) => {
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; shots[k].hidden = k !== i; });
    if (focus) tabs[i].focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(i));
    t.addEventListener('keydown', (e) => {
      const n = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
      if (n >= 0) { e.preventDefault(); select(n, true); }
    });
  });
  box.parentNode.insertBefore(list, box);
  box.classList.add('is-tabs');
  select(0);
}

// Чек-лист на главной: пункты оглавления (на экранах шире 560px) становятся кнопками —
// лист справа показывает настоящие пункты выбранного раздела. Без JS — обычный список.
function initLeadSheet() {
  const toc = document.querySelector('.lm2__toc');
  const title = document.getElementById('lmSecTitle');
  const list = document.getElementById('lmItems');
  const page = document.getElementById('lmPage');
  const sheet = document.getElementById('lmSheet');
  if (!toc || !title || !list || !window.matchMedia('(min-width: 561px)').matches) return;
  const SECTIONS = [
    ['1. Что решить до обращения', ['Цель, а не формат', 'Где и как будет использоваться', 'Одно главное сообщение', 'Дедлайн с привязкой к событию', 'Кто принимает работу']],
    ['2. Что приложить к заявке', ['2–3 референса', 'Антиреференсы', 'Бренд-материалы', 'Фактура', 'Ограничения']],
    ['3. Как думать о бюджете', ['Назовите вилку бюджета', 'Что влияет на цену', 'Разделяйте «надо» и «хочется»', 'Один подрядчик на несколько задач']],
    ['4. Сроки и этапы', ['Этапы прописаны в смете', 'Число кругов правок', 'Концепт до производства', 'Буфер на согласование']],
    ['5. Как принимать работу', ['Сверка с целью и ТЗ', 'Правки одним списком', 'Выходные форматы', 'Исходники и права']],
    ['6. Красные флаги подрядчика', ['Точная цена «за минуту» без вопросов', 'Нет сметы и договора', 'Нет этапов и лимита правок', '«Всё, сразу, дёшево и срочно»']],
  ];
  const items = [...toc.children];
  let cur = 0;
  const show = (i) => {
    if (i === cur && title.textContent === SECTIONS[i][0]) return;
    cur = i;
    sheet.classList.remove('is-swap'); void sheet.offsetWidth; sheet.classList.add('is-swap');
    title.textContent = SECTIONS[i][0];
    list.innerHTML = SECTIONS[i][1].map((t, k) => '<li' + (k < 2 ? ' class="is-on"' : '') + '>' + t + '</li>').join('');
    if (page) page.textContent = (i + 1) + ' / ' + SECTIONS.length;
    btns.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  };
  const btns = items.map((li, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lm2__toc-btn'; b.textContent = li.textContent.trim();
    b.setAttribute('aria-pressed', String(i === 0)); b.setAttribute('aria-controls', 'lmSheet');
    li.textContent = ''; li.appendChild(b);
    b.addEventListener('click', () => show(i));
    if (window.matchMedia('(hover: hover)').matches) b.addEventListener('mouseenter', () => show(i));
    return b;
  });
  toc.classList.add('is-interactive');
}

// Лента логотипов под первым экраном: её можно тянуть мышью и пальцем, как ленту в подвале
// (пауза при наведении — в CSS, остановка — общим переключателем «Остановить анимацию»)
function initHeroTickerPause() {
  const box = document.querySelector('.hero-clients');
  if (box) initTickerDrag(box);
}

// Видео YouTube по нажатию: до клика — обложка (блок не пустой, если YouTube недоступен,
// и страница грузится быстрее). После клика фокус переходит на плеер.
function initYtLite() {
  document.querySelectorAll('.yt-lite[data-yt]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const f = document.createElement('iframe');
      f.src = 'https://www.youtube.com/embed/' + btn.dataset.yt + '?rel=0&modestbranding=1&autoplay=1';
      f.title = btn.dataset.title || 'Видео';
      f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      f.allowFullscreen = true;
      f.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; border:0;';
      btn.replaceWith(f);
      f.focus();
    });
  });
}

// Озвучка кнопки ▶ в шапке: текст и тайминги субтитров (секунды) по страницам
const VOICE_PAGES = {
 "home": {
  "label": "Послушать о студии, 14 секунд",
  "cues": [
   [
    0,
    "Привет! Это ADERVIS, продакшн-студия из Перми."
   ],
   [
    3.65,
    "Снимаем видео, делаем дизайн, фото и контент на нейросетях, всё в одной команде."
   ],
   [
    10.3,
    "Напишите нам, обсудим задачу и предложим формат."
   ]
  ]
 },
 "ai": {
  "label": "Послушать о направлении ИИ-контент, 20 секунд",
  "cues": [
   [
    0,
    "Привет! Это ADERVIS, направление ИИ-контента."
   ],
   [
    3.81,
    "Кстати, этот голос тоже создан нейросетью."
   ],
   [
    6.22,
    "Делаем изображения, видео, озвучку и тексты на нейросетях, а потом дорабатываем руками: цвет, композицию, монтаж."
   ],
   [
    15.16,
    "Там, где важны объём и скорость, это экономит недели."
   ],
   [
    18.48,
    "Напишите нам, обсудим задачу."
   ]
  ]
 },
 "video": {
  "label": "Послушать о видеопродакшне, 16 секунд",
  "cues": [
   [
    0,
    "Привет! Это ADERVIS, видеопродакшн из Перми."
   ],
   [
    3.78,
    "Делаем видео под ключ: сценарий, съёмка, монтаж и анимация."
   ],
   [
    8.61,
    "Рекламные ролики, фильмы о компании и съёмка мероприятий."
   ],
   [
    13.01,
    "Напишите нам, обсудим задачу и предложим формат."
   ]
  ]
 },
 "design": {
  "label": "Послушать о дизайне и брендинге, 16 секунд",
  "cues": [
   [
    0,
    "Привет! Это ADERVIS, дизайн и брендинг."
   ],
   [
    3.43,
    "Разрабатываем логотип, фирменный стиль и брендбук, а ещё полиграфию и упаковку."
   ],
   [
    9.77,
    "Собираем систему, по которой бренд узнают с первого взгляда."
   ],
   [
    13.75,
    "Напишите нам, обсудим задачу."
   ]
  ]
 },
 "photo": {
  "label": "Послушать о фотопродакшне, 15 секунд",
  "cues": [
   [
    0,
    "Привет! Это ADERVIS, фотопродакшн."
   ],
   [
    3.27,
    "Снимаем товары для каталогов и маркетплейсов, мероприятия, команду и контент для соцсетей."
   ],
   [
    9.83,
    "Ретушь и цветокоррекция уже в комплекте."
   ],
   [
    13.68,
    "Напишите нам, обсудим съёмку."
   ]
  ]
 }
};

function initVoiceHello(headerRoot) {
  const btn = headerRoot.querySelector("#voiceToggle");
  const audio = headerRoot.querySelector("#voiceAudio");
  const cap = headerRoot.querySelector("#voiceCaption");
  if (!btn || !audio || !cap) return;
  // У каждой страницы услуги своя озвучка; на остальных — общий рассказ о студии
  const page = (location.pathname.replace(/index\.html$/, "").match(/^\/(ai|video|design|photo)\/$/) || [])[1];
  const V = (page && VOICE_PAGES[page]) || VOICE_PAGES.home;
  const CUES = V.cues;
  const FULL = CUES.map(c => c[1]).join(" ");
  if (page) {
    audio.src = "/assets/audio/voice-" + page + ".mp3";
    btn.setAttribute("aria-label", V.label);
    btn.setAttribute("title", V.label.replace(/, \d+ секунд\S*$/, ""));
    const tr = headerRoot.querySelector("#voiceTranscript");
    if (tr) tr.textContent = "Текст: " + FULL;
  }
  const wrap = btn.closest(".voice-hello");
  const setState = (playing) => {
    btn.setAttribute("aria-pressed", String(playing));
    btn.classList.toggle("is-playing", playing);
  };
  const showCue = () => {
    const t = audio.currentTime;
    let text = CUES[0][1];
    CUES.forEach(([at, line]) => { if (t >= at) text = line; });
    if (cap.textContent !== text) cap.textContent = text;
    const d = audio.duration || 14;
    btn.style.setProperty("--p", String(Math.min(1, t / d)));
  };
  // Пузырь не исчезает сам (WCAG 1.2.1: текст читается в своём темпе) —
  // закрывается по Escape, клику мимо или когда фокус уходит с кнопки
  // Закрыть субтитры: касание/клик в любом месте (и по самому пузырю), Escape.
  // Голос при этом не останавливается — пауза только кнопкой.
  const close = () => { cap.hidden = true; };
  btn.addEventListener("click", () => {
    if (audio.paused) {
      if (audio.ended || audio.currentTime >= (audio.duration || 99) - 0.05) audio.currentTime = 0;
      cap.hidden = false;
      const p = audio.play();
      if (p && p.catch) p.catch(() => { setState(false); cap.hidden = true; });
      setState(true);
      showCue();
    } else {
      audio.pause();
    }
  });
  audio.addEventListener("timeupdate", () => { if (!audio.paused) showCue(); });
  audio.addEventListener("pause", () => setState(false));
  audio.addEventListener("ended", () => {
    setState(false); btn.style.setProperty("--p", "0");
    cap.textContent = FULL;            // после окончания — весь текст
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !cap.hidden) close(); });
  // pointerdown, а не click: в iOS Safari click по «пустому» месту страницы не приходит
  // Закрываем касанием/кликом, но не на старте прокрутки: сдвиг > 10px — это скролл
  let down = null;
  document.addEventListener("pointerdown", (e) => { down = cap.hidden ? null : { x: e.clientX, y: e.clientY, sy: scrollY }; }, true);
  document.addEventListener("pointerup", (e) => {
    if (!down || cap.hidden || btn.contains(e.target)) { down = null; return; }
    const moved = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 10 || Math.abs(scrollY - down.sy) > 4;
    down = null;
    if (!moved) close();
  }, true);
}

// Выпадающие меню шапки на десктопе: открываются по наведению и фокусу (CSS).
// Здесь — состояние для экранного диктора (aria-expanded) и закрытие по Escape
// (WCAG 1.4.13): класс is-dismissed прячет меню, пока курсор/фокус не уйдут.
function initDesktopDropdowns(headerRoot) {
  const isMobile = () => window.innerWidth <= 860;
  headerRoot.querySelectorAll(".pill-nav__dropdown").forEach(dropdown => {
    const trigger = dropdown.querySelector("[aria-expanded]");
    if (!trigger) return;
    const setExpanded = (v) => { if (!isMobile()) trigger.setAttribute("aria-expanded", String(v)); };
    dropdown.addEventListener("mouseenter", () => { if (!dropdown.classList.contains("is-dismissed")) setExpanded(true); });
    dropdown.addEventListener("mouseleave", () => {
      dropdown.classList.remove("is-dismissed");
      if (!dropdown.contains(document.activeElement)) setExpanded(false);
    });
    dropdown.addEventListener("focusin", () => { if (!dropdown.classList.contains("is-dismissed")) setExpanded(true); });
    dropdown.addEventListener("focusout", (e) => {
      if (!dropdown.contains(e.relatedTarget)) { dropdown.classList.remove("is-dismissed"); setExpanded(false); }
    });
    dropdown.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || isMobile()) return;
      dropdown.classList.add("is-dismissed");
      setExpanded(false);
      trigger.focus();
    });
    // Кнопка (ADERVIS PLATFORM) после Escape снова открывает меню по Enter/клику
    trigger.addEventListener("click", () => {
      if (isMobile()) return;
      if (dropdown.classList.contains("is-dismissed")) { dropdown.classList.remove("is-dismissed"); setExpanded(true); }
    });
  });
}

// Переключатель тёмной/светлой темы — синхронизирует data-theme на <html> и кнопку в шапке
function initThemeToggle(headerRoot) {
  const btn = headerRoot && headerRoot.querySelector("#themeToggle");
  if (!btn) return;

  const html = document.documentElement;

  // На мобильных (≤860px) .site-header всегда тёмный — background с !important,
  // фикс containing-block для backdrop-filter выезжающей панели (style.css).
  // Тёмный логотип (logoB.svg) на нём нечитаем независимо от темы сайта, поэтому
  // в шапке на мобильных всегда показываем светлый/золотой logo.svg. Футер фон
  // реально меняется вместе с темой — его логотип просто следует теме напрямую.
  const mobileHeaderQuery = window.matchMedia("(max-width: 860px)");

  const swapLogo = (id, src) => {
    const logo = document.getElementById(id);
    if (logo && src) logo.src = src.startsWith("/") ? rootPath + src.slice(1) : src;
  };

  const updateLogos = (theme) => {
    const headerLogo = document.getElementById("siteLogo");
    if (headerLogo) {
      swapLogo("siteLogo", (theme === "light" && !mobileHeaderQuery.matches) ? headerLogo.dataset.light : headerLogo.dataset.dark);
    }
    const footerLogo = document.getElementById("footerLogo");
    if (footerLogo) {
      swapLogo("footerLogo", theme === "light" ? footerLogo.dataset.light : footerLogo.dataset.dark);
    }
  };

  const applyTheme = (theme) => {
    html.setAttribute("data-theme", theme);
    localStorage.setItem("adervis-theme", theme);
    btn.setAttribute("aria-label", theme === "dark" ? "Светлая тема" : "Тёмная тема");
    updateLogos(theme);
    // Аддитивный хук: страницы с embedded-контентом на другом origin (сейчас —
    // /crm/smeta/ со встроенным калькулятором Adervis CRM) не могут читать
    // localStorage хоста изнутри iframe и узнают смену темы только так —
    // слушают этот event и пересылают тему через postMessage. На страницах без
    // такого встроенного контента событие просто некому слушать, издержек нет.
    document.dispatchEvent(new CustomEvent("adervis:theme-change", { detail: { theme } }));
  };

  // Применяем сохранённую или системную тему (может быть уже выставлена anti-flash скриптом)
  const stored = localStorage.getItem("adervis-theme");
  const sys = window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  applyTheme(stored || sys);

  // Пересчёт при пересечении мобильного брейкпоинта (ресайз окна/поворот экрана)
  mobileHeaderQuery.addEventListener("change", () => updateLogos(html.getAttribute("data-theme")));

  btn.addEventListener("click", () => {
    const next = html.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    // Плавная анимация кнопки
    btn.style.transform = "scale(0.88)";
    setTimeout(() => { btn.style.transform = ""; }, 120);
  });
}

// Шапка получает более плотный фон и тень при прокрутке — «всплывает» поверх контента (DESIGN.md §9)
function initFloatingHeader(headerRoot) {
  const header = headerRoot && headerRoot.querySelector(".site-header");
  if (!header) return;

  const onScroll = () => {
    header.classList.toggle("is-scrolled", window.scrollY > 48);
  };

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

// Мобильный бургер + dropdown-кнопки в pill-nav
function initMobileNav(headerRoot) {
  if (!headerRoot) return;

  const toggle   = headerRoot.querySelector("#navToggle");
  const nav      = headerRoot.querySelector("#siteNav");
  const backdrop = document.getElementById("navBackdrop");
  if (!toggle || !nav || !backdrop) return;

  const isMobile = () => window.innerWidth <= 860;

  // На мобильном закрытое меню анимируется через opacity — без inert его пункты
  // остаются в порядке табуляции, будучи полностью невидимыми (WCAG 2.1.1/2.4.7)
  nav.inert = isMobile();

  // Пока открытое мобильное меню — полноэкранный оверлей, остальной контент
  // страницы (main, footer, кнопка "наверх" и т.п.) должен быть недоступен
  // табом — иначе фокус после последнего пункта меню уходит в невидимый
  // контент позади оверлея (WCAG 2.4.3)
  const setRestOfPageInert = (makeInert) => {
    Array.from(document.body.children).forEach((el) => {
      if (el === headerRoot) return;
      el.inert = makeInert;
    });
  };

  const setOpen = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
    nav.classList.toggle("is-open", open);
    nav.inert = isMobile() && !open;
    setRestOfPageInert(isMobile() && open);
    // логотип и переключатель темы закрыты панелью меню — убираем их из таб-порядка
    headerRoot.querySelectorAll(".site-header__logo, #themeToggle").forEach(el => { el.inert = isMobile() && open; });
    backdrop.classList.toggle("is-visible", open);
    document.body.classList.toggle("nav-open", open);
    if (!open) {
      // Закрываем все аккордеоны при закрытии меню
      headerRoot.querySelectorAll(".pill-nav__dropdown.is-open").forEach(d => {
        d.classList.remove("is-open");
        const b = d.querySelector("[aria-expanded]");
        if (b) b.setAttribute("aria-expanded", "false");
      });
    }
  };

  toggle.addEventListener("click", () => setOpen(toggle.getAttribute("aria-expanded") !== "true"));
  backdrop.addEventListener("click", () => { setOpen(false); toggle.focus(); });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      toggle.focus();
    }
  });
  window.addEventListener("resize", () => {
    if (!isMobile()) { setOpen(false); setRestOfPageInert(false); }
    nav.inert = isMobile() && !nav.classList.contains("is-open");
  });

  // Закрываем при клике на обычную ссылку (не дропдаун-триггер)
  nav.addEventListener("click", (e) => {
    const link = e.target.closest("a");
    if (link && !link.classList.contains("pill-nav__link--drop") && isMobile()) {
      setOpen(false);
    }
  });

  // Аккордеон: dropdown-кнопки на мобильном
  headerRoot.querySelectorAll(".pill-nav__dropdown").forEach(dropdown => {
    const btn = dropdown.querySelector(".pill-nav__link--drop");
    if (!btn) return;
    btn.addEventListener("click", (e) => {
      if (isMobile()) {
        e.preventDefault();
        const isOpen = dropdown.classList.toggle("is-open");
        btn.setAttribute("aria-expanded", String(isOpen));
        // Закрываем другие открытые аккордеоны
        headerRoot.querySelectorAll(".pill-nav__dropdown.is-open").forEach(d => {
          if (d !== dropdown) {
            d.classList.remove("is-open");
            const b = d.querySelector("[aria-expanded]");
            if (b) b.setAttribute("aria-expanded", "false");
          }
        });
      }
    });
  });

  // Закрыть дропдауны при клике вне (десктоп)
  document.addEventListener("click", (e) => {
    if (!isMobile() && !e.target.closest(".pill-nav__dropdown")) {
      headerRoot.querySelectorAll(".pill-nav__dropdown.is-open").forEach(d => {
        d.classList.remove("is-open");
        const b = d.querySelector("[aria-expanded]");
        if (b) b.setAttribute("aria-expanded", "false");
      });
    }
  });
}

// Кнопка «наверх» — появляется после прокрутки и плавно возвращает к началу страницы
function initBackToTop(footerRoot) {
  const button = footerRoot && footerRoot.querySelector("#toTop");
  if (!button) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // На телефоне кнопка закрывала содержимое в углу экрана (стрелки слайдеров и т.п.):
  // там показываем её только при прокрутке вверх — когда человек и ищет путь наверх
  const narrow = window.matchMedia("(max-width: 760px)");
  let lastY = window.scrollY;
  const onScroll = () => {
    const y = window.scrollY, dy = y - lastY;
    if (!narrow.matches) { button.classList.toggle("is-visible", y > 480); lastY = y; return; }
    if (Math.abs(dy) < 4) return;
    button.classList.toggle("is-visible", y > 480 && dy < 0);
    lastY = y;
  };


  button.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? "auto" : "smooth" });
  });

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

// Баннер согласия на cookie/Яндекс.Метрику — показывается один раз,
// пока пользователь не нажмёт «Принимаю» (флаг живёт в localStorage).
function initCookieBanner(footerRoot) {
  const banner = footerRoot && footerRoot.querySelector("#cookieBanner");
  const accept = footerRoot && footerRoot.querySelector("#cookieBannerAccept");
  if (!banner || !accept) return;

  const STORAGE_KEY = "adervis-cookie-consent";
  if (localStorage.getItem(STORAGE_KEY) === "accepted") return;

  banner.hidden = false;
  accept.addEventListener("click", () => {
    localStorage.setItem(STORAGE_KEY, "accepted");
    banner.hidden = true;
    const main = document.getElementById("main-content");
    if (main) { if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1"); main.focus({ preventScroll: true }); }
  });
}

// FAQ-блок (fvs): на мобильном правая панель-картинка прячется (CSS), а сюда
// клонируем иллюстрацию каждого вопроса прямо в его тело — под ответом, целиком.
function initFvsInlineImages() {
  document.querySelectorAll(".fvs-grid").forEach(function (grid) {
    var items  = grid.querySelectorAll(".fvs-item");
    var slides = grid.querySelectorAll(".fvs-slide");
    if (!items.length || !slides.length) return;
    items.forEach(function (item, i) {
      var slide = slides[i];
      if (!slide) return;
      var media = slide.querySelector("picture") || slide.querySelector("img");
      var inner = item.querySelector(".fvs-body-inner");
      if (!media || !inner || inner.querySelector(".fvs-inline-img")) return;
      var wrap = document.createElement("div");
      wrap.className = "fvs-inline-img";
      wrap.setAttribute("aria-hidden", "true");
      wrap.appendChild(media.cloneNode(true));
      inner.appendChild(wrap);
    });
  });
}

// Плавное появление секций и карточек при попадании во вьюпорт (DESIGN.md §7)
function initScrollReveal() {
  const targets = document.querySelectorAll(".reveal");
  if (!targets.length) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReducedMotion) {
    targets.forEach(el => el.classList.add("is-visible"));
    return;
  }

  // Появляется, как только край блока зашёл на экран (раньше ждали 15 % площади — высокий блок
  // на телефоне долго висел пустым местом)
  const pending = new Set(targets);
  const show = (el) => { el.classList.add("is-visible"); pending.delete(el); observer.unobserve(el); };
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => { if (entry.isIntersecting) show(entry.target); });
  }, { threshold: 0, rootMargin: "0px 0px -40px 0px" });
  targets.forEach(el => observer.observe(el));

  // Подстраховка: быстрый флик пальцем или переход по якорю проскакивают блок за один кадр,
  // наблюдатель пересечения не видит — показываем всё, что уже выше низа экрана
  let ticking = false;
  const sweep = () => {
    ticking = false;
    const limit = window.innerHeight;
    pending.forEach(el => { if (el.getBoundingClientRect().top < limit) show(el); });
    if (!pending.size) window.removeEventListener("scroll", onScroll);
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(sweep); } };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("load", sweep);
}

// Калькулятор стоимости видео (страница /video) — три шага вместо одной формы:
// параметры → опции → контакты. Так пользователь не просто видит цифру и уходит,
// а оставляет заявку «по пути» — письмо собирает все данные расчёта, без бэкенда
function initVideoCalculator() {
  const form = document.getElementById("videoCalc");
  if (!form) return;

  const formatSelect = form.querySelector('[data-role="format"]');
  const lengthSelect = form.querySelector('[data-role="length"]');
  const checkboxes = form.querySelectorAll('.calc-options input[type="checkbox"]');
  const resultEl = form.querySelector('[data-role="result"]');
  const formatPrice = new Intl.NumberFormat("ru-RU");

  const steps = Array.from(form.querySelectorAll(".calc-step"));
  const dots = Array.from(form.querySelectorAll(".calc-progress-step"));
  const backBtn = form.querySelector('[data-calc-action="back"]');
  const nextBtn = form.querySelector('[data-calc-action="next"]');
  const submitBtn = form.querySelector('[data-calc-action="submit"]');
  const lastStep = steps.length;
  let current = 1;

  // Вилка вокруг расчётного центра — честно показываем «от» и «до», а не точную цифру
  const calculate = () => {
    const base = Number(formatSelect.selectedOptions[0].dataset.base);
    const mult = Number(lengthSelect.selectedOptions[0].dataset.mult);
    let addOns = 0;
    checkboxes.forEach(box => { if (box.checked) addOns += Number(box.dataset.add); });

    const center = base * mult + addOns;
    // data-min — цена «от», которую обещаем на страницах: ниже неё калькулятор не опускается
    const floor = Number(formatSelect.selectedOptions[0].dataset.min) || 0;
    const low = Math.max(floor + (floor ? addOns : 0), Math.round((center * 0.85) / 1000) * 1000);
    const high = Math.max(Math.round((low * 1.2) / 1000) * 1000, Math.round((center * 1.2) / 1000) * 1000);

    resultEl.textContent = `от ${formatPrice.format(low)} до ${formatPrice.format(high)} ₽`;
    return { low, high };
  };

  const showStep = (n) => {
    current = n;
    steps.forEach(step => step.classList.toggle("is-active", Number(step.dataset.step) === n));
    dots.forEach((dot, i) => {
      dot.classList.toggle("is-active", i + 1 === n);
      dot.classList.toggle("is-done", i + 1 < n);
    });
    backBtn.hidden = n === 1;
    nextBtn.hidden = n === lastStep;
    submitBtn.hidden = n !== lastStep;
    if (n === lastStep) calculate();
  };

  // Переносим фокус на новый шаг при навигации — иначе смена шага незаметна для скринридера
  const focusStep = (n) => {
    const stepEl = steps.find(s => Number(s.dataset.step) === n);
    if (stepEl) { stepEl.setAttribute("tabindex", "-1"); stepEl.focus(); }
  };

  form.addEventListener("change", calculate);
  calculate();
  showStep(1);

  backBtn.addEventListener("click", () => { if (current > 1) { showStep(current - 1); focusStep(current); } });
  nextBtn.addEventListener("click", () => { if (current < lastStep) { showStep(current + 1); focusStep(current); } });

  const consentCheckbox = form.querySelector('.modal-consent-check');
  if (consentCheckbox) consentCheckbox.addEventListener('change', () => clearConsentError(consentCheckbox));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { low, high } = calculate();

    if (consentCheckbox && !consentCheckbox.checked) {
      showConsentError(consentCheckbox);
      consentCheckbox.closest('.modal-consent-label').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      consentCheckbox.focus();
      return;
    }

    const nameEl = form.querySelector('[name="leadName"]');
    const contactEl = form.querySelector('[name="leadContact"]');
    const name = nameEl.value.trim();
    const contact = contactEl.value.trim();
    const deadline = form.querySelector('[name="leadDeadline"]').value.trim();
    if (!name || !contact) {
      if (!name) showFieldError(nameEl, 'Укажите имя');
      if (!contact) showFieldError(contactEl, 'Укажите телефон, e-mail или Telegram');
      [nameEl, contactEl].forEach(el => el.addEventListener('input', () => clearFieldError(el), { once: true }));
      (!name ? nameEl : contactEl).focus();
      return;
    }

    const extras = Array.from(checkboxes)
      .filter(box => box.checked)
      .map(box => box.parentElement.querySelector("span").textContent.trim());

    const lines = [
      `🎬 <b>Заявка на видео · ADERVIS</b>`,
      ``,
      `Имя: ${name}`,
      `Контакт: ${contact}`,
      deadline ? `Срок: ${deadline}` : null,
      `Формат: ${formatSelect.selectedOptions[0].textContent.trim()}`,
      `Хронометраж: ${lengthSelect.selectedOptions[0].textContent.trim()}`,
      extras.length ? `Дополнительно: ${extras.join(", ")}` : null,
      `Бюджет по калькулятору: от ${formatPrice.format(low)} до ${formatPrice.format(high)} ₽`,
    ].filter(l => l !== null).join("\n");

    const sb = form.querySelector('[type="submit"]');
    if (sb) {
      const origHTML = sb.innerHTML;
      sb.disabled = true;
      sb.innerHTML = 'Отправляем...';
      sendTelegramMessage(lines,
        () => {
          sb.innerHTML = '✓ Заявка принята, пришлём КП';
          setTimeout(() => { sb.innerHTML = origHTML; sb.disabled = false; form.reset(); showStep(1); }, 6000);
        },
        () => { sb.innerHTML = origHTML; sb.disabled = false; leadErrorToast(); },
        'calc_video'
      );
    }
  });
}

// Универсальный калькулятор для страниц дизайна, фото и ИИ
// Логика идентична видео-калькулятору, отличается только formId и заголовок Telegram
function initSimpleCalculator(formId, tgPrefix) {
  const form = document.getElementById(formId);
  if (!form) return;

  const formatSelect = form.querySelector('[data-role="format"]');
  const lengthSelect = form.querySelector('[data-role="length"]');
  const checkboxes = form.querySelectorAll('.calc-options input[type="checkbox"]');
  const resultEl = form.querySelector('[data-role="result"]');
  const fmt = new Intl.NumberFormat("ru-RU");

  const steps = Array.from(form.querySelectorAll(".calc-step"));
  const dots = Array.from(form.querySelectorAll(".calc-progress-step"));
  const backBtn = form.querySelector('[data-calc-action="back"]');
  const nextBtn = form.querySelector('[data-calc-action="next"]');
  const submitBtn = form.querySelector('[data-calc-action="submit"]');
  const lastStep = steps.length;
  let current = 1;

  const calculate = () => {
    const base = Number(formatSelect.selectedOptions[0].dataset.base);
    const mult = Number(lengthSelect.selectedOptions[0].dataset.mult);
    let addOns = 0;
    checkboxes.forEach(box => { if (box.checked) addOns += Number(box.dataset.add); });
    const center = base * mult + addOns;
    const low = Math.round((center * 0.85) / 1000) * 1000;
    const high = Math.round((center * 1.2) / 1000) * 1000;
    resultEl.textContent = `от ${fmt.format(low)} до ${fmt.format(high)} ₽`;
    return { low, high };
  };

  const showStep = (n) => {
    current = n;
    steps.forEach(s => s.classList.toggle("is-active", Number(s.dataset.step) === n));
    dots.forEach((d, i) => {
      d.classList.toggle("is-active", i + 1 === n);
      d.classList.toggle("is-done", i + 1 < n);
    });
    backBtn.hidden = n === 1;
    nextBtn.hidden = n === lastStep;
    submitBtn.hidden = n !== lastStep;
    if (n === lastStep) calculate();
  };

  const focusStep = (n) => {
    const stepEl = steps.find(s => Number(s.dataset.step) === n);
    if (stepEl) { stepEl.setAttribute("tabindex", "-1"); stepEl.focus(); }
  };

  form.addEventListener("change", calculate);
  calculate();
  showStep(1);

  backBtn.addEventListener("click", () => { if (current > 1) { showStep(current - 1); focusStep(current); } });
  nextBtn.addEventListener("click", () => { if (current < lastStep) { showStep(current + 1); focusStep(current); } });

  const consentCheckbox = form.querySelector('.modal-consent-check');
  if (consentCheckbox) consentCheckbox.addEventListener('change', () => clearConsentError(consentCheckbox));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const { low, high } = calculate();

    if (consentCheckbox && !consentCheckbox.checked) {
      showConsentError(consentCheckbox);
      consentCheckbox.closest('.modal-consent-label').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      consentCheckbox.focus();
      return;
    }

    const nameEl = form.querySelector('[name="leadName"]');
    const contactEl = form.querySelector('[name="leadContact"]');
    const name = nameEl.value.trim();
    const contact = contactEl.value.trim();
    const deadline = form.querySelector('[name="leadDeadline"]').value.trim();
    if (!name || !contact) {
      if (!name) showFieldError(nameEl, 'Укажите имя');
      if (!contact) showFieldError(contactEl, 'Укажите телефон, e-mail или Telegram');
      [nameEl, contactEl].forEach(el => el.addEventListener('input', () => clearFieldError(el), { once: true }));
      (!name ? nameEl : contactEl).focus();
      return;
    }
    const extras = Array.from(checkboxes)
      .filter(box => box.checked)
      .map(box => box.parentElement.querySelector("span").textContent.trim());
    const lines = [
      `🔔 <b>${tgPrefix}</b>`,
      ``,
      `Имя: ${name}`,
      `Контакт: ${contact}`,
      deadline ? `Срок: ${deadline}` : null,
      `Услуга: ${formatSelect.selectedOptions[0].textContent.trim()}`,
      `Параметр: ${lengthSelect.selectedOptions[0].textContent.trim()}`,
      extras.length ? `Дополнительно: ${extras.join(", ")}` : null,
      `Бюджет по калькулятору: от ${fmt.format(low)} до ${fmt.format(high)} ₽`,
    ].filter(l => l !== null).join("\n");
    const sb = form.querySelector('[type="submit"]');
    if (sb) {
      const orig = sb.innerHTML;
      sb.disabled = true;
      sb.innerHTML = 'Отправляем...';
      sendTelegramMessage(lines,
        () => {
          sb.innerHTML = '✓ Заявка принята, пришлём КП';
          setTimeout(() => { sb.innerHTML = orig; sb.disabled = false; form.reset(); showStep(1); }, 6000);
        },
        () => { sb.innerHTML = orig; sb.disabled = false; leadErrorToast(); },
        'calc_' + (form.id || '').replace(/Calc$/i, '').toLowerCase()
      );
    }
  });
}

// Подсвечиваем активную ссылку в навигации по текущему пути
function markActiveNavLink(headerRoot) {
  if (!headerRoot) return;
  const links = headerRoot.querySelectorAll(".pill-nav a, .pill-nav__link");
  const path = window.location.pathname.replace(rootPath, "/").replace(/\/$/, "") || "/";
  links.forEach(link => {
    const href = link.getAttribute("href");
    if (!href) return;
    const normalHref = href.replace(rootPath, "/").replace(/\/$/, "") || "/";
    if (normalHref === path || (normalHref !== "/" && path.startsWith(normalHref))) {
      link.classList.add("nav-active");
      link.setAttribute("aria-current", "page");
    }
  });

  // Scroll-spy: только на главной, где есть якорные секции
  if (path !== "/" && path !== "") return;
  const sections = [
    { id: "hero",      href: "/" },
    { id: "services",  href: "/#services" },
    { id: "portfolio", href: "/#portfolio" },
    { id: "contacts",  href: "/#contacts" },
  ];

  const onScroll = () => {
    const scrollY = window.scrollY + window.innerHeight * 0.35;
    let active = sections[0];
    sections.forEach(s => {
      const el = document.getElementById(s.id);
      if (el && el.offsetTop <= scrollY) active = s;
    });
    links.forEach(link => {
      const href = (link.getAttribute("href") || "").replace(rootPath, "/");
      const isActive = href === active.href;
      link.classList.toggle("nav-spy-active", isActive);
    });
  };

  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}

// Анимация счётчиков статистики — числа «отсчитываются» вверх при появлении во вьюпорте
function initStatCounters() {
  const numbers = document.querySelectorAll(".stat-number");
  if (!numbers.length) return;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (prefersReducedMotion) return;

  const easeOut = t => 1 - Math.pow(1 - t, 3);

  const animateNumber = (el) => {
    const raw = el.textContent.trim();
    const match = raw.match(/^(\d+)(\D*)$/);
    if (!match) return;
    const target = parseInt(match[1], 10);
    const suffix = match[2] || "";
    const duration = 1200;
    const start = performance.now();

    el.classList.add("is-counting");

    const tick = (now) => {
      const elapsed = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const value = Math.round(easeOut(progress) * target);
      el.textContent = value + suffix;
      if (progress < 1) requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  };

  const observer = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        animateNumber(entry.target);
        obs.unobserve(entry.target);
      }
    });
  }, { threshold: 0.5 });

  numbers.forEach(el => observer.observe(el));
}

// Кастомный курсор — кольцо следует за мышью с лёгким отставанием (lerp)
function initCustomCursor() {
  if (window.matchMedia("(pointer: coarse)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const dot  = document.createElement("div");
  const ring = document.createElement("div");
  dot.className  = "cursor-dot";
  ring.className = "cursor-ring";
  document.body.append(dot, ring);
  document.body.classList.add("has-custom-cursor");

  let mx = -200, my = -200, rx = -200, ry = -200;
  let rafId = null;

  const lerp = (a, b, t) => a + (b - a) * t;
  const tick = () => {
    rx = lerp(rx, mx, 0.13);
    ry = lerp(ry, my, 0.13);
    ring.style.left = `${rx}px`;
    ring.style.top  = `${ry}px`;
    rafId = requestAnimationFrame(tick);
  };

  document.addEventListener("mousemove", e => {
    mx = e.clientX;
    my = e.clientY;
    dot.style.left = `${mx}px`;
    dot.style.top  = `${my}px`;
    if (!rafId) rafId = requestAnimationFrame(tick);
  });

  const HOVER = "a, button, [role='button'], .btn, .service-card, .stat-card, .who-card, .app-card, label, .nav-product";
  document.addEventListener("mouseover", e => {
    if (e.target.closest(HOVER)) { dot.classList.add("is-hover"); ring.classList.add("is-hover"); }
  });
  document.addEventListener("mouseout", e => {
    if (e.target.closest(HOVER)) { dot.classList.remove("is-hover"); ring.classList.remove("is-hover"); }
  });

  document.addEventListener("mousemove", () => {
    dot.style.opacity = "1";
    ring.style.opacity = "1";
  }, { once: true });

  document.addEventListener("mouseleave", () => {
    dot.style.opacity = "0";
    ring.style.opacity = "0";
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  });
  document.addEventListener("mouseenter", () => {
    dot.style.opacity = "1";
    ring.style.opacity = "1";
    if (!rafId) rafId = requestAnimationFrame(tick);
  });
}

// Прогресс-бар прокрутки — тонкая золотая линия в верхней части экрана
function initScrollProgress() {
  const bar = document.createElement("div");
  bar.className = "scroll-progress";
  document.body.prepend(bar);

  const onScroll = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.width = max > 0 ? `${(window.scrollY / max) * 100}%` : "0%";
  };

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

// Spotlight на карточках — пятно мягкого света следует за курсором по карточке
function initCardSpotlight() {
  if (window.matchMedia("(pointer: coarse)").matches) return;

  const cards = document.querySelectorAll(".stat-card, .service-card, .who-card, .app-card, .step-card");
  cards.forEach(card => {
    card.addEventListener("mousemove", e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - r.left}px`);
      card.style.setProperty("--my", `${e.clientY - r.top}px`);
    });
    card.addEventListener("mouseleave", () => {
      card.style.setProperty("--mx", "-400px");
      card.style.setProperty("--my", "-400px");
    });
  });
}

// Drag-to-scroll тикера логотипов — мышь и тач с инерцией после отпускания
function initTickerDrag(footerRoot) {
  const root = footerRoot || document;
  const ticker = root.querySelector(".clients-ticker");
  const track = root.querySelector(".clients-ticker-track");
  if (!ticker || !track) return;

  const DURATION = 80; // секунд — должно совпадать с CSS animation-duration

  let isDragging = false;
  let isHovered = false;
  let startX = 0, startPos = 0, currentPos = 0;
  let velocity = 0, lastX = 0, lastTime = 0;
  let rafId = null;

  const getComputedPos = () =>
    new DOMMatrix(getComputedStyle(track).transform).m41;

  const halfW = () => track.scrollWidth / 2;

  const wrap = (x) => {
    const h = halfW();
    let p = x % h;
    if (p > 0) p -= h;
    return p;
  };

  const freeze = () => {
    const p = getComputedPos();
    track.style.animation = "none";
    track.style.transform = `translateX(${p}px)`;
    currentPos = p;
    return p;
  };

  const resume = () => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    const p = wrap(currentPos);
    const delay = -(Math.abs(p) / halfW()) * DURATION;
    track.style.transform = "";
    track.style.animation = `ticker-scroll ${DURATION}s linear ${delay}s infinite`;
    // «Остановить анимацию» и системное «меньше движения» действуют и после перетаскивания
    const still = document.documentElement.getAttribute("data-motion") === "off" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (isHovered || still) track.style.animationPlayState = "paused";
  };

  const glide = () => {
    velocity *= 0.93;
    if (Math.abs(velocity) < 0.08) { resume(); return; }
    currentPos = wrap(currentPos + velocity);
    track.style.transform = `translateX(${currentPos}px)`;
    rafId = requestAnimationFrame(glide);
  };

  // --- mouse ---
  ticker.addEventListener("mousedown", (e) => {
    e.preventDefault();
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    freeze();
    isDragging = true;
    startX = lastX = e.clientX;
    startPos = currentPos;
    lastTime = performance.now();
    velocity = 0;
    ticker.classList.add("is-dragging");
  });

  window.addEventListener("mousemove", (e) => {
    if (!isDragging) return;
    const now = performance.now();
    const dt = now - lastTime || 16;
    velocity = ((e.clientX - lastX) / dt) * 16;
    lastX = e.clientX;
    lastTime = now;
    currentPos = wrap(startPos + e.clientX - startX);
    track.style.transform = `translateX(${currentPos}px)`;
  });

  window.addEventListener("mouseup", () => {
    if (!isDragging) return;
    isDragging = false;
    ticker.classList.remove("is-dragging");
    if (!isHovered) { rafId = requestAnimationFrame(glide); }
  });

  ticker.addEventListener("mouseenter", () => {
    isHovered = true;
    if (!isDragging && track.style.animation !== "none") {
      track.style.animationPlayState = "paused";
    }
  });

  ticker.addEventListener("mouseleave", () => {
    isHovered = false;
    if (!isDragging) {
      if (track.style.animation === "none") {
        rafId = requestAnimationFrame(glide);
      } else {
        track.style.animationPlayState = "running";
      }
    }
  });

  // --- touch ---
  let touchStartY = 0, touchAxis = null;
  ticker.addEventListener("touchstart", (e) => {
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    freeze();
    isDragging = true;
    startX = lastX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    touchAxis = null;
    startPos = currentPos;
    lastTime = performance.now();
    velocity = 0;
  }, { passive: true });

  ticker.addEventListener("touchmove", (e) => {
    if (!isDragging) return;
    // Направление жеста решаем по первым пикселям: вертикальный — отдаём странице
    if (!touchAxis) {
      const ddx = Math.abs(e.touches[0].clientX - startX);
      const ddy = Math.abs(e.touches[0].clientY - touchStartY);
      if (ddx < 6 && ddy < 6) return;
      touchAxis = ddx > ddy ? "x" : "y";
      if (touchAxis === "y") {
        isDragging = false;
        velocity = 0;
        rafId = requestAnimationFrame(glide);
        return;
      }
    }
    e.preventDefault();
    const now = performance.now();
    const dt = now - lastTime || 16;
    velocity = ((e.touches[0].clientX - lastX) / dt) * 16;
    lastX = e.touches[0].clientX;
    lastTime = now;
    currentPos = wrap(startPos + e.touches[0].clientX - startX);
    track.style.transform = `translateX(${currentPos}px)`;
  }, { passive: false });

  ticker.addEventListener("touchend", () => {
    if (!isDragging) return;
    isDragging = false;
    rafId = requestAnimationFrame(glide);
  });
}

// Заявка на КП (главная, #contacts) — единственная форма захвата на сайте:
// «гейтит» расчёт за минимальным действием (имя + контакт) и оформляет
// заявку письмом, без бэкенда — та же схема, что у калькулятора /video
let fieldErrorCounter = 0;

function fieldErrorEl(input, create) {
  const host = input.parentElement;
  const inLabel = host.tagName === 'LABEL';
  let err = inLabel
    ? (host.nextElementSibling && host.nextElementSibling.classList.contains('field-error') ? host.nextElementSibling : null)
    : host.querySelector('.field-error');
  if (!err && create) {
    err = document.createElement('span');
    err.className = 'field-error';
    err.id = 'field-error-' + (++fieldErrorCounter);
    if (inLabel) host.after(err); else host.appendChild(err);
  }
  return err;
}

function showFieldError(input, msg) {
  input.classList.add('is-error');
  const err = fieldErrorEl(input, true);
  err.textContent = msg;
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', err.id);
}

function clearFieldError(input) {
  input.classList.remove('is-error');
  input.removeAttribute('aria-invalid');
  input.removeAttribute('aria-describedby');
  const err = fieldErrorEl(input, false);
  if (err) err.textContent = '';
}

// Чекбокс согласия — та же схема, но ошибка не только цветом рамки, а с текстом для скринридера
function showConsentError(consentEl) {
  const label = consentEl.closest('.modal-consent-label');
  label.style.outline = '2px solid var(--c-video)';
  let err = label.parentElement.querySelector('.consent-error');
  if (!err) {
    err = document.createElement('span');
    err.className = 'field-error consent-error';
    err.id = 'field-error-' + (++fieldErrorCounter);
    label.insertAdjacentElement('afterend', err);
  }
  err.textContent = 'Нужно подтвердить согласие на обработку данных';
  consentEl.setAttribute('aria-invalid', 'true');
  consentEl.setAttribute('aria-describedby', err.id);
}

function clearConsentError(consentEl) {
  const label = consentEl.closest('.modal-consent-label');
  label.style.outline = '';
  consentEl.removeAttribute('aria-invalid');
  consentEl.removeAttribute('aria-describedby');
  const err = label.parentElement.querySelector('.consent-error');
  if (err) err.textContent = '';
}

// Лид-магнит: компактная форма «получить чек-лист». Ловит контакт, шлёт заявку
// в Telegram (цель lead_magnet) и сразу открывает гайд из data-guide.
function initLeadMagnet() {
  document.querySelectorAll("form.lead-magnet-form").forEach(function (form) {
    const contactInput = form.querySelector('[name="contact"]');
    const guideUrl = form.getAttribute("data-guide") || "";
    const title = form.getAttribute("data-title") || "чек-лист";
    if (contactInput) contactInput.addEventListener("input", function () { clearFieldError(contactInput); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      const hp = form.querySelector('[name="website"]');
      if (hp && hp.value) return;
      const contact = (contactInput && contactInput.value.trim()) || "";
      if (!contact) { if (contactInput) { showFieldError(contactInput, "Укажите e-mail или Telegram"); contactInput.focus(); } return; }

      const lines = [
        "📥 <b>Запрос материала с сайта ADERVIS</b>",
        "",
        "Материал: " + title,
        "Контакт: " + contact,
      ].join("\n");

      const btn = form.querySelector('[type="submit"]');
      const orig = btn ? btn.innerHTML : "";
      if (btn) { btn.disabled = true; btn.innerHTML = "Открываем..."; }

      const openGuide = function () { if (guideUrl) window.open(guideUrl, "_blank", "noopener"); };
      // Гайд отдаём сразу — ценность важнее ответа сервера; заявку шлём фоном
      openGuide();

      sendTelegramMessage(lines,
        function () {
          if (btn) { btn.innerHTML = "✓ Готово"; setTimeout(function () { btn.innerHTML = orig; btn.disabled = false; form.reset(); }, 4000); }
          showToast("✓ Чек-лист открыт в новой вкладке");
        },
        function () {
          if (btn) { btn.innerHTML = orig; btn.disabled = false; }
          // гайд уже открыт — просто фиксируем, что заявка не ушла
          trackGoal("lead_error");
        },
        "lead_magnet"
      );
    });
  });
}

function initLeadForm() {
  const form = document.getElementById("leadForm");
  if (!form) return;

  // Сброс ошибок при вводе
  form.querySelectorAll('.lead-input').forEach(inp => {
    inp.addEventListener('input', () => clearFieldError(inp));
  });

  const consent = form.querySelector('#leadConsent');
  if (consent) {
    consent.addEventListener('change', () => clearConsentError(consent));
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    const honeypot = form.querySelector('[name="website"]');
    if (honeypot && honeypot.value) return;

    const consentEl = form.querySelector('#leadConsent');
    if (consentEl && !consentEl.checked) {
      showConsentError(consentEl);
      consentEl.closest('.modal-consent-label').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      consentEl.focus();
      return;
    }

    const nameInput    = form.querySelector('[name="name"]');
    const contactInput = form.querySelector('[name="contact"]');
    const name      = nameInput.value.trim();
    const contact   = contactInput.value.trim();
    let hasError = false;
    if (!name) { showFieldError(nameInput, 'Пожалуйста, укажите имя'); hasError = true; }
    if (!contact) { showFieldError(contactInput, 'Укажите телефон, email или Telegram'); hasError = true; }
    if (hasError) { (!name ? nameInput : contactInput).focus(); return; }

    const message   = form.querySelector('[name="message"]')?.value.trim() || '';
    const direction = form.querySelector('[name="direction"]')?.value.trim() || '';

    const dirLabels = { video: 'Видео', design: 'Дизайн', photo: 'Фото', ai: 'ИИ-контент' };
    const dirName   = dirLabels[direction] || '';
    const subjectDir = dirName ? ` · ${dirName}` : '';

    const lines = [
      `🔔 <b>Заявка с сайта ADERVIS${subjectDir}</b>`,
      '',
      `Имя: ${name}`,
      `Контакт: ${contact}`,
      dirName  ? `Направление: ${dirName}` : null,
      message  ? `Задача: ${message}` : null,
    ].filter(l => l !== null).join('\n');

    const submitBtn = form.querySelector('[type="submit"]');
    if (submitBtn) {
      const origHTML = submitBtn.innerHTML;
      submitBtn.disabled = true;
      submitBtn.innerHTML = 'Отправляем...';
      sendTelegramMessage(lines,
        function() {
          submitBtn.innerHTML = '✓ Заявка принята, ответим за 2 часа';
          showToast('✓ Заявка принята, ответим за 2 часа в рабочее время');
          setTimeout(function() { submitBtn.innerHTML = origHTML; submitBtn.disabled = false; form.reset(); }, 6000);
        },
        function() {
          submitBtn.innerHTML = origHTML;
          submitBtn.disabled = false;
          leadErrorToast();
        },
        'lead_form'
      );
    }
  });
}

// Заглушки для VK-видео: загружают iframe только при клике на Play
function initVideoPoster() {
  document.querySelectorAll(".video-poster[data-vk]").forEach(poster => {
    const btn = poster.querySelector(".video-poster__play");
    if (!btn) return;
    btn.addEventListener("click", () => {
      const src = poster.getAttribute("data-vk");
      const label = (btn.getAttribute("aria-label") || "Видео").replace(/^Смотреть\s+/, "");
      const title = label.charAt(0).toUpperCase() + label.slice(1);
      poster.innerHTML = `<iframe src="${src}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture; screen-wake-lock;" frameborder="0" allowfullscreen title="${title}"></iframe>`;
      // кнопка исчезла вместе с обложкой — фокус переводим на плеер, а не теряем
      const fr = poster.querySelector("iframe"); if (fr) fr.focus();
    });
    poster.addEventListener("click", (e) => {
      if (e.target === poster) btn.click();
    });
  });
}

// VK Video — скрываем «Смотрите также»: при событии ended — перематываем в начало.
// Запрашиваем iframes динамически (не на старте), чтобы работало и в лайтбоксе.
function initVkVideoApi() {
  window.addEventListener("message", (e) => {
    if (!e.data) return;
    let data;
    try { data = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
    if (data.name !== "ended") return;
    document.querySelectorAll('iframe[src*="vkvideo.ru"]').forEach((iframe) => {
      if (iframe.contentWindow === e.source) {
        iframe.contentWindow.postMessage(JSON.stringify({ method: "seek", value: 0 }), "https://vkvideo.ru");
      }
    });
  });
}

// Слайдер секции «Что говорят клиенты» — стрелки и точки-навигация
function initReviewsSlider() {
  const slider = document.querySelector(".reviews-slider");
  if (!slider) return;

  const outer = slider.querySelector(".reviews-track-outer");
  const track = slider.querySelector(".reviews-track");
  const prevBtn = slider.querySelector(".reviews-prev");
  const nextBtn = slider.querySelector(".reviews-next");
  const dotsContainer = slider.querySelector(".reviews-dots");
  const counterEl = slider.querySelector(".reviews-counter");
  const cards = Array.from(track.querySelectorAll(".review-card"));
  const total = cards.length;
  const GAP = 24;
  let current = 0;
  let autoTimer = null;
  let isHovered = false;

  const getVisible = () => {
    if (window.innerWidth >= 960) return Math.min(3, total);
    if (window.innerWidth >= 600) return Math.min(2, total);
    return 1;
  };

  const getMax = () => Math.max(0, total - getVisible());

  const update = (animate = true) => {
    const visible = getVisible();
    const max = getMax();
    if (current > max) current = 0;
    if (current < 0) current = max;

    const cardW = (outer.offsetWidth - GAP * (visible - 1)) / visible;
    cards.forEach(card => { card.style.flexBasis = cardW + "px"; card.style.minWidth = cardW + "px"; });

    if (!animate) {
      track.style.transition = "none";
      void track.offsetHeight;
    }
    track.style.transform = `translateX(-${current * (cardW + GAP)}px)`;
    if (!animate) {
      void track.offsetHeight;
      track.style.transition = "";
    }

    if (prevBtn) prevBtn.disabled = false;
    if (nextBtn) nextBtn.disabled = false;

    dotsContainer && dotsContainer.querySelectorAll(".reviews-dot").forEach((dot, i) => {
      dot.classList.toggle("is-active", i === current);
    });

    if (counterEl) counterEl.textContent = `${current + 1} / ${total}`;
  };

  const next = () => { current = current >= getMax() ? 0 : current + 1; update(); };
  const prev = () => { current = current <= 0 ? getMax() : current - 1; update(); };

  // Автопрокрутка останавливается навсегда после касания (на телефоне нет hover,
  // иначе карточку уносит из-под пальца), на время фокуса клавиатуры и при reduced motion
  let autoOff = (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ||
    document.documentElement.getAttribute('data-motion') === 'off';
  // Кнопка «Остановить анимацию» в шапке
  document.addEventListener('adervis:motion', (e) => {
    if (e.detail.off) { autoOff = true; stopAuto(); } else { autoOff = false; startAuto(); }
  });
  const startAuto = () => {
    stopAuto();
    if (autoOff) return;
    autoTimer = setInterval(() => {
      if (isHovered || isFocused) return;
      // автопрокрутку не зачитываем — счётчик объявляется только при действиях человека
      if (counterEl) counterEl.setAttribute('aria-live', 'off');
      next();
      requestAnimationFrame(() => { if (counterEl) counterEl.setAttribute('aria-live', 'polite'); });
    }, 5000);
  };
  const stopAuto = () => { if (autoTimer) { clearInterval(autoTimer); autoTimer = null; } };

  if (dotsContainer) {
    cards.forEach((_, i) => {
      const btn = document.createElement("button");
      btn.className = "reviews-dot";
      btn.setAttribute("aria-label", `Отзыв ${i + 1}`);
      btn.addEventListener("click", () => { current = i; update(); startAuto(); });
      dotsContainer.appendChild(btn);
    });
  }

  prevBtn && prevBtn.addEventListener("click", () => { prev(); startAuto(); });
  nextBtn && nextBtn.addEventListener("click", () => { next(); startAuto(); });

  slider.addEventListener("mouseenter", () => { isHovered = true; });
  slider.addEventListener("mouseleave", () => { isHovered = false; });

  // Touch-свайп для мобильных
  let touchStartX = 0;
  outer.addEventListener("touchstart", (e) => { touchStartX = e.touches[0].clientX; autoOff = true; stopAuto(); }, { passive: true });
  let isFocused = false;
  slider.addEventListener("focusin", () => { isFocused = true; });
  slider.addEventListener("focusout", (e) => { if (!slider.contains(e.relatedTarget)) isFocused = false; });
  slider.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") { autoOff = true; stopAuto(); } });
  outer.addEventListener("touchend", (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 50) { dx < 0 ? next() : prev(); startAuto(); }
  });

  // Keyboard navigation: ←/→ при фокусе внутри слайдера
  slider.setAttribute('tabindex', '0');
  slider.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft')  { prev(); startAuto(); e.preventDefault(); }
    if (e.key === 'ArrowRight') { next(); startAuto(); e.preventDefault(); }
  });

  window.addEventListener("resize", () => update(false));
  update(false);
  startAuto();
}

// Превью видео в галерее /video — конвертируем background-image в <img> тег
function initVideoThumbnails() {
  document.querySelectorAll(".vg-thumb.has-thumb").forEach(thumb => {
    const bg = thumb.style.backgroundImage;
    const match = bg && bg.match(/url\(['"]?([^'")\s]+)['"]?\)/);
    if (!match) return;
    const src = match[1];
    const img = document.createElement("img");
    img.src = src;
    img.alt = "";
    img.loading = "lazy";
    img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;display:block;";
    thumb.style.backgroundImage = "";
    thumb.insertBefore(img, thumb.firstChild);
  });
}

// Превью для видео-отзывов: применяет data-thumb если задан вручную на .video-poster
// (VK oEmbed блокирует CORS — загрузка через API невозможна в браузере)
function initVideoReviewThumbnails() {
  document.querySelectorAll(".video-poster[data-vk]").forEach(poster => {
    const thumbSrc = poster.dataset.thumb;
    if (!thumbSrc) return;
    const thumb = poster.querySelector(".video-poster__thumb");
    if (!thumb) return;
    thumb.style.backgroundImage    = `url("${thumbSrc}")`;
    thumb.style.backgroundSize     = "cover";
    thumb.style.backgroundPosition = "center";
    thumb.classList.remove("video-poster__thumb--empty");
  });
}

// Плеер видео-отзывов на главной (секция #vrPlayer) — выбор отзыва из списка,
// кроссфейд фона, воспроизведение VK-iframe по клику на Play
// Кадр отзыва нужного размера: в списке миниатюра 68px (берём 320 WebP), на сцене 1280 WebP.
// Исходники 1920 JPG весили ~170 КБ, и все семь грузились сразу (замер 17.11)
function vrpSize(src, w) { return src.replace(/\.jpg$/, '-' + w + '.webp'); }

function initVideoReviewsPlayer() {
  var VIDEOS = [
    { url: 'https://vk.com/video_ext.php?oid=-121259819&id=456239134&autoplay=1', thumb: 'assets/cases/review-lesnikova.jpg', name: 'Алина Лесникова',  company: 'MOLODOST · Клиника молодости' },
    { url: 'https://vk.com/video_ext.php?oid=-121259819&id=456239128&autoplay=1', thumb: 'assets/cases/review-pasport.jpg',  name: 'Паспорт Зубов',    company: 'Стоматология' },
    { url: 'https://vk.com/video_ext.php?oid=-121259819&id=456239107&autoplay=1', thumb: 'assets/cases/review-abs.jpg',      name: 'Екатерина',         company: 'АБС Авто · Пермь' },
    { url: 'https://vk.com/video_ext.php?oid=-121259819&id=456239074&autoplay=1', thumb: 'assets/cases/review-lishke.jpg',   name: 'Екатерина Лишке',  company: 'Феликс' },
    { url: 'https://vk.com/video_ext.php?oid=-121259819&id=456239055&autoplay=1', thumb: 'assets/cases/review-mohov.jpg',    name: 'Дмитрий Мохов',    company: 'MOBILOV' },
    { url: 'https://vk.com/video_ext.php?oid=-121259819&id=456239032&autoplay=1', thumb: 'assets/cases/review-bakilov.jpg',  name: 'Евгений Бакилов',  company: 'Express-Import' },
    { url: 'https://vk.com/video_ext.php?oid=-121259819&id=456239033&autoplay=1', thumb: 'assets/cases/review-suetin.jpg',   name: 'Никита Суетин',    company: 'Видео-отзыв' },
  ];

  var current = 0;
  var bg      = document.getElementById('vrBg');
  if (!bg) return;

  var poster  = document.getElementById('vrPoster');
  var frame   = document.getElementById('vrFrame');
  var nameEl  = document.getElementById('vrName');
  var compEl  = document.getElementById('vrCompany');
  var idxEl   = document.getElementById('vrIdx');
  var listEl  = document.getElementById('vrList');
  var playBtn = document.getElementById('vrPlayBtn');
  var prevBtn = document.getElementById('vrPrev');
  var nextBtn = document.getElementById('vrNext');

  VIDEOS.forEach(function (v, i) {
    var el = document.createElement('button');
    el.type = 'button';
    el.className = 'vrp__item';
    el.innerHTML =
      '<span class="vrp__item-thumb" aria-hidden="true" style="background-image:url(\'' + vrpSize(v.thumb, 320) + '\')"></span>' +
      '<span class="vrp__item-info">' +
        '<span class="vrp__item-num">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span class="vrp__item-name">' + v.name + '</span>' +
        '<span class="vrp__item-company">' + v.company + '</span>' +
      '</span>';
    el.addEventListener('click', function () { go(i); });
    listEl.appendChild(el);
  });

  function stopVideo() {
    frame.src = '';
    frame.style.display = 'none';
    poster.style.display = '';
  }

  function go(index, skipScroll) {
    current = (index + VIDEOS.length) % VIDEOS.length;
    var v = VIDEOS[current];

    bg.style.opacity = '0';
    setTimeout(function () {
      bg.style.backgroundImage = 'url(\'' + vrpSize(v.thumb, 1280) + '\')';
      bg.style.opacity = '1';
    }, 220);

    if (nameEl) nameEl.textContent = v.name;
    if (compEl) compEl.textContent = v.company;
    if (idxEl)  idxEl.textContent  = String(current + 1).padStart(2, '0') + ' — ' + String(VIDEOS.length).padStart(2, '0');
    frame.title = 'Видео-отзыв: ' + v.name + ', ' + v.company;

    listEl.querySelectorAll('.vrp__item').forEach(function (el, i) {
      el.classList.toggle('is-active', i === current);
      if (i === current) el.setAttribute('aria-current', 'true'); else el.removeAttribute('aria-current');
    });
    // block:'nearest' скроллит ближайшего скроллящегося предка по вертикали, если
    // активный пункт вне вьюпорта — при первом вызове go(0) (ниже, при инициализации)
    // секция отзывов ещё не видна на экране (пользователь на hero), и это утаскивало
    // всю страницу вниз на ~5000px сразу после загрузки. skipScroll=true у начального
    // вызова отключает это — список миниатюр всё равно виден полностью на старте.
    var active = listEl.querySelectorAll('.vrp__item')[current];
    if (active && !skipScroll) active.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

    stopVideo();
  }

  function play() {
    frame.src = VIDEOS[current].url;
    frame.style.display = 'block';
    poster.style.display = 'none';
  }

  var nextInlineBtn = document.getElementById('vrNextInline');

  playBtn.addEventListener('click', play);
  if (prevBtn) prevBtn.addEventListener('click', function () { go(current - 1); });
  if (nextBtn) nextBtn.addEventListener('click', function () { go(current + 1); });
  if (nextInlineBtn) nextInlineBtn.addEventListener('click', function () { go(current + 1); });

  var main = document.getElementById('vrMain');
  if (main) {
    var tx = 0;
    main.addEventListener('touchstart', function (e) { tx = e.changedTouches[0].clientX; }, { passive: true });
    main.addEventListener('touchend',   function (e) {
      var dx = e.changedTouches[0].clientX - tx;
      if (Math.abs(dx) > 50) { dx < 0 ? go(current + 1) : go(current - 1); }
    });
  }

  go(0, true);
}

// Vimeo-модал для фото команды в секции «Что такое ADERVIS»
function initVimeoModal() {
  var modal    = document.getElementById('vimeoModal');
  var frame    = document.getElementById('vimeoFrame');
  var btn      = document.getElementById('vimeoClose');
  var imgFrame = document.querySelector('.concept-img-frame');
  var VIMEO_URL = 'https://player.vimeo.com/video/498780681?autoplay=1&color=f6bd3a&title=0&byline=0&portrait=0';

  if (!imgFrame || !modal) return;

  imgFrame.addEventListener('click', openVimeo);
  imgFrame.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openVimeo(); }
  });

  function openVimeo() {
    frame.src = VIMEO_URL;
    modal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    btn.focus();
  }

  function closeModal() {
    modal.style.display = 'none';
    frame.src = '';
    document.body.style.overflow = '';
    imgFrame.focus();
  }

  btn.addEventListener('click', closeModal);
  modal.addEventListener('click', function (e) {
    if (e.target === modal) closeModal();
  });
  document.addEventListener('keydown', function (e) {
    if (modal.style.display !== 'flex') return;
    if (e.key === 'Escape') closeModal();
    if (e.key === 'Tab') {
      // Единственный интерактивный элемент внутри — кнопка закрытия
      e.preventDefault();
      btn.focus();
    }
  });
}

// Видео-галерея: табы-фильтр по категориям + лайтбокс с VK-плеером
function initVideoGallery() {
  const tabs  = document.querySelectorAll(".vg-tab");
  const cards = document.querySelectorAll(".vg-card");
  const lb    = document.getElementById("videoLightbox");
  if (!tabs.length && !lb) return;

  // — Табы —
  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const cat = tab.dataset.cat;
      tabs.forEach((t) => { t.classList.remove("is-active"); t.setAttribute("aria-selected", "false"); });
      tab.classList.add("is-active");
      tab.setAttribute("aria-selected", "true");
      cards.forEach((card) => {
        if (cat === "all" || card.dataset.cat === cat) {
          delete card.dataset.hidden;
        } else {
          card.dataset.hidden = "";
        }
      });
    });
  });

  // Навигация стрелками по табам — обязательная часть ARIA-паттерна role="tab"
  const tabList = document.querySelector(".vg-tabs");
  if (tabList) {
    tabList.addEventListener("keydown", (e) => {
      const tabsArr = Array.from(tabs);
      const i = tabsArr.indexOf(document.activeElement);
      if (i === -1) return;
      let next = null;
      if (e.key === "ArrowRight") next = (i + 1) % tabsArr.length;
      else if (e.key === "ArrowLeft") next = (i - 1 + tabsArr.length) % tabsArr.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = tabsArr.length - 1;
      if (next !== null) {
        e.preventDefault();
        tabsArr[next].focus();
        tabsArr[next].click();
      }
    });
  }

  // — Лайтбокс —
  if (!lb) return;
  const iframe  = lb.querySelector("#vlIframe");
  const closeBtn = lb.querySelector("#vlClose");
  let lastTrigger = null;

  const openLb = (src, trigger, title) => {
    lastTrigger = trigger || document.activeElement;
    iframe.src = src;
    iframe.title = title || "Видео из галереи ADERVIS";
    lb.classList.add("is-open");
    document.body.style.overflow = "hidden";
    closeBtn.focus();
  };

  const closeLb = () => {
    lb.classList.remove("is-open");
    iframe.src = "";
    document.body.style.overflow = "";
    if (lastTrigger) { lastTrigger.focus(); lastTrigger = null; }
  };

  // Общая точка входа для остальных триггеров на странице (бэкстейдж-видео,
  // 3D-кнопка hero) — чтобы фокус-трап и возврат фокуса работали отовсюду
  window.openVideoLightbox = openLb;

  // Ловушка фокуса внутри лайтбокса, пока он открыт
  lb.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !lb.classList.contains("is-open")) return;
    const focusables = lb.querySelectorAll('button, [href], iframe, [tabindex]:not([tabindex="-1"])');
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  cards.forEach((card) => {
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    const title = card.querySelector(".vg-info h3");
    if (title && !card.hasAttribute("aria-label")) {
      card.setAttribute("aria-label", title.textContent.trim() + ": смотреть видео");
    }
    const activate = (e) => {
      const src = card.dataset.src;
      if (src) openLb(src, card, title ? title.textContent.trim() : null);
    };
    card.addEventListener("click", activate);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); activate(e); }
    });
  });

  // Featured showreel block
  const featured = document.querySelector(".vp-featured");
  if (featured) {
    featured.addEventListener("click", () => {
      const src = featured.dataset.src;
      if (src) openLb(src, featured, "ADERVIS Promo");
    });
    featured.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openLb(featured.dataset.src, featured, "ADERVIS Promo"); }
    });
  }

  closeBtn.addEventListener("click", closeLb);
  lb.addEventListener("click", (e) => { if (e.target === lb) closeLb(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && lb.classList.contains("is-open")) closeLb(); });
}