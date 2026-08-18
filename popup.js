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

    addProjectButton.addEventListener('click', () => addProjectRow());
    addMappingButton.addEventListener('click', () => addProjectMapping());
    addCalendarMappingButton.addEventListener('click', () => addCalendarMapping());

    saveButton.addEventListener('click', saveSettings);

    loadSettings();
});
