import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRegistry } from './useRegistry';
import { loadInbox, requestNotifications } from '../services/notifications-api';
import {
  loadNotifications,
  saveNotifications,
  addNotification,
  setNotificationsRead,
  removeNotifications,
  clearNotifications,
  syncRegistryNotifications,
} from '../services/notifications.service';

const noop = () => {};
const NotificationsContext = createContext({
  notifications: [],
  unreadCount: 0,
  notify: noop,
  markRead: noop,
  markAllRead: noop,
  setRead: noop,
  removeNotifications: noop,
  removeNotification: noop,
  clearNotifications: noop,
});

export function NotificationsProvider({ children }) {
  const { data, health } = useRegistry();
  const profile = health.storageMode === 'Neon Singapore' ? 'neon'
    : health.storageMode === 'PostgreSQL localhost:1000' ? 'local' : null;
  const [state, setState] = useState(() => profile ? { items: [] } : syncRegistryNotifications(loadNotifications(), data));
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve());
  const enqueue = useCallback(task => {
    queue.current = queue.current.then(async () => {
      const next = await task();
      setState(next);
      setError('');
    }).catch(err => setError(err.message));
  }, []);
  const lastStorageError = useRef(null);

  // Persist changes to localStorage whenever state updates.
  useEffect(() => {
    if (!profile) saveNotifications(state);
  }, [state, profile]);

  // Keep notifications synchronized with registry deployments, repositories, commits, and activities.
  useEffect(() => {
    if (profile) enqueue(() => loadInbox(profile, data));
    else setState((prev) => syncRegistryNotifications(prev, data));
  }, [profile, enqueue, data.deployments, data.repositories, data.commits, data.activities]);

  useEffect(() => {
    if (!profile) return;
    const refresh = () => enqueue(() => requestNotifications(profile));
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [profile, enqueue]);

  const notify = useCallback((entry) => {
    if (!entry) return;
    if (profile) {
      const item = addNotification({ items: [] }, entry).items[0];
      enqueue(() => requestNotifications(profile, { action: 'create', items: [item] }));
    } else setState((prev) => addNotification(prev, entry));
  }, [profile, enqueue]);

  // Surface active storage write errors as actionable notifications.
  useEffect(() => {
    if (health?.status === 'error' && health.message && lastStorageError.current !== health.message) {
      lastStorageError.current = health.message;
      notify({
        kind: 'error',
        tone: 'danger',
        title: 'Storage error',
        message: health.message,
        to: '/data',
      });
    } else if (health?.status !== 'error') {
      lastStorageError.current = null;
    }
  }, [health, notify]);

  const setRead = useCallback((ids, read) => {
    if (profile) enqueue(() => requestNotifications(profile, { action: read ? 'read' : 'unread', ids }));
    else setState((prev) => setNotificationsRead(prev, ids, read));
  }, [profile, enqueue]);

  const markRead = useCallback((id) => setRead([id], true), [setRead]);

  const markAllRead = useCallback(() => {
    setRead(state.items.map(item => item.id), true);
  }, [state.items, setRead]);

  const remove = useCallback((ids) => {
    if (profile) enqueue(() => requestNotifications(profile, { action: 'delete', ids }));
    else setState((prev) => removeNotifications(prev, ids));
  }, [profile, enqueue]);

  const clear = useCallback((mode = 'all') => {
    if (!profile) setState((prev) => clearNotifications(prev, mode));
    else if (mode === 'read') remove(state.items.filter(item => item.read).map(item => item.id));
    else enqueue(() => requestNotifications(profile, { action: 'clear' }));
  }, [profile, enqueue, remove, state.items]);

  const value = useMemo(() => ({
    notifications: state.items,
    error,
    profile,
    unreadCount: state.items.filter((x) => !x.read).length,
    notify,
    markRead,
    markAllRead,
    setRead,
    removeNotification: (id) => remove([id]),
    removeNotifications: remove,
    clearNotifications: clear,
  }), [state.items, error, profile, notify, markRead, markAllRead, setRead, remove, clear]);

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications() {
  return useContext(NotificationsContext);
}
