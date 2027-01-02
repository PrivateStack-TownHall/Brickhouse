import { APP_VERSION } from '../../client/src/services/schema.js';
import { GIT_PROVIDERS } from '../../client/src/constants/git.js';
import { registrySchemas, exampleRegistry } from './registry.js';

const ref = name => ({ $ref: '#/components/schemas/' + name });
const text = { type: 'string' };
const flag = { type: 'boolean' };
const ok = { ...flag, enum: [true] };
const provider = { ...text, enum: GIT_PROVIDERS.map(p => p.key) };
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const json = (schema, example) => ({
  'application/json': { schema, ...(example === undefined ? {} : { example }) },
});
const response = (description, name, example) => ({ description, content: json(ref(name), example) });
const error = (description, message = description) => response(description, 'Error', { ok: false, error: message });
const forbidden = {
  description: 'Only local hosts and local HTTP origins are allowed.',
  content: { 'text/plain': { schema: text, example: 'Forbidden' } },
};
const invalidBody = {
  400: error('Invalid JSON body.', 'Request rejected.'),
  413: error('Request body exceeds the endpoint limit.', 'Request rejected.'),
  415: error('Unsupported encoding or character set.', 'Request rejected.'),
};
const revision = { ...text, description: 'Opaque revision returned by the registry GET for the active database.' };
const statusResponse = statuses => response('Token availability, with masked values for the requested connections.', 'GitStatus', {
  ok: true, providers: { github: false, gitlab: false, bitbucket: false }, statuses,
});
const notification = {
  id: 'example-1', kind: 'system', tone: 'info', title: 'Registry updated',
  message: 'The application catalog was updated.', to: '/applications', createdAt: '2026-12-01T08:00:00Z', read: false,
};
const inbox = { profile: 'neon', items: [notification], dismissedIds: [], clearedAt: null, unreadCount: 1 };
const notificationExamples = {
  read: { ids: ['example-1'] }, unread: { ids: ['example-1'] }, delete: { ids: ['example-1'] },
  create: { items: [notification] }, generate: { items: [notification], expiredIds: ['act:ACT-001'] },
  import: { snapshot: { items: [notification], dismissedIds: [], dismissedFailedKeys: [], clearedAt: null } },
  clear: {},
};
const notificationActions = Object.keys(notificationExamples);
const notificationRequest = Object.fromEntries(notificationActions.map(action => [action, {
  summary: action === 'clear' ? 'Clear the entire inbox' : action,
  value: { profile: 'neon', action, ...notificationExamples[action] },
}]));
const notificationResponse = response('Updated inbox. A successful browser import also returns the backup hash.', 'Notifications');
notificationResponse.content['application/json'].examples = {
  read: { value: { ...inbox, items: [{ ...notification, read: true }], unreadCount: 0 } },
  delete: { value: { ...inbox, items: [], dismissedIds: [notification.id], unreadCount: 0 } },
  import: { value: { ...inbox, imported: 'a'.repeat(64) } },
};
const unavailable = error('Database unavailable.', 'Database unavailable.');
const ids = { type: 'array', items: { ...text, minLength: 1, maxLength: 1024 } };
const items = { type: 'array', maxItems: 5000, items: ref('Notification') };

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'Brickhouse API',
    version: APP_VERSION,
    description: 'Local registry and Git integration API. The browser uses the database profile selected when the server starts.',
  },
  servers: [{ url: '/api' }],
  tags: [{ name: 'Health' }, { name: 'Registry' }, { name: 'Git' }, { name: 'Notifications' }, { name: 'Documentation' }],
  paths: {
    '/openapi.json': {
      get: {
        tags: ['Documentation'], operationId: 'getOpenApi', summary: 'Download the OpenAPI document',
        responses: { 200: { description: 'OpenAPI 3.0.3 document.', content: json(object({
          openapi: text, info: object({ title: text, version: text }), paths: { type: 'object' }, components: { type: 'object' },
        })) }, 403: forbidden },
      },
    },
    '/docs/': {
      get: {
        tags: ['Documentation'], operationId: 'getSwaggerUi', summary: 'Open the interactive API reference',
        responses: { 200: { description: 'Swagger UI HTML page.', content: { 'text/html': { schema: text } } }, 403: forbidden },
      },
    },
    '/notifications': {
      get: {
        tags: ['Notifications'], operationId: 'getNotifications', summary: 'List notifications and unread count',
        responses: { 200: response('Current inbox', 'Notifications', inbox), 403: forbidden, 503: unavailable },
      },
      post: {
        tags: ['Notifications'], operationId: 'updateNotifications', summary: 'Import or update notifications',
        description: 'Use the profile returned by GET /notifications. Maximum body size is 5 MB. '
          + 'Create and generate ignore duplicate IDs. Read, unread and delete operate on active IDs. '
          + 'Clear dismisses the entire inbox. Import backs up the browser snapshot and requires Neon.',
        requestBody: { required: true, content: { 'application/json': {
          schema: ref('NotificationUpdate'), examples: notificationRequest,
        } } },
        responses: { 200: notificationResponse, ...invalidBody, 403: forbidden,
          409: error('Profile changed.', 'Database profile changed'),
          422: error('Invalid notification data.', 'Request rejected.'), 503: unavailable },
      },
    },
    '/health': {
      get: {
        tags: ['Health'], operationId: 'getHealth', summary: 'Check PostgreSQL connectivity',
        responses: {
          200: response('The settings row is accessible.', 'Health', { ok: true }),
          403: forbidden, 503: error('Database unavailable or registry missing.', 'Database unavailable.'),
        },
      },
    },
    '/db/registry': {
      get: {
        tags: ['Registry'], operationId: 'getRegistry', summary: 'Read the full registry and current revision',
        responses: {
          200: response('Snapshot from the active database.', 'RegistryResponse', {
            ok: true, storage: 'Neon Singapore', revision: 'neon-1', dataset: exampleRegistry,
          }),
          403: forbidden, 503: unavailable,
        },
      },
      post: {
        tags: ['Registry'], operationId: 'saveRegistry', summary: 'Save the entire registry',
        description: 'This writes to the active database. Use the full dataset and revision from GET /db/registry. '
          + 'Removing a record from a collection deletes it. The example revision is deliberately invalid. Maximum body size is 25 MB.',
        requestBody: {
          required: true, content: json(ref('RegistryUpdate'), { revision: 'example-only', dataset: exampleRegistry }),
        },
        responses: {
          200: response('The transaction committed. Use the new revision for the next update.', 'RegistrySaved', {
            ok: true, revision: 'neon-2',
          }),
          ...invalidBody, 403: forbidden,
          409: response('The revision is stale or belongs to a different database.', 'Error', {
            ok: false, error: 'Registry changed. Export your edits and reload before saving again.',
          }),
          422: error('Invalid or incomplete dataset, or a database constraint failed.', 'Request rejected.'),
          503: unavailable,
        },
      },
    },
    '/git/env-status': {
      get: {
        tags: ['Git'], operationId: 'getProviderStatus', summary: 'Check provider tokens',
        responses: { 200: statusResponse({}), 403: forbidden, 503: unavailable },
      },
      post: {
        tags: ['Git'], operationId: 'getConnectionStatus', summary: 'Check tokens for specific connections',
        description: 'Organization-specific tokens take priority over provider defaults. Maximum body size is 1 MB.',
        requestBody: {
          required: true, content: json(ref('GitConnections'), {
            connections: [{ id: 'example', provider: 'github', organization: 'example-org' }],
          }),
        },
        responses: { 200: statusResponse({ example: { configured: false, source: null, masked: null } }),
          ...invalidBody, 403: forbidden, 503: unavailable },
      },
    },
    '/git/proxy': {
      post: {
        tags: ['Git'], operationId: 'proxyGitRequest', summary: 'Fetch a Git provider resource',
        description: 'Sends a GET request to an allowed HTTPS API URL using a server token. '
          + 'The provider HTTP status is returned inside the response. Maximum body size is 1 MB.',
        requestBody: {
          required: true, content: json(ref('GitRequest'), {
            provider: 'github', url: 'https://api.github.com/user', accept: 'application/vnd.github+json',
          }),
        },
        responses: {
          200: response('Provider response including its status and selected headers.', 'GitResponse', {
            ok: true, status: 200, headers: { 'x-ratelimit-remaining': '4900' }, body: { login: 'example-user' },
          }),
          ...invalidBody, 400: error('Invalid JSON or no server token configured.', 'No server-side token configured in .env / .env.local for this integration.'),
          403: {
            description: 'Local access denied or the provider URL is outside the allow-list.',
            content: { ...forbidden.content, ...json(ref('Error'), { ok: false, error: 'Blocked proxy URL: host or API path is not allow-listed.' }) },
          },
          502: error('Provider request failed or timed out.', 'Git provider request failed.'),
        },
      },
    },
  },
  components: { schemas: {
    ...registrySchemas,
    Notification: object({
      id: ids.items, kind: text, tone: text, title: text, message: text, to: { ...text, nullable: true, pattern: '^/(?![/\\\\])' },
      createdAt: { ...text, format: 'date-time' }, read: flag,
    }, ['id', 'kind', 'tone', 'title', 'message', 'createdAt', 'read']),
    Notifications: object({
      profile: { ...text, enum: ['neon', 'local'] }, items: { type: 'array', items: ref('Notification') },
      dismissedIds: ids, clearedAt: { ...text, format: 'date-time', nullable: true },
      unreadCount: { type: 'integer', minimum: 0 }, imported: { ...text, pattern: '^[a-f0-9]{64}$' },
    }, ['profile', 'items', 'dismissedIds', 'clearedAt', 'unreadCount']),
    NotificationUpdate: {
      oneOf: notificationActions.map(action => {
        const properties = {
          profile: { ...text, enum: action === 'import' ? ['neon'] : ['neon', 'local'] },
          action: { ...text, enum: [action] },
        };
        if (['read', 'unread', 'delete'].includes(action)) properties.ids = ids;
        if (['create', 'generate'].includes(action)) properties.items = items;
        if (action === 'import') properties.snapshot = object({
          items, dismissedIds: ids, dismissedFailedKeys: ids, clearedAt: { ...text, format: 'date-time', nullable: true },
        }, ['items', 'dismissedIds', 'dismissedFailedKeys']);
        const required = Object.keys(properties);
        if (action === 'generate') properties.expiredIds = {
          ...ids, items: { ...ids.items, pattern: '^(act:|dep-fail:|repo-inacc:)' },
        };
        return { title: action, ...object(properties, required) };
      }),
    },
    Health: object({ ok }),
    Error: object({ ok: { ...flag, enum: [false] }, error: text }),
    RegistryResponse: object({
      ok, storage: { ...text, enum: ['Neon Singapore', 'PostgreSQL localhost:1000'] },
      revision, dataset: ref('Registry'),
    }),
    RegistryUpdate: object({ revision, dataset: ref('Registry') }),
    RegistrySaved: object({ ok, revision }),
    GitConnections: object({
      connections: { type: 'array', items: object({ id: text, provider, organization: text }, ['id', 'provider']) },
    }),
    GitStatus: object({
      ok, providers: object({ github: flag, gitlab: flag, bitbucket: flag }),
      statuses: {
        type: 'object', additionalProperties: object({
          configured: flag, source: { ...text, enum: ['env-org', 'env-provider', null], nullable: true },
          masked: { ...text, nullable: true },
        }),
      },
    }),
    GitRequest: object({ provider, url: { ...text, format: 'uri' }, organization: text, accept: text }, ['provider', 'url']),
    GitResponse: object({
      ok: flag, status: { type: 'integer' }, headers: { type: 'object', additionalProperties: text },
      body: { description: 'Upstream JSON value or null when the response is not JSON.' },
    }),
  } },
};
