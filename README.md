# Learn2speakKoreanIn1Week（一周学会韩语）

面向不同母语学习者的**韩语自适应学习游戏工作台**，本地单机运行，业务数据全部持久化在本地 SQLite。本仓库为 Floatboat Workbench 应用（构建配置 `typescript-react-v1`，运行时 `node22-sqlite-v1`）。

## 功能概览

- **欢迎向导与语言画像**：多轮 Q&A 采集母语与其他语言/标化成绩，LLM 解析生成每种语言的四维能力镭射图（听/读/写/说，0–100），韩语行始终存在；LLM 不可用时回退本地启发式解析。
- **每日智能课程**：每天首次打开由 Host LLM 实时生成约 300 字挖空材料与 3–8 个新词讲解（罗马音、借入源、母语解释、例句），结果落库缓存并按历史主题去重。
- **遗忘曲线复习**：SM-2 简化版调度（again/hard/good/easy），到期复习队列、连续打卡与 XP。
- **测评体系**：学习行为驱动四维分自动平滑更新与 TOPIK 五档映射；每周非强制主动测评，覆盖四个维度并保留历史记录。
- **游戏化**：XP、等级、连续打卡、35 天学习日历热力图、7 枚徽章。
- **练习模块**：与 AI 韩语导师自然语言聊天（持久化、可清空），每 5 轮自动检测对话焦点；支持语音输入（MediaRecorder 录音经 Host ASR 转写）与文件上传（图片/音频/文本，单文件 ≤1MB）。
- **韧性设计**：LLM 未声明、积分不足、超时或结构不符时，课程与周测自动切换内置离线备用内容并在界面明示。
- **多语言界面**：zh-CN / en / ja / ko / es / fr / de / ru 共 8 种，随母语自动切换。

## 技术栈

- Node.js ≥ 22.16（ES Module，`node:sqlite`）、TypeScript、React 19、React DOM 19、lucide-react
- 包管理：pnpm（见 `pnpm-lock.yaml`）
- 数据库：SQLite，迁移脚本位于 `migrations/`

## 目录结构

```
.
├── manifest.json          # Workbench 应用清单（能力声明、资源、构建入口）
├── index.html             # UI 挂载入口
├── src/
│   ├── contracts/         # 领域模型与 API 契约
│   ├── server/            # Node 服务端：路由、SRS 调度、LLM 服务、DB 访问
│   └── ui/                # React/TSX 界面、组件与 i18n 语言包
├── sdk/                   # Floatboat Host SDK（LLM/ASR/运行时契约）
├── migrations/            # SQLite 迁移（0001–0004）
├── tests/                 # node:test 单元测试
├── data/
│   ├── data.sqlite        # 业务数据快照（见下方说明）
│   ├── practice-media/    # 练习附件目录（语音/图片/文本上传）
│   └── test-media/        # 周测媒体目录（听力 TTS 音频、口语录音）
├── REQUIREMENTS.md        # 需求说明与路线图
├── ENGINEERING.md         # 工程约定
└── DESIGN.md              # 设计约定
```

## 数据快照说明

`data/data.sqlite` 是从 Floatboat Host 管理的实时数据库通过 SQLite `VACUUM INTO` 导出的**一致性只读快照**（导出时已通过 `PRAGMA integrity_check`），包含 profile、language_skill、daily_lesson、word、review_log、test_record、activity_day、setting、practice_message 等业务表。实时数据库位于 Host 工作区之外，运行时不会直接读写本仓库内的快照文件。

## 本地开发与测试

```bash
pnpm install
pnpm test          # node --test tests/*.test.ts
```

完整构建与运行由 Floatboat Host 工作台承载（`manifest.json` 声明构建入口 `src/server/index.ts` 与 UI 入口 `index.html`）。
