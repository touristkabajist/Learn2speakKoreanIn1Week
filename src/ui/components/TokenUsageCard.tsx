// ABOUTME: 设置页 Token 用量卡：纯流水表格（多选/全选、单条与批量删除、自定义确认弹窗），含加载、失败重试与空态。

import { useCallback, useEffect, useRef, useState } from 'react';
import { Coins, Trash2 } from 'lucide-react';
import { api, ApiError } from '../api';
import type { TokenUsageEntryDTO, TokenUsageReportDTO, TokenUsageStatus } from '../../contracts/domain';
import { tokenKindLabelKey, type MessageKey } from '../i18n';
import { Card, EmptyState, ErrorBanner, Spinner, Tag } from './ui';

type TFunc = (key: MessageKey) => string;

type ConfirmState =
  | { kind: 'single'; id: number }
  | { kind: 'bulk'; ids: number[] }
  | null;

function formatDateTime(iso: string): string {
  if (!iso) return '—';
  // ISO 时间转可读的「YYYY-MM-DD HH:mm:ss」，不依赖浏览器时区配置，输出稳定。
  return iso.includes('T') ? iso.replace('T', ' ').slice(0, 19) : iso;
}

function statusTone(status: TokenUsageStatus): 'success' | 'warning' | 'danger' {
  if (status === 'success') return 'success';
  if (status === 'fallback') return 'warning';
  return 'danger';
}

function statusLabelKey(status: TokenUsageStatus): MessageKey {
  if (status === 'success') return 'tokenStatusSuccess';
  if (status === 'fallback') return 'tokenStatusFallback';
  return 'tokenStatusError';
}

function formatNumber(value: number): string {
  return Number.isFinite(value) ? value.toLocaleString('en-US') : '0';
}

export function TokenUsageCard({ t }: { t: TFunc }) {
  const [report, setReport] = useState<TokenUsageReportDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const value = await api.get<TokenUsageReportDTO>('/api/token-usage?limit=200');
      setReport(value);
      // 删除后剪枝已不存在的选中项
      setSelected(prev => new Set([...prev].filter(id => value.entries.some(entry => entry.id === id))));
    } catch (err: unknown) {
      setError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  // 全选框的半选状态只能通过 ref 设置
  const entries: TokenUsageEntryDTO[] = report?.entries ?? [];
  const allSelected = entries.length > 0 && entries.every(entry => selected.has(entry.id));
  const someSelected = entries.some(entry => selected.has(entry.id));
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = !allSelected && someSelected;
  }, [allSelected, someSelected]);

  // ESC 关闭确认弹窗
  useEffect(() => {
    if (!confirm) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setConfirm(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirm]);

  const toggleAll = (): void => {
    setSelected(allSelected ? new Set() : new Set(entries.map(entry => entry.id)));
  };

  const toggleOne = (id: number): void => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const askDelete = (state: Exclude<ConfirmState, null>): void => {
    setConfirmError(null);
    setConfirm(state);
  };

  const cancelDelete = (): void => {
    if (deleting) return;
    setConfirm(null);
    setConfirmError(null);
  };

  const confirmDelete = async (): Promise<void> => {
    if (!confirm) return;
    const ids = confirm.kind === 'single' ? [confirm.id] : confirm.ids;
    setDeleting(true);
    setConfirmError(null);
    try {
      const result = await api.post<{ deleted: number }>('/api/token-usage/delete', { ids });
      setConfirm(null);
      setSelected(prev => new Set([...prev].filter(id => !ids.includes(id))));
      setNotice(`${t('tokenDeleted')}${result.deleted} ${t('tokenRowsUnit')}`);
      await load();
    } catch (err: unknown) {
      setConfirmError(err instanceof ApiError ? err.message : t('errorGeneric'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Card className="token-usage-card">
      <h3 className="section-title"><Coins size={17} aria-hidden="true" /> {t('setTokenUsage')}</h3>
      <p className="field-hint">{t('setTokenUsageHint')}</p>

      {loading && <Spinner label={t('loading')} />}
      {!loading && error && <ErrorBanner message={error} onRetry={() => void load()} retryLabel={t('retry')} />}
      {notice && !loading && !error && <p className="token-notice" role="status">{notice}</p>}

      {!loading && !error && entries.length === 0 && (
        <EmptyState title={t('tokenEmpty')} />
      )}

      {!loading && !error && entries.length > 0 && report && (
        <>
          {selected.size > 0 && (
            <div className="token-bulk-bar">
              <span>{t('tokenSelected')} {selected.size} {t('tokenRowsUnit')}</span>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => askDelete({ kind: 'bulk', ids: [...selected] })}
              >
                <Trash2 size={14} aria-hidden="true" /> {t('tokenDeleteSelected')}
              </button>
            </div>
          )}

          <div className="token-table-wrap" role="region" aria-label={t('setTokenUsage')} tabIndex={0}>
            <table className="token-table">
              <thead>
                <tr>
                  <th scope="col" className="token-check-col">
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label={t('tokenSelectAll')}
                    />
                  </th>
                  <th scope="col">{t('tokenColTime')}</th>
                  <th scope="col">{t('tokenColKind')}</th>
                  <th scope="col">{t('tokenColModel')}</th>
                  <th scope="col" className="token-num">{t('tokenColInput')}</th>
                  <th scope="col" className="token-num">{t('tokenColOutput')}</th>
                  <th scope="col" className="token-num">{t('tokenColTotal')}</th>
                  <th scope="col">{t('tokenColStatus')}</th>
                  <th scope="col" className="token-check-col">{t('tokenColDelete')}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map(entry => (
                  <tr key={entry.id} className={selected.has(entry.id) ? 'token-row-selected' : ''}>
                    <td className="token-check-col">
                      <input
                        type="checkbox"
                        checked={selected.has(entry.id)}
                        onChange={() => toggleOne(entry.id)}
                        aria-label={`${t('tokenColSelect')} ${entry.id}`}
                      />
                    </td>
                    <td className="token-time">{formatDateTime(entry.createdAt)}</td>
                    <td>{t(tokenKindLabelKey(entry.kind))}</td>
                    <td className="token-model" title={entry.model}>{entry.model || '—'}</td>
                    <td className="token-num">{formatNumber(entry.inputTokens)}</td>
                    <td className="token-num">{formatNumber(entry.outputTokens)}</td>
                    <td className="token-num token-total">{formatNumber(entry.totalTokens)}</td>
                    <td>
                      <span className="token-status-cell">
                        <Tag tone={statusTone(entry.status)}>{t(statusLabelKey(entry.status))}</Tag>
                        {entry.errorCode && <span className="token-error-code" title={entry.errorCode}>{entry.errorCode}</span>}
                      </span>
                    </td>
                    <td className="token-check-col">
                      <button
                        type="button"
                        className="icon-danger-btn"
                        onClick={() => askDelete({ kind: 'single', id: entry.id })}
                        aria-label={t('tokenDeleteRow')}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {confirm && (
        <div
          className="modal-overlay"
          role="presentation"
          onMouseDown={event => { if (event.target === event.currentTarget) cancelDelete(); }}
        >
          <div className="confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby="token-confirm-title">
            <h4 id="token-confirm-title" className="confirm-title">{t('tokenConfirmTitle')}</h4>
            <p className="confirm-message">
              {confirm.kind === 'single'
                ? t('tokenConfirmSingle')
                : `${t('tokenConfirmBulkStart')}${confirm.ids.length}${t('tokenConfirmBulkEnd')}`}
            </p>
            {confirmError && <p className="confirm-error" role="alert">{confirmError}</p>}
            <div className="confirm-actions">
              <button type="button" className="btn btn-ghost" onClick={cancelDelete} disabled={deleting}>
                {t('tokenConfirmCancel')}
              </button>
              <button type="button" className="btn btn-danger" onClick={() => void confirmDelete()} disabled={deleting}>
                {deleting ? t('loading') : t('tokenConfirmDelete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
