import assert from 'node:assert/strict';
import test from 'node:test';

import { buildApp } from '../src/app';
import type {
  BriefingResult,
  NewsListResult,
  NewsService,
  NewsServiceStatus,
  NewsSourceDefinition,
  StoryListResult,
  TrendResult,
} from '../src/news/news-types';

class FakeNewsService implements NewsService {
  private autoRefreshMinutes = 15;

  getAvailableSources(): NewsSourceDefinition[] {
    return [
      {
        id: 'nyt',
        name: 'New York Times',
        feedUrl: 'https://example.test/nyt.xml',
        websiteUrl: 'https://example.test/nyt',
        defaultCategory: 'general',
        priority: 10,
      },
    ];
  }

  async getNews(): Promise<NewsListResult> {
    return {
      refreshedAt: '2026-04-05T09:00:00.000Z',
      total: 1,
      limit: 25,
      offset: 0,
      sourceStatus: [
        {
          sourceId: 'nyt',
          sourceName: 'New York Times',
          status: 'ok',
          articleCount: 1,
          fetchedAt: '2026-04-05T09:00:00.000Z',
        },
      ],
      items: [
        {
          id: '1',
          title: 'Markets open higher',
          summary: 'A concise summary.',
          url: 'https://example.test/story',
          sourceId: 'nyt',
          sourceName: 'New York Times',
          publishedAt: '2026-04-05T08:55:00.000Z',
          category: 'business',
          categories: ['business'],
          rawCategories: ['Business'],
          keywords: ['markets', 'higher'],
        },
      ],
    };
  }

  async getStories(): Promise<StoryListResult> {
    return {
      refreshedAt: '2026-04-05T09:00:00.000Z',
      total: 1,
      limit: 10,
      offset: 0,
      sourceStatus: [
        {
          sourceId: 'nyt',
          sourceName: 'New York Times',
          status: 'ok',
          articleCount: 1,
          fetchedAt: '2026-04-05T09:00:00.000Z',
        },
      ],
      items: [
        {
          id: 'story-1',
          headline: 'Markets open higher',
          summary: 'Investors reacted positively to early trading signals.',
          category: 'business',
          categories: ['business'],
          articleCount: 1,
          sourceCount: 1,
          keywords: ['markets', 'higher'],
          sourceBreakdown: [
            {
              sourceId: 'nyt',
              sourceName: 'New York Times',
              articleCount: 1,
            },
          ],
          latestPublishedAt: '2026-04-05T08:55:00.000Z',
          firstPublishedAt: '2026-04-05T08:55:00.000Z',
          score: 8.5,
          articles: (await this.getNews()).items,
        },
      ],
    };
  }

  async getTrends(): Promise<TrendResult> {
    return {
      refreshedAt: '2026-04-05T09:00:00.000Z',
      total: 1,
      timeframeHours: 24,
      sourceStatus: [
        {
          sourceId: 'nyt',
          sourceName: 'New York Times',
          status: 'ok',
          articleCount: 1,
          fetchedAt: '2026-04-05T09:00:00.000Z',
        },
      ],
      items: [
        {
          keyword: 'markets',
          score: 4.5,
          mentions: 1,
          sourceCount: 1,
          categories: ['business'],
          representativeHeadline: 'Markets open higher',
        },
      ],
    };
  }

  async getBriefing(): Promise<BriefingResult> {
    return {
      refreshedAt: '2026-04-05T09:00:00.000Z',
      generatedAt: '2026-04-05T09:05:00.000Z',
      timeframeHours: 24,
      lead: 'Past 24 hours: Markets open higher.',
      highlights: [
        {
          clusterId: 'story-1',
          headline: 'Markets open higher',
          summary: 'Investors reacted positively to early trading signals.',
          category: 'business',
          sourceCount: 1,
          articleCount: 1,
          sources: ['New York Times'],
          latestPublishedAt: '2026-04-05T08:55:00.000Z',
        },
      ],
      trends: [
        {
          keyword: 'markets',
          score: 4.5,
          mentions: 1,
          sourceCount: 1,
          categories: ['business'],
          representativeHeadline: 'Markets open higher',
        },
      ],
      stats: {
        articleCount: 1,
        sourceCount: 1,
        clusterCount: 1,
        categoryBreakdown: [
          {
            category: 'business',
            articleCount: 1,
          },
        ],
      },
      sourceStatus: [
        {
          sourceId: 'nyt',
          sourceName: 'New York Times',
          status: 'ok',
          articleCount: 1,
          fetchedAt: '2026-04-05T09:00:00.000Z',
        },
      ],
    };
  }

  getStatus(): NewsServiceStatus {
    return {
      sourceCount: 1,
      cachedArticleCount: 1,
      lastRefreshAt: '2026-04-05T09:00:00.000Z',
      cacheExpiresAt: '2026-04-05T09:15:00.000Z',
      storagePath: 'data/news-cache.json',
      autoRefreshMinutes: this.autoRefreshMinutes,
      availableAutoRefreshMinutes: [15, 30, 45, 60],
      nextRefreshAt: '2026-04-05T09:15:00.000Z',
    };
  }

  setAutoRefreshMinutes(minutes: number): NewsServiceStatus {
    this.autoRefreshMinutes = minutes;
    return this.getStatus();
  }
}

test('buildApp serves news endpoints', async () => {
  const app = await buildApp({
    envConfig: {
      host: '127.0.0.1',
      port: 3000,
      cacheTtlMinutes: 15,
      autoRefreshMinutes: 15,
      requestTimeoutMs: 12000,
      requestRetryCount: 2,
      maxArticlesPerSource: 25,
      defaultNewsLimit: 25,
      storagePath: 'data/news-cache.json',
      nodeEnv: 'test',
    },
    newsService: new FakeNewsService(),
  });

  const healthResponse = await app.inject({
    method: 'GET',
    url: '/health',
  });

  assert.equal(healthResponse.statusCode, 200);
  assert.equal(healthResponse.json().status, 'ok');

  const homeResponse = await app.inject({
    method: 'GET',
    url: '/',
  });

  assert.equal(homeResponse.statusCode, 200);
  assert.match(homeResponse.body, /Signal Desk/i);

  const newsResponse = await app.inject({
    method: 'GET',
    url: '/api/news?categories=business',
  });

  assert.equal(newsResponse.statusCode, 200);
  assert.equal(newsResponse.json().items.length, 1);

  const storiesResponse = await app.inject({
    method: 'GET',
    url: '/api/news/stories?minSourceCount=1',
  });

  assert.equal(storiesResponse.statusCode, 200);
  assert.equal(storiesResponse.json().items[0].headline, 'Markets open higher');

  const trendsResponse = await app.inject({
    method: 'GET',
    url: '/api/news/trends?limit=5',
  });

  assert.equal(trendsResponse.statusCode, 200);
  assert.equal(trendsResponse.json().items[0].keyword, 'markets');

  const briefingResponse = await app.inject({
    method: 'GET',
    url: '/api/news/briefing?limit=3',
  });

  assert.equal(briefingResponse.statusCode, 200);
  assert.match(briefingResponse.json().lead, /Past 24 hours/i);

  const refreshSettingsResponse = await app.inject({
    method: 'PUT',
    url: '/api/news/settings/auto-refresh',
    payload: {
      autoRefreshMinutes: 30,
    },
  });

  assert.equal(refreshSettingsResponse.statusCode, 200);
  assert.equal(refreshSettingsResponse.json().news.autoRefreshMinutes, 30);

  await app.close();
});
