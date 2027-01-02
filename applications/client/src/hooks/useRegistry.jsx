import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  initializeRegistry,
  persistDataset,
  loadDatasetFromDisk,
  persistDatasetToDisk,
} from '../services/storage.service';

const RegistryContext = createContext(null);

/**
 * Holds the active dataset. All writes go through `run(serviceFn, ...args)`:
 * the service returns { dataset, result }; the provider persists and re-renders.
 */
export function RegistryProvider({ children }) {
  const init = useMemo(() => initializeRegistry(), []);
  const ref = useRef(init.dataset);
  const [data, setData] = useState(init.dataset);
  const [health, setHealth] = useState(init.health);

  const healthRef = useRef(init.health);
  const revision = useRef();
  const conflict = useRef(false);
  const saveFailed = useRef(false);
  const diskEnabledRef = useRef(false);
  const diskQueueRef = useRef(Promise.resolve());
  const [loading, setLoading] = useState(true);
  const [initial, setInitial] = useState(undefined);

  const syncDisk = useCallback((ds) => {
    diskQueueRef.current = diskQueueRef.current.then(async () => {
      if (conflict.current) return;
      const res = await persistDatasetToDisk(ds, revision.current);
      saveFailed.current = !res.ok;
      if (res.status === 409) conflict.current = true;
      if (res.ok) revision.current = res.revision;
      if (!diskEnabledRef.current) return;
      if (!res.ok) {
        const next = {
          status: 'error',
          persistence: true,
          storageMode: healthRef.current.storageMode,
          message: res.error || 'Failed to save changes to PostgreSQL.',
        };
        healthRef.current = next;
        setHealth(next);
      } else if (healthRef.current.status === 'error') {
        const next = {
          status: 'ok',
          persistence: true,
          storageMode: healthRef.current.storageMode,
          message: 'Saved to PostgreSQL and Local Storage.',
        };
        healthRef.current = next;
        setHealth(next);
      }
    });
  }, []);

  useEffect(() => {
    let active = true;
    loadDatasetFromDisk().then((res) => {
      if (!active) return;
      setLoading(false);
      if (!res.available) return;
      if (!res.ok) {
        const blocked = { status: 'error', persistence: false, message: res.error };
        healthRef.current = blocked;
        setHealth(blocked);
        return;
      }
      revision.current = res.revision;
      diskEnabledRef.current = true;
      setInitial(res.initial);
      ref.current = res.dataset;
      setData(res.dataset);
      if (res.migrated) syncDisk(res.dataset);
      const nextHealth = {
        status: res.saved.ok ? 'ok' : 'error',
        persistence: true,
        storageMode: res.storage,
        message: res.saved.error || `Connected to ${res.storage}.`,
      };
      healthRef.current = nextHealth;
      setHealth(nextHealth);
    });
    return () => { active = false; };
  }, [syncDisk]);

  // Read the current database revision without replacing the reset point or posting a write.
  const refreshRegistry = useCallback(async () => {
    if (!diskEnabledRef.current) return;
    const pending = diskQueueRef.current;
    await pending;
    if (saveFailed.current || conflict.current) throw Error(healthRef.current.message);
    const current = ref.current;
    const res = await loadDatasetFromDisk({ refresh: true });
    if (ref.current !== current || diskQueueRef.current !== pending) return;
    if (!res.ok) throw Error(res.error || 'Could not refresh the registry.');
    if (res.revision === revision.current) return;
    if (res.storage !== healthRef.current.storageMode) throw Error('Database profile changed. Reload Brickhouse to switch profiles.');
    revision.current = res.revision;
    ref.current = res.dataset;
    const saved = persistDataset(res.dataset);
    const next = {
      ...healthRef.current, status: saved.ok ? 'ok' : 'error',
      message: saved.error || `Connected to ${res.storage}.`,
    };
    healthRef.current = next;
    setHealth(next);
    setData(res.dataset);
  }, []);

  const commit = useCallback((ds, { enablePersistence = false } = {}) => {
    ref.current = ds;
    const h = healthRef.current;
    if (h.persistence || enablePersistence) {
      const saved = persistDataset(ds);
      let next = h;
      if (!saved.ok) next = { ...h, status: 'error', persistence: true, message: saved.error };
      else if (!diskEnabledRef.current && (enablePersistence || h.status === 'error')) {
        next = {
          ...h,
          status: 'ok',
          persistence: true,
          message: 'Saved to Local Storage.',
        };
      }
      if (next !== h) { healthRef.current = next; setHealth(next); }
    }
    if (diskEnabledRef.current) syncDisk(ds);
    setData(ds);
  }, [syncDisk]);

  const run = useCallback((fn, ...args) => {
    const { dataset, result } = fn(ref.current, ...args);
    if (dataset !== ref.current) commit(dataset);
    return result;
  }, [commit]);

  /** Replace the whole dataset (restore / reset). Re-enables persistence. */
  const replaceDataset = useCallback((ds) => commit(ds, { enablePersistence: true }), [commit]);

  const value = useMemo(() => ({ data, health, initial, run, replaceDataset, refreshRegistry, getData: () => ref.current }), [data, health, initial, run, replaceDataset, refreshRegistry]);
  if (!health.persistence && health.status === 'error') {
    return <div role="alert" className="p-4">{health.message} Check the Brickhouse API and reload.</div>;
  }
  if (loading) return <div role="status" className="p-4">Loading registry…</div>;
  return <RegistryContext.Provider value={value}>{children}</RegistryContext.Provider>;
}

export function useRegistry() {
  const ctx = useContext(RegistryContext);
  if (!ctx) throw new Error('useRegistry must be used inside RegistryProvider');
  return ctx;
}
