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
const error = description => response(description, 'Error');
const forbidden = {
  description: 'Only local hosts and local HTTP origins are allowed.',
  content: { 'text/plain': { schema: text, example: 'Forbidden' } },
};
const invalidBody = {
  400: error('Invalid JSON body.'),
  413: error('Request body exceeds the endpoint limit.'),
  415: error('Unsupported encoding or character set.'),
};
const revision = { ...text, description: 'Opaque revision returned by the registry GET for the active database.' };
const statusResponse = response('Token availability, with masked values for the requested connections.', 'GitStatus', {
  ok: true, providers: { github: false, gitlab: false, bitbucket: false }, statuses: {},
});

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'Brickhouse API',
    version: APP_VERSION,
    description: 'Local registry and Git integration API. The browser uses the database profile selected when the server starts.',
  },
  servers: [{ url: '/api' }],
  tags: [{ name: 'Health' }, { name: 'Registry' }, { name: 'Git' }],
  paths: {
    '/health': {
      get: {
        tags: ['Health'], operationId: 'getHealth', summary: 'Check PostgreSQL connectivity',
        responses: {
          200: response('The settings row is accessible.', 'Health', { ok: true }),
          403: forbidden, 503: error('Database unavailable or registry missing.'),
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
          403: forbidden, 503: error('Database unavailable.'),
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
          422: error('Invalid or incomplete dataset, or a database constraint failed.'),
          503: error('Database unavailable.'),
        },
      },
    },
    '/git/env-status': {
      get: {
        tags: ['Git'], operationId: 'getProviderStatus', summary: 'Check provider tokens',
        responses: { 200: statusResponse, 403: forbidden, 503: error('Unable to read token configuration.') },
      },
      post: {
        tags: ['Git'], operationId: 'getConnectionStatus', summary: 'Check tokens for specific connections',
        description: 'Organization-specific tokens take priority over provider defaults. Maximum body size is 1 MB.',
        requestBody: {
          required: true, content: json(ref('GitConnections'), {
            connections: [{ id: 'example', provider: 'github', organization: 'example-org' }],
          }),
        },
        responses: { 200: statusResponse, ...invalidBody, 403: forbidden, 503: error('Unable to read token configuration.') },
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
          ...invalidBody, 400: error('Invalid JSON or no server token configured.'),
          403: {
            description: 'Local access denied or the provider URL is outside the allow-list.',
            content: { ...forbidden.content, ...json(ref('Error')) },
          },
          502: error('Provider request failed or timed out.'),
        },
      },
    },
  },
  components: { schemas: {
    ...registrySchemas,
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
