// ABOUTME: 遗忘曲线（SM-2 简化版）调度纯逻辑，不访问数据库，便于契约测试。

import type { Mastery } from '../contracts/domain';

export type Rating = 0 | 1 | 2 | 3;

export interface SrsState {
  ease: number;
  intervalDays: number;
  reps: number;
  lapses: number;
}

export interface SrsUpdate extends SrsState {
  dueDate: string;
  mastery: Mastery;
  correct: boolean;
}

const MIN_EASE = 1.3;
const MAX_EASE = 3.0;
const MASTERED_INTERVAL_DAYS = 21;

export function addDaysKey(dateKey: string, days: number): string {
  const [year, month, day] = dateKey.split('-').map(part => Number(part));
  const base = new Date(year, (month ?? 1) - 1, day ?? 1);
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function masteryFrom(reps: number, intervalDays: number): Mastery {
  if (reps === 0) return 'new';
  if (intervalDays >= MASTERED_INTERVAL_DAYS) return 'mastered';
  return 'learning';
}

/**
 * 0=忘记(again) 1=困难(hard) 2=良好(good) 3=简单(easy)
 * 忘记立即回到当天复习队列，其余按间隔重复算法推进到期日。
 */
export function scheduleReview(state: SrsState, rating: Rating, today: string): SrsUpdate {
  const reps = state.reps + 1;
  let ease = state.ease;
  let intervalDays: number;
  let lapses = state.lapses;
  let correct = true;

  if (rating === 0) {
    correct = false;
    lapses += 1;
    intervalDays = 1;
    ease = Math.max(MIN_EASE, ease - 0.2);
    return {
      ease: Number(ease.toFixed(2)),
      intervalDays,
      reps: 0,
      lapses,
      dueDate: addDaysKey(today, intervalDays),
      mastery: 'learning',
      correct,
    };
  }

  if (rating === 1) {
    ease = Math.max(MIN_EASE, ease - 0.15);
    intervalDays = reps <= 1 ? 1 : Math.max(1, Math.round(state.intervalDays * 1.2));
  } else if (rating === 2) {
    intervalDays = reps === 1 ? 1 : reps === 2 ? 3 : Math.max(1, Math.round(state.intervalDays * ease));
  } else {
    ease = Math.min(MAX_EASE, ease + 0.15);
    intervalDays = reps === 1 ? 2 : Math.max(1, Math.round(state.intervalDays * ease * 1.3));
  }

  return {
    ease: Number(ease.toFixed(2)),
    intervalDays,
    reps,
    lapses,
    dueDate: addDaysKey(today, intervalDays),
    mastery: masteryFrom(reps, intervalDays),
    correct,
  };
}

export function levelFromXp(xp: number): { level: number; progress: number } {
  const level = Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
  const currentBase = 50 * (level - 1) * (level - 1);
  const nextBase = 50 * level * level;
  const progress = nextBase === currentBase ? 1 : (xp - currentBase) / (nextBase - currentBase);
  return { level, progress: Math.min(1, Math.max(0, progress)) };
}
