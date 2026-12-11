-- 每日课程多版本历史：活跃课程仍由 daily_lesson 单行承载（保留 lesson_date 唯一约束），
-- 重新生成时把当次内容快照归档到 daily_lesson_history，支持当日全部已生成版本回看。
-- 加法迁移：不重建既有表，word 外键与 SRS 进度不受影响。

ALTER TABLE daily_lesson ADD COLUMN words_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE daily_lesson ADD COLUMN user_request TEXT NOT NULL DEFAULT '';

CREATE TABLE daily_lesson_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_date TEXT NOT NULL,
  topic TEXT NOT NULL,
  source_style TEXT NOT NULL DEFAULT '',
  passage TEXT NOT NULL,
  cloze_json TEXT NOT NULL,
  words_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL CHECK (status IN ('ready', 'fallback', 'failed')),
  model TEXT NOT NULL DEFAULT '',
  request_id TEXT NOT NULL DEFAULT '',
  error_code TEXT NOT NULL DEFAULT '',
  user_request TEXT NOT NULL DEFAULT '',
  archived_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_daily_lesson_history_date ON daily_lesson_history(lesson_date, id);
