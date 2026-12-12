CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY NOT NULL,
  version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  age INTEGER NOT NULL CHECK (age BETWEEN 1 AND 120),
  temple TEXT NOT NULL CHECK (length(trim(temple)) BETWEEN 1 AND 120),
  answers TEXT NOT NULL CHECK (json_valid(answers) AND json_array_length(answers) = 10),
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 10),
  total INTEGER NOT NULL CHECK (total = 10),
  level TEXT NOT NULL CHECK (level IN ('ดีเยี่ยม', 'ดี', 'พอใช้', 'ควรทบทวน'))
);

CREATE VIEW IF NOT EXISTS quiz_summary AS
SELECT count(*) AS submission_count,
       round(coalesce(avg(score), 0), 2) AS average_score,
       coalesce(min(score), 0) AS minimum_score,
       coalesce(max(score), 0) AS maximum_score
FROM submissions;

CREATE VIEW IF NOT EXISTS quiz_levels AS
WITH levels(level, score_range, sort_order) AS (
  VALUES ('ดีเยี่ยม', '9–10', 1), ('ดี', '7–8', 2), ('พอใช้', '5–6', 3), ('ควรทบทวน', '0–4', 4)
)
SELECT levels.level, levels.score_range, count(submissions.id) AS submission_count,
       round(100.0 * count(submissions.id) / max((SELECT count(*) FROM submissions), 1), 1) AS percentage
FROM levels LEFT JOIN submissions ON submissions.level = levels.level
GROUP BY levels.level, levels.score_range, levels.sort_order
ORDER BY levels.sort_order;
