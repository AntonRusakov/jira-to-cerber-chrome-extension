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

        // Маркер кріпимо до елемента, який малює кольоровий прямокутник події,
        // щоб кут точно збігався з кутом "плашки" (а не з внутрішнім текстовим блоком з padding)
        const eventContent = findMarkerHost(event);
        if (!eventContent) return;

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
        marker.style.setProperty('border-top-right-radius', hostStyle.borderTopRightRadius || '0', 'important');
        updateMarkerState(marker, event);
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
  return event;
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

const HOVER_SHOW_DELAY = 300;   // мс наведення до показу попапа
const HOVER_HIDE_DELAY = 250;   // мс після виходу курсора до приховування
const SUCCESS_CLOSE_DELAY = 500;
const ERROR_RESET_DELAY = 1000;

// Вибір проєкту користувачем для конкретної події (живе до перезавантаження сторінки)
const manualProjectChoice = new Map();

const popupState = {
  el: null,
  eventElement: null,
  anchor: null,
  showTimer: null,
  hideTimer: null,
  busy: false
};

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
  eventElement.addEventListener('mouseenter', () => {
    clearTimeout(popupState.hideTimer);
    if (popupState.el && popupState.eventElement === eventElement) return;
    if (popupState.busy) return; // не перемикаємось, поки йде запит
    clearTimeout(popupState.showTimer);
    popupState.showTimer = setTimeout(() => openPopup(eventElement, findMarkerHost(eventElement) || anchor), HOVER_SHOW_DELAY);
  });
  eventElement.addEventListener('mouseleave', () => {
    clearTimeout(popupState.showTimer);
    scheduleHide();
  });
}

function scheduleHide() {
  clearTimeout(popupState.hideTimer);
  popupState.hideTimer = setTimeout(() => {
    if (!popupState.el || popupState.busy) return;
    // Поки відкритий нативний дропдаун select — не ховаємо
    const active = document.activeElement;
    if (active && active.tagName === 'SELECT' && popupState.el.contains(active)) return;
    if (popupState.el.matches(':hover')) return;
    if (popupState.eventElement && popupState.eventElement.matches(':hover')) return;
    closePopup();
  }, HOVER_HIDE_DELAY);
}

function closePopup() {
  clearTimeout(popupState.hideTimer);
  clearTimeout(popupState.showTimer);
  if (popupState.el) popupState.el.remove();
  if (popupState.eventElement) popupState.eventElement.classList.remove('cerber-cal-active');
  popupState.el = null;
  popupState.eventElement = null;
  popupState.anchor = null;
  popupState.busy = false;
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
  placeholder.textContent = projects.length ? '— выберите проект —' : '— нет проектов в настройках —';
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
    option.textContent = `(нет в списке) ${selectedId}`;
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
    <div class="cerber-pop__title"></div>
    <div class="cerber-pop__row">
      <select class="cerber-pop__select"></select>
      <button type="button" class="cerber-pop__start" title="Запустить таймер"></button>
    </div>
    <div class="cerber-pop__hint"></div>
  `;
  const titleEl = pop.querySelector('.cerber-pop__title');
  titleEl.textContent = title;
  titleEl.title = title;

  const select = pop.querySelector('.cerber-pop__select');
  const startBtn = pop.querySelector('.cerber-pop__start');
  const hint = pop.querySelector('.cerber-pop__hint');
  buildProjectOptions(select, projectId);

  const refresh = () => {
    startBtn.disabled = !select.value || popupState.busy;
    if (!select.value) hint.textContent = 'Проект не найден — выберите из списка';
    else if (autoMatched && select.value === projectId) hint.textContent = 'Подобран по ключевому слову';
    else hint.textContent = '';
  };
  setStartButtonState(startBtn, 'idle');
  refresh();

  select.addEventListener('change', () => {
    manualProjectChoice.set(getEventKey(eventElement), select.value);
    const marker = anchor.querySelector('.cerber-cal-marker');
    if (marker) updateMarkerState(marker, eventElement);
    refresh();
  });
  select.addEventListener('blur', () => scheduleHide());

  startBtn.addEventListener('click', async () => {
    if (popupState.busy || !select.value) return;
    popupState.busy = true;
    select.disabled = true;
    setStartButtonState(startBtn, 'loading');

    const ok = await createTimer(title, select.value);
    if (popupState.el !== pop) return; // попап вже закрили

    if (ok) {
      setStartButtonState(startBtn, 'success');
      setTimeout(() => {
        if (popupState.el === pop) closePopup();
      }, SUCCESS_CLOSE_DELAY);
    } else {
      setStartButtonState(startBtn, 'error');
      setTimeout(() => {
        if (popupState.el !== pop) return;
        popupState.busy = false;
        select.disabled = false;
        setStartButtonState(startBtn, 'idle');
        refresh();
        scheduleHide();
      }, ERROR_RESET_DELAY);
    }
  });

  // Не даємо Google Calendar обробляти кліки/клавіші всередині попапа
  ['mousedown', 'mouseup', 'click', 'dblclick', 'keydown'].forEach(type => {
    pop.addEventListener(type, e => {
      if (type === 'keydown' && e.key === 'Escape' && !popupState.busy) closePopup();
      e.stopPropagation();
    });
  });
  pop.addEventListener('mouseenter', () => clearTimeout(popupState.hideTimer));
  pop.addEventListener('mouseleave', () => scheduleHide());

  document.body.appendChild(pop);
  popupState.el = pop;
  popupState.eventElement = eventElement;
  popupState.anchor = anchor;
  eventElement.classList.add('cerber-cal-active');
  positionPopup(pop, anchor);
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
window.addEventListener('scroll', () => {
  if (popupState.el && !popupState.busy) closePopup();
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
    showNotification('Будь ласка, налаштуйте extension (Meeting Category ID на вкладці Jira)', 'error');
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
