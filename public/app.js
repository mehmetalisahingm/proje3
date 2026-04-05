const CATEGORY_OPTIONS = [
  'politics',
  'business',
  'technology',
  'world',
  'health',
  'science',
  'sports',
  'entertainment',
  'general',
];

const CATEGORY_LABELS = {
  politics: 'Politics',
  business: 'Business',
  technology: 'Technology',
  world: 'World',
  health: 'Health',
  science: 'Science',
  sports: 'Sports',
  entertainment: 'Entertainment',
  general: 'General',
};

const REFRESH_INTERVAL_OPTIONS = [15, 30, 45, 60];
const REFRESH_INTERVAL_STORAGE_KEY = 'signalDeskRefreshInterval';

const state = {
  q: '',
  hours: 24,
  minSourceCount: 1,
  refreshIntervalMinutes: 15,
  categories: new Set(),
  sources: new Set(),
  sourceOptions: [],
  dashboardData: null,
};

const elements = {
  backendStatus: document.querySelector('#backendStatus'),
  refreshStatus: document.querySelector('#refreshStatus'),
  nextRefreshStatus: document.querySelector('#nextRefreshStatus'),
  metricArticles: document.querySelector('#metricArticles'),
  metricStories: document.querySelector('#metricStories'),
  metricSources: document.querySelector('#metricSources'),
  metricCategory: document.querySelector('#metricCategory'),
  categoryPills: document.querySelector('#categoryPills'),
  sourceChecklist: document.querySelector('#sourceChecklist'),
  briefingMeta: document.querySelector('#briefingMeta'),
  briefingLead: document.querySelector('#briefingLead'),
  briefingHighlights: document.querySelector('#briefingHighlights'),
  trendList: document.querySelector('#trendList'),
  storyGrid: document.querySelector('#storyGrid'),
  feedList: document.querySelector('#feedList'),
  queryInput: document.querySelector('#queryInput'),
  hoursSelect: document.querySelector('#hoursSelect'),
  minSourcesSelect: document.querySelector('#minSourcesSelect'),
  refreshIntervalSelect: document.querySelector('#refreshIntervalSelect'),
  filterForm: document.querySelector('#filterForm'),
  refreshButton: document.querySelector('#refreshButton'),
  resetButton: document.querySelector('#resetButton'),
};

const escapeHtml = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const categoryLabel = (category) => CATEGORY_LABELS[category] ?? 'General';

const formatDate = (value) => {
  if (!value) {
    return '-';
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
};

const fetchJson = async (path, options) => {
  const response = await fetch(path, options);

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  return response.json();
};

const buildCommonParams = ({ refresh = false } = {}) => {
  const params = new URLSearchParams();

  if (state.q) {
    params.set('q', state.q);
  }

  params.set('hours', String(state.hours));
  params.set('lang', 'en');

  if (state.categories.size > 0) {
    params.set('categories', [...state.categories].join(','));
  }

  if (state.sources.size > 0) {
    params.set('sources', [...state.sources].join(','));
  }

  if (refresh) {
    params.set('refresh', 'true');
  }

  return params;
};

const readStoredRefreshInterval = () => {
  const storedValue = Number(window.localStorage.getItem(REFRESH_INTERVAL_STORAGE_KEY));

  if (REFRESH_INTERVAL_OPTIONS.includes(storedValue)) {
    return storedValue;
  }

  return undefined;
};

const renderCategoryPills = () => {
  elements.categoryPills.innerHTML = CATEGORY_OPTIONS.map((category) => {
    const activeClass = state.categories.has(category) ? 'pill is-active' : 'pill';
    return `<button class="${activeClass}" type="button" data-category="${category}">${escapeHtml(
      categoryLabel(category),
    )}</button>`;
  }).join('');

  elements.categoryPills.querySelectorAll('[data-category]').forEach((button) => {
    button.addEventListener('click', () => {
      const category = button.getAttribute('data-category');

      if (!category) {
        return;
      }

      if (state.categories.has(category)) {
        state.categories.delete(category);
      } else {
        state.categories.add(category);
      }

      renderCategoryPills();
    });
  });
};

const renderSources = (sources = state.sourceOptions) => {
  state.sourceOptions = sources;

  elements.sourceChecklist.innerHTML = sources
    .map(
      (source) => `
        <label class="source-pill">
          <input type="checkbox" value="${escapeHtml(source.id)}" ${
            state.sources.has(source.id) ? 'checked' : ''
          } />
          <span>${escapeHtml(source.name)}</span>
        </label>
      `,
    )
    .join('');

  elements.sourceChecklist.querySelectorAll('input[type="checkbox"]').forEach((input) => {
    input.addEventListener('change', () => {
      if (input.checked) {
        state.sources.add(input.value);
      } else {
        state.sources.delete(input.value);
      }
    });
  });
};

const renderHealth = (health, briefing, stories) => {
  elements.backendStatus.textContent = health.status === 'ok' ? 'Live' : 'Unavailable';
  elements.refreshStatus.textContent = formatDate(health.news.lastRefreshAt);
  elements.nextRefreshStatus.textContent = formatDate(health.news.nextRefreshAt);
  elements.metricArticles.textContent = String(health.news.cachedArticleCount ?? 0);
  elements.metricStories.textContent = String(stories.meta.total ?? 0);
  elements.metricSources.textContent = String(health.news.sourceCount ?? 0);
  elements.metricCategory.textContent =
    briefing.stats.categoryBreakdown[0]?.category
      ? categoryLabel(briefing.stats.categoryBreakdown[0].category)
      : '-';

  if (REFRESH_INTERVAL_OPTIONS.includes(health.news.autoRefreshMinutes)) {
    state.refreshIntervalMinutes = health.news.autoRefreshMinutes;
  }

  elements.refreshIntervalSelect.value = String(state.refreshIntervalMinutes);
};

const renderBriefing = (briefing) => {
  elements.briefingMeta.textContent = `Updated ${formatDate(briefing.refreshedAt)} - ${briefing.stats.articleCount} articles in scope`;
  elements.briefingLead.textContent = briefing.lead;

  if (!briefing.highlights.length) {
    elements.briefingHighlights.innerHTML =
      '<div class="empty-state">No highlight stories matched the current filters.</div>';
    return;
  }

  elements.briefingHighlights.innerHTML = briefing.highlights
    .map(
      (item) => `
        <article class="highlight-card">
          <div class="card-kicker">
            <span class="chip">${escapeHtml(categoryLabel(item.category))}</span>
            <span class="chip is-teal">${escapeHtml(`${item.sourceCount} sources`)}</span>
          </div>
          <h3 class="highlight-headline">${escapeHtml(item.headline)}</h3>
          <p class="feed-summary">${escapeHtml(item.summary)}</p>
          <div class="feed-meta">
            <span>${formatDate(item.latestPublishedAt)}</span>
            <span>${escapeHtml(item.sources.join(', '))}</span>
          </div>
        </article>
      `,
    )
    .join('');
};

const renderTrends = (trends) => {
  if (!trends.items.length) {
    elements.trendList.innerHTML =
      '<div class="empty-state">No trend signal crossed the current threshold.</div>';
    return;
  }

  elements.trendList.innerHTML = trends.items
    .map(
      (item) => `
        <article class="trend-chip">
          <strong>${escapeHtml(item.keyword)}</strong>
          <span>${escapeHtml(`${item.sourceCount} sources | ${item.mentions} mentions`)}</span>
          <span class="muted">${escapeHtml(item.representativeHeadline)}</span>
        </article>
      `,
    )
    .join('');
};

const renderStories = (stories) => {
  if (!stories.items.length) {
    elements.storyGrid.innerHTML =
      '<div class="empty-state">No story clusters matched the current threshold. Lower the minimum source count.</div>';
    return;
  }

  elements.storyGrid.innerHTML = stories.items
    .map(
      (story) => `
        <article class="story-card">
          <div class="card-kicker">
            <span class="chip">${escapeHtml(categoryLabel(story.category))}</span>
            <span class="chip is-teal">${escapeHtml(`${story.sourceCount} sources`)}</span>
            <span class="chip is-teal">${escapeHtml(`${story.articleCount} articles`)}</span>
          </div>
          <h3 class="story-headline">${escapeHtml(story.headline)}</h3>
          <p class="story-summary">${escapeHtml(story.summary)}</p>
          <div class="story-meta">
            <span>${formatDate(story.latestPublishedAt)}</span>
            <span>${escapeHtml(story.sourceBreakdown.map((item) => item.sourceName).join(', '))}</span>
          </div>
        </article>
      `,
    )
    .join('');
};

const renderFeed = (news) => {
  if (!news.items.length) {
    elements.feedList.innerHTML =
      '<div class="empty-state">No articles matched the current filter set.</div>';
    return;
  }

  elements.feedList.innerHTML = news.items
    .map(
      (article) => `
        <article class="feed-item">
          <div class="card-kicker">
            <span class="chip">${escapeHtml(categoryLabel(article.category))}</span>
            <span class="chip is-teal">${escapeHtml(article.sourceName)}</span>
          </div>
          <h3 class="feed-headline">
            <a href="${escapeHtml(article.url)}" target="_blank" rel="noreferrer">${escapeHtml(article.title)}</a>
          </h3>
          <p class="feed-summary">${escapeHtml(article.summary)}</p>
          <div class="feed-meta">
            <span>${formatDate(article.publishedAt)}</span>
            <span>${escapeHtml(article.keywords.slice(0, 4).join(' | '))}</span>
          </div>
        </article>
      `,
    )
    .join('');
};

const renderDashboard = (dashboardData) => {
  if (!dashboardData) {
    return;
  }

  renderHealth(dashboardData.health, dashboardData.briefing, dashboardData.stories);
  renderBriefing(dashboardData.briefing);
  renderTrends(dashboardData.trends);
  renderStories(dashboardData.stories);
  renderFeed(dashboardData.news);
};

const setLoadingState = () => {
  elements.backendStatus.textContent = 'Checking...';
  elements.briefingLead.textContent = 'Loading briefing...';
  elements.briefingHighlights.innerHTML = '<div class="empty-state">Refreshing highlights...</div>';
  elements.trendList.innerHTML = '<div class="empty-state">Refreshing trend signals...</div>';
  elements.storyGrid.innerHTML = '<div class="empty-state">Refreshing story clusters...</div>';
  elements.feedList.innerHTML = '<div class="empty-state">Refreshing article stream...</div>';
};

const setErrorState = (error) => {
  const message = escapeHtml(error.message || 'Dashboard request failed.');
  const markup = `<div class="error-state">${message}</div>`;
  elements.briefingHighlights.innerHTML = markup;
  elements.trendList.innerHTML = markup;
  elements.storyGrid.innerHTML = markup;
  elements.feedList.innerHTML = markup;
  elements.backendStatus.textContent = 'Unavailable';
};

const loadSourceList = async () => {
  try {
    const response = await fetchJson('/api/news/sources');
    renderSources(response.items);
  } catch (error) {
    elements.sourceChecklist.innerHTML = `<div class="error-state">${escapeHtml(
      error.message || 'Failed to load source list.',
    )}</div>`;
  }
};

const loadDashboard = async ({ refresh = false } = {}) => {
  setLoadingState();

  try {
    const common = buildCommonParams({ refresh });
    const storyParams = new URLSearchParams(common);
    storyParams.set('limit', '6');
    storyParams.set('includeArticles', '2');
    storyParams.set('minSourceCount', String(state.minSourceCount));

    const trendParams = new URLSearchParams(common);
    trendParams.set('limit', '8');

    const newsParams = new URLSearchParams(common);
    newsParams.set('limit', '12');

    const briefingParams = new URLSearchParams(common);
    briefingParams.set('limit', '4');

    const [health, briefing, stories, trends, news] = await Promise.all([
      fetchJson('/health'),
      fetchJson(`/api/news/briefing?${briefingParams.toString()}`),
      fetchJson(`/api/news/stories?${storyParams.toString()}`),
      fetchJson(`/api/news/trends?${trendParams.toString()}`),
      fetchJson(`/api/news?${newsParams.toString()}`),
    ]);

    state.dashboardData = { health, briefing, stories, trends, news };
    renderDashboard(state.dashboardData);
  } catch (error) {
    setErrorState(error);
  }
};

const updateAutoRefreshInterval = async (minutes, { persist = true } = {}) => {
  if (!REFRESH_INTERVAL_OPTIONS.includes(minutes)) {
    return;
  }

  const response = await fetchJson('/api/news/settings/auto-refresh', {
    method: 'PUT',
    headers: {
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      autoRefreshMinutes: minutes,
    }),
  });

  state.refreshIntervalMinutes = response.news.autoRefreshMinutes ?? minutes;

  if (persist) {
    window.localStorage.setItem(
      REFRESH_INTERVAL_STORAGE_KEY,
      String(state.refreshIntervalMinutes),
    );
  }

  if (!state.dashboardData) {
    await loadDashboard();
    return;
  }

  state.dashboardData.health = {
    ...state.dashboardData.health,
    timestamp: new Date().toISOString(),
    news: {
      ...state.dashboardData.health.news,
      ...response.news,
    },
  };

  renderDashboard(state.dashboardData);
};

const bindEvents = () => {
  elements.filterForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    state.q = elements.queryInput.value.trim();
    state.hours = Number(elements.hoursSelect.value);
    state.minSourceCount = Number(elements.minSourcesSelect.value);
    await loadDashboard();
  });

  elements.refreshButton.addEventListener('click', async () => {
    state.q = elements.queryInput.value.trim();
    state.hours = Number(elements.hoursSelect.value);
    state.minSourceCount = Number(elements.minSourcesSelect.value);
    await loadDashboard({ refresh: true });
  });

  elements.resetButton.addEventListener('click', async () => {
    state.q = '';
    state.hours = 24;
    state.minSourceCount = 1;
    state.categories.clear();
    state.sources.clear();

    elements.queryInput.value = '';
    elements.hoursSelect.value = '24';
    elements.minSourcesSelect.value = '1';

    renderCategoryPills();
    renderSources();
    await loadDashboard();
  });

  elements.refreshIntervalSelect.addEventListener('change', async () => {
    const minutes = Number(elements.refreshIntervalSelect.value);

    try {
      await updateAutoRefreshInterval(minutes);
    } catch (error) {
      setErrorState(error);
    }
  });
};

const init = async () => {
  renderCategoryPills();
  bindEvents();
  await loadSourceList();
  await loadDashboard();

  const preferredRefreshInterval = readStoredRefreshInterval();
  if (
    preferredRefreshInterval &&
    preferredRefreshInterval !== state.refreshIntervalMinutes
  ) {
    await updateAutoRefreshInterval(preferredRefreshInterval, {
      persist: false,
    });
  }
};

void init();
