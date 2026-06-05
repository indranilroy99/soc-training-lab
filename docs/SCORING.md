# Scoring System

## Lab Questions

| Outcome | Points |
|---------|--------|
| Correct, first attempt, no hints | Full question points |
| Hint 1 used | −5 pts from potential |
| Hint 2 used | −15 pts cumulative |
| Wrong attempt | −3 pts per retry, max 3 retries |
| After 3 wrong attempts with no hint | Server locks scoring until a hint is used |

Hints are progressive. The API returns `hint_level`, `max_hints`, `points_possible`, and `remaining_points`. The final fallback hint masks the answer instead of revealing it directly.

## Alert Triage

| Outcome | Points |
|---------|--------|
| Correct TP, IR score 90–100% | 5 pts |
| Correct TP, IR score 75–89% | 4 pts |
| Correct TP, IR score 60–74% | 3 pts |
| Correct TP, IR score 40–59% | 2 pts |
| Correct TP, IR score 0–39% | 1 pt |
| Correct FP classification | 3 pts |
| Wrong classification | 0 pts |

## Attendance Streak

First activity of a new consecutive day awards +5 points. Missing a day resets the streak to 1.

---

## Weighted Performance Score (DPS 0–100)

Every analyst receives a DPS score alongside their raw points total. It rewards quality over quantity.

| Pillar | Weight | Calculation |
|--------|--------|-------------|
| Lab Accuracy | 40% | Points earned ÷ points possible on all attempted questions |
| Alert Quality | 30% | Correct closures (60%) + average IR report depth score (40%) |
| Efficiency | 20% | Questions answered correctly with zero hints and zero retries |
| Coverage | 10% | % labs completed + % alerts engaged with |

**Letter grades:** A+ ≥ 90, A ≥ 80, B ≥ 70, C ≥ 60, D ≥ 50, F < 50

---

## IR Rubric Engine

Source: `services/scoring.js`

1. Each of the 5 IR steps has a maximum of 10 points
2. Each step has concept buckets — a set of keywords and a point value
3. If any keyword in a bucket is present in the analyst's answer, those points are awarded
4. A step requires at least 15 words to score at all
5. Final IR score = (earned / possible) × 100
6. If no rubric exists for an alert, scoring falls back to total word count depth

The rubric for each alert lives in the `alert_rubrics` table and is seeded from `database/seed.js`.
