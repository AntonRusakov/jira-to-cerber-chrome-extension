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
      if (mutation.target.classList && mutation.target.classList.contains('timer-btn')) {
        return false;
      }

      // Ігноруємо зміни в елементах, які вже мають наші кнопки
      if (mutation.target.querySelector && mutation.target.querySelector('.timer-btn')) {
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

        // Перевіряємо, чи вже є кнопка
        const existingButton = event.querySelector('.timer-btn');
        if (existingButton) {
          event.setAttribute('data-timer-processed', 'true');
          return;
        }

        // Додаткова валідація: перевіряємо, чи це справді подія календаря
        if (!isValidCalendarEvent(event)) {
          return;
        }

        // Створюємо кнопку
        const button = createTimerButton(event);

        // Знаходимо найкращий контейнер для кнопки
        const eventContent = findEventContainer(event);

        if (eventContent) {
          // Перевіряємо, чи елемент видимий і має розміри
          const rect = eventContent.getBoundingClientRect();

          if (rect.width > 10 && rect.height > 9) { // Мінімальні розміри для події
            // Встановлюємо позиціонування
            const computedStyle = window.getComputedStyle(eventContent);
            if (computedStyle.position === 'static') {
              eventContent.style.position = 'relative';
            }

            // Додаємо кнопку з додатковими атрибутами для стійкості
            button.setAttribute('data-extension-button', 'timer');
            button.setAttribute('data-event-id', event.getAttribute('data-eventid') || 'unknown');
            eventContent.appendChild(button);

            // Позначаємо подію як оброблену з додатковими атрибутами
            event.setAttribute('data-timer-processed', 'true');
            event.setAttribute('data-timer-button-id', button.id);

            // Додаємо обсервер для відстеження видалення кнопки
            const buttonObserver = new MutationObserver((mutations) => {
              mutations.forEach(mutation => {
                if (mutation.type === 'childList' && mutation.removedNodes.length > 0) {
                  const removedButton = Array.from(mutation.removedNodes).find(node =>
                    node === button || (node.classList && node.classList.contains('timer-btn'))
                  );

                  if (removedButton) {
                    event.removeAttribute('data-timer-processed');
                    setTimeout(() => addTimerButtons(), 100);
                    buttonObserver.disconnect();
                  }
                }
              });
            });

            buttonObserver.observe(eventContent, { childList: true });
          }
        }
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

function createTimerButton(eventElement) {
  const button = document.createElement('div');
  button.className = 'timer-btn';
  button.innerHTML = '⏱️';
  button.title = 'Створити таймер';

  button.addEventListener('click', async (e) => {
    e.stopPropagation();
    e.preventDefault();

    const eventTitle = getEventTitle(eventElement);
    if (!eventTitle) {
      showNotification('Не вдалося отримати назву події', 'error');
      return;
    }

    await createTimer(eventTitle, button);
  });

  return button;
}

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

async function createTimer(title, buttonElement) {
  if (!settings || !settings.meeting_category_id) {
    showNotification('Будь ласка, налаштуйте extension (Meeting Category ID на вкладці Jira)', 'error');
    return;
  }

  // Показуємо лоадер
  const originalContent = buttonElement.innerHTML;
  buttonElement.innerHTML = '⏳';
  buttonElement.style.pointerEvents = 'none';

  try {
    const projectId = findProjectId(title);

    if (!projectId) {
      console.error('No project ID found for event title:', title);
      showNotification(`Не знайдено Project ID для події: "${title}"`, 'error');
      buttonElement.innerHTML = originalContent;
      buttonElement.style.backgroundColor = '#ffcccc';
      buttonElement.style.pointerEvents = 'auto';
      return;
    }

    // Переконуємось, що сесія Cerber активна (встановлює cookie в background).
    await fetchToken();

    // Пробуємо знайти таск за назвою події (прив'язуємо таймер, якщо збіг рівно один).
    const taskId = await getTaskId(projectId, title);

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

    if (response.success) {
      buttonElement.innerHTML = originalContent;
      buttonElement.style.backgroundColor = '#90EE90';
      showNotification('Таймер створено успішно!', 'success');
    } else {
      console.error('Timer creation failed:', response);
      showNotification(`Помилка створення таймера: ${response.error || 'Unknown error'}`, 'error');
      buttonElement.innerHTML = originalContent;
      buttonElement.style.backgroundColor = '#ffcccc';
    }
  } catch (error) {
    console.error('Timer creation exception:', error);

    if (error && error.toString && error.toString().includes('Failed to fetch token')) {
      showNotification('Помилка авторизації. Будь ласка, перевірте налаштування email та пароля в extension.', 'error');
    } else {
      showNotification(`Помилка: ${error.message || error}`, 'error');
    }

    buttonElement.innerHTML = originalContent;
    buttonElement.style.backgroundColor = '#ffcccc';
  } finally {
    buttonElement.style.pointerEvents = 'auto';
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
