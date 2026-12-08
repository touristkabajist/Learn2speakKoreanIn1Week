-- 韩语学习游戏工作台业务模型（迁移只追加，已执行文件不可改写）。
-- 单用户本地工作台：profile 固定单行，身份与 Floatboat 本地账号一一对应。

CREATE TABLE profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  native_language TEXT NOT NULL,
  native_label TEXT NOT NULL,
  other_languages_text TEXT NOT NULL DEFAULT '',
  onboarding_source TEXT NOT NULL DEFAULT 'llm',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 一种语言一行四维能力（0-100，颗粒度 1），韩语 ko 行始终存在。
CREATE TABLE language_skill (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lang_code TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  listening INTEGER NOT NULL CHECK (listening BETWEEN 0 AND 100),
  reading INTEGER NOT NULL CHECK (reading BETWEEN 0 AND 100),
  writing INTEGER NOT NULL CHECK (writing BETWEEN 0 AND 100),
  speaking INTEGER NOT NULL CHECK (speaking BETWEEN 0 AND 100),
  source TEXT NOT NULL CHECK (source IN ('onboarding', 'auto', 'test')),
  updated_at TEXT NOT NULL
);

-- 键值设置：ui_language / model_id / corpus_sources / corpus_note / last_test_at
CREATE TABLE setting (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- 每日学习内容：登录后实时由 LLM 生成并落库缓存，不建静态知识库。
CREATE TABLE daily_lesson (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_date TEXT NOT NULL UNIQUE,
  topic TEXT NOT NULL,
  source_style TEXT NOT NULL DEFAULT '',
  passage TEXT NOT NULL,
  cloze_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready', 'fallback', 'failed')),
  model TEXT NOT NULL DEFAULT '',
  request_id TEXT NOT NULL DEFAULT '',
  error_code TEXT NOT NULL DEFAULT '',
  xp_earned INTEGER NOT NULL DEFAULT 0,
  cloze_correct INTEGER NOT NULL DEFAULT 0,
  cloze_total INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  created_at TEXT NOT NULL
);

-- 单词/句型卡：内容来自每日课程，SRS 调度字段驱动遗忘曲线复习。
CREATE TABLE word (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lesson_id INTEGER REFERENCES daily_lesson(id) ON DELETE SET NULL,
  term TEXT NOT NULL UNIQUE,
  romanization TEXT NOT NULL,
  origin TEXT NOT NULL,
  explanation TEXT NOT NULL,
  examples_json TEXT NOT NULL,
  mastery TEXT NOT NULL DEFAULT 'new' CHECK (mastery IN ('new', 'learning', 'mastered')),
  ease REAL NOT NULL DEFAULT 2.5,
  interval_days INTEGER NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  due_date TEXT NOT NULL,
  last_reviewed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE review_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  word_id INTEGER NOT NULL REFERENCES word(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 0 AND 3),
  correct INTEGER NOT NULL CHECK (correct IN (0, 1)),
  reviewed_at TEXT NOT NULL
);

-- 每周主动测评记录（非强制），题目与近期学习材料一致。
CREATE TABLE test_record (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'weekly',
  taken_at TEXT NOT NULL,
  question_count INTEGER NOT NULL,
  correct_count INTEGER NOT NULL,
  result_json TEXT NOT NULL,
  xp_earned INTEGER NOT NULL DEFAULT 0,
  model TEXT NOT NULL DEFAULT '',
  request_id TEXT NOT NULL DEFAULT ''
);

-- 游戏化：按天聚合 XP 与行为，用于连续打卡、日历热力图与徽章。
CREATE TABLE activity_day (
  day TEXT PRIMARY KEY,
  xp INTEGER NOT NULL DEFAULT 0,
  lessons INTEGER NOT NULL DEFAULT 0,
  reviews INTEGER NOT NULL DEFAULT 0,
  tests INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX idx_word_due ON word(due_date);
CREATE INDEX idx_word_mastery ON word(mastery);
CREATE INDEX idx_review_word ON review_log(word_id);
CREATE INDEX idx_test_taken ON test_record(taken_at);
