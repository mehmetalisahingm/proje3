const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const shouldRetryStatus = (statusCode: number): boolean =>
  statusCode === 408 || statusCode === 429 || statusCode >= 500;

export interface HttpClient {
  getText(url: string): Promise<string>;
}

export interface ResilientHttpClientOptions {
  timeoutMs: number;
  retryCount: number;
  userAgent?: string;
}

export class ResilientHttpClient implements HttpClient {
  private readonly timeoutMs: number;
  private readonly retryCount: number;
  private readonly userAgent: string;

  constructor(options: ResilientHttpClientOptions) {
    this.timeoutMs = options.timeoutMs;
    this.retryCount = options.retryCount;
    this.userAgent =
      options.userAgent ??
      'proje3-news-backend/1.0 (+https://example.local/news-aggregator)';
  }

  async getText(url: string): Promise<string> {
    let lastError: Error | undefined;

    for (let attempt = 0; attempt <= this.retryCount; attempt += 1) {
      try {
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
            'user-agent': this.userAgent,
          },
          signal: AbortSignal.timeout(this.timeoutMs),
        });

        if (!response.ok) {
          if (attempt < this.retryCount && shouldRetryStatus(response.status)) {
            await sleep(300 * (attempt + 1));
            continue;
          }

          throw new Error(`HTTP ${response.status} while fetching ${url}`);
        }

        return await response.text();
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Unknown fetch error');

        if (attempt < this.retryCount) {
          await sleep(300 * (attempt + 1));
          continue;
        }
      }
    }

    throw lastError ?? new Error(`Failed to fetch ${url}`);
  }
}
