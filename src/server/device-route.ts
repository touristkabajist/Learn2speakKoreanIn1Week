// ABOUTME: 设备权限管理路由：工作台播放音量（0-10 整数）与麦克风启用开关，持久化在 setting 键值表。

import type { WorkbenchServer } from '../../sdk/runtime.mjs';
import {
  isDeviceSettingsPatch,
  normalizeDeviceSettings,
  type DeviceSettingsDTO,
} from '../contracts/domain';
import { getJsonSetting, setSetting, type Db } from './db';

const SETTING_KEY = 'device_settings';

function invalid(message: string, code: string): never {
  throw Object.assign(new Error(message), { code });
}

/** 容错读取设备设置：缺省或脏数据统一归一化为默认值，不抛错。 */
export function readDeviceSettings(db: Db): DeviceSettingsDTO {
  return normalizeDeviceSettings(getJsonSetting<unknown>(db, SETTING_KEY, null));
}

export function registerDeviceRoute(app: WorkbenchServer): void {
  app.route('GET', '/api/device/settings', ({ database }) => readDeviceSettings(database));

  app.route('PUT', '/api/device/settings', ({ body, database }) => {
    if (!isDeviceSettingsPatch(body)) throw invalid('设备设置字段不合法', 'DEVICE_SETTINGS_INVALID');
    const current = readDeviceSettings(database);
    const next = normalizeDeviceSettings({
      volume: body.volume === undefined ? current.volume : body.volume,
      micEnabled: body.micEnabled === undefined ? current.micEnabled : body.micEnabled,
    });
    setSetting(database, SETTING_KEY, next);
    return next;
  });
}
