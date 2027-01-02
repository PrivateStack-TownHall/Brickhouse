import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Bell, CheckCheck, Trash2, RefreshCw, AlertTriangle, Activity, ExternalLink, X, Check, Mail,
} from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import SummaryCards from '../../components/common/SummaryCards';
import FilterBar from '../../components/tables/FilterBar';
import TableFooter from '../../components/tables/TableFooter';
import EmptyState from '../../components/common/EmptyState';
import Modal from '../../components/dialogs/Modal';
import ConfirmDialog from '../../components/dialogs/ConfirmDialog';
import StatusBadge from '../../components/badges/StatusBadge';
import { useNotifications } from '../../hooks/useNotifications';
import { useFormat } from '../../hooks/useFormat';
import { usePagination } from '../../hooks/usePagination';
import { NOTIFICATION_KIND_META } from '../../constants/ui';
import { localDateKey } from '../../helpers';
import { importReport } from '../../services/notifications-api';

export default function NotificationsPage() {
  const {
    notifications, unreadCount, markRead, markAllRead, setRead, removeNotifications, clearNotifications, error, profile,
  } = useNotifications();
  const report = profile === 'neon' && importReport();
  const fmt = useFormat();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all'); // all | unread | read
  const [kind, setKind] = useState('all');     // all | sync | alerts | activity
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [checkedIds, setCheckedIds] = useState(new Set());
  const [selected, setSelected] = useState(null);
  const [confirmAction, setConfirmAction] = useState(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (status === 'unread' && n.read) return false;
      if (status === 'read' && !n.read) return false;
      if (kind === 'sync' && n.kind !== 'sync') return false;
      if (kind === 'alerts' && n.kind !== 'error' && n.kind !== 'deployment') return false;
      if (kind === 'activity' && n.kind !== 'activity') return false;
      if (q && !`${n.title} ${n.message}`.toLowerCase().includes(q)) return false;
      if (from || to) {
        const day = localDateKey(n.createdAt);
        if (!day || (from && day < from) || (to && day > to)) return false;
      }
      return true;
    });
  }, [notifications, search, status, kind, from, to]);

  const { page: safePage, pageSize, setPage, setPageSize, pages, visible } = usePagination(filtered, 10);

  const syncCount = notifications.filter((n) => n.kind === 'sync').length;
  const alertCount = notifications.filter((n) => n.kind === 'error' || n.kind === 'deployment').length;
  const activityCount = notifications.filter((n) => n.kind === 'activity').length;
  const hasRead = notifications.some((n) => n.read);
  const filtersActive = Boolean(search.trim() || status !== 'all' || kind !== 'all' || from || to);

  const checked = filtered.filter((n) => checkedIds.has(n.id));
  const pageChecked = visible.filter((n) => checkedIds.has(n.id)).length;
  const resetSelection = () => setCheckedIds(new Set());
  const toggleSelection = (items, include) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      for (const item of items) {
        if (include) next.add(item.id);
        else next.delete(item.id);
      }
      return next;
    });
  };
  const markChecked = (read) => {
    setRead(checked.map((n) => n.id), read);
    resetSelection();
  };

  const changeFilter = (setter, value) => {
    setter(value);
    resetSelection();
    setPage(1);
  };

  const clearFilters = () => {
    setSearch('');
    setStatus('all');
    setKind('all');
    setFrom('');
    changeFilter(setTo, '');
  };

  const summary = [
    {
      key: 'total', label: 'Total Notifications', value: notifications.length, icon: Bell, tone: 'orange',
      onClick: clearFilters, active: !filtersActive,
    },
    {
      key: 'unread', label: 'Unread', value: unreadCount, icon: CheckCheck, tone: 'info',
      onClick: () => changeFilter(setStatus, status === 'unread' ? 'all' : 'unread'), active: status === 'unread',
    },
    {
      key: 'sync', label: 'Git Syncs', value: syncCount, icon: RefreshCw, tone: 'success',
      onClick: () => changeFilter(setKind, kind === 'sync' ? 'all' : 'sync'), active: kind === 'sync',
    },
    {
      key: 'alerts', label: 'Errors & Failed', value: alertCount, icon: AlertTriangle, tone: 'danger',
      onClick: () => changeFilter(setKind, kind === 'alerts' ? 'all' : 'alerts'), active: kind === 'alerts',
    },
    {
      key: 'activity', label: 'Registry Events', value: activityCount, icon: Activity, tone: 'navy',
      onClick: () => changeFilter(setKind, kind === 'activity' ? 'all' : 'activity'), active: kind === 'activity',
    },
  ];

  const openNote = (n) => {
    markRead(n.id);
    setSelected({ ...n, read: true });
  };

  const readCount = notifications.filter((n) => n.read).length;

  const confirmOptions = {
    single: {
      title: 'Dismiss notification?',
      message: `Remove "${confirmAction?.item?.title}" from your notifications?`,
      confirmLabel: 'Dismiss',
    },
    bulk: {
      title: 'Delete selected notifications?',
      message: confirmAction?.ids?.length === 1
        ? 'Delete the selected notification?'
        : `Delete ${confirmAction?.ids?.length} selected notifications?`,
      confirmLabel: 'Delete',
    },
    read: {
      title: 'Clear read notifications?',
      message: `Remove ${readCount} read ${readCount === 1 ? 'notification' : 'notifications'} from the list?`,
      confirmLabel: 'Clear read',
    },
    all: {
      title: 'Clear all notifications?',
      message: `Remove all ${notifications.length} ${notifications.length === 1 ? 'notification' : 'notifications'} from the list?`,
      confirmLabel: 'Clear all',
    },
  };

  const handleConfirm = () => {
    if (!confirmAction) return;
    if (confirmAction.type === 'single' && confirmAction.item) {
      removeNotifications([confirmAction.item.id]);
      if (selected?.id === confirmAction.item.id) setSelected(null);
    } else if (confirmAction.type === 'bulk') {
      removeNotifications(confirmAction.ids);
      resetSelection();
    } else if (confirmAction.type === 'read') {
      clearNotifications('read');
      if (selected?.read) setSelected(null);
    } else if (confirmAction.type === 'all') {
      clearNotifications('all');
      setSelected(null);
    }
    setConfirmAction(null);
  };

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Git sync results, failed deployments, action errors, and key registry events."
        actions={(
          <div className="d-flex align-items-center gap-2 flex-wrap">
            <button type="button" className="btn btn-secondary" disabled={unreadCount === 0} onClick={markAllRead}>
              <CheckCheck size={16} />Mark all read
            </button>
            <button type="button" className="btn btn-outline-secondary" disabled={!hasRead} onClick={() => setConfirmAction({ type: 'read' })}>
              Clear read
            </button>
            <button type="button" className="btn btn-outline-danger" disabled={notifications.length === 0} onClick={() => setConfirmAction({ type: 'all' })}>
              <Trash2 size={16} />Clear all
            </button>
          </div>
        )}
      />

      {error && <div className="alert alert-danger" role="alert">{error}. Reload to retry.</div>}
      {report && (
        <p className="small text-muted">
          Imported from this browser · {report.count} notifications · {report.unique} unique IDs
          {report.conflicts > 0 && ` · ${report.conflicts} read status conflicts (existing status retained)`}
        </p>
      )}
      <SummaryCards items={summary} min={160} />

      <div className="bh-card bh-notifications">
        <FilterBar
          search={search}
          onSearch={(val) => changeFilter(setSearch, val)}
          placeholder="Search notifications…"
          active={filtersActive}
          onClear={clearFilters}
        >
          <select
            className="form-select"
            aria-label="Filter by status"
            value={status}
            onChange={(e) => changeFilter(setStatus, e.target.value)}
          >
            <option value="all">All statuses</option>
            <option value="unread">Unread only</option>
            <option value="read">Read only</option>
          </select>
          <select
            className="form-select"
            aria-label="Filter by type"
            value={kind}
            onChange={(e) => changeFilter(setKind, e.target.value)}
          >
            <option value="all">All types</option>
            <option value="sync">Git Sync</option>
            <option value="alerts">Errors & Failed Deployments</option>
            <option value="activity">Registry Events</option>
          </select>
          <label className="d-flex align-items-center gap-2 small text-muted">
            From
            <input type="date" className="form-control" value={from} max={to || undefined}
              onChange={(e) => changeFilter(setFrom, e.target.value)} />
          </label>
          <label className="d-flex align-items-center gap-2 small text-muted">
            To
            <input type="date" className="form-control" value={to} min={from || undefined}
              onChange={(e) => changeFilter(setTo, e.target.value)} />
          </label>
        </FilterBar>

        {visible.length > 0 && (
          <div className="d-flex align-items-center flex-wrap gap-2 px-3 py-2 border-bottom">
            <label className="d-flex align-items-center gap-2 small">
              <input
                type="checkbox"
                className="form-check-input m-0"
                checked={pageChecked === visible.length}
                ref={(input) => { if (input) input.indeterminate = pageChecked > 0 && pageChecked < visible.length; }}
                onChange={(e) => toggleSelection(visible, e.target.checked)}
              />
              Select page
            </label>
            {pages > 1 && checked.length < filtered.length && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => toggleSelection(filtered, true)}>
                Select all {filtered.length} results
              </button>
            )}
            {checked.length > 0 && (
              <>
                <span className="bh-chip" role="status">{checked.length} selected</span>
                <button type="button" className="btn btn-ghost btn-sm" onClick={resetSelection}>Deselect all</button>
                <div className="d-flex flex-wrap gap-2 ms-auto">
                  <button type="button" className="btn btn-secondary btn-sm" disabled={checked.every((n) => n.read)}
                    onClick={() => markChecked(true)}>
                    <CheckCheck size={15} />Mark as read
                  </button>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={checked.every((n) => !n.read)}
                    onClick={() => markChecked(false)}>
                    <Mail size={15} />Mark as unread
                  </button>
                  <button type="button" className="btn btn-outline-danger btn-sm"
                    onClick={() => setConfirmAction({ type: 'bulk', ids: checked.map((n) => n.id) })}>
                    <Trash2 size={15} />Delete
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {visible.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={notifications.length === 0 ? 'No notifications yet' : 'No matching notifications'}
            message={from && to && from > to
              ? 'Choose an end date on or after the start date.'
              : notifications.length === 0
              ? 'Git syncs, failed deployments, errors, and key registry updates will appear here.'
              : 'Try adjusting your search or filter criteria.'}
          />
        ) : (
          <div className="p-2 d-flex flex-column gap-1">
            {visible.map((n) => {
              const meta = NOTIFICATION_KIND_META[n.kind] || NOTIFICATION_KIND_META.activity;
              const Icon = meta.icon;
              return (
                <div key={n.id} className={`bh-notif-item border ${!n.read ? 'unread' : ''}`} style={{ borderColor: 'var(--bh-border)' }}>
                  <label className="d-flex align-items-center ps-3">
                    <input type="checkbox" className="form-check-input m-0"
                      aria-label={`Select ${n.title}, ${fmt.dateTime(n.createdAt)}`}
                      checked={checkedIds.has(n.id)} onChange={(e) => toggleSelection([n], e.target.checked)} />
                  </label>
                  <button type="button" className="bh-notif-btn" onClick={() => openNote(n)}>
                    <span className={`bh-notif-icon bh-tone-${n.tone || 'info'}`}>
                      <Icon size={16} />
                    </span>
                    <span className="flex-grow-1 min-w-0 text-start">
                      <span className="d-flex align-items-center gap-2 flex-wrap">
                        <span className="bh-notif-title">{n.title}</span>
                        <span className="bh-chip">{meta.label}</span>
                        {!n.read && <span className="bh-notif-unread-dot m-0" aria-label="Unread" />}
                      </span>
                      {n.message && <span className="bh-notif-msg">{n.message}</span>}
                      <span className="text-subtle d-block mt-1" style={{ fontSize: 11.5 }}>
                        {fmt.dateTime(n.createdAt)} · {fmt.relative(n.createdAt)}
                      </span>
                    </span>
                    {n.to && (
                      <span className="text-muted align-self-center px-2 d-none d-sm-inline-flex align-items-center gap-1" style={{ fontSize: 12 }}>
                        Details
                      </span>
                    )}
                  </button>
                  <div className="d-flex align-items-center gap-1 pe-2">
                    {n.read ? (
                      <button type="button" className="btn btn-ghost btn-icon btn-sm" title="Mark as unread"
                        aria-label={`Mark ${n.title} as unread`} onClick={() => setRead([n.id], false)}>
                        <Mail size={14} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon btn-sm"
                        title="Mark as read"
                        aria-label={`Mark ${n.title} as read`}
                        onClick={() => markRead(n.id)}
                      >
                        <Check size={14} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="bh-notif-remove"
                      title="Dismiss"
                      aria-label={`Dismiss ${n.title}`}
                      onClick={() => setConfirmAction({ type: 'single', item: n })}
                    >
                      <X size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <TableFooter
          page={safePage}
          pageSize={pageSize}
          total={filtered.length}
          pages={pages}
          onPage={setPage}
          onPageSize={setPageSize}
          noun="notifications"
        />
      </div>

      <Modal
        open={Boolean(selected)}
        title={selected?.title || 'Notification Detail'}
        onClose={() => { if (!confirmAction) setSelected(null); }}
        footer={selected && (
          <>
            <button
              type="button"
              className="btn btn-outline-danger me-auto"
              onClick={() => setConfirmAction({ type: 'single', item: selected })}
            >
              <Trash2 size={15} />Dismiss
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => setSelected(null)}>
              Close
            </button>
            {selected.to && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => { const target = selected.to; setSelected(null); navigate(target); }}
              >
                <ExternalLink size={15} />Open Page
              </button>
            )}
          </>
        )}
      >
        {selected && (() => {
          const meta = NOTIFICATION_KIND_META[selected.kind] || NOTIFICATION_KIND_META.activity;
          const Icon = meta.icon;
          return (
            <div className="d-flex flex-column gap-3">
              <div className="d-flex align-items-center gap-2 flex-wrap">
                <span className={`bh-notif-icon bh-tone-${selected.tone || 'info'}`}><Icon size={16} /></span>
                <span className="bh-chip">{meta.label}</span>
                <StatusBadge value={selected.read ? 'active' : 'warning'} label={selected.read ? 'Read' : 'Unread'} dot={false} />
                <span className="text-subtle small ms-auto">{fmt.dateTime(selected.createdAt)}</span>
              </div>
              <div className="p-3 rounded border bg-body-tertiary small" style={{ lineHeight: 1.55 }}>
                {selected.message || selected.title}
              </div>
              {selected.to && (
                <div className="text-subtle small">
                  Target route: <span className="mono">{selected.to}</span>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        {...confirmOptions[confirmAction?.type]}
        tone="danger"
        onConfirm={handleConfirm}
        onCancel={() => setConfirmAction(null)}
      />
    </>
  );
}
