import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { ServiceName } from '@gombill/contracts';
import { loadServiceConfig } from './config.js';
import { traceMiddleware } from './context.js';
import { ProblemFilter } from './errors.js';
import { firebaseApp } from './firebase.js';
import { JsonLogger } from './logger.js';

/** Khởi động một service NestJS trên Cloud Run (lắng nghe PORT, tắt êm khi nhận SIGTERM). */
export async function bootstrapService(appModule: unknown, opts: { serviceName: ServiceName; defaultPort: number }) {
  const config = loadServiceConfig(opts.serviceName, opts.defaultPort);
  firebaseApp(config.projectId);
  const logger = new JsonLogger(`${opts.serviceName}-service`, config.projectId);

  const app = await NestFactory.create(appModule as never, { logger, bufferLogs: true });
  app.use(traceMiddleware());
  app.useGlobalFilters(new ProblemFilter(logger));
  app.enableShutdownHooks();

  await app.listen(config.port, '0.0.0.0');
  logger.log(`${opts.serviceName}-service lắng nghe :${config.port} (env=${config.env}, db=${config.databaseId})`, 'Bootstrap');
  return app;
}
