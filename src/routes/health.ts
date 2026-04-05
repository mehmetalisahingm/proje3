import { Type } from '@sinclair/typebox';

import type { NewsService } from '../news/news-types';
import type { FastifyTypedInstance } from '../types';

export const registerHealthRoutes = (
  app: FastifyTypedInstance,
  newsService: NewsService,
): void => {
  app.get(
    '/health',
    {
      schema: {
        tags: ['system'],
        summary: 'Health check',
        response: {
          200: Type.Object({
            status: Type.Literal('ok'),
            timestamp: Type.String({ format: 'date-time' }),
            news: Type.Object({
              sourceCount: Type.Number(),
              cachedArticleCount: Type.Number(),
              lastRefreshAt: Type.Optional(Type.String({ format: 'date-time' })),
              cacheExpiresAt: Type.Optional(Type.String({ format: 'date-time' })),
              storagePath: Type.Optional(Type.String()),
              autoRefreshMinutes: Type.Optional(Type.Number()),
              availableAutoRefreshMinutes: Type.Array(Type.Number()),
              nextRefreshAt: Type.Optional(Type.String({ format: 'date-time' })),
            }),
          }),
        },
      },
    },
    async () => ({
      status: 'ok' as const,
      timestamp: new Date().toISOString(),
      news: newsService.getStatus(),
    }),
  );
};
