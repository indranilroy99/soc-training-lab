# Contributing

## Adding a Lab

Edit `database/seed.js`. Add an entry to the `labs` array:

```javascript
{
  "slug": "my-new-lab",
  "title": "Lab Title",
  "lab_id": "S3-D4-L5",
  "session_tag": "Stack 3 · Day 4 · Phishing + Threat Intelligence",
  "description": "What the student will do in this lab.",
  "difficulty": "intermediate",       // beginner | intermediate | advanced
  "category": "Phishing Analysis",
  "points": 100,                      // must equal sum of question points
  "alert_refs": "[]",
  "order_index": 115,                 // unique within session_tag
  "is_visible": 1,
  "evidence_files": [                 // optional — omit if no files
    {
      "type": "phishing",             // phishing | network | capstone
      "filename": "my-sample.eml",
      "label": "Sample Phishing Email",
      "hint": "Open in a text editor and read the headers."
    }
  ],
  "tools": ["Text Editor", "MXToolbox Header Analyzer"]
}
```

Then add questions to the `questions` array:

```javascript
{
  "lab_slug": "my-new-lab",
  "order_index": 1,
  "points": 20,
  "difficulty": "intermediate",
  "answer_type": "choice",            // choice | text
  "question": "What is the SPF result?",
  "options": "[\"A) pass\",\"B) fail\",\"C) none\",\"D) neutral\"]",
  "correct_answer": "B",             // for text: exact string student must match
  "hint": "Search for 'spf=' in the Authentication-Results header.",
  "explanation": "SPF fails because..."
}
```

Re-seed: `node database/seed.js`

---

## Adding an Evidence File

1. Copy the file to `public/evidence/phishing/` (or `network/` or `capstone/`)
2. Reference it in the lab definition via `evidence_files`
3. Add it to the `_artefactCatalogue` array in `public/analyst/index.html` so it appears on the Artefacts page

---

## Adding an API Route

1. Create or edit a file in `routes/`
2. Register it in `routes/index.js`

```javascript
// routes/index.js
if (method === 'GET' && url === '/api/my-route') {
  return myRoute.handleGet(req, res);
}
```

Route handler pattern:

```javascript
// routes/my-route.js
const { requireAuth }  = require('../middleware/auth');
const { ok, badRequest } = require('../middleware/response');
const { db } = require('../db');

async function handleGet(req, res) {
  const user = requireAuth(req, res); if (!user) return;
  const rows = db.prepare('SELECT * FROM labs LIMIT 10').all();
  return ok(res, { labs: rows });
}

module.exports = { handleGet };
```

---

## Adding an Alert Rubric

In `database/seed.js`, add to the `rubrics` array:

```javascript
{
  "alert_id": "ALT-221",
  "steps": {
    "triage": {
      "max_points": 10,
      "concept_buckets": [
        { "keywords": ["powershell", "encoded", "base64"], "points": 4 },
        { "keywords": ["t1059", "lolbas", "living off the land"], "points": 3 },
        { "keywords": ["workstation", "endpoint", "host"], "points": 3 }
      ]
    }
    // ... containment, eradication, recovery, rca
  }
}
```

---

## Code Style

- No external runtime dependencies beyond what is already in `package.json`
- No TypeScript, no bundler, no transpiler
- Middleware functions are synchronous where possible
- All DB queries use `better-sqlite3` prepared statements — never string interpolation
- All user-facing errors return `{ ok: false, error: "message" }` with appropriate HTTP status
