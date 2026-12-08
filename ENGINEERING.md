# 工程约定

## 入口与模块职责

- `src/server/index.ts` 仅组装：createWorkbenchServer + 六个路由注册器。
- `src/server/bootstrap-route.ts`：首屏聚合 GET /api/bootstrap（引导状态、画像、能力、设置、统计）。
- `src/server/onboarding-route.ts`：POST /api/onboarding，两问文本 → LLM 画像分析 → 事务落库。
- `src/server/settings-route.ts`：GET /api/models（宿主文本模型目录）、PUT /api/settings（界面语言、模型、语料偏好）。
- `src/server/lesson-route.ts`：GET /api/lesson/today（首次访问实时生成并缓存）、POST /api/lesson/regenerate、POST /api/lesson/complete（挖空权威评分）。
- `src/server/review-route.ts`：GET /api/review/queue、POST /api/review/submit（SRS 推进）。
- `src/server/practice-route.ts`：练习聊天 GET /api/practice/history、POST /api/practice/chat（多轮 LLM 对话持久化，每 5 轮 decide 焦点检测，支持图片/音频/文本附件；上下文窗口限制为最近 12 条且 12000 字符预算，防止历史超长触发宿主校验；模型不支持视觉时自动降级纯文本）、POST /api/practice/upload（写入 practice-media 资源目录）、POST /api/practice/voice（上传 + transcribeFile 轮询转写）、GET /api/practice/file（受控附件回放，路径穿越防护）、POST /api/practice/reset。注册时由 index.ts 注入 app.resources。
- `src/server/practice-media.ts`：MIME 分类、安全文件名、相对路径防护、base64 解码与文本截断，纯函数可单测。
- `src/server/practice-utils.ts`：焦点轮次判定、noul 分值提取、导师系统提示词构造，纯函数可单测。
- `src/server/assessment-route.ts`：GET /api/assessment、/api/stats、/api/words，POST /api/test/start、/api/test/submit。
- `src/server/llm-service.ts`：Host LLM 封装（listModels/generateObject）、提示词、JSON Schema、默认模型选择（优先 doubao-seed-evolving）。
- `src/server/fallback-content.ts`：离线备用课程与周测，保证 LLM 不可用时应用可用。
- `src/server/progress.ts`：自动四维评分、TOPIK 映射、XP/等级、连续打卡、徽章统计。
- `src/server/srs.ts`：SM-2 简化版调度与等级曲线，纯函数可单测。
- `src/server/db.ts`：日期键、设置 JSON 读写、技能行映射、活动聚合、连续打卡。
- `src/contracts/domain.ts`：跨端 DTO 与 unknown 运行时校验，浏览器与服务端共用，不依赖 Node/Host SDK。
- `src/server/locale-map.ts`：母语 BCP-47 代码到界面语言的纯函数映射（8 语种，不支持回退英语），引导完成后由 onboarding-route 写入 setting.ui_language，实现“确认母语后界面以母语呈现”。
- `src/ui/i18n/`：按语言分文件的 8 套词典（zh-CN 为基准并导出 Messages 类型，其余语种同构），index.ts 聚合 makeT、LOCALE_OPTIONS 与语料标签键；组件只依赖该聚合入口。
- `src/ui/`：App 外壳 + Onboarding/Dashboard/LessonView/ReviewView/AssessmentView/SettingsView 六个视图，RadarChart 纯 SVG。页面只经 sdk/browser 的 page.fetch 调用本 App API。

## 持久化对象（migrations/0002_korean_learning.sql、0003_practice_chat.sql、0004_practice_attachments.sql）

profile（单行画像）、language_skill（每语言四维分）、setting（JSON 键值）、daily_lesson（每日课程与挖空）、word（单词卡+SRS 字段，term 唯一）、review_log、test_record、activity_day（XP 与行为日聚合）、practice_message（练习对话，role/turn_index/reminder/attachments_json）。附件实体存于 Host 托管资源目录 practice-media（manifest.resources 声明 read-write），数据库只存逻辑引用。迁移只追加；_workbench_* 元数据表归 SDK 管理。

## 外部副作用

- 仅调用 Host LLM 与音频能力（manifest.capabilities=["llm","audio"]）：onboarding 分析与母语分类、每日课程、每周测评、练习聊天（generateText 多轮 messages，图片以 resource 引用进入多模态消息）、每 5 轮焦点检测（decide 决策模型，失败放行不阻断聊天）、语音与音频附件转写（audio.transcribeFile 作业轮询，失败返回结构化错误码）；经宿主计费，积分不足返回 HOST_CREDITS_EXHAUSTED 时课程与测评自动降级离线内容，不做循环重试。
- 无第三方网络直连、无外部账号；文件系统写入仅限 Host 托管资源目录，且文件名经白名单消毒。

## 验证方法

- `check_workbench_project`：strict TypeScript、服务编译、UI 打包。
- `node --test tests/*.test.ts`：契约校验与 SRS 纯逻辑（不触库）。
- `workbench_runtime open` 后用 browserUrl 走完整业务流：引导 → 镭射图 → 今日课程（含降级路径）→ 挖空结课 → 复习评分 → 周测 → 刷新验证持久化。
- workbench.preview.json 提供封面 mock（/api/app + /api/bootstrap），readyTestId=dashboard-ready，数据为虚构数据且与 DTO 同构。
� 挖空结课 → 复习评分 → 周测 → 刷新验证持久化。
- workbench.preview.json 提供封面 mock（/api/app + /api/bootstrap），readyTestId=dashboard-ready，数据为虚构数据且与 DTO 同构。
