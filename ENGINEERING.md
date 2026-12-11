# 工程约定

## 入口与模块职责

- `src/server/index.ts` 仅组装：createWorkbenchServer + 九个路由注册器。
- `src/server/bootstrap-route.ts`：首屏聚合 GET /api/bootstrap（引导状态、画像、能力、设置、统计）。
- `src/server/onboarding-route.ts`：POST /api/onboarding，两问文本 → LLM 画像分析 → 事务落库。
- `src/server/settings-route.ts`：GET /api/models（宿主文本模型目录）、PUT /api/settings（界面语言、模型、课程偏好；补丁语义支持任意字段子集的局部更新——设置页界面语言卡保存只提交 uiLanguage、AI 模型卡保存只提交 modelId、课程偏好卡 Submit 只提交 corpusNote，三条提交路径互不覆盖）。
- `src/server/token-usage-route.ts`：GET /api/token-usage（只读，limit 经 normalizeTokenLimit 钳制在 1-200，默认 50；from/to 日期键经 isDateKey 严格校验且起始不得晚于结束），返回同口径汇总与明细分页；POST /api/token-usage/delete 接收非空正整数 id 数组（单条删除传单元素），经 isTokenUsageDeleteInput 校验与 200 条上限截断后按 id 批量删除，返回实际删除行数。0.11.0 起设置页恢复年月日筛选入口：开始/结束两个原生 input[type=date]（取值为 '' 或 YYYY-MM-DD）经 src/ui/token-usage-filter.ts 纯函数归一为 from/to 闭区间参数透传，逆序区间在前端拦截不发请求；from/to 参数继续由单测覆盖。
- `src/server/lesson-route.ts`：GET /api/lesson/today（首次访问实时生成并缓存活跃课程）、POST /api/lesson/regenerate（归档式重生成：isLessonRegenerateInput 校验 userRequest 可选自然语言需求，截 500 字；当前活跃课程整行快照写入 daily_lesson_history 后删除并生成新版本，已完成课程仍报 LESSON_ALREADY_COMPLETED）、GET /api/lesson/history（当日归档版本按 id 升序 + 活跃课程置尾的同构 DTO，words_json 快照缺失时回退 word 表 JOIN 还原）、POST /api/lesson/complete（挖空权威评分）。buildLessonContext 接收可选 userRequest 并透传提示词。
- `src/server/review-route.ts`：GET /api/review/queue（scope=due|all，返回 words/today/scope/total/dueCount；到期按到期时间优先，全量经 review-queue 按熟悉度从低到高排序）、GET /api/review/round-summary（按 day 键聚合当日 review_log 并 JOIN word 还原词条详情，非法日期返回 REVIEW_DAY_INVALID）、POST /api/review/submit（四档评分驱动 scheduleReview 推进 SRS 并写 review_log）。
- `src/server/review-queue.ts`：复习纯函数（无运行时内部依赖、可独立单测）——sortWordsByFamiliarity（new/learning/mastered 优先级 + reps/dueDate/id 兜底）、filterDueWords、summarizeReviewDay（总数/答对/四档评分桶）。
- `src/server/practice-route.ts`：练习聊天 GET /api/practice/history、POST /api/practice/chat（多轮 LLM 对话持久化，每 5 轮 decide 焦点检测，导师系统提示词注入课程偏好（来源标签+自然语言补充），支持图片/音频/文本附件；上下文窗口限制为最近 12 条且 12000 字符预算，防止历史超长触发宿主校验；模型不支持视觉时自动降级纯文本）、POST /api/practice/upload（写入 practice-media 资源目录）、POST /api/practice/voice（上传 + transcribeFile 轮询转写）、GET /api/practice/file（受控附件回放，路径穿越防护）、POST /api/practice/reset。注册时由 index.ts 注入 app.resources。
- `src/server/practice-media.ts`：MIME 分类、安全文件名、相对路径防护、base64 解码与文本截断，纯函数可单测。
- `src/server/practice-utils.ts`：焦点轮次判定、noul 分值提取、导师系统提示词构造（可选 TutorPreferences 注入课程偏好，仅依赖契约类型与 llm-prompts 来源标签常量，不访问数据库或 Host；缺省输出与历史一致），纯函数可单测。
- `src/server/assessment-route.ts`：GET /api/assessment、/api/stats、/api/words，POST /api/test/start（生成后经 speech-service 合成听力 TTS）、/api/test/submit；注册时注入 app.resources。
- `src/server/device-route.ts`：GET/PUT /api/device/settings，设备设置（volume 0-10 整数、micEnabled 布尔）持久化在 setting 键 device_settings，读取与写入均经 normalizeDeviceSettings 容错归一化。
- `src/server/test-media-route.ts`：POST /api/test/voice（口语录音写入 test-media 资源目录 + audio.transcribeFile 轮询转写）、GET /api/test/media（受控回放，路径穿越防护），注册时注入 app.resources。
- `src/server/speech-service.ts`：resolveSpeechModelId（宿主语音模型目录解析，媒体目录不可用/无语音模型返回 null）与 synthesizeListeningAudio（听力题 Host TTS 合成，单题失败只清空该题 audioPath 不阻断整卷）。
- `src/server/llm-service.ts`：Host LLM 编排（listModels/generateObject）、提示词、JSON Schema（引导与周测场景）、默认模型选择（优先 doubao-seed-evolving）；每日课程自 0.10.0 起改由 `src/server/llm-stream.ts` 的 streamJsonObject 走 host.llm.streamText 流式通道（300 秒整体期限、reasoning:off 压缩推理开销、delta 聚合、代码块/说明文字容错提取、done 终态与 JSON 对象双门禁，提示词内置显式 JSON 键骨架防止无 Schema 强制下的键名漂移），validateLesson 结构校验与离线降级路径不变。周测固定 8 题校验（题量不符即判结构不合格），题型兜底：听力必须带 ≥3 选项且有 listenText、口语必须无选项自由作答、非听力题 listenText 必须为 null，违反任一条件整卷降级离线题库。四个生成入口（母语分类/画像分析/每日课程/周测）接收可选 TokenLedger，成功记录 Host 返回 usage，异常以 fallback 状态零 token 留痕。
- `src/server/token-ledger.ts`：Token 用量流水的落库、限额查询与按场景/状态汇总（createTokenLedger/nullLedger、recordLlmSuccess/recordLlmFailure、listTokenUsage、getTokenUsageSummary、normalizeTokenLimit、deleteTokenUsageEntries）；list/summary 支持可选 from/to 日期闭区间（substr(created_at,1,10) 字典序比较，与 UI 展示口径一致），删除按 id IN 占位符绑定并去重截断；为支持 node --test 直接加载，运行时导入显式带 .ts 扩展且不依赖 db.ts，errorCodeOf/nowIso 在模块内同实现内联。
- `src/server/fallback-content.ts`：离线备用课程与周测，保证 LLM 不可用时应用可用。
- `src/server/assessment-math.ts`：测评纯函数（无运行时内部依赖、可独立单测）——computeRawScores（六类学习行为→四维 raw 分，含练习轮次系数）、blendScore（EMA 平滑）、computeMastery（有效词汇与掌握率）、parseTrendPoints（历史测评维度得分率还原）。
- `src/server/progress.ts`：自动四维评分（复用 assessment-math）、TOPIK 映射（含掌握度构成）、buildSkillTrend、XP/等级、连续打卡、徽章统计。
- `src/server/srs.ts`：SM-2 简化版调度与等级曲线，纯函数可单测。
- `src/server/db.ts`：日期键、设置 JSON 读写、技能行映射、活动聚合、连续打卡。
- `src/contracts/domain.ts`：跨端 DTO 与 unknown 运行时校验，浏览器与服务端共用，不依赖 Node/Host SDK；设备/练习/复习/Token 用量契约按职责拆到同目录 primitives.ts（isRecord/asString/asNumber）、device.ts、practice.ts、review.ts、token-usage.ts，domain 统一再导出保持历史导入路径不变。
- `src/server/locale-map.ts`：母语 BCP-47 代码到界面语言的纯函数映射（8 语种，不支持回退英语），引导完成后由 onboarding-route 写入 setting.ui_language，实现“确认母语后界面以母语呈现”。
- `src/ui/i18n/`：按语言分文件的 8 套词典（zh-CN 为基准并导出 Messages 类型，其余语种同构），index.ts 聚合 makeT、LOCALE_OPTIONS 与 Token 用量场景文案键（tokenKindLabelKey）；组件只依赖该聚合入口。Onboarding 确认母语后用 makeT(candidate.uiLocale) 即时构造母语词典 tActive，第二问气泡、输入占位、提交按钮、分析等待与结果页全部以用户最熟悉的语言呈现，无需等待服务端切换全局界面语言。
- `src/ui/`：App 外壳（启动时 initDeviceStore 拉取设备设置）+ Onboarding/Dashboard/LessonView/ReviewView/AssessmentView/SettingsView 六个视图，RadarChart 纯 SVG。页面只经 sdk/browser 的 page.fetch 调用本 App API。
- `src/ui/device-store.ts`：useSyncExternalStore 全局设备设置 store，updateDeviceSettings 以服务端归一化返回为唯一可信状态，音量/麦克风变更实时广播给全部播放与录音组件。
- `src/ui/components/AudioPlayButton.tsx`：听力播放按钮，Host TTS 音频优先（volume 跟随设备音量系数），audioPath 缺失时降级浏览器 speechSynthesis 韩语朗读，两者均不可用才显示不可用提示。
- `src/ui/components/SpeakingMicButton.tsx`：口语题 MediaRecorder 录音 → /api/test/voice 转写回填文本答案，转写失败不阻断手动输入；micEnabled=false 时禁用。
- `src/ui/components/MicTester.tsx`：设置页话筒测试，Web Audio AnalyserNode 实时电平表 + 本地试录回放（不写库不上传）+ permissions.query 麦克风权限状态展示。
- `src/ui/components/TokenUsageCard.tsx`：设置页 Token 用量卡，拉取 /api/token-usage 渲染纯流水表格（选择框 + 时间/场景/模型/输入/输出/合计/状态/删除九列），含加载、失败重试与空态；场景文案经 i18n tokenKindLabelKey 映射，状态三态 Tag 着色。表格复选框支持单选与全选（ref 驱动半选态），行内垃圾桶按钮单条删除、批量操作条多选删除；删除动作统一经自定义确认弹窗（确认删除/取消，ESC 与遮罩点击等同取消，删除失败在弹窗内报错且不关闭）。0.11.0 起表格上方新增开始/结束日期筛选条（两个原生 input[type=date]，留空=该侧不限制），查询/重置按钮、逆序区间行内报错且不发请求、筛选空态与全表空态分流；草稿输入与 applied 筛选分离，点击 Search 才把归一后的 from/to 写入 applied 并触发重新拉取，组件按 applied 构造查询路径并以请求序号丢弃过期响应，保证筛选框取值与流水数据严格联动；汇总统计瓷砖不渲染，卡内信息保持全部表格化。筛选纯函数抽到 src/ui/token-usage-filter.ts（normalizeDateInput、isValidDateKey、isDateRangeValid、hasDateFilter、buildTokenUsagePath），无 React 依赖可被 node --test 直接加载。
- `src/ui/components/SettingsView.tsx`：设置页卡片视图。0.12.0 起无全局保存按钮——界面语言卡（原生下拉 + 同行右侧独立保存按钮，局部补丁只发 uiLanguage，保存后 reload 触发 App 以新 locale 重渲染）与 AI 模型卡（模型目录由按钮列表改为原生下拉，空值选项映射 modelId=null 跟随宿主默认模型，选项文本内联来源/web/默认标记，右侧独立保存按钮局部补丁只发 modelId，非法模型由服务端 MODEL_NOT_IN_CATALOG 拦截）各自维护独立 saving/saved 状态；原底部计费提示并入模型卡 field-hint。课程偏好卡 Submit（corpusNote 局部提交）、设备设置自动保存（音量 300ms 防抖、麦克风开关即时，走 /api/device/settings）与 TokenUsageCard 行为不变。

## 持久化对象（migrations/0002_korean_learning.sql、0003_practice_chat.sql、0004_practice_attachments.sql、0005_token_usage.sql、0006_lesson_history.sql）

profile（单行画像）、language_skill（每语言四维分）、setting（JSON 键值，含 ui_language/model_id/corpus_*/active_test/last_test_at/device_settings）、daily_lesson（每日活跃课程与挖空，lesson_date 保持单列唯一；0006 追加 words_json 生成快照与 user_request 需求文本两列）、daily_lesson_history（归档课程整行快照，lesson_date+id 索引，同一天可累积任意版本，内容自包含不依赖 word 表）、word（单词卡+SRS 字段，term UNIQUE 保证资产库词条唯一；结课 upsert 只刷新内容字段不覆盖 SRS 进度，熟悉程度 mastery 与遗忘曲线 ease/interval_days/reps/lapses/due_date 同源同步）、review_log（每次评分一行，JOIN word 支撑当日回看）、test_record、activity_day（XP 与行为日聚合）、practice_message（练习对话，role/turn_index/reminder/attachments_json）、token_usage（Token 用量流水，kind/model/request_id/input_tokens/output_tokens/total_tokens/status/error_code/created_at，created_at 降序索引；成功行存 Host usage，失败/降级行零 token 留痕）。附件实体存于 Host 托管资源目录 practice-media（练习附件）与 test-media（周测听力 TTS 与口语录音，manifest.resources 各声明一个 read-write 数据目录），数据库只存逻辑引用。迁移只追加；_workbench_* 元数据表归 SDK 管理。设备设置复用 setting 键值表，无需新迁移。

## 外部副作用

- 仅调用 Host LLM 与音频能力（manifest.capabilities=["llm","audio"]，requires.operations 含 llm.generateSpeech）：onboarding 分析与母语分类、每日课程、每周测评、练习聊天（generateText 多轮 messages，图片以 resource 引用进入多模态消息）、每 5 轮焦点检测（decide 决策模型，失败放行不阻断聊天）、语音与音频附件转写（audio.transcribeFile 作业轮询，失败返回结构化错误码）、听力 TTS（llm.generateSpeech 写入 test-media，HOST_CREDITS_EXHAUSTED 等失败逐题降级 audioPath=null，前端再降级浏览器 speechSynthesis 朗读）；经宿主计费，积分不足返回 HOST_CREDITS_EXHAUSTED 时课程与测评自动降级离线内容，不做循环重试。
- 无第三方网络直连、无外部账号；文件系统写入仅限 Host 托管资源目录，且文件名经白名单消毒。浏览器侧麦克风（getUserMedia/MediaRecorder）与语音合成（speechSynthesis）为标准 Web API，不经过宿主计费。
- Token 计量仅覆盖返回 ModelUsage 的文本/决策模型调用（generateObject/generateText/streamText 结果事件/decide 共六个业务场景）；llm.generateSpeech 与 audio.transcribeFile 的 Host 契约不返回 usage，不进入 token_usage 流水，也不估算或编造用量。

## 验证方法

- `check_workbench_project`：strict TypeScript、服务编译、UI 打包。
- `node --test tests/*.test.ts`：契约校验与 SRS 纯逻辑（不触库）；tests/llm-stream.test.ts 以假 Host 异步事件流覆盖流式 JSON 分片聚合、代码块/说明文字容错、断流/非法 JSON/数组根拒绝、usage 透传与超时参数传递（不访问真实 Host）；tests/token-ledger.test.ts 例外使用内存 SQLite（:memory:）执行迁移 0005 后验证落库映射、限额、汇总聚合、失败留痕、from/to 日期过滤、批量删除去重与幂等以及日期键/删除入参契约，不访问 Host 或正式库；tests/token-usage-filter.test.ts 覆盖筛选纯函数的原生日期输入归一化（空串/合法键/残缺非法值）、严格日期键真实日期回转、区间合法性、筛选态判定、查询路径构造以及「输入值 → 筛选态 → from/to 请求路径」端到端纯函数链路（不触库）；tests/lesson-history.test.ts 同样以内存库执行迁移 0002+0006，验证活跃课程日期唯一约束、归档表多版本累积与 words_json/user_request 快照往返，并覆盖提示词需求注入与重生成入参契约。
- `workbench_runtime open` 后用 browserUrl 走完整业务流：引导 → 镭射图 → 今日课程（含降级路径）→ 挖空结课 → 复习评分 → 周测（等待态 → 8 题同页反复修改 → 交卷二次确认 → 结果页）→ 刷新验证持久化；设备设置经 /api/device/settings 验证归一化与持久化，浏览器注入脚本验证同页答题状态联动与确认拦截。复习模块额外覆盖双模式队列排序、round-summary 当日回看与只读 SQLite 完整性探针（term 唯一、六字段无缺失、mastery/SRS 一致性）。
- workbench.preview.json 提供封面 mock（/api/app + /api/bootstrap + /api/token-usage），readyTestId=dashboard-ready，数据为虚构数据且与 DTO 同构。
