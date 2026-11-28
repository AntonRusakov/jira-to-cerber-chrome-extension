document.addEventListener('DOMContentLoaded', () => {
    const emailInput = document.getElementById('email');
    const passwordInput = document.getElementById('password');
    const analysisCategoryInput = document.getElementById('analysis_category_id');
    const developmentCategoryInput = document.getElementById('development_category_id');
    const meetingCategoryInput = document.getElementById('meeting_category_id');
    const bugFixingCategoryInput = document.getElementById('bug_fixing_category_id');
    const projectsListContainer = document.getElementById('projectsList');
    const addProjectButton = document.getElementById('addProject');
    const projectMappingsContainer = document.getElementById('projectMappings');
    const addMappingButton = document.getElementById('addMapping');
    const calendarProjectMappingsContainer = document.getElementById('calendarProjectMappings');
    const addCalendarMappingButton = document.getElementById('addCalendarMapping');
    const saveButton = document.getElementById('save');
    const locationInputs = document.querySelectorAll('input[name="location"]');
    const tabButtons = document.querySelectorAll('.tab-button');
    const tabPanels = document.querySelectorAll('.tab-panel');

    function switchTab(tabName) {
        tabButtons.forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tabName));
        tabPanels.forEach(panel => panel.classList.toggle('active', panel.id === `tab-${tabName}`));
    }

    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // ---- Projects registry (общий список "имя проекта" -> Cerber Project ID) ----

    function getProjectsList() {
        return [...projectsListContainer.querySelectorAll('.two-col-mapping')].map(row => ({
            name: row.querySelector('.project-name').value.trim(),
            projectId: row.querySelector('.project-uuid').value.trim()
        })).filter(project => project.name && project.projectId);
    }

    function populateProjectSelect(selectEl, selectedValue = '') {
        const projects = getProjectsList();
        selectEl.innerHTML = '<option value="">— выберите проект —</option>';
        projects.forEach(project => {
            const option = document.createElement('option');
            option.value = project.projectId;
            option.textContent = project.name;
            selectEl.appendChild(option);
        });
        if (selectedValue && !projects.some(project => project.projectId === selectedValue)) {
            const option = document.createElement('option');
            option.value = selectedValue;
            option.textContent = `(нет в списке проектов) ${selectedValue}`;
            selectEl.appendChild(option);
        }
        selectEl.value = selectedValue;
    }

    function refreshAllProjectSelects() {
        document.querySelectorAll('select.project-select').forEach(selectEl => {
            populateProjectSelect(selectEl, selectEl.value);
        });
    }

    function addProjectRow(name = '', projectId = '') {
        const row = document.createElement('div');
        row.className = 'two-col-mapping';
        row.innerHTML = `
          <input type="text" class="project-name" placeholder="Название проекта" value="${name}">
          <input type="text" class="project-uuid" placeholder="Cerber Project ID (UUID)" value="${projectId}">
          <button type="button" class="remove-mapping">X</button>
        `;
        projectsListContainer.appendChild(row);

        row.querySelector('.remove-mapping').addEventListener('click', () => {
            row.remove();
            refreshAllProjectSelects();
        });
    }

    projectsListContainer.addEventListener('input', () => refreshAllProjectSelects());

    // ---- Jira project mappings ----

    function addProjectMapping(subdomain = '', shortcode = '', projectId = '') {
        const mappingDiv = document.createElement('div');
        mappingDiv.className = 'project-mapping';
        mappingDiv.innerHTML = `
          <div>
            <label>Jira Subdomain</label>
            <input type="text" class="subdomain" placeholder="cpcs" value="${subdomain}">
          </div>
          <div>
            <label>Jira Project Shortcode</label>
            <input type="text" class="shortcode" placeholder="cpcs" value="${shortcode}">
          </div>
          <div>
            <label>Cerber Project</label>
            <select class="project_id project-select"></select>
          </div>
          <div>
            <label>&nbsp;</label>
            <button type="button" class="remove-mapping">X</button>
          </div>
        `;
        projectMappingsContainer.appendChild(mappingDiv);
        populateProjectSelect(mappingDiv.querySelector('.project_id'), projectId);

        mappingDiv.querySelector('.remove-mapping').addEventListener('click', () => {
            mappingDiv.remove();
        });
    }

    // ---- Calendar project mappings ----

    function addCalendarMapping(keyword = '', projectId = '') {
        const mappingDiv = document.createElement('div');
        mappingDiv.className = 'two-col-mapping';
        mappingDiv.innerHTML = `
          <input type="text" class="keyword" placeholder="Ключевое слово" value="${keyword}">
          <select class="projectId project-select"></select>
          <button type="button" class="remove-mapping">X</button>
        `;
        calendarProjectMappingsContainer.appendChild(mappingDiv);
        populateProjectSelect(mappingDiv.querySelector('.projectId'), projectId);

        mappingDiv.querySelector('.remove-mapping').addEventListener('click', () => {
            mappingDiv.remove();
        });
    }

    // ---- Load / Save ----

    function loadSettings() {
        chrome.storage.sync.get(['email', 'password', 'analysis_category_id', 'development_category_id',
            'meeting_category_id', 'bug_fixing_category_id', 'projectMappings', 'selectedLocation',
            'calendarProjectMappings', 'projects'], (result) => {
            if (result.email) emailInput.value = result.email;
            if (result.password) passwordInput.value = result.password;
            if (result.analysis_category_id) analysisCategoryInput.value = result.analysis_category_id;
            if (result.development_category_id) developmentCategoryInput.value = result.development_category_id;
            if (result.meeting_category_id) meetingCategoryInput.value = result.meeting_category_id;
            if (result.bug_fixing_category_id) bugFixingCategoryInput.value = result.bug_fixing_category_id;
            if (result.selectedLocation) {
                document.getElementById(result.selectedLocation).checked = true;
            }

            projectsListContainer.innerHTML = '';
            (result.projects || []).forEach((project) => {
                addProjectRow(project.name, project.projectId);
            });

            projectMappingsContainer.innerHTML = '';
            (result.projectMappings || []).forEach((mapping) => {
                addProjectMapping(mapping.subdomain, mapping.shortcode, mapping.project_id);
            });

            calendarProjectMappingsContainer.innerHTML = '';
            (result.calendarProjectMappings || []).forEach((mapping) => {
                addCalendarMapping(mapping.keyword, mapping.projectId);
            });
        });
    }

    function saveSettings() {
        const email = emailInput.value;
        const password = passwordInput.value;
        const analysisCategoryId = analysisCategoryInput.value;
        const developmentCategoryId = developmentCategoryInput.value;
        const meetingCategoryId = meetingCategoryInput.value;
        const bugFixingCategoryId = bugFixingCategoryInput.value;
        const selectedLocation = [...locationInputs].find(input => input.checked).id;

        const projects = getProjectsList();

        const projectMappings = [...projectMappingsContainer.querySelectorAll('.project-mapping')].map(mapping => ({
            subdomain: mapping.querySelector('.subdomain').value,
            shortcode: mapping.querySelector('.shortcode').value,
            project_id: mapping.querySelector('.project_id').value
        }));

        const calendarProjectMappings = [...calendarProjectMappingsContainer.querySelectorAll('.two-col-mapping')]
            .map(mapping => ({
                keyword: mapping.querySelector('.keyword').value.trim(),
                projectId: mapping.querySelector('.projectId').value
            }))
            .filter(mapping => mapping.keyword && mapping.projectId);

        chrome.storage.sync.set({
            email, password, analysis_category_id: analysisCategoryId, development_category_id: developmentCategoryId,
            meeting_category_id: meetingCategoryId, bug_fixing_category_id: bugFixingCategoryId, projectMappings,
            selectedLocation, calendarProjectMappings, projects
        }, () => {
            alert('Settings saved');
        });
    }

    // ---- Export / Import (JSON) ----

    const SETTINGS_KEYS = ['email', 'password', 'analysis_category_id', 'development_category_id',
        'meeting_category_id', 'bug_fixing_category_id', 'selectedLocation',
        'projects', 'projectMappings', 'calendarProjectMappings'];
    const ARRAY_KEYS = ['projects', 'projectMappings', 'calendarProjectMappings'];
    const EXPORT_FORMAT = 'cerber-timers-settings';

    function exportSettings() {
        const excludePassword = document.getElementById('excludePassword').checked;
        const keys = excludePassword ? SETTINGS_KEYS.filter(key => key !== 'password') : SETTINGS_KEYS;
        chrome.storage.sync.get(keys, (result) => {
            const data = {
                format: EXPORT_FORMAT,
                version: 1,
                exportedAt: new Date().toISOString(),
                settings: result
            };
            const blob = new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'});
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `cerber-timers-settings-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });
    }

    // Приймає як файл експорту ({format, settings}), так і "голий" об'єкт налаштувань
    function parseImportedSettings(text) {
        let json;
        try {
            json = JSON.parse(text);
        } catch (e) {
            throw new Error('Файл не является корректным JSON');
        }
        const source = (json && json.format === EXPORT_FORMAT && json.settings) ? json.settings : json;
        if (!source || typeof source !== 'object' || Array.isArray(source)) {
            throw new Error('Неверный формат файла настроек');
        }

        const settings = {};
        SETTINGS_KEYS.forEach(key => {
            if (!(key in source)) return;
            const value = source[key];
            if (ARRAY_KEYS.includes(key)) {
                if (!Array.isArray(value)) throw new Error(`Поле "${key}" должно быть массивом`);
                settings[key] = value.filter(item => item && typeof item === 'object');
            } else if (key === 'selectedLocation') {
                if (value === 'OFFICE' || value === 'WFH') settings[key] = value;
            } else if (value !== null && value !== undefined) {
                settings[key] = String(value);
            }
        });

        if (!Object.keys(settings).length) {
            throw new Error('В файле не найдено ни одной известной настройки');
        }
        return settings;
    }

    function importSettingsFromFile(file) {
        const reader = new FileReader();
        reader.onload = () => {
            let settings;
            try {
                settings = parseImportedSettings(reader.result);
            } catch (e) {
                alert(`Импорт не выполнен: ${e.message}`);
                return;
            }
            if (!confirm(`Импортировать настройки (${Object.keys(settings).length} полей)? Текущие значения этих полей будут перезаписаны.`)) {
                return;
            }
            chrome.storage.sync.set(settings, () => {
                if (chrome.runtime.lastError) {
                    alert(`Ошибка сохранения: ${chrome.runtime.lastError.message}`);
                    return;
                }
                loadSettings();
                alert('Settings imported');
            });
        };
        reader.onerror = () => alert('Не удалось прочитать файл');
        reader.readAsText(file);
    }

    const importFileInput = document.getElementById('importFile');
    document.getElementById('exportSettings').addEventListener('click', exportSettings);
    document.getElementById('importSettings').addEventListener('click', () => importFileInput.click());
    importFileInput.addEventListener('change', () => {
        const file = importFileInput.files && importFileInput.files[0];
        importFileInput.value = ''; // щоб можна було обрати той самий файл повторно
        if (file) importSettingsFromFile(file);
    });

    addProjectButton.addEventListener('click', () => addProjectRow());
    addMappingButton.addEventListener('click', () => addProjectMapping());
    addCalendarMappingButton.addEventListener('click', () => addCalendarMapping());

    saveButton.addEventListener('click', saveSettings);

    loadSettings();
});
