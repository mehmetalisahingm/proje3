import assert from 'node:assert/strict';
import test from 'node:test';

import type { HttpClient } from '../src/lib/http-client';
import { RssNewsService } from '../src/news/news-service';
import type { NewsCacheStore } from '../src/news/news-cache-store';
import type { NewsCacheSnapshot, NewsSourceDefinition } from '../src/news/news-types';

class FakeHttpClient implements HttpClient {
  constructor(private readonly responses: Record<string, string>) {}

  async getText(url: string): Promise<string> {
    const response = this.responses[url];

    if (!response) {
      throw new Error(`Missing fake response for ${url}`);
    }

    return response;
  }
}

class InMemoryCacheStore implements NewsCacheStore {
  private snapshot?: NewsCacheSnapshot;

  async load(): Promise<NewsCacheSnapshot | undefined> {
    return this.snapshot;
  }

  async save(snapshot: NewsCacheSnapshot): Promise<void> {
    this.snapshot = snapshot;
  }

  getStoragePath(): string {
    return 'memory://news-cache';
  }
}

const sources: NewsSourceDefinition[] = [
  {
    id: 'nyt',
    name: 'New York Times',
    feedUrl: 'https://example.test/nyt.xml',
    websiteUrl: 'https://example.test/nyt',
    defaultCategory: 'general',
    priority: 10,
  },
  {
    id: 'cnn',
    name: 'CNN',
    feedUrl: 'https://example.test/cnn.xml',
    websiteUrl: 'https://example.test/cnn',
    defaultCategory: 'general',
    priority: 9,
  },
  {
    id: 'cnbc',
    name: 'CNBC',
    feedUrl: 'https://example.test/cnbc.xml',
    websiteUrl: 'https://example.test/cnbc',
    defaultCategory: 'business',
    priority: 8,
  },
];

const nytFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>NYT</title>
    <item>
      <title>White House weighs new election strategy</title>
      <link>https://example.test/story-1?utm_source=rss</link>
      <pubDate>Sat, 05 Apr 2026 08:00:00 GMT</pubDate>
      <description><![CDATA[<p>Campaign officials and advisers are meeting in Washington.</p>]]></description>
      <category>Politics</category>
    </item>
    <item>
      <title>White House weighs new election strategy</title>
      <link>https://example.test/story-1</link>
      <pubDate>Sat, 05 Apr 2026 08:10:00 GMT</pubDate>
      <description><![CDATA[<p>Duplicate version from another feed entry.</p>]]></description>
      <category>Politics</category>
    </item>
  </channel>
</rss>`;

const cnnFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>CNN</title>
    <item>
      <title>Election advisers gather as White House maps strategy</title>
      <link>https://example.test/story-3</link>
      <pubDate>Sat, 05 Apr 2026 08:30:00 GMT</pubDate>
      <description><![CDATA[<p>Senior campaign officials met in Washington to plan their next election push.</p>]]></description>
      <category>Politics</category>
    </item>
  </channel>
</rss>`;

const cnbcFeed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>CNBC</title>
    <item>
      <title>Stocks rally after Fed comments ease inflation worries</title>
      <link>https://example.test/story-2</link>
      <pubDate>Sat, 05 Apr 2026 09:00:00 GMT</pubDate>
      <description><![CDATA[<p>Markets jumped after the latest inflation outlook improved.</p>]]></description>
      <category>Business</category>
    </item>
  </channel>
</rss>`;

test('RssNewsService deduplicates, clusters, and summarizes coverage', async () => {
  const service = new RssNewsService({
    sources,
    cacheTtlMinutes: 5,
    autoRefreshMinutes: 15,
    maxArticlesPerSource: 10,
    cacheStore: new InMemoryCacheStore(),
    httpClient: new FakeHttpClient({
      'https://example.test/nyt.xml': nytFeed,
      'https://example.test/cnn.xml': cnnFeed,
      'https://example.test/cnbc.xml': cnbcFeed,
    }),
  });

  const allNews = await service.getNews({
    lang: 'en',
    limit: 10,
    offset: 0,
    refresh: true,
  });

  assert.equal(allNews.total, 3);
  assert.equal(allNews.items[0]?.sourceId, 'cnbc');
  assert.equal(allNews.items[2]?.sourceId, 'nyt');

  const filteredNews = await service.getNews({
    lang: 'en',
    categories: ['business'],
    limit: 10,
    offset: 0,
    refresh: false,
  });

  assert.equal(filteredNews.total, 1);
  assert.equal(filteredNews.items[0]?.category, 'business');

  const stories = await service.getStories({
    lang: 'en',
    limit: 10,
    offset: 0,
    minSourceCount: 2,
    includeArticles: 5,
    hours: 48,
    refresh: false,
  });

  assert.equal(stories.total, 1);
  assert.equal(stories.items[0]?.sourceCount, 2);
  assert.match(stories.items[0]?.headline ?? '', /White House|Election/i);

  const trends = await service.getTrends({
    lang: 'en',
    limit: 10,
    hours: 48,
    refresh: false,
  });

  assert.ok(trends.items.some((item) => item.keyword === 'election'));

  const briefing = await service.getBriefing({
    lang: 'en',
    limit: 3,
    hours: 48,
    refresh: false,
  });

  assert.equal(briefing.highlights.length >= 1, true);
  assert.match(briefing.lead, /Past 48 hours/i);

  const turkishBriefing = await service.getBriefing({
    limit: 3,
    hours: 48,
    lang: 'tr',
    refresh: false,
  });

  assert.match(turkishBriefing.lead, /Son 48 saatte/i);
});
