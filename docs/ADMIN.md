# Admin Guide

## First Login

Default credentials: `admin` / `Admin@2024`

Change the password immediately: Admin Panel → top-right menu → Change Password.

---

## Creating Analysts

### Via Admin Panel

Admin → Manage Users → Add Analyst. Fill username, password, display name, and institution. The analyst must change their password on first login.

### Via CSV Import

Admin → Manage Users → Import CSV.

CSV format:
```
username,password,display_name,institution
jsmith,Welcome@123,John Smith,DIAAS Institute
```

- `username`: required, alphanumeric + underscores, 3–32 chars
- `password`: required, min 8 chars with uppercase + number + symbol
- `display_name`: optional, shown on leaderboard
- `institution`: optional

### Via seed.js

The seed never creates analyst accounts automatically. To add analysts programmatically:

```bash
node -e "
const db = require('better-sqlite3')('database/diaas.db');
const bcrypt = require('bcryptjs');
const hash = bcrypt.hashSync('Password@123', 10);
db.prepare('INSERT INTO users (username, password_hash, role, is_active, force_pw_change) VALUES (?,?,?,1,1)')
  .run('analyst_name', hash, 'analyst');
console.log('Done');
"
```

---

## Resetting a Student Password

Admin → Manage Users → click the student → Reset Password. They will be prompted to set a new password on next login.

---

## Batch Reset

Admin → Manage Users → Batch Reset. Deletes all analyst accounts and their progress. The admin account is preserved. This action is logged to the `batch_resets` table.

---

## Viewing Student Progress

- **Progress matrix**: Admin → Progress — completion status for every analyst × every lab
- **Performance table**: Admin → Performance — DPS scores with 4-pillar breakdown
- **Full profile**: Admin → click any analyst name — tabs for labs, alert triage, activity feed, weak areas

---

## Lab Content Checks

Visible labs should always have a unique `lab_id`, a `session_tag`, at least one scored question, valid alert references, and evidence files that exist on disk. Run `npm test` after adding or editing labs; the curriculum integrity test checks those rules automatically.

The admin lab builder supports progressive `hint_levels` and per-question `alert_ref` values, so new labs can link questions directly to SOC alerts and evidence.

---

## Accessing Report Cards

Admin → click analyst → Report Card tab. Generates a sequentially numbered report (format: `DRPT{YEAR}{NNNN}`). Can be printed or saved as PDF from the browser.
