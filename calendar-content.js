// Додавання іконок до подій Google Calendar для старту таймера в Cerber.
// Використовує спільні helper-функції з api.js (sendRequest/fetchToken/getSettings/getTaskId)
// та спільні налаштування з попапа: email/password, selectedLocation ("Work from"),
// meeting_category_id (та ж категорія, що і кнопка "Meeting" в Jira-інтеграції).
let settings = null;

// Завантаження налаштувань при старті
getSettings().then(data => {
  settings = data;
  initializeExtension();
}).catch(error => {
  console.error('Failed to load settings:', error);
  initializeExtension();
});

// Слухаємо зміни в налаштуваннях
chrome.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'sync') {
    getSettings().then(data => {
      settings = data;
      // Оновлюємо колір маркерів (могли змінитися ключові слова)
      document.querySelectorAll('[data-timer-processed="true"]').forEach(eventEl => {
        const marker = eventEl.querySelector('.cerber-cal-marker');
        if (marker) updateMarkerState(marker, eventEl);
      });
    });
  }
});

function initializeExtension() {
  let debounceTimer = null;

  // Спостерігач за змінами в DOM з debouncing
  const observer = new MutationObserver((mutations) => {
    // Перевіряємо, чи є серед змін щось релевантне для календаря
    const hasRelevantChanges = mutations.some(mutation => {
      // Ігноруємо зміни в наших власних кнопках
      if (mutation.target.classList && mutation.target.classList.contains('cerber-cal-marker')) {
        return false;
      }

      // Ігноруємо зміни в елементах, які вже мають наші кнопки
      if (mutation.target.querySelector && mutation.target.querySelector('.cerber-cal-marker')) {
        return false;
      }

      // Перевіряємо, чи додані/видалені вузли містять події календаря
      const addedNodes = Array.from(mutation.addedNodes);
      const removedNodes = Array.from(mutation.removedNodes);

      return addedNodes.some(node =>
        node.nodeType === Node.ELEMENT_NODE && (
          node.hasAttribute('data-eventchip') ||
          node.hasAttribute('data-eventid') ||
          node.querySelector('[data-eventchip], [data-eventid]')
        )
      ) || removedNodes.some(node =>
        node.nodeType === Node.ELEMENT_NODE && (
          node.hasAttribute('data-eventchip') ||
          node.hasAttribute('data-eventid') ||
          node.querySelector('[data-eventchip], [data-eventid]')
        )
      );
    });

    if (!hasRelevantChanges) {
      return;
    }

    // Debouncing: чекаємо 300ms після останньої зміни
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }

    debounceTimer = setTimeout(() => {
      addTimerButtons();
    }, 300);
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true
  });

  // Ініціалізація при завантаженні
  addTimerButtons();

  // Додаткова перевірка через 2 секунди (для повільного завантаження)
  setTimeout(() => {
    addTimerButtons();
  }, 2000);

  // Періодична перевірка кожні 10 секунд для підтримки іконок
  setInterval(() => {
    addTimerButtons();
  }, 10000);
}

function addTimerButtons() {
  // Шукаємо події в календарі (використовуємо jsname селектори)
  const eventSelectors = [
    '[jsname="RjPD4e"] [data-eventchip]', // Події в grid cells з jsname
    '[jsname="ff2wFe"] [data-eventchip]', // Події в rows з jsname
    '[data-eventchip]', // Прямий селектор для event chips
    '[data-eventid]', // Основний селектор для подій
    '[jsname] [data-eventid]', // Події з jsname контейнерами
  ];

  eventSelectors.forEach(selector => {
    const events = document.querySelectorAll(selector);

    events.forEach(event => {
      try {
        // Перевіряємо, чи вже оброблена ця подія
        if (event.hasAttribute('data-timer-processed')) {
          return;
        }

        // Вкладений елемент події, батько якої вже оброблений
        if (event.parentElement && event.parentElement.closest('[data-timer-processed="true"]')) {
          return;
        }

        // Перевіряємо, чи вже є маркер
        if (event.querySelector('.cerber-cal-marker')) {
          event.setAttribute('data-timer-processed', 'true');
          return;
        }

        // Додаткова валідація: перевіряємо, чи це справді подія календаря
        if (!isValidCalendarEvent(event)) {
          return;
        }

        // Агрегований чип Google Tasks ("2 pending tasks") — таймер для нього не потрібен
        if (isTaskChip(event)) {
          event.setAttribute('data-timer-processed', 'skip');
          return;
        }

        // Порожні службові елементи (без тексту) — пропускаємо
        if (!getVisibleText(event)) {
          return;
        }

        // Маркер кріпимо до елемента, який малює кольоровий прямокутник події,
        // щоб кут точно збігався з кутом "плашки" (а не з внутрішнім текстовим блоком з padding)
        const eventContent = findMarkerHost(event);
        if (!eventContent) return; // немає видимої плашки — нема куди ставити маркер

        const rect = eventContent.getBoundingClientRect();
        if (rect.width <= 10 || rect.height <= 4) return; // Невидима / порожня подія

        const hostStyle = window.getComputedStyle(eventContent);
        if (hostStyle.position === 'static') {
          eventContent.style.position = 'relative';
        }

        // Маркер-"загнутий кут": влазить навіть у 15-хвилинну подію.
        // Зелений — проєкт знайдено за ключовим словом, жовтий — треба обрати вручну.
        const marker = document.createElement('div');
        marker.className = 'cerber-cal-marker';
        marker.setAttribute('data-extension-button', 'timer');
        // Повторюємо заокруглення кута плашки
        marker.style.setProperty('--cerber-corner-radius', hostStyle.borderTopRightRadius || '0px');
        // Максимальний розмір кута = висота плашки (щоб на 15-хв подіях не вилазив вниз)
        marker.style.setProperty('--cerber-marker-max', `${Math.max(4, Math.floor(eventContent.clientHeight || rect.height))}px`);
        updateMarkerState(marker, event);
        setupMarkerPlayButton(marker, event);
        eventContent.appendChild(marker);

        event.setAttribute('data-timer-processed', 'true');
        attachHoverPopup(event, eventContent);

        // Якщо Google перемалював подію і прибрав маркер — додаємо знову
        const markerObserver = new MutationObserver((mutations) => {
          const removed = mutations.some(m => Array.from(m.removedNodes).includes(marker));
          if (removed) {
            event.removeAttribute('data-timer-processed');
            markerObserver.disconnect();
            setTimeout(() => addTimerButtons(), 100);
          }
        });
        markerObserver.observe(eventContent, { childList: true });
      } catch (error) {
        console.error('Error adding timer button:', error);
      }
    });
  });
}

// Функція для валідації, чи елемент є справжньою подією календаря
function isValidCalendarEvent(element) {
  // Перевіряємо наявність атрибутів, характерних для подій
  if (element.hasAttribute('data-eventid') ||
      element.hasAttribute('data-eventchip') ||
      (element.hasAttribute('data-draggable-id') && element.getAttribute('data-draggable-id').includes('EID'))) {

    // Додаткові перевірки для виключення неподійних елементів
    const classList = element.classList;
    const ariaLabel = element.getAttribute('aria-label') || '';

    // Виключаємо навігаційні елементи та кнопки інтерфейсу
    if (ariaLabel.toLowerCase().includes('navigation') ||
        ariaLabel.toLowerCase().includes('menu') ||
        ariaLabel.toLowerCase().includes('button') ||
        classList.contains('gb_') || // Google bar elements
        element.closest('[role="navigation"]') ||
        element.closest('[role="menubar"]')) {
      return false;
    }

    // Перевіряємо, чи елемент знаходиться в основній області календаря або в jsname контейнерах
    const calendarMain = element.closest('[role="main"]') ||
                        element.closest('[data-view-name]') ||
                        element.closest('.month-view') ||
                        element.closest('.week-view') ||
                        element.closest('.day-view') ||
                        element.closest('[jsname="QbbJ2c"]') || // Main calendar container
                        element.closest('[jsname="RjPD4e"]') || // Grid cells
                        element.closest('[jsname="ff2wFe"]');   // Row elements

    return calendarMain !== null;
  }

  return false;
}

// Функція для знаходження найкращого контейнера для кнопки
// Шукає елемент, що візуально є "плашкою" події: має непрозорий фон (або фонову
// картинку — смугасті неприйняті події) і займає майже всю ширину події.
function findMarkerHost(event) {
  const eventRect = event.getBoundingClientRect();
  const hasPaint = (el) => {
    const cs = window.getComputedStyle(el);
    if (cs.backgroundImage && cs.backgroundImage !== 'none') return true;
    const m = cs.backgroundColor.match(/rgba?\(([^)]+)\)/);
    if (!m) return false;
    const parts = m[1].split(',').map(s => parseFloat(s));
    return parts.length < 4 || parts[3] > 0;
  };
  const coversEvent = (el) => {
    const r = el.getBoundingClientRect();
    return r.width >= eventRect.width * 0.9 && r.height >= eventRect.height * 0.9;
  };

  if (hasPaint(event)) return event;

  // BFS по нащадках на невелику глибину
  let level = [event];
  for (let depth = 0; depth < 3 && level.length; depth++) {
    const next = [];
    for (const node of level) {
      for (const child of node.children) {
        if (child.classList.contains('cerber-cal-marker')) continue;
        if (coversEvent(child) && hasPaint(child)) return child;
        next.push(child);
      }
    }
    level = next;
  }
  // Немає елемента з фоном — це не "плашка" події (напр. порожні комірки all-day рядка)
  return null;
}

function getVisibleText(element) {
  let text = '';
  element.childNodes.forEach(function walk(node) {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent;
    else if (node.nodeType === Node.ELEMENT_NODE && !node.classList.contains('cerber-cal-marker')) {
      node.childNodes.forEach(walk);
    }
  });
  return text.replace(/\s+/g, ' ').trim();
}

// Агрегований чип Google Tasks ("2 pending tasks") — таймер для нього не потрібен.
// Окремі задачі з часом (іконка ◯) — звичайні слоти, на них маркер показуємо.
function isTaskChip(event) {
  const text = getVisibleText(event).toLowerCase();
  const aria = (event.getAttribute('aria-label') || '').toLowerCase();
  const counter = /^\d+\s+(\S+\s+)?(tasks?|задач\S*|завдан\S*)/;
  return counter.test(text) || counter.test(aria);
}

function findEventContainer(event) {
  // Пріоритетні селектори для контейнера кнопки (включаючи jsname структуру)
  const contentSelectors = [
    '[data-eventchip]', // Прямий селектор для event chips
    '.Jcb6qd', // Event content container з HTML структури
    '.fFwDnf', // Event details container
    '.GTG3wb', // Event wrapper з HTML структури
    '.fWDasd', // Події в денному вигляді
    '[data-eventid]', // Fallback до основного селектора
    '.ChfiMc' // Event element class з HTML структури
  ];

  // Спробуємо знайти підходящий контейнер
  for (const selector of contentSelectors) {
    const container = event.querySelector(selector);
    if (container) {
      return container;
    }
  }

  // Якщо не знайшли спеціальний контейнер, використовуємо сам event
  return event;
}

// ---------------- Hover-попап для старту таймера ----------------

const HOVER_HIDE_DELAY = 250;   // мс після виходу курсора до приховування попапа
const SWITCH_DELAY = 300;       // мс затримки перед перемиканням попапа на іншу подію
const SUCCESS_CLOSE_DELAY = 500;   // попап закривається через 0.5с після успіху
const SUCCESS_HOLD_DELAY = 1500;   // скільки кнопка в події тримає зелений ✓
const ERROR_RESET_DELAY = 1000;

// Вибір проєкту користувачем для конкретної події (живе до перезавантаження сторінки)
const manualProjectChoice = new Map();
// Змінена користувачем назва таймера для конкретної події (живе до перезавантаження сторінки)
const manualTimerTitle = new Map();

// Назва таймера: змінена вручну в попапі або назва події
function resolveTimerTitle(eventElement) {
  const custom = manualTimerTitle.get(getEventKey(eventElement));
  return (custom && custom.trim()) || getEventTitle(eventElement);
}

const popupState = {
  el: null,
  eventElement: null,
  anchor: null,
  switchTimer: null,   // відкладене перемикання попапа на іншу подію
  raised: [],          // елементи, яким тимчасово підняли z-index
  hideTimer: null,
  refresh: null
};

// Попап "зайнятий", поки для його події йде запуск таймера (або показується результат)
function isPopupBusy() {
  return !!(popupState.eventElement && getRunState(popupState.eventElement) !== 'idle');
}

const ICONS = {
  play: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M8 5.5v13l11-6.5z"/></svg>',
  ok: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  fail: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  spinner: '<span class="cerber-pop__spinner"></span>'
};

function getEventKey(eventElement) {
  return eventElement.getAttribute('data-eventid') || getEventTitle(eventElement);
}

// Єдиний список проєктів із вкладки "Projects" налаштувань
function getProjectsList() {
  return (settings && Array.isArray(settings.projects)) ? settings.projects : [];
}

// Проєкт для події: ручний вибір має пріоритет над збігом за ключовим словом
function resolveProjectId(eventElement, title) {
  const key = getEventKey(eventElement);
  if (manualProjectChoice.has(key)) return manualProjectChoice.get(key);
  return findProjectId(title) || '';
}

function updateMarkerState(marker, eventElement) {
  const title = getEventTitle(eventElement);
  const hasProject = !!resolveProjectId(eventElement, title);
  marker.classList.toggle('cerber-cal-marker--matched', hasProject);
}

function attachHoverPopup(eventElement, anchor) {
  if (eventElement._cerberHoverAttached) return; // маркер могли додати повторно
  eventElement._cerberHoverAttached = true;
  const open = () => openPopup(eventElement, findMarkerHost(eventElement) || anchor);

  eventElement.addEventListener('mouseenter', () => {
    clearTimeout(popupState.hideTimer);
    clearTimeout(popupState.switchTimer);
    if (popupState.el && popupState.eventElement === eventElement) return;
    if (isPopupBusy()) return; // не перемикаємось, поки йде запит

    if (popupState.el && isOnPathToPopup(eventElement)) {
      // Подія лежить між активною подією та її попапом: курсор, імовірно, просто
      // проходить через неї до попапа. Перемикаємось лише якщо курсор тут затримався.
      popupState.switchTimer = setTimeout(open, SWITCH_DELAY);
    } else {
      // В усіх інших випадках — одразу, без затримки
      open();
    }
  });
  eventElement.addEventListener('mouseleave', () => {
    clearTimeout(popupState.switchTimer);
    scheduleHide();
  });
}

function scheduleHide() {
  clearTimeout(popupState.hideTimer);
  popupState.hideTimer = setTimeout(() => {
    if (!popupState.el || isPopupBusy()) return;
    // Поки відкритий нативний дропдаун select — не ховаємо
    const active = document.activeElement;
    // Поки відкритий дропдаун або користувач редагує назву — не ховаємо
    if (active && (active.tagName === 'SELECT' || active.tagName === 'INPUT') && popupState.el.contains(active)) return;
    if (popupState.el.matches(':hover')) return;
    if (popupState.eventElement && popupState.eventElement.matches(':hover')) return;
    closePopup();
  }, HOVER_HIDE_DELAY);
}

// Чи перетинає подія "коридор" між активною подією та її попапом
function isOnPathToPopup(eventElement) {
  if (!popupState.el || !popupState.anchor || !document.contains(popupState.anchor)) return false;
  const a = popupState.anchor.getBoundingClientRect();
  const p = popupState.el.getBoundingClientRect();
  // Попап стоїть праворуч/ліворуч на рівні верху події, тож курсор іде до нього
  // горизонтально в межах висоти самої події
  const corridor = {
    left: Math.min(a.left, p.left),
    right: Math.max(a.right, p.right),
    top: a.top,
    bottom: a.bottom
  };
  // Горизонтально — лише проміжок між подією та попапом
  if (p.left >= a.right) { corridor.left = a.left + a.width / 2; corridor.right = p.left; }
  else if (p.right <= a.left) { corridor.left = p.right; corridor.right = a.left + a.width / 2; }
  const r = eventElement.getBoundingClientRect();
  return r.left < corridor.right && r.right > corridor.left &&
         r.top < corridor.bottom && r.bottom > corridor.top;
}

// Події, що перекриваються (дві зустрічі в один час), Google малює одна поверх одної.
// Активну подію піднімаємо нагору, щоб її кнопку ▶ не закривала сусідня, а шлях
// курсора до попапа проходив по самій події. Піднімаємо сам елемент і його
// позиціоновані предки, доки вони не містять інших подій.
function raiseEvent(eventElement) {
  lowerEvent();
  const selector = '[data-eventid], [data-eventchip]';
  let node = eventElement;
  for (let depth = 0; node && node !== document.body && depth < 4; depth++) {
    if (node !== eventElement) {
      const others = Array.from(node.querySelectorAll(selector))
        .filter(el => el !== eventElement && !eventElement.contains(el) && !el.contains(eventElement));
      if (others.length) break;
    }
    if (window.getComputedStyle(node).position !== 'static') {
      popupState.raised.push({ node, zIndex: node.style.getPropertyValue('z-index'), priority: node.style.getPropertyPriority('z-index') });
      node.style.setProperty('z-index', '1000', 'important');
    }
    node = node.parentElement;
  }
}

function lowerEvent() {
  popupState.raised.forEach(({ node, zIndex, priority }) => {
    if (zIndex) node.style.setProperty('z-index', zIndex, priority);
    else node.style.removeProperty('z-index');
  });
  popupState.raised = [];
}

function closePopup() {
  clearTimeout(popupState.hideTimer);
  clearTimeout(popupState.switchTimer);
  if (popupState.el) popupState.el.remove();
  if (popupState.eventElement) popupState.eventElement.classList.remove('cerber-cal-active');
  lowerEvent();
  popupState.el = null;
  popupState.eventElement = null;
  popupState.anchor = null;
  popupState.refresh = null;
}

function isDarkPage() {
  let node = document.querySelector('[role="main"]') || document.body;
  while (node) {
    const bg = getComputedStyle(node).backgroundColor;
    const m = bg && bg.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
    if (m && (m[4] === undefined || parseFloat(m[4]) > 0)) {
      return (0.299 * m[1] + 0.587 * m[2] + 0.114 * m[3]) < 128;
    }
    node = node.parentElement;
  }
  return false;
}

function buildProjectOptions(select, selectedId) {
  const projects = getProjectsList();
  select.innerHTML = '';
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = projects.length ? '— оберіть проєкт —' : '— немає проєктів у налаштуваннях —';
  select.appendChild(placeholder);
  projects.forEach(project => {
    const option = document.createElement('option');
    option.value = project.projectId;
    option.textContent = project.name;
    select.appendChild(option);
  });
  if (selectedId && !projects.some(p => p.projectId === selectedId)) {
    const option = document.createElement('option');
    option.value = selectedId;
    option.textContent = `(немає в списку) ${selectedId}`;
    select.appendChild(option);
  }
  select.value = selectedId || '';
}

function openPopup(eventElement, anchor) {
  if (!document.contains(anchor)) return;
  closePopup();

  const title = getEventTitle(eventElement);
  const projectId = resolveProjectId(eventElement, title);
  const autoMatched = !manualProjectChoice.has(getEventKey(eventElement)) && !!projectId;

  const pop = document.createElement('div');
  pop.className = 'cerber-pop' + (isDarkPage() ? ' cerber-pop--dark' : '');
  pop.innerHTML = `
    <input type="text" class="cerber-pop__title" spellcheck="false"
           title="Назва таймера — можна змінити (Enter — запустити)">
    <div class="cerber-pop__row">
      <select class="cerber-pop__select"></select>
      <button type="button" class="cerber-pop__start" title="Запустити таймер"></button>
    </div>
    <div class="cerber-pop__hint"></div>
  `;
  const titleInput = pop.querySelector('.cerber-pop__title');
  titleInput.placeholder = title;
  titleInput.value = resolveTimerTitle(eventElement);

  const select = pop.querySelector('.cerber-pop__select');
  const startBtn = pop.querySelector('.cerber-pop__start');
  const hint = pop.querySelector('.cerber-pop__hint');
  buildProjectOptions(select, projectId);

  const refresh = () => {
    const state = getRunState(eventElement);
    setStartButtonState(startBtn, state);
    select.disabled = state !== 'idle';
    titleInput.disabled = state !== 'idle';
    startBtn.disabled = state === 'idle' ? !select.value : true;
    const titleChanged = titleInput.value.trim() && titleInput.value.trim() !== title;
    titleInput.classList.toggle('cerber-pop__title--changed', !!titleChanged);
    if (!select.value) hint.textContent = 'Проєкт не знайдено — оберіть зі списку';
    else if (titleChanged) hint.textContent = 'Назву змінено — Esc у полі поверне початкову';
    else if (autoMatched && select.value === projectId) hint.textContent = 'Підібрано за ключовим словом';
    else hint.textContent = '';
  };
  refresh();

  select.addEventListener('change', () => {
    manualProjectChoice.set(getEventKey(eventElement), select.value);
    const marker = eventElement.querySelector('.cerber-cal-marker');
    if (marker) updateMarkerState(marker, eventElement);
    refresh();
  });
  select.addEventListener('blur', () => scheduleHide());

  titleInput.addEventListener('input', () => {
    const value = titleInput.value.trim();
    const key = getEventKey(eventElement);
    if (value && value !== title) manualTimerTitle.set(key, titleInput.value);
    else manualTimerTitle.delete(key);
    refresh();
  });
  titleInput.addEventListener('focus', () => titleInput.select());
  titleInput.addEventListener('blur', () => {
    if (!titleInput.value.trim()) titleInput.value = title; // порожнє поле = назва події
    scheduleHide();
  });
  titleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (select.value) runTimer(eventElement, select.value);
    } else if (e.key === 'Escape' && titleInput.value !== title) {
      // Перший Esc — повертає назву події, другий — закриває попап
      e.preventDefault();
      e.stopPropagation();
      titleInput.value = title;
      manualTimerTitle.delete(getEventKey(eventElement));
      refresh();
    }
  });

  startBtn.addEventListener('click', () => {
    if (select.value) runTimer(eventElement, select.value);
  });

  // Не даємо Google Calendar обробляти кліки/клавіші всередині попапа
  ['mousedown', 'mouseup', 'click', 'dblclick', 'keydown', 'keyup', 'keypress'].forEach(type => {
    pop.addEventListener(type, e => {
      if (type === 'keydown' && e.key === 'Escape' && !isPopupBusy()) closePopup();
      e.stopPropagation();
    });
  });
  pop.addEventListener('mouseenter', () => {
    clearTimeout(popupState.hideTimer);
    clearTimeout(popupState.switchTimer); // дійшли до попапа — не перемикаємось
  });
  pop.addEventListener('mouseleave', () => scheduleHide());

  document.body.appendChild(pop);
  popupState.el = pop;
  popupState.eventElement = eventElement;
  popupState.anchor = anchor;
  popupState.refresh = refresh;
  eventElement.classList.add('cerber-cal-active');
  raiseEvent(eventElement);
  positionPopup(pop, anchor);
}

// ---------------- Запуск таймера (спільний для кнопки в події та в попапі) ----------------

function getRunState(eventElement) {
  return eventElement._cerberRun || 'idle';
}

function setRunState(eventElement, state) {
  eventElement._cerberRun = state;
  const marker = eventElement.querySelector('.cerber-cal-marker');
  if (marker) renderMarker(marker, state);
  if (popupState.eventElement === eventElement && popupState.refresh) popupState.refresh();
}

async function runTimer(eventElement, projectId) {
  if (!projectId || getRunState(eventElement) !== 'idle') return;
  const title = resolveTimerTitle(eventElement);

  setRunState(eventElement, 'loading');
  const TIMEOUT_MS = 20000;
  let timeoutId;
  const ok = await Promise.race([
    createTimer(title, projectId),
    new Promise(resolve => {
      timeoutId = setTimeout(() => {
        showNotification('Cerber не відповів за 20 секунд — таймер, можливо, не створено', 'error');
        resolve(false);
      }, TIMEOUT_MS);
    })
  ]);
  clearTimeout(timeoutId);
  setRunState(eventElement, ok ? 'success' : 'error');

  if (ok) {
    const project = getProjectsList().find(p => p.projectId === projectId);
    showNotification(`Таймер запущено: "${title}"${project ? ` — ${project.name}` : ''}`, 'success');
    setTimeout(() => {
      if (popupState.eventElement === eventElement) closePopup();
    }, SUCCESS_CLOSE_DELAY);
    setTimeout(() => setRunState(eventElement, 'idle'), SUCCESS_HOLD_DELAY);
  } else {
    setTimeout(() => {
      setRunState(eventElement, 'idle');
      if (popupState.eventElement === eventElement) scheduleHide();
    }, ERROR_RESET_DELAY);
  }
}

// Кутик, що при наведенні на подію з підібраним проєктом перетворюється на кнопку ▶
function renderMarker(marker, state) {
  marker.dataset.state = state;
  marker.classList.toggle('cerber-cal-marker--run', state !== 'idle');
  marker.innerHTML = {
    idle: ICONS.play,
    loading: ICONS.spinner,
    success: ICONS.ok,
    error: ICONS.fail
  }[state];
}

function setupMarkerPlayButton(marker, eventElement) {
  marker.title = 'Запустити таймер';
  renderMarker(marker, getRunState(eventElement));

  // Не даємо Google Calendar відкрити картку події / почати drag
  ['pointerdown', 'mousedown', 'mouseup', 'dblclick'].forEach(type => {
    marker.addEventListener(type, e => {
      e.stopPropagation();
      e.preventDefault();
    });
  });
  marker.addEventListener('click', e => {
    e.stopPropagation();
    e.preventDefault();
    const projectId = resolveProjectId(eventElement, getEventTitle(eventElement));
    if (projectId) runTimer(eventElement, projectId);
  });
}

function positionPopup(pop, anchor) {
  const r = anchor.getBoundingClientRect();
  const pw = pop.offsetWidth;
  const ph = pop.offsetHeight;
  const margin = 6;
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;

  // Праворуч від події, якщо влазить; інакше — ліворуч
  let left = r.right + margin;
  if (left + pw > vw - margin) left = r.left - pw - margin;
  if (left < margin) left = Math.max(margin, Math.min(vw - pw - margin, r.left));

  let top = r.top;
  if (top + ph > vh - margin) top = vh - ph - margin;
  if (top < margin) top = margin;

  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function setStartButtonState(button, state) {
  button.dataset.state = state;
  button.innerHTML = {
    idle: ICONS.play,
    loading: ICONS.spinner,
    success: ICONS.ok,
    error: ICONS.fail
  }[state];
}

// Попап прив'язаний до позиції події — при скролі календаря ховаємо його
window.addEventListener('scroll', (e) => {
  if (!popupState.el || isPopupBusy()) return;
  // Скрол всередині самого попапа (напр. текст у полі назви при End/Home/стрілках) — ігноруємо
  if (e.target instanceof Node && popupState.el.contains(e.target)) return;
  closePopup();
}, true);

function getEventTitle(eventElement) {
  // Пріоритетні селектори для отримання чистого заголовку події
  const titleSelectors = [
    '.I0UMhf', // Основний заголовок події в новій структурі
    '[data-eventchip] .I0UMhf', // Заголовок в event chip
    '.lhydbb .I0UMhf', // Заголовок в контейнері події
    '.KcY3wb .I0UMhf', // Заголовок в wrapper
    '[data-text]', // Прямий селектор для тексту
    '.FAxxKc', // Старий селектор для заголовку
    '.nWQGrd', // Альтернативний селектор
  ];

  // Спробуємо знайти чистий заголовок через специфічні селектори
  for (const selector of titleSelectors) {
    const titleElement = eventElement.querySelector(selector);
    if (titleElement && titleElement.textContent && titleElement.textContent.trim()) {
      const cleanTitle = titleElement.textContent.trim();
      // Перевіряємо, що це не час або інша додаткова інформація
      if (!isTimeOrExtraInfo(cleanTitle)) {
        return cleanTitle;
      }
    }
  }

  // Якщо не знайшли через специфічні селектори, спробуємо aria-label з очищенням
  const ariaLabel = eventElement.getAttribute('aria-label');
  if (ariaLabel) {
    return extractTitleFromAriaLabel(ariaLabel);
  }

  // Останній варіант - textContent з очищенням
  const textContent = eventElement.textContent;
  if (textContent) {
    return extractTitleFromText(textContent);
  }

  return 'Untitled Event';
}

// Функція для перевірки, чи є текст часом або додатковою інформацією
function isTimeOrExtraInfo(text) {
  // Перевіряємо на час (формати: 09:00, 10:30, 12:00 – 13:00, тощо)
  const timePattern = /^\d{1,2}:\d{2}(\s*[-–]\s*\d{1,2}:\d{2})?$/;
  if (timePattern.test(text)) return true;

  // Перевіряємо на дату
  const datePattern = /\d{1,2}\s+(січня|лютого|березня|квітня|травня|червня|липня|серпня|вересня|жовтня|листопада|грудня|January|February|March|April|May|June|July|August|September|October|November|December)/i;
  if (datePattern.test(text)) return true;

  // Перевіряємо на короткі службові тексти
  const serviceTexts = ['No location', 'Accepted', 'Declined', 'Needs RSVP', 'Color:', 'Completed'];
  if (serviceTexts.some(service => text.includes(service))) return true;

  return false;
}

// Функція для витягування заголовку з aria-label
function extractTitleFromAriaLabel(ariaLabel) {
  const parts = ariaLabel.split(',').map(part => part.trim());

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];

    if (i === 0 && part.includes('to') && /\d{1,2}:\d{2}/.test(part)) {
      continue;
    }

    if (isTimeOrExtraInfo(part)) {
      continue;
    }

    if (part.includes('@') || part.length < 3) {
      continue;
    }

    if (/\d{4}/.test(part) || /\d{1,2}\s+\w+/.test(part)) {
      continue;
    }

    if (part.length > 2) {
      return part;
    }
  }

  return parts.find(part => part.length > 2 && !isTimeOrExtraInfo(part)) || parts[0] || 'Untitled Event';
}

// Функція для витягування заголовку з textContent
function extractTitleFromText(textContent) {
  const cleanText = textContent.trim();

  const lines = cleanText.split('\n').map(line => line.trim()).filter(line => line.length > 0);

  for (const line of lines) {
    if (!isTimeOrExtraInfo(line) && line.length > 2) {
      return line;
    }
  }

  return lines[0] || cleanText || 'Untitled Event';
}

function findProjectId(title) {
  if (!settings || !settings.calendarProjectMappings) return null;

  const lowerTitle = title.toLowerCase();

  for (const mapping of settings.calendarProjectMappings) {
    if (lowerTitle.includes(mapping.keyword.toLowerCase())) {
      return mapping.projectId;
    }
  }

  return null;
}

// Створює таймер у Cerber. Повертає true при успіху; помилки показує нотифікацією.
async function createTimer(title, projectId) {
  if (!settings || !settings.meeting_category_id) {
    showNotification('Будь ласка, налаштуйте extension (Meeting Category ID на вкладці General)', 'error');
    return false;
  }
  if (!projectId) {
    showNotification(`Не обрано проєкт для події: "${title}"`, 'error');
    return false;
  }

  try {
    // Переконуємось, що сесія Cerber активна (встановлює cookie в background).
    await fetchToken();

    // Пробуємо знайти таск за назвою події (прив'язуємо таймер, якщо збіг рівно один).
    let taskId = null;
    try {
      taskId = await getTaskId(projectId, title);
    } catch (e) {
      console.warn('Task lookup failed, creating timer without task:', e);
    }

    const payload = {
      title: title,
      project_id: projectId,
      category_id: settings.meeting_category_id,
      timer_type: settings.selectedLocation === 'OFFICE' ? 'FROM_OFFICE' : 'FROM_HOME'
    };
    if (taskId) {
      payload.task_id = taskId;
    }

    const response = await sendRequest('/timers/', 'POST', {
      'Accept': 'application/json, text/plain, */*',
      'Content-Type': 'application/json',
      'X-Content-Scope': 'OWNER'
    }, payload);

    if (response.success) return true;

    console.error('Timer creation failed:', response);
    showNotification(`Помилка створення таймера: ${response.error || 'Unknown error'}`, 'error');
    return false;
  } catch (error) {
    console.error('Timer creation exception:', error);
    if (error && error.toString && error.toString().includes('Failed to fetch token')) {
      showNotification('Помилка авторизації. Будь ласка, перевірте налаштування email та пароля в extension.', 'error');
    } else {
      showNotification(`Помилка: ${(error && error.message) || error}`, 'error');
    }
    return false;
  }
}

function showNotification(message, type) {
  const notification = document.createElement('div');
  notification.className = `timer-notification ${type}`;
  notification.textContent = message;
  document.body.appendChild(notification);

  setTimeout(() => {
    notification.classList.add('show');
  }, 10);

  setTimeout(() => {
    notification.classList.remove('show');
    setTimeout(() => notification.remove(), 300);
  }, 4000);
}
