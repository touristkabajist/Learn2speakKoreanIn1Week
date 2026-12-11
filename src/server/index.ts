// ABOUTME: 组装服务入口，业务路由在对应模块中维护。

import { createWorkbenchServer } from '../../sdk/runtime.mjs';
import { registerAppRoute } from './app-route';
import { registerAssessmentRoute } from './assessment-route';
import { registerBootstrapRoute } from './bootstrap-route';
import { registerDeviceRoute } from './device-route';
import { registerLessonRoute } from './lesson-route';
import { registerOnboardingRoute } from './onboarding-route';
import { registerPracticeRoute } from './practice-route';
import { registerReviewRoute } from './review-route';
import { registerSettingsRoute } from './settings-route';
import { registerTokenUsageRoute } from './token-usage-route';
import { registerTestMediaRoute } from './test-media-route';

const app = await createWorkbenchServer(import.meta.url);
registerAppRoute(app);
registerBootstrapRoute(app);
registerOnboardingRoute(app);
registerSettingsRoute(app);
registerTokenUsageRoute(app);
registerLessonRoute(app);
registerReviewRoute(app);
registerPracticeRoute(app, app.resources);
registerTestMediaRoute(app, app.resources);
registerDeviceRoute(app);
registerAssessmentRoute(app, app.resources);
await app.listen();
