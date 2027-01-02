import { NOTIFICATIONS_KEY, pendingNotifications } from './notifications.service';

const importedKey = NOTIFICATIONS_KEY + '.neon-import';
const endpoint = '/api/notifications';

export async function requestNotifications(profile, payload) {
  const response = await fetch(endpoint, payload ? {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile, ...payload }),
  } : { cache: 'no-store' });
  if (!response.ok) throw Error('Notifications API returned HTTP ' + response.status);
  const state = await response.json();
  if (state.profile !== profile || !Array.isArray(state.items)) throw Error('Unexpected notification profile');
  return state;
}

async function importBrowser(state) {
  const raw = localStorage.getItem(NOTIFICATIONS_KEY);
  if (!raw || localStorage.getItem(importedKey)) return state;
  const { items, dismissedIds = [], dismissedFailedKeys = [], clearedAt = null } = JSON.parse(raw);
  if (!Array.isArray(items)) throw Error('Invalid browser notifications');
  const snapshot = { items, dismissedIds, dismissedFailedKeys, clearedAt };
  const result = await requestNotifications('neon', { action: 'import', snapshot });
  const active = new Map(result.items.map(item => [item.id, item]));
  const hidden = new Set(result.dismissedIds);
  const missing = items.filter(item => !active.has(item.id) && !hidden.has(item.id));
  const conflicts = items.filter(item => active.has(item.id) && active.get(item.id).read !== item.read);
  if (!result.imported || missing.length || dismissedIds.some(id => !hidden.has(id))
      || dismissedFailedKeys.some(key => !hidden.has('dep-fail:' + key))) {
    throw Error('Browser import could not be verified');
  }
  if (raw !== localStorage.getItem(NOTIFICATIONS_KEY)) throw Error('Browser inbox changed during import. Reload.');
  const report = { count: items.length, unique: new Set(items.map(item => item.id)).size,
    hidden: hidden.size, conflicts: conflicts.length, backup: result.imported };
  localStorage.setItem(importedKey, JSON.stringify(report));
  return result;
}

export async function loadInbox(profile, data) {
  let state = await requestNotifications(profile);
  if (profile === 'neon') state = await importBrowser(state);
  const { items, expiredIds } = pendingNotifications(state, data);
  if (items.length || expiredIds.length) {
    state = await requestNotifications(profile, { action: 'generate', items, expiredIds });
  }
  return state;
}

export function importReport() {
  try { return JSON.parse(localStorage.getItem(importedKey)); }
  catch { return null; }
}
