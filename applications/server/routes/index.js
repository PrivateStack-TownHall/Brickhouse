import { Router, json } from 'express';
import swaggerUi from 'swagger-ui-express';
import { openapi } from '../openapi/index.js';
import { sequelize, profile } from '../config/connection.js';
import { RegistryController } from '../controllers/registry.controller.js';
import { RegistryService } from '../services/registry.service.js';
import { GitController } from '../controllers/git.controller.js';
import { GitService } from '../services/git.service.js';
import { NotificationsService } from '../services/notifications.service.js';

const router = Router();
const registry = new RegistryService(sequelize, profile);
const controller = new RegistryController(registry);
const notifications = new NotificationsService(sequelize, profile);
const git = new GitController(new GitService(() => registry.settings()));

const docsOptions = {
  customSiteTitle: 'Brickhouse API',
  swaggerUrl: '/api/openapi.json',
  swaggerOptions: { validatorUrl: null, deepLinking: true, docExpansion: 'list' },
};

router.get('/openapi.json', (req, res) => res.json(openapi));
router.use('/docs', swaggerUi.serveFiles(null, docsOptions), swaggerUi.setup(null, docsOptions));

router.get('/health', controller.health);
router.get('/notifications', async (req, res) => res.json(await notifications.list()));
router.post('/notifications', json({ limit: '5mb' }), async (req, res) => {
  res.json(await notifications.update(req.body));
});
router.get('/db/registry', controller.read);
router.post('/db/registry', json({ limit: '25mb' }), controller.save);
router.get('/git/env-status', git.status);
router.post('/git/env-status', json({ limit: '1mb' }), git.status);
router.post('/git/proxy', json({ limit: '1mb' }), git.proxy);
router.all(['/git/env-status', '/git/proxy'], (req, res) => {
  res.status(405).json({ ok: false, error: 'Method not allowed.' });
});

export default router;
