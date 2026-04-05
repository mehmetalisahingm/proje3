# U.S. Daily News Aggregator Backend

Major U.S. news kaynaklarindan RSS feed ceken, veriyi normalize eden, snapshot olarak saklayan ve ust seviye analiz endpointleri sunan bir backend.

## Neler Hazir

- New York Times, CNN, NPR, ABC News, CBS News, Fox News, CNBC ve WSJ Markets feed'lerini toplar
- Haberleri tek formata cevirir ve duplicate kayitlari temizler
- In-memory cache ve disk uzerinde kalici snapshot tutar
- Otomatik arka plan refresh ile feed'leri periyodik gunceller
- Dashboard seviyesinde Turkce ve Ingilizce arayuz destegi sunar
- Kaynak, kategori, metin ve zaman bazli filtreleme sunar
- Benzer haberleri story cluster altinda gruplar
- AI kullanmadan trend keyword ve daily briefing uretir
- Swagger dokumantasyonu ile gelir

## Kurulum

```powershell
npm install
Copy-Item .env.example .env
npm run dev
```

API varsayilan olarak `http://localhost:3000` uzerinden calisir.

- Dashboard: `http://localhost:3000/`
- Swagger: `http://localhost:3000/docs`
- Health: `http://localhost:3000/health`

Not: Turkce destek AI'sizdir. Arayuz, kategori etiketleri ve backend tarafinda uretilen briefing metinleri Turkcelesir. Kaynaklardan gelen haber basliklari ve ozetleri orijinal dilinde kalir.

## Endpointler

### `GET /api/news`

Ham ama normalize edilmis haber listesini doner.

Ornek:

```powershell
Invoke-RestMethod "http://localhost:3000/api/news?categories=politics,business&sources=nyt,cnn&hours=24&limit=20"
```

### `GET /api/news/stories`

Ayni olayla ilgili haberleri story cluster olarak toplar.

Ornek:

```powershell
Invoke-RestMethod "http://localhost:3000/api/news/stories?hours=24&minSourceCount=2&includeArticles=3"
```

### `GET /api/news/trends`

Son haber akisindan trend keyword listesi cikarir.

Ornek:

```powershell
Invoke-RestMethod "http://localhost:3000/api/news/trends?hours=24&limit=10"
```

### `GET /api/news/briefing`

AI-free gunluk briefing uretir. Lead cumlesi, one cikan story'ler, trendler ve kategori dagilimi doner.

Ornek:

```powershell
Invoke-RestMethod "http://localhost:3000/api/news/briefing?hours=24&limit=5"
```

### `GET /api/news/sources`

Konfigure edilmis kaynaklari listeler.

### `GET /health`

Cache, storage ve auto-refresh durumunu doner.

## Query Parametreleri

Ortak filtreler:

- `q`: Baslik, ozet ve anahtar kelime icinde arama yapar
- `sources`: Virgulle ayrilmis kaynak id listesi
- `categories`: Virgulle ayrilmis kategori listesi
- `hours`: Son kac saat icindeki haberler
- `from`: ISO baslangic tarihi
- `to`: ISO bitis tarihi
- `refresh`: `true` ise cache beklemeden feed'leri tekrar ceker
- `lang`: `en` veya `tr`

Liste endpointleri:

- `limit`
- `offset`

Story endpointine ozel:

- `minSourceCount`: Cluster'a girmesi icin minimum farkli kaynak sayisi
- `includeArticles`: Her cluster altinda kac haber dondurulecegi

## Ortam Degiskenleri

`.env.example` icindeki temel ayarlar:

- `HOST`
- `PORT`
- `NEWS_CACHE_TTL_MINUTES`
- `NEWS_AUTO_REFRESH_MINUTES`
- `NEWS_REQUEST_TIMEOUT_MS`
- `NEWS_REQUEST_RETRY_COUNT`
- `NEWS_MAX_ARTICLES_PER_SOURCE`
- `DEFAULT_NEWS_LIMIT`
- `NEWS_STORAGE_PATH`

## Komutlar

```powershell
npm run dev
npm run build
npm run start
npm run typecheck
npm run test
```

## Mimari

- [src/news/news-service.ts](C:\Users\mehmet\Desktop\proje3\src\news\news-service.ts): toplama, cache, persistence ve refresh
- [src/news/news-normalizer.ts](C:\Users\mehmet\Desktop\proje3\src\news\news-normalizer.ts): feed item normalize ve duplicate temizleme
- [src/news/news-analysis.ts](C:\Users\mehmet\Desktop\proje3\src\news\news-analysis.ts): clustering, trend ve briefing analizi
- [src/news/news-cache-store.ts](C:\Users\mehmet\Desktop\proje3\src\news\news-cache-store.ts): json snapshot storage
- [src/routes/news.ts](C:\Users\mehmet\Desktop\proje3\src\routes\news.ts): API endpointleri

## Sonraki Guclu Adimlar

- PostgreSQL ekleyip tum refresh ciktilarini zaman serisi olarak saklamak
- Story cluster'lara stable id ve merge history eklemek
- Kaynak agirligi ve scoring modelini gelistirmek
- LLM destekli premium briefing veya konu bazli ozet endpoint'i eklemek
