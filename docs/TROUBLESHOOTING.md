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
bash update.sh
```

`update.sh` runs all schema migrations and preserves analyst data. If this is a clean development database with no analyst progress, you can reseed:

```bash
rm database/diaas.db
node database/seed.js
```

If `node database/seed.js` prints `BLOCKED: seed.js detected existing user data`, that is expected safety behavior. Use `bash update.sh` on live installs.

---

## Update blocked by local changes

If `bash update.sh` or `git pull` says local changes would be overwritten:

```bash
cd /var/www/diaas-sec
git status --short
```

If the only changed file is `package-lock.json`, stash it and rerun the update:

```bash
git stash push -m pre-update-package-lock package-lock.json
bash update.sh
sudo systemctl restart diaas-sec
```

If other files are listed, review them first or stash intentionally:

```bash
git stash push --include-untracked -m pre-update-local-changes
bash update.sh
sudo systemctl restart diaas-sec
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
ls public/evidence/malware/
ls public/evidence/capstone/
```

The server serves all files under `public/` statically. Files in `public/evidence/` are served with `Content-Disposition: attachment` so they trigger a browser download.

---

## Dummy analyst accounts appearing after seed

The seed only creates the admin account (once, on first run). If dummy accounts are appearing, check `database/seed.js` for any hardcoded `analyst_` entries and remove them. Analysts should be created only via the admin panel or CSV import.
