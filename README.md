## Cerber Timers — Jira & Google Calendar

A Chrome extension that starts [Cerber](https://cerber.cpcs.team) timers in one click:

- **From Jira tickets.** Timer buttons next to the ticket actions start a timer with the ticket number and title, the matching Cerber task, your saved workplace and the task type you pick (development / analysis / meeting / bug fixing).
- **From Google Calendar events.** Hover an event and start a "Meeting" timer for it, with the project picked automatically from keywords in the event title or chosen from a dropdown.

The extension talks to the Cerber v2 API (`https://cerber.cpcs.team/api/v2`).

---

### Jira integration

![Action buttons](./readme-images/buttons.png)

On the ticket page of every configured Jira project, 6 buttons are added next to the ticket actions.

**Copy buttons**
- The first button copies the ticket number and title in two formats: one for a Git branch and one for a commit message.
  <br/>**DOE-102-Update-S3-Verification-lambda** ` - can be used for Git branches`
  <br/>**DOE-102 - Update S3 Verification lambda** ` - can be used in git commit messages`
- The second button (copy icon with a "C") copies the ticket number and title for starting a timer by hand in Cerber.
  <br/>**#DOE-102 - Update S3 Verification lambda**

**Timer buttons:** Development, Analysis, Meeting, Bug Fixing.
- The timer title is `#TICKET-NUMBER - Ticket title`.
- The Cerber project comes from the Jira mapping (subdomain + project shortcode → project).
- If exactly one Cerber task in that project matches the ticket number, the timer is linked to that task.
- The button turns **blue** while the request is in progress, **green** if the timer started, and **red** if something went wrong. On errors, check the Chrome dev tools console or open an issue on GitHub.

---

### Google Calendar integration

On `calendar.google.com`, every event gets a small **corner marker** in its top-right corner. It fits even 15-minute events.

- 🟢 **Green:** a Cerber project was found for the event by keyword (see *Calendar* settings), or you already picked one.
- 🟡 **Yellow:** no project was found yet. Pick one in the popup.

**Hover an event** and two things happen:

1. If a project is selected, the corner turns into a blue **▶ play button** inside the event. Click it to start the timer right away, without moving to the popup.
2. A **popup** opens next to the event:
   - **Timer title.** Defaults to the event title, but you can edit it. **Enter** starts the timer. **Esc** in the field restores the event title, and a second **Esc** closes the popup.
   - **Project dropdown.** Lists the projects from the *Projects* settings tab. The keyword match is preselected, with the hint *"Підібрано за ключовим словом"*. If nothing matched, choose a project by hand. Your choice is remembered for that event until the page is reloaded.
   - **▶ button.** Starts the timer.

**Start feedback.** The play button in the event and the ▶ button in the popup always show the same state:
- **Blue spinner:** the request is in progress.
- **Green ✓:** the timer started. A *"Таймер запущено"* toast appears and the popup closes after half a second.
- **Red ✕:** the timer could not start. An error toast shows the reason, and after a second the button is ready to retry.
- If Cerber does not answer within 20 seconds, the start counts as failed.

Calendar timers use:
- the **Meeting** category ID (General tab);
- the **Work from** setting (General tab);
- a link to a Cerber task if exactly one task in the project matches the timer title.

The aggregated **"N pending tasks"** chip from Google Tasks is skipped. Individual tasks with a set time get the marker like normal events.

---

### Extension Installation
1. Download the zip archive and extract the project code into any folder.
2. Open the Chrome browser.
3. Navigate to `chrome://extensions/`.
4. Turn on **Developer mode** and click **Load unpacked**.
5. Select the folder from step 1.
6. The extension icon appears in the extensions menu, next to the address bar.

After updating the code, click **Reload** on the extension card in `chrome://extensions/` and refresh the open Jira / Google Calendar tabs.

---

### Extension Configuration

Click the extension icon to open the settings. They are split into four tabs. **Click Save (!)** after making changes.

![Settings Example](./readme-images/settings-example.png)

#### General
- **Cerber Email / Password.** Your Cerber credentials are stored only in the browser's extension storage and are sent only to Cerber. Cerber sessions expire from time to time, so the extension logs in before each timer start.
- **Work from:** office or home. Used for every timer, Jira and Calendar alike.
- **Category IDs:** Analysis, Development, Meeting, Bug Fixing. You can usually leave them as they are, and change them only if the categories change in Cerber. **Meeting** is also used for Google Calendar timers.

#### Projects
One shared list of Cerber projects: a **name** of your choice plus the **Cerber Project ID** (UUID). Every project dropdown on the Jira and Calendar tabs and in the Calendar popup uses this list.

You can find a project's UUID on `https://cerber.cpcs.team/projects`. If you can't access that page, contact the author.

#### Jira
Add a mapping for each Jira project you work on: **Jira Subdomain** + **Jira Project Shortcode** → **Cerber Project** (chosen from the Projects list).

For example, for the ticket URL `https://cpcs.atlassian.net/browse/CER-986`:
- **Jira Subdomain**: `cpcs`
- **Jira Project Shortcode**: `CER`
- **Cerber Project**: Cerber

#### Calendar
Add **keyword → project** mappings, for example `Coastal Marinas` → Coastal Marinas or `BPMS` → BPMS.
- The match is case-insensitive and looks for the keyword anywhere in the event title.
- The first matching mapping wins.
- Events without a match can still be started by choosing a project in the popup.

#### Export / Import settings
Under the **Save** button:
- **Export JSON** downloads all saved settings to `cerber-timers-settings-YYYY-MM-DD.json`. Export uses the *saved* settings, so click Save first if you changed something.
- **"Не включати пароль в експорт"** (don't include the password) is on by default. Turn it off only if you really need the password in the file, since it is stored there in plain text.
- **Import JSON** loads settings from such a file. It also accepts a plain settings object. After a confirmation, the imported settings are saved straight away. Only the fields present in the file are overwritten, so importing a file without a password keeps your current one.

---

## FAQ

### 1. What is the purpose of this extension?
It starts Cerber timers in one click, either from a Jira ticket or from a Google Calendar event. It fills in the title, project, task, workplace and category for you.

### 2. What happens when I click a start button?
The button turns blue while the extension talks to Cerber. Green means the timer started, red means an error occurred. In Google Calendar you also get a toast with the result.

### 3. How do I install the extension?
See [Extension Installation](#extension-installation): load the extracted folder as an unpacked extension in `chrome://extensions/`.

### 4. What credentials are required?
Your Cerber login and password. They are stored only in the browser and used only to log in to Cerber.

### 5. How do I set up the Jira integration?
Add your projects on the **Projects** tab, then on the **Jira** tab map each Jira subdomain + project shortcode to one of them.

### 6. How do I set up the Google Calendar integration?
Add your projects on the **Projects** tab, then on the **Calendar** tab add keywords that appear in your meeting titles and map them to projects. Make sure the **Meeting** category ID on the General tab is correct.

### 7. A calendar event shows a yellow corner. What does it mean?
No keyword matched the event title. Hover the event, choose a project in the popup and click ▶. To make it automatic next time, add a keyword on the Calendar tab.

### 8. Can I change the timer title for a calendar event?
Yes. Click the title field in the popup, edit it and press Enter or ▶.

### 9. What should I do if the button turns red?
For Google Calendar, read the error toast. For Jira, or for more detail, open Chrome dev tools (Console). Common causes are a wrong email or password, a missing project mapping or a wrong category ID. If that doesn't help, open an issue on GitHub.

### 10. How do I move my settings to another browser or computer?
Use **Export JSON** on one machine and **Import JSON** on the other. The password is not exported by default, so enter it again after the import.

### 11. Can I modify the Category IDs?
Yes. They rarely change, but you can edit them on the General tab if Cerber's categories change.
