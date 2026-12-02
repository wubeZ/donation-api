import os from 'node:os';
import express from 'express';
import logger from './common/logger.ts';
import controllers from './controllers/controllers.ts';
import validateInput from './middlewares/inputValidation.ts';

const app = express();

app.use(express.json());

app.post('/create', validateInput, controllers.create);
app.post('/webhook', express.raw({ type: 'application/json' }), controllers.handleWebhook);

app.get('/', (_req, res) => {
  res.status(200).json({ 'health-check': 'OK: top level api working' });
});

app.use((_req, res) => {
  res.status(404).send({ error: 'unknown endpoint' });
});

const port = process.env.SERVER_PORT;

app.listen(port, () => {
  logger.info(`Running @ ${os.hostname()} at port ${port}`);
});
