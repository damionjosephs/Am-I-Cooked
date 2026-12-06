# Am I Cooked? — AI-Powered Resume and Skills Gap Analyzer

Am I Cooked? compares what you've **demonstrated** (in your resume, public GitHub repositories and LinkedIn experience) with what your **target developer roles** usually ask for. It then gives you a plan to close the gaps: prioritized skills, learning resources, portfolio project ideas and a four-week roadmap you can track.

It goes beyond summarizing your resume. It explains how five things connect:

1. what you currently know (with evidence),
2. what your desired roles look for,
3. which skills are not yet demonstrated,
4. what to learn next, and why,
5. which projects would prove those skills.

## Features

- **PDF resume upload** with drag-and-drop, a 5 MB limit, and file-signature checks.
- **GitHub integration.** Reads up to 10 of your most recently active public repositories: language, topics, stars, forks and description.
- **LinkedIn experience** that you paste in. Automated scraping isn't supported.
- **Multiple target roles** (up to 5), entered as removable tags with suggestions.
- **Gemini structured analysis**, validated against a Zod schema, with one automatic repair attempt if the output is malformed.
- **Skill categories:**
  - **Strong:** clear evidence.
  - **Developing:** limited evidence.
  - **Missing:** *not demonstrated in the supplied profile*.

  Every skill shows its evidence, a confidence level, and whether that evidence is **direct** or an **AI inference**.
- **Role fit analysis** for each target role.
- **Recommendations** with priority, reasoning, estimated hours, clickable learning resources and a portfolio project.
- **Four-week roadmap**: each week pairs study materials (free YouTube courses, textbook chapters, docs) with a build project that applies them, building up to a week-4 capstone; task checkboxes and per-week and overall progress. Progress is saved in `sessionStorage`.
- **Stateless and private:** no database, uploaded resumes are deleted right after processing, and results live only in the browser tab's session.

## Technology stack

| Layer | Tech |
|---|---|
| Frontend | HTML5, CSS3 (custom design system with CSS variables), vanilla JavaScript (ES modules), Fetch API |
| Backend | Node.js (≥ 20), Express 5, REST |
| AI | Google Gemini via the official `@google/genai` SDK (structured JSON output) |
| External APIs | GitHub REST API |
| Libraries | multer (uploads), pdf-parse v2 (text extraction), zod v4 (validation + JSON Schema), axios, dotenv, cors, nodemon (dev) |

## Architecture

```
client/                     Static frontend, served by Express
├── index.html              Landing + onboarding form
├── dashboard.html          Results dashboard
├── css/                    style.css (tokens, layout), components.css, dashboard.css
└── js/
    ├── api.js              fetch helpers, FormData submission, sessionStorage
    ├── components.js       Safe DOM builders (no innerHTML for dynamic data)
    ├── main.js             Form, drag-and-drop, role tags, validation, loading UI
    └── dashboard.js        Renders every dashboard section + roadmap progress

server/
├── server.js               Starts the HTTP server
├── app.js                  Express app: JSON, optional CORS, static files, routes, errors
├── routes/analysis.routes.js
├── controllers/analysis.controller.js   Orchestrates the workflow
├── services/
│   ├── resume.service.js   PDF signature check, text extraction, cleanup
│   ├── github.service.js   Username parsing, public repos, graceful failures
│   ├── profile.service.js  Normalized candidate profile (input limits)
│   ├── ai.service.js       Gemini call, response schema, validation + repair
│   └── roadmap.service.js  Normalizes the 4-week roadmap (no extra AI call)
├── prompts/resume-analysis.prompt.js   System instruction + prompt builders
├── middleware/             upload (multer) + error handling
└── utils/validators.js     Request validation (zod), URL checks
uploads/                    Temporary upload dir (emptied after each request)
```

**Request flow for `POST /api/analysis`:**

1. multer stores the PDF under a random name.
2. The form fields are validated.
3. Resume text extraction and the GitHub lookup run in parallel.
4. The profile service normalizes the candidate's data.
5. Gemini returns structured JSON, which is validated with Zod (with one repair attempt if needed).
6. The roadmap is normalized.
7. The server responds with JSON.
8. The temp file is deleted in a `finally` block, whether the request succeeded or failed.

## Installation

```bash
npm install
cp .env.example .env    # then fill in your keys
npm run dev             # or: npm start
```

Open **http://localhost:3000**. Express serves the frontend, so there's no separate frontend dev server.

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `PORT` | no | Server port (default `3000`) |
| `GEMINI_API_KEY` | **yes** | Gemini API key. Without it, `/api/analysis` returns `503` |
| `GEMINI_MODEL` | recommended | Model ID available to your key, e.g. `gemini-3.5-flash` (the default). Older models such as `gemini-2.5-flash` are not available to new API keys |
| `GITHUB_TOKEN` | no | Raises the GitHub API rate limit from 60 to 5,000 requests/hour |
| `CORS_ORIGIN` | no | Comma-separated origins, only needed if the frontend is hosted on a different origin |

Keys stay on the server and are never sent to the browser.

### Getting a Gemini API key

1. Go to [Google AI Studio](https://aistudio.google.com/apikey) and sign in.
2. Click **Create API key**, then copy it into `GEMINI_API_KEY`.
3. Choose a model that's available to your key (see the [models list](https://ai.google.dev/gemini-api/docs/models)) and set `GEMINI_MODEL`. If the model isn't available, the app shows a clear error asking you to change it.

### Getting a GitHub token (optional)

1. GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens**.
2. Create a token with **public repositories (read-only)** access. It needs no extra permissions.
3. Put it in `GITHUB_TOKEN`.

## API

### `GET /api/health`

```json
{ "status": "ok", "timestamp": "2026-12-04T12:00:00.000Z", "aiConfigured": true }
```

### `POST /api/analysis`

`multipart/form-data` fields:

| Field | Type | Notes |
|---|---|---|
| `resume` | file | **Required.** PDF, ≤ 5 MB |
| `desiredRoles` | string | **Required.** JSON array (`["Backend Developer"]`) or comma-separated; 1–5 roles |
| `githubUrl` | string | Optional; must be a `github.com` URL |
| `linkedinUrl` | string | Optional; must be a `linkedin.com` URL (not fetched) |
| `linkedinText` | string | Optional; pasted experience, ≤ 15,000 characters |

The response is `200` with this shape:

```jsonc
{
  "analysis": {
    "profileSummary": { "headline": "…", "overview": "…", "targetRoles": ["…"] },
    "skills": {
      "strong":     [{ "name", "type", "evidence", "evidenceType": "direct|inferred", "confidence": "high|medium|low" }],
      "developing": [ /* same shape */ ],
      "missing":    [{ "name", "type", "reason", "roleRelevance", "priority": "high|medium|low" }]
    },
    "roleAnalysis":    [{ "role", "strengths": [], "gaps": [], "summary" }],
    "recommendations": [{ "skill", "priority", "reason", "estimatedLearningHours",
                          "learningResources": [Resource],
                          "project": { "title", "description", "keyFeatures": [], "appliesResources": [], "technologies": [], "skillsDemonstrated": [], "learningOutcomes": [] } }],
    "roadmap": [{ "week": 1, "title", "objective", "totalHours",
                  "studyMaterials": [Resource],  // 2–4 per week: free YouTube courses, textbooks (with chapters), docs
                  "tasks": [{ "id": "w1-t1", "title", "description", "estimatedHours", "completed": false }],
                  "project": { "title", "description", "appliesMaterials": [], "deliverables": [], "stretchGoal" },
                  "expectedOutcome" }],          // always exactly 4 weeks; weekly projects build into a week-4 capstone
    "dataLimitations": ["…"]
  },
  // Resource = { "name", "type": "video|course|book|documentation|tutorial|article|interactive|other",
  //              "provider", "url", "linkKind": "direct|youtube-search|book-search|none",
  //              "coverage", "isFree", "estimatedHours", "description" }
  "meta": { "generatedAt", "model", "desiredRoles", "sources", "githubUrl", "linkedinUrl", "warnings": [] }
}
```

Errors use the shape `{ "error": { "code", "message", "details?" } }`, with these status codes:

| Status | When | Example codes |
|---|---|---|
| `400` | Invalid input | `VALIDATION_ERROR`, `RESUME_REQUIRED` |
| `413` | File larger than 5 MB | `LIMIT_FILE_SIZE` |
| `415` | Not a PDF | `INVALID_FILE_TYPE`, `INVALID_PDF` |
| `422` | Unreadable, empty, encrypted or oversized PDF | `PDF_UNREADABLE`, `PDF_EMPTY`, `PDF_ENCRYPTED`, `PDF_TOO_LONG` |
| `429` | Gemini rate limit | `AI_RATE_LIMITED` |
| `502` | Gemini failure, model unavailable or invalid output | `AI_INVALID_OUTPUT`, `AI_MODEL_UNAVAILABLE`, `AI_AUTH_FAILED` |
| `503` | No API key configured | `AI_NOT_CONFIGURED` |
| `504` | AI timeout | `AI_TIMEOUT` |

GitHub failures (rate limit, unknown user, timeout) **don't** fail the request. They show up in `meta.warnings` and the analysis continues without GitHub data.

## Privacy and security

- Resume text, pasted LinkedIn text, roles and public GitHub metadata are sent to **Google Gemini**. Nothing else is shared.
- Uploaded PDFs get random filenames and are deleted after every request, whether it succeeds or fails.
- Resume contents are never logged. Error logs contain only the route, status and error code.
- Candidate materials are wrapped in delimiters in the prompt and treated as untrusted data. The model is told to ignore instructions embedded in them.
- The frontend renders every AI or user string with `textContent`, and only renders `http(s)` links (the server filters them too). Links open with `rel="noopener noreferrer"`.

## Known limitations

- **LinkedIn isn't scraped.** Only pasted text is analyzed; the URL is recorded but never fetched.
- **Scanned (image-only) PDFs** have no extractable text and are rejected. There's no OCR.
- GitHub analysis uses **repository metadata only**: no source code and no private repositories.
- Learning resources are AI-suggested. YouTube courses and books link to **search results** (YouTube / Open Library) instead of direct URLs, because models often invent video IDs; other links are checked for being well-formed `http(s)` URLs, not for whether the page exists.
- Results and roadmap progress live in `sessionStorage`, so they disappear when the tab is closed. There are no accounts and no history.
- There's no rate limiting on the API. Add some before deploying publicly.
- An analysis typically takes 30–60 seconds with `gemini-3.5-flash`; the richer roadmap produces about 20 KB of JSON.
