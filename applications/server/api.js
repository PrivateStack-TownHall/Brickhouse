import express from 'express';
import { sequelize, port } from './config/connection.js';
import routes from './routes/index.js';
import { localAccess, handleError } from './middlewares/http.js';

const app = express();
app.disable('x-powered-by');
app.use(localAccess);
app.use('/api', routes);
app.use(handleError);

const server = app.listen(port, '127.0.0.1', () => console.log('Brickhouse API listening on 127.0.0.1:' + port));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => sequelize.close()));
}
