// ABOUTME: 设备设置客户端 store：启动时拉取一次，全局订阅，音量/麦克风变更实时同步给所有播放与录音组件。

import { useSyncExternalStore } from 'react';
import { api } from './api';
import { normalizeDeviceSettings, type DeviceSettingsDTO } from '../contracts/domain';

const DEFAULT_DEVICE: DeviceSettingsDTO = { volume: 7, micEnabled: true };

let state: DeviceSettingsDTO = DEFAULT_DEVICE;
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function setState(next: DeviceSettingsDTO): void {
  state = next;
  listeners.forEach(listener => listener());
}

/** 应用启动时调用一次；失败保留默认值，不阻塞业务页面。 */
export function initDeviceStore(): Promise<void> {
  if (!inflight) {
    inflight = api
      .get<DeviceSettingsDTO>('/api/device/settings')
      .then(value => setState(normalizeDeviceSettings(value)))
      .catch(() => undefined)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useDeviceSettings(): DeviceSettingsDTO {
  return useSyncExternalStore(
    listener => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => state,
  );
}

/** 局部更新并持久化；服务端归一化后的返回值作为唯一可信状态回写。 */
export async function updateDeviceSettings(patch: Partial<DeviceSettingsDTO>): Promise<void> {
  const next = await api.put<DeviceSettingsDTO>('/api/device/settings', patch);
  setState(normalizeDeviceSettings(next));
}
