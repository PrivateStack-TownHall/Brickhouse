import {
  ENTITIES, RELATIONS, FOREIGN_KEYS, SCHEMA_VERSION, DEFAULT_SETTINGS, LIFECYCLES,
  TECHNOLOGY_STATUSES, INFRASTRUCTURE_STATUSES, DEPLOYMENT_STATUSES, ACCESS_STATUSES, VISIBILITIES,
} from '../../client/src/services/schema.js';

const text = { type: 'string' };
const stringList = { type: 'array', items: text };
const timestamp = { type: 'string', format: 'date-time', nullable: true };
const fields = names => Object.fromEntries(names.split(' ').map(name => [name, text]));
const common = { createdAt: timestamp, updatedAt: timestamp };
const details = {
  companies: fields('description websiteUrl'),
  applications: {
    ...fields('description purpose websiteUrl documentationUrl logoUrl architecture platform hosting'),
    tags: stringList, environments: stringList,
  },
  repositories: {
    ...fields('code organization url mainBranch language description'),
    visibility: { ...text, enum: VISIBILITIES }, accessStatus: { ...text, enum: ACCESS_STATUSES },
    topics: stringList, syncedAt: timestamp,
    syncedBranches: { type: 'array', items: { type: 'object', properties: {
      ...fields('name kind'), sha: { ...text, nullable: true },
      lastCommitAt: { ...timestamp, description: 'Commit date for the current branch head when recorded separately.' },
    } } },
    syncedPrs: { type: 'array', items: { type: 'object', properties: {
      ...fields('title status url'), number: { type: 'integer' }, author: { ...text, nullable: true }, createdAt: timestamp,
    } } },
  },
  components: { ...fields('code category role version description'), capabilities: stringList },
  apis: { ...fields('code baseUrl version environment exposure documentationUrl description'), tags: stringList },
  endpoints: { description: text, authenticationRequired: { type: 'boolean' } },
  deployments: {
    ...fields('code deploymentType platform version deployMethod branch deploymentUrl healthCheckUrl notes'),
    status: { ...text, enum: DEPLOYMENT_STATUSES }, lastDeployedAt: timestamp,
  },
  reviews: {},
  commits: { ...fields('message url source integrationId'), author: { ...text, nullable: true }, committedAt: timestamp },
  technologies: { ...fields('description websiteUrl logoUrl'), status: { ...text, enum: TECHNOLOGY_STATUSES } },
  infrastructure: {
    ...fields('resourceType region dashboardUrl logoUrl description'), status: { ...text, enum: INFRASTRUCTURE_STATUSES },
  },
  activities: {
    ...fields('actor category description'), timestamp,
    resourceId: { ...text, nullable: true }, applicationId: { ...text, nullable: true },
  },
};

const linkDetails = {
  applicationRepositories: fields('role'),
  applicationComponents: fields('role'),
  componentRepositories: fields('path'),
  componentTechnologies: fields('role version'),
  componentInfrastructure: fields('resourceName'),
  componentServices: fields('relationshipType'),
  applicationApis: fields('role'),
  componentDeployments: fields('notes'),
  componentApis: { role: { ...text, enum: ['provider', 'consumer'] } },
  applicationTechnologies: fields('role version'),
  applicationInfrastructure: fields('role'),
};

const integration = { type: 'object', properties: fields('organization apiBaseUrl notes') };
const schemas = {};
const properties = {
  schemaVersion: { type: 'integer', enum: [SCHEMA_VERSION] },
  categories: {
    type: 'object',
    additionalProperties: stringList,
    properties: Object.fromEntries([
      'applicationCategories', 'applicationTypes', 'repositoryProviders', 'repositoryTypes',
      'componentCategories', 'componentRoles', 'componentTypes', 'componentLayers', 'componentRelationshipTypes',
      'technologyCategories', 'infrastructureCategories', 'serviceTypes', 'protocols', 'authenticationMethods',
      'httpMethods', 'environments', 'deploymentTypes', 'deployMethods', 'lifecycleOptions',
    ].map(key => [key, stringList])),
  },
  settings: {
    type: 'object',
    properties: {
      general: { type: 'object', properties: fields(Object.keys(DEFAULT_SETTINGS.general).join(' ')) },
      preferences: { type: 'object', properties: fields(Object.keys(DEFAULT_SETTINGS.preferences).join(' ')) },
      integrations: {
        type: 'object',
        properties: {
          github: integration, gitlab: integration, bitbucket: integration,
          connections: {
            type: 'array', items: { type: 'object', properties: {
              ...integration.properties, id: text, name: text, provider: { ...text, enum: ['github', 'gitlab', 'bitbucket'] },
            } },
          },
        },
      },
    },
  },
  idSequences: {
    type: 'object',
    description: 'Highest issued number by record or relationship prefix.',
    additionalProperties: { type: 'integer', minimum: 0 },
    properties: Object.fromEntries(Object.values({ ...ENTITIES, ...RELATIONS })
      .map(({ prefix }) => [prefix, { type: 'integer', minimum: 0 }])),
  },
  meta: { type: 'object', properties: {
    source: text, initializedAt: timestamp, lastBackupAt: timestamp, lastRestoreAt: timestamp, savedAt: timestamp,
  } },
};

function addCollection(key, definition, required, attributes) {
  const name = key[0].toUpperCase() + key.slice(1) + 'Record';
  schemas[name] = {
    type: 'object',
    description: definition.label,
    required: ['id', ...required],
    properties: { id: { ...text, example: definition.prefix + '-001' }, ...attributes },
  };
  properties[key] = { type: 'array', items: { $ref: '#/components/schemas/' + name } };
}

for (const [key, entity] of Object.entries(ENTITIES)) {
  const attributes = { ...common, ...fields(entity.required.join(' ')), ...details[key] };
  if (entity.lifecycleField) attributes[entity.lifecycleField] = { ...text, enum: LIFECYCLES };
  for (const fk of FOREIGN_KEYS.filter(fk => fk.entity === key)) {
    attributes[fk.field] = { ...text, description: 'References ' + fk.target + '.id', nullable: !fk.required };
  }
  addCollection(key, entity, entity.required, attributes);
}

for (const [key, relation] of Object.entries(RELATIONS)) {
  const references = [relation.from, relation.to];
  const attrs = Object.fromEntries(references.map(ref => [ref.field, { ...text, description: 'References ' + ref.entity + '.id' }]));
  addCollection(key, relation, references.map(ref => ref.field), { ...attrs, ...linkDetails[key] });
}

export const registrySchemas = {
  ...schemas,
  Registry: { type: 'object', required: Object.keys(properties).filter(key => key !== 'meta'), properties },
};

export const exampleRegistry = {
  schemaVersion: SCHEMA_VERSION,
  ...Object.fromEntries([...Object.keys(ENTITIES), ...Object.keys(RELATIONS)].map(key => [key, []])),
  companies: [{ id: 'COMP-001', name: 'Example Company', code: 'EX' }],
  applications: [{
    id: 'APP-001', name: 'Example App', code: 'EX-APP', ownerId: 'COMP-001',
    category: 'Main Applications', type: 'Web Application', lifecycle: 'planning',
  }],
  categories: {}, settings: DEFAULT_SETTINGS, idSequences: { COMP: 1, APP: 1 },
};
