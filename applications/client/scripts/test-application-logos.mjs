import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../', import.meta.url)),
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null },
});

try {
  const { resolveLogo, appLogoSrc, applicationLogos } = await server.ssrLoadModule('/src/assets/logos/index.js');
  const applications = JSON.parse(await readFile(new URL('../../server/database/core/applications.json', import.meta.url), 'utf8'));
  const companies = JSON.parse(await readFile(new URL('../../server/database/core/companies.json', import.meta.url), 'utf8'));
  const sequences = JSON.parse(await readFile(new URL('../../server/database/system/id-sequences.json', import.meta.url), 'utf8'));
  const directory = new URL('../src/assets/logos/applications/', import.meta.url);
  const files = (await readdir(directory, { withFileTypes: true })).filter(entry => entry.isFile()).map(entry => entry.name);
  // These live registry entries postdate the original offline seed.
  const liveApps = [
    { id: 'APP-044', name: 'Brickhouse' },
    { id: 'APP-045', name: 'Lighthouse' },
    { id: 'APP-047', name: 'Cashflowy' },
    { id: 'APP-048', name: 'M-Ployee EIMS' },
  ];
  const catalog = [...applications, ...liveApps];
  const normalize = (name) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

  for (const file of files) {
    const name = normalize(file.replace(/^logo-/, '').replace(/\.[^.]+$/, ''));
    const app = catalog.find((entry) => normalize(entry.name) === name);
    assert.ok(app, `No application matches ${file}`);
    const bundled = applicationLogos[`./applications/${file}`];
    assert.ok(bundled, `Vite did not import ${file}`);
    assert.equal(resolveLogo(app.name, app.id), bundled, `Wrong logo for ${app.name}`);
    assert.equal(appLogoSrc({ ...app, logoUrl: '' }), bundled);
    assert.equal(appLogoSrc({ ...app, logoUrl: 'custom-logo' }), 'custom-logo');
  }
  for (const app of liveApps) assert.ok(resolveLogo(app.name), `Missing bundled logo for ${app.name}`);
  // Frontend assets belong to components and must not override the parent app.
  const frontend = await readdir(new URL('frontend/', directory));
  assert.ok(frontend.length > 0);
  for (const file of frontend) {
    assert.match(file, /^logo-[\w-]+\.png$/);
    const png = await readFile(new URL('frontend/' + file, directory));
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', file);
    assert.equal(applicationLogos[`./applications/frontend/${file}`], undefined);
  }

  assert.equal(resolveLogo('PixTale'), applicationLogos['./applications/logo-pixtale.jpg']);
  assert.equal(resolveLogo('Mock Market'), applicationLogos['./applications/logo-mockmarket.jpg']);
  assert.equal(resolveLogo('Terra Dashboard'), applicationLogos['./applications/logo-terradashboard.png']);
  assert.equal(resolveLogo('Terra Interface'), undefined);
  const explorer = applications.find((app) => app.id === 'APP-040');
  assert.equal(explorer.name, 'GitHub Repositories Explorer');
  assert.equal(resolveLogo(explorer.name), applicationLogos['./applications/logo-githubrepositoriesexplorer.png']);
  assert.equal(resolveLogo('GitHub Repository Explorer'), resolveLogo(explorer.name));

  const taskify = applications.filter((app) => app.name === 'Taskify');
  assert.equal(taskify.length, 1);
  assert.equal(taskify[0].id, 'APP-043');
  assert.ok(companies.some((company) => company.id === taskify[0].ownerId));
  assert.equal(sequences.APP, 43);
  assert.equal(new Set(applications.map((app) => app.id)).size, applications.length);
  assert.equal(new Set(applications.map((app) => app.code)).size, applications.length);
  console.log(`PASS: ${files.length} application logos, ${frontend.length} frontend assets, custom logo precedence, Terra, GitHub Explorer and Taskify.`);
} finally {
  await server.close();
}
