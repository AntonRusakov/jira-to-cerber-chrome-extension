const base_url = 'https://cerber.cpcs.team/api/v2';
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "fetchToken") {
        chrome.storage.sync.get(['email', 'password'], (result) => {
            const { email, password } = result;
            const formData = new FormData();
            formData.append('username', email);
            formData.append('password', password);
            formData.append('remember_me', 'false');

            fetch(`${base_url}/auth/token`, {
                method: 'POST',
                credentials: 'include',
                headers: {
                    'Accept': 'application/json, text/plain, */*',
                    'X-Content-Scope': 'TINY'
                },
                body: formData
            })
                .then(async response => {
                    if (response.ok) {
                        sendResponse({ success: true });
                    } else if (response.status === 403) {
                        // Backend refuses to re-auth while a valid session cookie already exists.
                        // Treat as "already logged in" and proceed with the existing cookie.
                        console.warn('Auth endpoint returned 403 - assuming an active session already exists.');
                        sendResponse({ success: true });
                    } else {
                        const bodyText = await response.text().catch(() => '');
                        console.error(`Auth failed: HTTP ${response.status} ${response.statusText}`, bodyText);
                        sendResponse({
                            success: false,
                            message: `Failed to fetch token: HTTP ${response.status} ${response.statusText} ${bodyText}`
                        });
                    }
                })
                .catch(error => {
                    console.error('Error fetching token:', error);
                    sendResponse({ success: false, message: `Failed to fetch token: ${error}` });
                });
        });
        return true;
    } else if (request.action === "sendRequest") {
        fetch(`${base_url}${request.url}`, {
            method: request.method,
            credentials: 'include',
            headers: {
                ...request.headers,
                'User-Agent': userAgent
            },
            body: request.body ? JSON.stringify(request.body) : undefined
        })
            .then(async response => {
                const data = await response.json().catch(() => null);
                if (!response.ok) {
                    console.error(`Request to ${request.url} failed: HTTP ${response.status} ${response.statusText}`, data);
                    return sendResponse({
                        success: false,
                        error: `HTTP ${response.status} ${response.statusText}`,
                        data
                    });
                }
                sendResponse({ success: true, data });
            })
            .catch(error => {
                console.error(`Request to ${request.url} threw:`, error);
                sendResponse({ success: false, error: String(error) });
            });
        return true;
    } else if (request.action === "getSettings") {
        chrome.storage.sync.get(['analysis_category_id', 'development_category_id', 'meeting_category_id',
            'bug_fixing_category_id', 'projectMappings', 'selectedLocation', 'calendarProjectMappings', 'projects'], (result) => {
            sendResponse(result);
        });
        return true;
    }
});

