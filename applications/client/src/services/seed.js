// Static builds embed a snapshot of the registry. Vite dev and preview use the live JSON files.
import companies from '../../../server/database/core/companies.json';
import applications from '../../../server/database/core/applications.json';
import repositories from '../../../server/database/core/repositories.json';
import components from '../../../server/database/core/components.json';
import apis from '../../../server/database/core/apis.json';
import endpoints from '../../../server/database/core/endpoints.json';
import deployments from '../../../server/database/core/deployments.json';
import reviews from '../../../server/database/core/reviews.json';
import commits from '../../../server/database/core/git-commits.json';
import technologies from '../../../server/database/catalog/technologies.json';
import infrastructure from '../../../server/database/catalog/infrastructure.json';
import categories from '../../../server/database/catalog/categories.json';
import applicationRepositories from '../../../server/database/relationships/application-repositories.json';
import applicationComponents from '../../../server/database/relationships/application-components.json';
import componentRepositories from '../../../server/database/relationships/component-repositories.json';
import componentTechnologies from '../../../server/database/relationships/component-technologies.json';
import componentInfrastructure from '../../../server/database/relationships/component-infrastructure.json';
import componentServices from '../../../server/database/relationships/component-services.json';
import applicationApis from '../../../server/database/relationships/application-apis.json';
import apiConsumers from '../../../server/database/relationships/api-consumers.json';
import componentDeployments from '../../../server/database/relationships/component-deployments.json';
import componentApis from '../../../server/database/relationships/component-apis.json';
import apiInfrastructure from '../../../server/database/relationships/api-infrastructure.json';
import applicationTechnologies from '../../../server/database/relationships/application-technologies.json';
import applicationInfrastructure from '../../../server/database/relationships/application-infrastructure.json';
import activities from '../../../server/database/system/activities.json';
import settings from '../../../server/database/system/settings.json';
import schemaVersion from '../../../server/database/system/schema-version.json';
import idSequences from '../../../server/database/system/id-sequences.json';

const SEED = {
  schemaVersion: schemaVersion.version,
  companies, applications, repositories, components, apis, endpoints, deployments, reviews, commits,
  technologies, infrastructure, categories,
  applicationRepositories, applicationComponents, componentRepositories, componentTechnologies,
  componentInfrastructure, componentServices, applicationApis, apiConsumers, componentDeployments,
  componentApis, apiInfrastructure, applicationTechnologies, applicationInfrastructure,
  activities, settings, idSequences,
};

export const SEED_SCHEMA = schemaVersion;

/** A fresh deep copy of the seed dataset (the imported modules are never mutated). */
export function buildSeedDataset() {
  const ds = JSON.parse(JSON.stringify(SEED));
  ds.meta = { source: 'seed', initializedAt: new Date().toISOString(), lastBackupAt: null, lastRestoreAt: null };
  return ds;
}
