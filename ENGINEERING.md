# 工程约定

## 入口与模块职责

- `src/server/index.ts` 仅组装：createWorkbenchServer + 八个路由注册器。
- `src/server/bootstrap-route.ts`：首屏聚合 GET /api/bootstrap（引导状态、画像、能力、设置、统计）。
- `src/server/onboarding-route.ts`：POST /api/onboarding，两问文本 → LLM 画像分析 → 事务落库。
- `src/server/settings-route.ts`：GET /api/models（宿主文本模型目录）、PUT /api/settings（界面语言、模型、语料偏好）。
- `src/server/lesson-route.ts`：GET /api/lesson/today（首次访问实时生成并缓存）、POST /api/lesson/regenerate、POST /api/lesson/complete（挖空权威评分）。
- `src/server/review-route.ts`：GET /api/review/queue（scope=due|all，返回 words/today/scope/total/dueCount；到期按到期时间优先，全量经 review-queue 按熟悉度从低到高排序）、GET /api/review/round-summary（按 day 键聚合当日 review_log 并 JOIN word 还原词条详情，非法日期返回 REVIEW_DAY_INVALID）、POST /api/review/submit（四档评分驱动 scheduleReview 推进 SRS 并写 review_log）。
- `src/server/review-queue.ts`：复习纯函数（无运行时内部依赖、可独立单测）——sortWordsByFamiliarity（new/learning/mastered 优先级 + reps/dueDate/id 兜底）、filterDueWords、summarizeReviewDay（总数/答对/四档评分桶）。
- `src/server/practice-route.ts`：练习聊天 GET /api/practice/history、POST /api/practice/chat（多轮 LLM 对话持久化，每 5 轮 decide 焦点检测，支持图片/音频/文本附件；上下文窗口限制为最近 12 条且 12000 字符预算，防止历史超长触发宿主校验；模型不支持视觉时自动降级纯文本）、POST /api/practice/upload（写入 practice-media 资源目录）、POST /api/practice/voice（上传 + transcribeFile 轮询转写）、GET /api/practice/file（受控附件回放，路径穿越防护）、POST /api/practice/reset。注册时由 index.ts 注入 app.resources。
- `src/server/practice-media.ts`：MIME 分类、安全文件名、相对路径防护、base64 解码与文本截断，纯函数可单测。
- `src/server/practice-utils.ts`：焦点轮次判定、noul 分值提取、导师系统提示词构造，纯函数可单测。
- `src/server/assessment-route.ts`：GET /api/assessment、/api/stats、/api/words，POST /api/test/start（生成后经 speech-service 合成听力 TTS）、/api/test/submit；注册时注入 app.resources。
- `src/server/device-route.ts`：GET/PUT /api/device/settings，设备设置（volume 0-10 整数、micEnabled 布尔）持久化在 setting 键 device_settings，读取与写入均经 normalizeDeviceSettings 容错归一化。
- `src/server/test-media-route.ts`：POST /api/test/voice（口语录音写入 test-media 资源目录 + audio.transcribeFile 轮询转写）、GET /api/test/media（受控回放，路径穿越防护），注册时注入 app.resources。
- `src/server/speech-service.ts`：resolveSpeechModelId（宿主语音模型目录解析，媒体目录不可用/无语音模型返回 null）与 synthesizeListeningAudio（听力题 Host TTS 合成，单题失败只清空该题 audioPath 不阻断整卷）。
- `src/server/llm-service.ts`：Host LLM 封装（listModels/generateObject）、提示词、JSON Schema、默认模型选择（优先 doubao-seed-evolving）。周测固定 8 题校验（题量不符即判结构不合格），题型兜底：听力必须带 ≥3 选项且有 listenText、口语必须无选项自由作答、非听力题 listenText 必须为 null，违反任一条件整卷降级离线题库。
- `src/server/fallback-content.ts`：离线备用课程与周测，保证 LLM 不可用时应用可用。
- `src/server/assessment-math.ts`：测评纯函数（无运行时内部依赖、可独立单测）——computeRawScores（六类学习行为→四维 raw 分，含练习轮次系数）、blendScore（EMA 平滑）、computeMastery（有效词汇与掌握率）、parseTrendPoints（历史测评维度得分率还原）。
- `src/server/progress.ts`：自动四维评分（复用 assessment-math）、TOPIK 映射（含掌握度构成）、buildSkillTrend、XP/等级、连续打卡、徽章统计。
- `src/server/srs.ts`：SM-2 简化版调度与等级曲线，纯函数可单测。
- `src/server/db.ts`：日期键、设置 JSON 读写、技能行映射、活动聚合、连续打卡。
- `src/contracts/domain.ts`：跨端 DTO 与 unknown 运行时校验，浏览器与服务端共用，不依赖 Node/Host SDK；设备/练习/复习契约按职责拆到同目录 primitives.ts（isRecord/asString/asNumber）、device.ts、practice.ts、review.ts，domain 统一再导出保持历史导入路径不变。
- `src/server/locale-map.ts`：母语 BCP-47 代码到界面语言的纯函数映射（8 语种，不支持回退英语），引导完成后由 onboarding-route 写入 setting.ui_language，实现“确认母语后界面以母语呈现”。
- `src/ui/i18n/`：按语言分文件的 8 套词典（zh-CN 为基准并导出 Messages 类型，其余语种同构），index.ts 聚合 makeT、LOCALE_OPTIONS 与语料标签键；组件只依赖该聚合入口。Onboarding 确认母语后用 makeT(candidate.uiLocale) 即时构造母语词典 tActive，第二问气泡、输入占位、提交按钮、分析等待与结果页全部以用户最熟悉的语言呈现，无需等待服务端切换全局界面语言。
- `src/ui/`：App 外壳（启动时 initDeviceStore 拉取设备设置）+ Onboarding/Dashboard/LessonView/ReviewView/AssessmentView/SettingsView 六个视图，RadarChart 纯 SVG。页面只经 sdk/browser 的 page.fetch 调用本 App API。
- `src/ui/device-store.ts`：useSyncExternalStore 全局设备设置 store，updateDeviceSettings 以服务端归一化返回为唯一可信状态，音量/麦克风变更实时广播给全部播放与录音组件。
- `src/ui/components/AudioPlayButton.tsx`：听力播放按钮，Host TTS 音频优先（volume 跟随设备音量系数），audioPath 缺失时降级浏览器 speechSynthesis 韩语朗读，两者均不可用才显示不可用提示。
- `src/ui/components/SpeakingMicButton.tsx`：口语题 MediaRecorder 录音 → /api/test/voice 转写回填文本答案，转写失败不阻断手动输入；micEnabled=false 时禁用。
- `src/ui/components/MicTester.tsx`：设置页话筒测试，Web Audio AnalyserNode 实时电平表 + 本地试录回放（不写库不上传）+ permissions.query 麦克风权限状态展示。

## 持久化对象（migrations/0002_korean_learning.sql、0003_practice_chat.sql、0004_practice_attachments.sql）

profile（单行画像）、language_skill（每语言四维分）、setting（JSON 键值，含 ui_language/model_id/corpus_*/active_test/last_test_at/device_settings）、daily_lesson（每日课程与挖空）、word（单词卡+SRS 字段，term UNIQUE 保证资产库词条唯一；结课 upsert 只刷新内容字段不覆盖 SRS 进度，熟悉程度 mastery 与遗忘曲线 ease/interval_days/reps/lapses/due_date 同源同步）、review_log（每次评分一行，JOIN word 支撑当日回看）、test_record、activity_day（XP 与行为日聚合）、practice_message（练习对话，role/turn_index/reminder/attachments_json）。附件实体存于 Host 托管资源目录 practice-media（练习附件）与 test-media（周测听力 TTS 与口语录音，manifest.resources 各声明一个 read-write 数据目录），数据库只存逻辑引用。迁移只追加；_workbench_* 元数据表归 SDK 管理。设备设置复用 setting 键值表，无需新迁移。

## 外部副作用

- 仅调用 Host LLM 与音频能力（manifest.capabilities=["llm","audio"]，requires.operations 含 llm.generateSpeech）：onboarding 分析与母语分类、每日课程、每周测评、练习聊天（generateText 多轮 messages，图片以 resource 引用进入多模态消息）、每 5 轮焦点检测（decide 决策模型，失败放行不阻断聊天）、语音与音频附件转写（audio.transcribeFile 作业轮询，失败返回结构化错误码）、听力 TTS（llm.generateSpeech 写入 test-media，HOST_CREDITS_EXHAUSTED 等失败逐题降级 audioPath=null，前端再降级浏览器 speechSynthesis 朗读）；经宿主计费，积分不足返回 HOST_CREDITS_EXHAUSTED 时课程与测评自动降级离线内容，不做循环重试。
- 无第三方网络直连、无外部账号；文件系统写入仅限 Host 托管资源目录，且文件名经白名单消毒。浏览器侧麦克风（getUserMedia/MediaRecorder）与语音合成（speechSynthesis）为标准 Web API，不经过宿主计费。

## 验证方法

- `check_workbench_project`：strict TypeScript、服务编译、UI 打包。
- `node --test tests/*.test.ts`：契约校验与 SRS 纯逻辑（不触库）。
- `workbench_runtime open` 后用 browserUrl 走完整业务流：引导 → 镭射图 → 今日课程（含降级路径）→ 挖空结课 → 复习评分 → 周测（等待态 → 8 题同页反复修改 → 交卷二次确认 → 结果页）→ 刷新验证持久化；设备设置经 /api/device/settings 验证归一化与持久化，浏览器注入脚本验证同页答题状态联动与确认拦截。复习模块额外覆盖双模式队列排序、round-summary 当日回看与只读 SQLite 完整性探针（term 唯一、六字段无缺失、mastery/SRS 一致性）。
- workbench.preview.json 提供封面 mock（/api/app + /api/bootstrap），readyTestId=dashboard-ready，数据为虚构数据且与 DTO 同构。
