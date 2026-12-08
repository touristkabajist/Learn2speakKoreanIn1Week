-- 练习模块：AI 韩语导师对话持久化（迁移只追加，不修改 0001/0002）。

CREATE TABLE practice_message (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  content TEXT NOT NULL,
  turn_index INTEGER NOT NULL,
  reminder INTEGER NOT NULL DEFAULT 0 CHECK (reminder IN (0, 1)),
  created_at TEXT NOT NULL
);

CREATE INDEX idx_practice_created ON practice_message(created_at);
