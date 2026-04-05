import { join } from 'node:path';

import cors from '@fastify/cors';
import sensible from '@fastify/sensible';
import staticPlugin from '@fastify/static';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import Fastify from 'fastify';

import { env, type AppEnv } from './config/env';
import { createNewsService } from './news/news-service';
import type { NewsService } from './news/news-types';
import { registerHealthRoutes } from './routes/health';
import { registerNewsRoutes } from './routes/news';
import type { FastifyTypedInstance } from './types';

export interface BuildAppOptions {
  envConfig?: AppEnv;
  newsService?: NewsService;
}

export const buildApp = async (options: BuildAppOptions = {}): Promise<FastifyTypedInstance> => {
  const envConfig = options.envConfig ?? env;
  const newsService = options.newsService ?? createNewsService();

  const app = Fastify({
    logger:
      envConfig.nodeEnv === 'test'
        ? false
        : envConfig.nodeEnv === 'development'
          ? {
              transport: {
                target: 'pino-pretty',
                options: {
                  translateTime: 'SYS:standard',
                  ignore: 'pid,hostname',
                },
              },
            }
          : true,
  }).withTypeProvider<TypeBoxTypeProvider>();

  await app.register(cors, {
    origin: true,
  });

  await app.register(sensible);

  await app.register(staticPlugin, {
    root: join(process.cwd(), 'public'),
    prefix: '/',
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: 'U.S. Daily News Aggregator API',
        description:
          'Aggregates major U.S. news RSS feeds, persists snapshots, clusters related coverage, and exposes filtering plus briefing endpoints.',
        version: '1.0.0',
      },
    },
  });

  await app.register(swaggerUi, {
    routePrefix: '/docs',
  });

  await newsService.initialize?.();

  registerHealthRoutes(app, newsService);
  registerNewsRoutes(app, newsService, envConfig.defaultNewsLimit);

  app.get('/', async (_request, reply) => {
    return reply.sendFile('index.html');
  });

  app.addHook('onClose', async () => {
    await newsService.dispose?.();
  });

  return app;
};
