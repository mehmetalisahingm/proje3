import { Type, type Static } from '@sinclair/typebox';

import { normalizeLanguage } from '../news/news-localization';
import { NEWS_CATEGORIES, SUPPORTED_LANGUAGES } from '../news/news-types';
import type {
  BriefingFilters,
  NewsCategory,
  NewsFilters,
  NewsService,
  StoryFilters,
  TrendFilters,
} from '../news/news-types';
import type { FastifyTypedInstance } from '../types';

const ArticleSchema = Type.Object({
  id: Type.String(),
  title: Type.String(),
  summary: Type.String(),
  url: Type.String({ format: 'uri' }),
  sourceId: Type.String(),
  sourceName: Type.String(),
  publishedAt: Type.String({ format: 'date-time' }),
  category: Type.String(),
  categories: Type.Array(Type.String()),
  rawCategories: Type.Array(Type.String()),
  keywords: Type.Array(Type.String()),
  imageUrl: Type.Optional(Type.String()),
  author: Type.Optional(Type.String()),
});

const SourceStatusSchema = Type.Object({
  sourceId: Type.String(),
  sourceName: Type.String(),
  status: Type.String(),
  articleCount: Type.Number(),
  fetchedAt: Type.String({ format: 'date-time' }),
  error: Type.Optional(Type.String()),
});

const SourceSchema = Type.Object({
  id: Type.String(),
  name: Type.String(),
  feedUrl: Type.String({ format: 'uri' }),
  websiteUrl: Type.String({ format: 'uri' }),
  defaultCategory: Type.String(),
  priority: Type.Number(),
});

const StorySchema = Type.Object({
  id: Type.String(),
  headline: Type.String(),
  summary: Type.String(),
  category: Type.String(),
  categories: Type.Array(Type.String()),
  articleCount: Type.Number(),
  sourceCount: Type.Number(),
  keywords: Type.Array(Type.String()),
  sourceBreakdown: Type.Array(
    Type.Object({
      sourceId: Type.String(),
      sourceName: Type.String(),
      articleCount: Type.Number(),
    }),
  ),
  latestPublishedAt: Type.String({ format: 'date-time' }),
  firstPublishedAt: Type.String({ format: 'date-time' }),
  score: Type.Number(),
  articles: Type.Array(ArticleSchema),
});

const TrendSchema = Type.Object({
  keyword: Type.String(),
  score: Type.Number(),
  mentions: Type.Number(),
  sourceCount: Type.Number(),
  categories: Type.Array(Type.String()),
  representativeHeadline: Type.String(),
});

const BaseQuerySchema = Type.Object({
  q: Type.Optional(Type.String({ minLength: 1 })),
  sources: Type.Optional(
    Type.String({
      description: 'Comma-separated source ids. Example: nyt,cnn,npr',
    }),
  ),
  categories: Type.Optional(
    Type.String({
      description: 'Comma-separated categories. Example: politics,business',
    }),
  ),
  hours: Type.Optional(Type.Integer({ minimum: 1, maximum: 168 })),
  from: Type.Optional(Type.String({ format: 'date-time' })),
  to: Type.Optional(Type.String({ format: 'date-time' })),
  refresh: Type.Optional(Type.Boolean({ default: false })),
  lang: Type.Optional(
    Type.Union(SUPPORTED_LANGUAGES.map((lang) => Type.Literal(lang)), {
      description: 'Response language for generated labels and briefing text.',
    }),
  ),
});

const NewsQuerySchema = Type.Intersect([
  BaseQuerySchema,
  Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 25 })),
    offset: Type.Optional(Type.Integer({ minimum: 0, default: 0 })),
  }),
]);

const StoriesQuerySchema = Type.Intersect([
  BaseQuerySchema,
  Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 50, default: 10 })),
    offset: Type.Optional(Type.Integer({ minimum: 0, default: 0 })),
    minSourceCount: Type.Optional(Type.Integer({ minimum: 1, maximum: 10, default: 2 })),
    includeArticles: Type.Optional(Type.Integer({ minimum: 1, maximum: 10, default: 3 })),
  }),
]);

const TrendsQuerySchema = Type.Intersect([
  BaseQuerySchema,
  Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 30, default: 10 })),
  }),
]);

const BriefingQuerySchema = Type.Intersect([
  BaseQuerySchema,
  Type.Object({
    limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 10, default: 5 })),
  }),
]);

const AutoRefreshSettingsSchema = Type.Object({
  autoRefreshMinutes: Type.Integer({ minimum: 15, maximum: 60 }),
});

const NewsServiceStatusSchema = Type.Object({
  sourceCount: Type.Number(),
  cachedArticleCount: Type.Number(),
  lastRefreshAt: Type.Optional(Type.String({ format: 'date-time' })),
  cacheExpiresAt: Type.Optional(Type.String({ format: 'date-time' })),
  storagePath: Type.Optional(Type.String()),
  autoRefreshMinutes: Type.Optional(Type.Number()),
  availableAutoRefreshMinutes: Type.Array(Type.Number()),
  nextRefreshAt: Type.Optional(Type.String({ format: 'date-time' })),
});

const parseCsv = (value?: string): string[] | undefined => {
  if (!value) {
    return undefined;
  }

  const parsedValues = value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  return parsedValues.length > 0 ? parsedValues : undefined;
};

const sanitizeCategories = (value?: string): NewsCategory[] | undefined => {
  const parsedValues = parseCsv(value);
  if (!parsedValues) {
    return undefined;
  }

  return parsedValues.filter((category): category is NewsCategory =>
    NEWS_CATEGORIES.includes(category as NewsCategory),
  );
};

const toBaseFilters = (
  query: Static<typeof BaseQuerySchema>,
): Pick<NewsFilters, 'q' | 'sources' | 'categories' | 'hours' | 'from' | 'to' | 'lang' | 'refresh'> => ({
  q: query.q,
  sources: parseCsv(query.sources),
  categories: sanitizeCategories(query.categories),
  hours: query.hours,
  from: query.from,
  to: query.to,
  lang: normalizeLanguage(query.lang),
  refresh: query.refresh ?? false,
});

const toNewsFilters = (
  query: Static<typeof NewsQuerySchema>,
  defaultLimit: number,
): NewsFilters => ({
  ...toBaseFilters(query),
  limit: query.limit ?? defaultLimit,
  offset: query.offset ?? 0,
});

const toStoryFilters = (query: Static<typeof StoriesQuerySchema>): StoryFilters => ({
  ...toBaseFilters(query),
  limit: query.limit ?? 10,
  offset: query.offset ?? 0,
  minSourceCount: query.minSourceCount ?? 2,
  includeArticles: query.includeArticles ?? 3,
});

const toTrendFilters = (query: Static<typeof TrendsQuerySchema>): TrendFilters => ({
  ...toBaseFilters(query),
  limit: query.limit ?? 10,
});

const toBriefingFilters = (query: Static<typeof BriefingQuerySchema>): BriefingFilters => ({
  ...toBaseFilters(query),
  limit: query.limit ?? 5,
});

export const registerNewsRoutes = (
  app: FastifyTypedInstance,
  newsService: NewsService,
  defaultLimit: number,
): void => {
  app.get(
    '/api/news/sources',
    {
      schema: {
        tags: ['news'],
        summary: 'List configured news sources',
        response: {
          200: Type.Object({
            categories: Type.Array(Type.String()),
            count: Type.Number(),
            items: Type.Array(SourceSchema),
          }),
        },
      },
    },
    async () => ({
      categories: [...NEWS_CATEGORIES],
      count: newsService.getAvailableSources().length,
      items: newsService.getAvailableSources(),
    }),
  );

  app.get(
    '/api/news',
    {
      schema: {
        tags: ['news'],
        summary: 'Fetch aggregated and filtered news',
        querystring: NewsQuerySchema,
        response: {
          200: Type.Object({
            meta: Type.Object({
              refreshedAt: Type.String({ format: 'date-time' }),
              total: Type.Number(),
              limit: Type.Number(),
              offset: Type.Number(),
              filters: Type.Object({
                q: Type.Optional(Type.String()),
                sources: Type.Optional(Type.Array(Type.String())),
                categories: Type.Optional(Type.Array(Type.String())),
                hours: Type.Optional(Type.Number()),
                from: Type.Optional(Type.String({ format: 'date-time' })),
                to: Type.Optional(Type.String({ format: 'date-time' })),
                lang: Type.String(),
                refresh: Type.Boolean(),
              }),
              sourceStatus: Type.Array(SourceStatusSchema),
            }),
            items: Type.Array(ArticleSchema),
          }),
        },
      },
    },
    async (request) => {
      const filters = toNewsFilters(request.query, defaultLimit);
      const result = await newsService.getNews(filters);

      return {
        meta: {
          refreshedAt: result.refreshedAt,
          total: result.total,
          limit: result.limit,
          offset: result.offset,
          filters,
          sourceStatus: result.sourceStatus,
        },
        items: result.items,
      };
    },
  );

  app.get(
    '/api/news/stories',
    {
      schema: {
        tags: ['news'],
        summary: 'Group related articles into story clusters',
        querystring: StoriesQuerySchema,
        response: {
          200: Type.Object({
            meta: Type.Object({
              refreshedAt: Type.String({ format: 'date-time' }),
              total: Type.Number(),
              limit: Type.Number(),
              offset: Type.Number(),
              filters: Type.Object({
                q: Type.Optional(Type.String()),
                sources: Type.Optional(Type.Array(Type.String())),
                categories: Type.Optional(Type.Array(Type.String())),
                hours: Type.Optional(Type.Number()),
                from: Type.Optional(Type.String({ format: 'date-time' })),
                to: Type.Optional(Type.String({ format: 'date-time' })),
                lang: Type.String(),
                refresh: Type.Boolean(),
                minSourceCount: Type.Number(),
                includeArticles: Type.Number(),
              }),
              sourceStatus: Type.Array(SourceStatusSchema),
            }),
            items: Type.Array(StorySchema),
          }),
        },
      },
    },
    async (request) => {
      const filters = toStoryFilters(request.query);
      const result = await newsService.getStories(filters);

      return {
        meta: {
          refreshedAt: result.refreshedAt,
          total: result.total,
          limit: result.limit,
          offset: result.offset,
          filters,
          sourceStatus: result.sourceStatus,
        },
        items: result.items,
      };
    },
  );

  app.get(
    '/api/news/trends',
    {
      schema: {
        tags: ['news'],
        summary: 'Return trending keywords across current news coverage',
        querystring: TrendsQuerySchema,
        response: {
          200: Type.Object({
            meta: Type.Object({
              refreshedAt: Type.String({ format: 'date-time' }),
              total: Type.Number(),
              timeframeHours: Type.Number(),
              filters: Type.Object({
                q: Type.Optional(Type.String()),
                sources: Type.Optional(Type.Array(Type.String())),
                categories: Type.Optional(Type.Array(Type.String())),
                hours: Type.Optional(Type.Number()),
                from: Type.Optional(Type.String({ format: 'date-time' })),
                to: Type.Optional(Type.String({ format: 'date-time' })),
                lang: Type.String(),
                refresh: Type.Boolean(),
                limit: Type.Number(),
              }),
              sourceStatus: Type.Array(SourceStatusSchema),
            }),
            items: Type.Array(TrendSchema),
          }),
        },
      },
    },
    async (request) => {
      const filters = toTrendFilters(request.query);
      const result = await newsService.getTrends(filters);

      return {
        meta: {
          refreshedAt: result.refreshedAt,
          total: result.total,
          timeframeHours: result.timeframeHours,
          filters,
          sourceStatus: result.sourceStatus,
        },
        items: result.items,
      };
    },
  );

  app.get(
    '/api/news/briefing',
    {
      schema: {
        tags: ['news'],
        summary: 'Generate an AI-free daily briefing from current coverage',
        querystring: BriefingQuerySchema,
        response: {
          200: Type.Object({
            refreshedAt: Type.String({ format: 'date-time' }),
            generatedAt: Type.String({ format: 'date-time' }),
            timeframeHours: Type.Number(),
            lead: Type.String(),
            highlights: Type.Array(
              Type.Object({
                clusterId: Type.String(),
                headline: Type.String(),
                summary: Type.String(),
                category: Type.String(),
                sourceCount: Type.Number(),
                articleCount: Type.Number(),
                sources: Type.Array(Type.String()),
                latestPublishedAt: Type.String({ format: 'date-time' }),
              }),
            ),
            trends: Type.Array(TrendSchema),
            stats: Type.Object({
              articleCount: Type.Number(),
              sourceCount: Type.Number(),
              clusterCount: Type.Number(),
              categoryBreakdown: Type.Array(
                Type.Object({
                  category: Type.String(),
                  articleCount: Type.Number(),
                }),
              ),
            }),
            sourceStatus: Type.Array(SourceStatusSchema),
          }),
        },
      },
    },
    async (request) => newsService.getBriefing(toBriefingFilters(request.query)),
  );

  app.put(
    '/api/news/settings/auto-refresh',
    {
      schema: {
        tags: ['news'],
        summary: 'Update automatic refresh interval for feed sync',
        body: AutoRefreshSettingsSchema,
        response: {
          200: Type.Object({
            news: NewsServiceStatusSchema,
          }),
        },
      },
    },
    async (request, reply) => {
      if (!newsService.setAutoRefreshMinutes) {
        return reply.notImplemented('Auto refresh interval updates are not supported.');
      }

      return {
        news: newsService.setAutoRefreshMinutes(request.body.autoRefreshMinutes),
      };
    },
  );
};
