// ABOUTME: 无第三方依赖的通用界面基件：卡片、按钮、标签、进度条、加载/错误/空状态、分段控件。

import type { ReactNode } from 'react';
import { AlertCircle, LoaderCircle, RefreshCw } from 'lucide-react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`.trim()}>{children}</section>;
}

export function PrimaryButton({
  children,
  onClick,
  disabled = false,
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
}) {
  return (
    <button type={type} className="btn btn-primary" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function GhostButton({
  children,
  onClick,
  disabled = false,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" className="btn btn-ghost" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function Tag({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'brand' }) {
  return <span className={`tag tag-${tone}`}>{children}</span>;
}

export function ProgressBar({ value }: { value: number }) {
  const clamped = Math.min(1, Math.max(0, value));
  return (
    <div className="progress" role="progressbar" aria-valuenow={Math.round(clamped * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="progress-fill" style={{ width: `${clamped * 100}%` }} />
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div className="state-block" role="status">
      <LoaderCircle className="spin" size={30} aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

export function ErrorBanner({ message, onRetry, retryLabel }: { message: string; onRetry: () => void; retryLabel: string }) {
  return (
    <div className="state-block error-block" role="alert">
      <AlertCircle size={28} aria-hidden="true" />
      <p>{message}</p>
      <GhostButton onClick={onRetry}>
        <RefreshCw size={15} aria-hidden="true" />
        {retryLabel}
      </GhostButton>
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="state-block">
      <p className="empty-title">{title}</p>
      {hint && <p className="empty-hint">{hint}</p>}
    </div>
  );
}

interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={ariaLabel}>
      {options.map(option => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? 'segment active' : 'segment'}
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function StatTile({ label, value, suffix }: { label: string; value: string | number; suffix?: string }) {
  return (
    <div className="stat-tile">
      <span className="stat-value">
        {value}
        {suffix && <small>{suffix}</small>}
      </span>
      <span className="stat-label">{label}</span>
    </div>
  );
}
