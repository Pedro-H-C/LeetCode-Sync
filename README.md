# LeetCode Sync

A Chrome extension (Manifest V3) that **automatically** commits every solution that gets
**Accepted** on [leetcode.com](https://leetcode.com/) to a GitHub repository of your choice.

- **No backend, no server, no VS Code:** everything runs locally in your browser.
- **Exact code:** it pushes **exactly** the code that was Accepted (see [How capture works](#how-capture-works)).
- **Organized by language:** `Python/0001-two-sum.py`, `JavaScript/0217-contains-duplicate.js`…
- **Least privilege:** it uses a **Fine-grained Personal Access Token** scoped to **a single repository**.
- **Reliable:** persistent queue, automatic retries with backoff, duplicate detection, and recovery if Chrome closes mid-sync.

> **About the commit history:** this project was built and used on another computer.
> I'm only publishing it now so it's backed up, which is why the whole thing arrives
> in a single commit. It's already complete and working, not a work in progress.

> **Note on language:** the extension's interface (popup, settings page and on-page messages)
> is in Brazilian Portuguese. This README shows each label as it appears in the extension,
> followed by its English meaning.

---

## Contents

1. [Installation (Developer mode → Load unpacked)](#1-installation)
2. [Create the GitHub repository](#2-create-the-github-repository)
3. [Create the Fine-grained Personal Access Token](#3-create-the-fine-grained-personal-access-token)
4. [Configure the extension](#4-configure-the-extension)
5. [Day-to-day use](#5-day-to-day-use)
6. [Updating the extension](#6-updating-the-extension)
7. [Security](#7-security)
8. [How capture works](#how-capture-works)
9. [Reliability (queue, retries, duplicates)](#reliability)
10. [Project structure](#project-structure)
11. [Tests](#tests)
12. [Troubleshooting](#troubleshooting)

---

## 1. Installation

1. Clone this repository or download it as a ZIP (**Code → Download ZIP**) and extract it to a
   **permanent** folder (e.g. `Documents\leetcode-sync`).
   Chrome loads the extension from that folder; if the folder is deleted, the extension stops working.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** in the top-right corner.
4. Click **Load unpacked**.
5. Select the `leetcode-sync` folder (the one that contains `manifest.json`).
6. The extension shows up in the list and its settings page opens automatically.
7. (Optional) Click the puzzle-piece icon in the Chrome toolbar and **pin** LeetCode Sync.

Requirement: Chrome 111 or newer.

## 2. Create the GitHub repository

1. Go to <https://github.com/new>.
2. Suggested name: `leetcode-solutions`.
3. Choose **Private** if you don't want your solutions to be public.
4. You can tick **Add a README file** (recommended). Empty repositories work too:
   the first sync creates the default branch.

## 3. Create the Fine-grained Personal Access Token

> The token is created **by you**, on GitHub, and pasted **only** into the extension's settings
> page. Never share the token with anyone, and never paste it into chats or issues.

1. Open <https://github.com/settings/personal-access-tokens/new>
   (GitHub → profile picture → **Settings** → **Developer settings** → **Personal access tokens** →
   **Fine-grained tokens** → **Generate new token**).
2. **Token name:** `LeetCode Sync`.
3. **Expiration:** 90 days or less (when it expires, generate a new one and paste it into the extension).
4. **Resource owner:** your personal account (do not choose an organization).
5. **Repository access:** **Only select repositories** → select **only** `leetcode-solutions`.
   Do not use *All repositories*.
6. **Permissions → Repository permissions:**
   | Permission | Level |
   |------------|-------|
   | **Contents** | **Read and write** |
   | **Metadata** | **Read-only** (GitHub adds it automatically) |

   Leave everything else at **No access**. Do not add any *Account permissions*.
7. Click **Generate token** and copy the value (it starts with `github_pat_`). It is shown only once.

The extension **rejects classic tokens** (`ghp_…`), because they grant access to all of your repositories.

## 4. Configure the extension

1. Click the extension icon → **Configurar GitHub** (*Configure GitHub*), or right-click the icon → **Options**.
2. Fill in:
   | Field (in the extension) | Meaning | Example | Default |
   |--------------------------|---------|---------|---------|
   | Usuário do GitHub | GitHub username | `your-username` | — |
   | Nome do repositório | Repository name | `leetcode-solutions` | — |
   | Branch de destino | Target branch | `main` | `main` |
   | Diretório raiz (opcional) | Root directory (optional) | empty or `leetcode-solutions` | empty (repo root) |
   | Novo token | New token | `github_pat_…` | — |
   | Sincronização automática | Automatic sync | on | on |
   | Sobrescrever arquivos existentes | Overwrite existing files | on | on |
   | Criar README.md nas pastas | Create README.md in folders | on | on |
   | Linguagem padrão | Default language | Python | Python |
   | Pastas por linguagem | Folder per language | e.g. `C++` → `cpp` | language name |
3. Click **Salvar** (*Save*). The extension tests the connection automatically and shows either:
   - ✓ `Conectado a user/leetcode-solutions (branch main)` (*Connected to…*), or
   - the exact error (invalid token, repository not found, branch doesn't exist…).
4. The token field is cleared after saving and the token is **never shown again**. To change it,
   paste a new one and save.

### Generated repository layout

```
leetcode-solutions/
├── README.md
├── Python/
│   ├── README.md
│   ├── 0001-two-sum.py
│   ├── 0217-contains-duplicate.py
│   └── 0242-valid-anagram.py
├── JavaScript/
├── TypeScript/
├── Java/
├── CPP/
└── SQL/
```

- File name: `NNNN-slug.ext` (LeetCode problem number padded with zeros + normalized slug).
- The file contains **exactly** the accepted code, with no added headers. Metadata
  (title, runtime, memory, and links to the problem and the submission) goes in the **commit message**.
- The `README.md` files are created only once, and only if they don't exist yet.

## 5. Day-to-day use

1. Open a problem at `https://leetcode.com/problems/...` (logged in to your account).
2. Write your solution in the LeetCode editor as usual.
3. Click **Submit**.
4. When the result is **Accepted**, a notice appears in the corner of the page:
   *Accepted detectado → Sincronizando… → Sincronizado com sucesso*
   (*Accepted detected → Syncing… → Synced successfully*), with a link to the file.
5. If the result is Wrong Answer, TLE, Runtime Error, etc., you'll see *Solução não aceita*
   (*Solution not accepted*) and **nothing is sent**.

The extension icon also shows the status: `…` syncing, `✓` success, `!` warning, `✕` error.

### Popup

| Item | What it shows |
|------|---------------|
| Connection status | Connected / No token / Repository not configured / Access error |
| Repository and branch | `user/repo` (link) and the branch |
| Current language | The editor language in the current tab (or the default) |
| Automatic sync | On/off toggle |
| Last operation result | Syncing, success, authentication error, connection error, not accepted, code not found, repository not configured… |
| Last synced problem | Number, title, path, and GitHub link |
| **Sincronizar agora** (*Sync now*) | Sends your **most recent Accepted** submission for the open problem (manual fallback) |
| **Testar conexão** (*Test connection*) | Checks token, repository, and branch |
| **Configurar GitHub** (*Configure GitHub*) | Opens the settings page |
| **Desconectar** (*Disconnect*) | Deletes the token from this browser |

## 6. Updating the extension

1. Replace the contents of the extension folder with the new version's files
   (keep the **same folder**, so your settings and token are preserved).
2. In `chrome://extensions`, click the **↻ (Reload)** icon on the LeetCode Sync card.
3. **Reload any open LeetCode tabs** (F5) so the new content scripts are loaded.

If you remove the extension and load it again, Chrome deletes its data: you'll need to set up the token again.

---

## 7. Security

### What the extension asks Chrome for

| Permission | Why |
|------------|-----|
| `storage` | Store settings, token, queue, and history locally |
| `alarms` | Schedule retries after temporary failures |
| `host_permissions: https://api.github.com/*` | Call the GitHub REST API |
| content scripts on `https://leetcode.com/*` | Detect submissions on LeetCode |

- It does **not** use `<all_urls>`, `tabs`, `cookies`, `webRequest`, `scripting`, `notifications`, or optional permissions.
- Access to `leetcode.com` comes only from the declared content scripts, so `https://leetcode.com/*`
  does **not** need to be in `host_permissions` (it would be an unnecessary extra permission).
- A CSP restricts the extension pages to `connect-src https://api.github.com`: even a bug
  can't send data to any other host.
- No third-party libraries, no remote code, no `eval`/`innerHTML`.

### The token

- Fine-grained, scoped to **one** repository, with **Contents: Read and write** + **Metadata: Read-only**.
- Stored **only** in `chrome.storage.local`, on your computer.
- Sent **only** to `https://api.github.com`, in the `Authorization` header.
- Never displayed in the UI, never written to logs or error messages (logs go through a filter that
  strips anything that looks like a token).
- Never read by the content scripts and never accessible to LeetCode pages. The extension also
  tries to restrict storage to trusted contexts (`setAccessLevel`) when Chrome allows it.
- **Desconectar** (*Disconnect*) deletes the token; **Apagar todos os dados** (*Delete all data*)
  deletes everything (token, settings, queue, and history).

> ⚠️ **Important limitations (please read):**
> `chrome.storage.local` is **not encrypted**. It is isolated from websites, but it lives in your
> Chrome profile, on disk. Anyone with access to your computer account, your Chrome profile, malware
> on the machine, or privileged code in the browser may be able to read the token. No extension
> can guarantee absolute protection in those scenarios.
> So: use a token scoped to **one** repository, with a **short expiration**, and if you suspect
> anything, **revoke it** at <https://github.com/settings/tokens?type=beta>.

### The code that gets sent

- Only what **LeetCode itself** records as Accepted (`statusCode 10`) is sent.
- The code comes from the submission stored by LeetCode, not from the editor (which may have changed since).
- Forged messages on the page can't make the extension send non-accepted code: everything is
  re-confirmed against the LeetCode API before it enters the queue.

---

## How capture works

The LeetCode editor is the **Monaco Editor** (confirmed on the page: `window.monaco` with code
models). Reading the editor is **not reliable** for this purpose: you can edit the code after Submit,
LeetCode keeps several models (one per language), and its internals change often.
CSS selectors are even more fragile. So the extension uses three layers, none of them based on CSS:

1. **Network interception (page hook, MAIN world).** A script injected into the page context
   (`world: "MAIN"`, `document_start`) wraps `fetch` and `XMLHttpRequest` and watches only two URLs:
   - `POST /problems/<slug>/submit/` → the request body contains the **exact submitted code**
     (`typed_code`), the language, and the slug; the response carries the `submission_id`.
   - `GET /submissions/detail/<id>/check/` → the **verdict** (`status_code`/`status_msg`).
   This works with SPA navigation, because the hook covers the whole page and the slug comes from the
   submit URL, not from the address bar. The *Run* button (`interpret_solution`) is ignored.
2. **Confirmation via the LeetCode API (content script, isolated world).** When it sees Accepted, the
   content script queries LeetCode's GraphQL API using your own session (`submissionDetails`), confirms
   `statusCode = 10`, and uses the **code stored by LeetCode** for that submission. It then fetches
   the problem number and title (`question(titleSlug)`).
   - If GraphQL fails, the fallback confirms the verdict on the `/check/` endpoint and uses the exact
     body captured from the submit request. Without confirmation, nothing is sent.
   - If the hook doesn't see the result within 12 s (e.g. the site changed how it polls), the content
     script queries `/check/` on its own.
3. **Manual sync.** The **Sincronizar agora** (*Sync now*) button fetches the most recent Accepted
   submission for the open problem (`questionSubmissionList`) and goes through the same confirmation.

Monaco is only queried to show the *current language* in the popup, never to choose the code.

## Reliability

- **Unique identification:** each submission is identified by LeetCode's `submission_id`.
- **Duplicates:** submissions that were already synced are ignored; before each `PUT` the extension compares
  the Git blob SHA of the remote file with that of the code, so identical code **does not create a commit**.
- **Persistent queue** in `chrome.storage.local`: no event is lost if the service worker is terminated.
- **Chrome restarting mid-sync:** in-progress jobs go back to the queue on startup; thanks to the
  SHA comparison, if the upload had already happened the job finishes as "already up to date", with no duplicate commit.
- **Retries** with exponential backoff (30 s, 1 min, 2 min… up to 30 min; max. 6 attempts) for
  network failures, timeouts, and 5xx errors.
- **Rate limits:** honors `Retry-After` and `X-RateLimit-Reset`.
- **Branch:** checked before every upload; empty repositories are handled.
- **Conflicts:** if the file changed between read and write (409/422), it re-reads the SHA and tries again.
- **Configuration errors** (token, permission, repository, branch): the job stays **saved** in the queue and is
  resent automatically once you fix the settings (or via the *Tentar de novo* / *Try again* button).

## Project structure

```
leetcode-sync/
├── manifest.json                 Manifest V3
├── icons/                        Icons (generated by scripts/make-icons.mjs)
├── src/
│   ├── background/               Service worker: GitHub + queue (knows nothing about LeetCode)
│   │   ├── service-worker.js     Messages, alarms, badge, connection test
│   │   ├── sync-queue.js         Persistent queue, retries, deduplication, recovery
│   │   ├── sync-service.js       Uploads one solution (branch, sha, create/update, READMEs)
│   │   └── github-api.js         Minimal GitHub REST API client
│   ├── content/                  LeetCode (knows nothing about GitHub or the token)
│   │   ├── page-hook.js          MAIN world: intercepts submit/check
│   │   ├── leetcode-client.js    LeetCode GraphQL/REST + Accepted verification
│   │   ├── content.js            Orchestrates detection and talks to the service worker
│   │   └── toast.js              On-page notice (Shadow DOM)
│   ├── popup/                    Popup
│   ├── options/                  Settings page
│   ├── shared/                   Constants, paths, languages, storage, validation, logger
│   └── ui/theme.css              Shared dark theme
├── tests/                        Automated tests (node:test)
└── scripts/                      Validation, icons, and packaging
```

## Tests

Requires Node.js 20+ (only to run the tests; the extension itself doesn't need Node).

```powershell
npm test            # offline tests (simulated GitHub and LeetCode)
npm run test:live   # 2 tests against the real api.github.com (fake token, no credentials)
npm run validate    # checks manifest, permissions, syntax, and scans the code for secrets
npm run package     # validates and builds dist/leetcode-sync.zip
```

### What was tested automatically

| # | Scenario | How it was tested | Result |
|---|----------|-------------------|--------|
| 1 | Accepted in Python | Simulated: hook + content script + fake GitHub | Passed |
| 2 | Accepted in JavaScript (via XHR, with Unicode) | Simulated | Passed |
| 3 | Wrong Answer | Simulated: nothing is queued; the service worker also rejects it | Passed |
| 4 | Repeated submission | Simulated: same id ignored; same code with no commit; simultaneous arrivals | Passed |
| 5 | File already exists | Simulated: updates with sha; doesn't change it when overwrite is off; 409 conflict | Passed |
| 6 | Invalid token | **Real** against api.github.com (fake token → 401) + simulated | Passed |
| 7 | Repository doesn't exist | Simulated (404) + missing branch + empty repository | Passed |
| 8 | Connection failure | **Real** (connection refused) + simulated (retry, timeout, rate limit) | Passed |
| 9 | SPA navigation between problems | Simulated: two submissions on different problems in the same context | Passed |
| 10 | Restart during sync | Simulated: "processing" job resumed; no duplicate commit | Passed |

### What needs manual validation

The tests above **simulate** LeetCode and GitHub. They don't replace a real test. Validate once, after installing:

1. Set up the token and click **Testar conexão** (*Test connection*) → you should see *Conectado* (*Connected*).
2. Submit a correct **Python** solution → the file should appear at `Python/NNNN-slug.py`.
3. Submit a correct **JavaScript** solution → `JavaScript/NNNN-slug.js`.
4. Submit a **wrong** solution → *Solução não aceita* (*Solution not accepted*) notice, no commit.
5. Submit the **same code** again → *Já estava atualizado* (*Already up to date*), no new commit.
6. Navigate to another problem through LeetCode's links (no F5) and submit → correct file.
7. Try **Sincronizar agora** (*Sync now*) in the popup.
8. Close Chrome right after an Accepted and reopen it → the sync finishes on its own.

Things only a real test can confirm: the exact field names in LeetCode's GraphQL API
(`submissionDetails`, `question`, `questionSubmissionList`) and the current format of the submit/check URLs.
They were written based on how the site is known to work; if LeetCode changes something, the
*Código não encontrado* (*Code not found*) notice appears and **nothing is sent** (fail-safe). In that case,
open the service worker console in `chrome://extensions` → *Inspect views: service worker*.

## Troubleshooting

| Message | Likely cause | What to do |
|---------|--------------|------------|
| Repositório não configurado (*Repository not configured*) | Missing user/repo or token | Open *Configurar GitHub* (*Configure GitHub*) |
| Erro de autenticação (*Authentication error*) | Invalid, expired, or revoked token | Generate a new token and save it |
| Token sem permissão de escrita (*Token lacks write permission*) | Missing *Contents: Read and write* | Edit the token on GitHub |
| Repositório não encontrado (*Repository not found*) | Wrong name, or repo outside the token's scope | Check the name and the token's *Repository access* |
| Branch de destino não encontrada (*Target branch not found*) | The branch doesn't exist | Create the branch or switch to the default one (e.g. `main`) |
| Erro de conexão (*Connection error*) | No internet / GitHub is down | Nothing: the extension retries on its own |
| Limite de requisições (*Rate limit*) | API rate limit | Nothing: it waits for the reset and continues |
| Código não encontrado (*Code not found*) | LeetCode changed its API, or you're not logged in | Reload the page; use *Sincronizar agora* (*Sync now*) |
| Solução não aceita (*Solution not accepted*) | The result wasn't Accepted | Nothing was sent |
| Nothing happens after Submit | Page was opened before installing/updating the extension | Reload the LeetCode tab |

Known limitations: only `leetcode.com` is supported (not `leetcode.cn`), and only problems at
`/problems/<slug>/` (submissions made inside *contest* pages aren't captured automatically;
use *Sincronizar agora* / *Sync now* on the problem page).
