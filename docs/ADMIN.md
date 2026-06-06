# Admin Guide

## First Login

Default credentials: `admin` / `Admin@2024`

Change the password immediately: Admin Panel → top-right menu → Change Password.

---

## Creating Analysts

### Via Admin Panel

Admin → Manage Users → Add User. Fill first name, last name, email, institution, username, password, and role.

- `username` must use `firstname.lastname`
- `email` is required
- the temporary password must meet the platform complexity rule
- analysts must change the temporary password and complete onboarding on first login

### Via CSV Import

Admin → Manage Users → Import CSV.

CSV format:
```csv
first_name,last_name,email,password,role,institution,username
John,Smith,john.smith@example.com,Welcome@123,analyst,DIAAS Institute,john.smith
```

- `first_name`: required
- `last_name`: optional; a safe generated suffix is used if no last name is available
- `email`: required and must be valid
- `username`: optional in CSV; when present it must use `firstname.lastname`
- `password`: required, min 8 chars with uppercase + number + symbol
- `role`: optional, defaults to `analyst`
- `institution`: optional

### Via seed.js

The seed never creates analyst accounts automatically. To add analysts programmatically:

```bash
node -e "
const db = require('better-sqlite3')('database/diaas.db');
const bcrypt = require('bcryptjs');
const hash = bcrypt.hashSync('Password@123', 10);
db.prepare('INSERT INTO users (username, password_hash, role, is_active, force_pw_change) VALUES (?,?,?,1,1)')
  .run('analyst.name', hash, 'analyst');
console.log('Done');
"
```

---

## Resetting a Student Password

Admin → Manage Users → click the student → Reset Password. They will be prompted to set a new password on next login.

## Account Lockout

Analyst accounts lock automatically after repeated failed login attempts. Admins can unlock them from Manage Users. The user table exposes failed login attempts, lockout state, active hours, streak, alerts triaged, and escalations so the instructor can spot brute-force attempts or inactive trainees quickly.

---

## Batch Reset

Admin → Manage Users → Batch Reset. Deletes all analyst accounts and their progress. The admin account is preserved. This action is logged to the `batch_resets` table.

---

## Viewing Student Progress

- **Progress matrix**: Admin → Progress — completion status for every analyst × every lab
- **Overview**: Admin → Overview — online state, active hours, streaks, lockouts, top performers, and alert operations
- **Manage Users**: account status, failed login counts, active hours, streaks, labs, triage count, unlock/reset actions
- **Progress matrix**: Admin → Progress — completion status for every analyst × every lab
- **Performance table**: Admin → Performance — DPS scores with pillar breakdown
- **Alert Triage**: Admin → Alert Triage — recent closures, false positives, escalations, notes, and correctness
- **Full profile**: Admin → click any analyst name — tabs for labs, alert triage, activity feed, weak areas

---

## Lab Content Checks

Visible labs should always have a unique `lab_id`, a `session_tag`, at least one scored question, valid alert references, and evidence files that exist on disk. Run `npm test` after adding or editing labs; the curriculum integrity test checks those rules automatically.

The admin lab builder supports progressive `hint_levels` and per-question `alert_ref` values, so new labs can link questions directly to SOC alerts and evidence.

---

## Reports

The old standalone report surface is intentionally removed from the live product surface. Use Overview, Progress, Performance, Alert Triage, and analyst profiles for operational visibility during training.
