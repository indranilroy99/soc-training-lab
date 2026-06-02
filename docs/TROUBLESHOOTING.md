# Troubleshooting

## Server won't start

```bash
# Check what's on port 3000
lsof -i :3000

# Kill it
kill $(lsof -ti:3000)

# Check logs
tail -50 logs/server.log
```

Common causes:

| Error | Fix |
|-------|-----|
| `Cannot find module 'better-sqlite3'` | `npm install` |
| `SQLITE_CANTOPEN` | `node database/seed.js` first |
| `logs/server.log: No such file or directory` | `mkdir -p logs` |
| Port already in use | `kill $(lsof -ti:3000)` |

---

## Database errors after git pull

If you see `table X has no column named Y`:

```bash
node database/seed.js
```

The seed now runs all `ALTER TABLE` migrations before inserting data. If that doesn't fix it, wipe and reseed:

```bash
rm database/diaas.db
node database/seed.js
```

---

## MODULE_NOT_FOUND on a route

Check that all `require()` paths in `routes/` use `../` (parent directory), not `./`:

```javascript
// Correct
const { db } = require('../db');

// Wrong — causes MODULE_NOT_FOUND from routes/ folder
const { db } = require('./db');
```

---

## Analyst scores not updating

The DPS requires at least one lab answer or alert closure. Score is 0 until first activity — this is correct.

Check that the `streaks` and `user_achievements` tables exist:

```bash
sqlite3 database/diaas.db ".tables"
```

If missing, restart the server — `db.js` creates them on startup.

---

## Evidence files not downloading

Check the file exists in `public/evidence/`:

```bash
ls public/evidence/phishing/
ls public/evidence/network/
```

The server serves all files under `public/` statically. Files in `public/evidence/` are served with `Content-Disposition: attachment` so they trigger a browser download.

---

## Dummy analyst accounts appearing after seed

The seed only creates the admin account (once, on first run). If dummy accounts are appearing, check `database/seed.js` for any hardcoded `analyst_` entries and remove them. Analysts should be created only via the admin panel or CSV import.
