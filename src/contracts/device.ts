// ABOUTME: 设备权限管理契约：播放音量（0-10 整数）、麦克风开关及其容错归一化与输入校验。

import { isRecord } from './primitives.ts';

/** 设备权限管理：工作台播放音量（0-10 整数）与麦克风启用开关，持久化在 setting 键值表。 */
export interface DeviceSettingsDTO {
  volume: number;
  micEnabled: boolean;
}

export interface DeviceSettingsPatchDTO {
  volume?: number;
  micEnabled?: boolean;
}

export const DEVICE_VOLUME_MIN = 0;
export const DEVICE_VOLUME_MAX = 10;
export const DEFAULT_DEVICE_VOLUME = 7;

/** 音量归一化到 0-10 整数，非法输入回退默认音量 7。 */
export function normalizeVolume(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_DEVICE_VOLUME;
  return Math.min(DEVICE_VOLUME_MAX, Math.max(DEVICE_VOLUME_MIN, Math.round(value)));
}

/** 设备设置容错读取：缺省音量 7、麦克风默认启用，任何脏数据都不抛错。 */
export function normalizeDeviceSettings(value: unknown): DeviceSettingsDTO {
  const record = isRecord(value) ? value : {};
  return {
    volume: normalizeVolume(record.volume),
    micEnabled: record.micEnabled === undefined ? true : record.micEnabled === true,
  };
}

/** 0-10 音量映射为 HTMLMediaElement.volume 的 0-1 系数。 */
export function volumeFactor(volume: number): number {
  return normalizeVolume(volume) / DEVICE_VOLUME_MAX;
}

export function isDeviceSettingsPatch(value: unknown): value is DeviceSettingsPatchDTO {
  if (!isRecord(value)) return false;
  if ('volume' in value) {
    if (typeof value.volume !== 'number' || !Number.isInteger(value.volume) ||
      value.volume < DEVICE_VOLUME_MIN || value.volume > DEVICE_VOLUME_MAX) return false;
  }
  if ('micEnabled' in value && typeof value.micEnabled !== 'boolean') return false;
  return true;
}
