# HiSi: развёртывание на другом домене

Next.js 16, React 19, TypeScript, PostgreSQL (Drizzle). Нужен Node.js 22 или новее. Интерфейс сайта полностью на казахском.

## Чего нет в репозитории

- **Ключи и пароли.** Есть только образец `.env.example`. Реальные значения передаёт владелец, лично и не через Git.
- **База данных**: ученики, курсы, уроки, доступы, настройки. В коде есть только стартовый контент (`npm run db:seed`). Реальную базу переносит владелец через `pg_dump`. В ней персональные данные, в том числе несовершеннолетних, поэтому передавать её можно только по защищённому каналу.
- **Загруженные файлы**: материалы, бонусы к урокам, PDF-книги. Сейчас они лежат в закрытом Vercel Blob.
- **Видео**: хранятся в Kinescope. Если там включено ограничение по доменам, новый домен нужно добавить.

## Переменные окружения

Полный список с пояснениями в `.env.example`. Минимум для запуска:

| Переменная | Значение |
|---|---|
| `NEXT_PUBLIC_HISTORICA_SERVER` | `1`: включает аккаунты и базу. Без неё сайт работает в демо-режиме |
| `NEXT_PUBLIC_SITE_URL` | `https://новый-домен`, без слэша в конце |
| `DATABASE_URL` | строка подключения PostgreSQL |
| `DATABASE_DRIVER` | `pg` для обычного PostgreSQL. Для Neon не задавать |
| `AUTH_SECRET` | `openssl rand -base64 33`. При переносе текущей базы оставить прежний |
| `AUTH_URL` | `https://новый-домен`, только если сайт не на Vercel |
| `AUTH_TRUST_HOST` | `true`, только если сайт не на Vercel |
| `CRON_SECRET` | любая длинная случайная строка |

`NEXT_PUBLIC_*` вшиваются при сборке: после их изменения сайт нужно собрать заново.

По желанию: `TELEGRAM_*` (подтверждение номера и выдача доступа), `MOBIZON_*` (SMS), `BLOB_READ_WRITE_TOKEN` (файлы на Vercel), `AI_FILES_DIR` (папка для файлов на своём сервере, по умолчанию `./.data/files`). Если не подключены ни Telegram, ни SMS, регистрация закрыта, вход для существующих аккаунтов работает.

## Вариант А. Свой сервер (VPS)

```bash
git clone <адрес репозитория> hisi && cd hisi
npm ci
cp .env.example .env.local      # заполнить значения
npm run db:migrate              # создать таблицы
npm run db:seed                 # стартовый контент
npm run build
npm start                       # порт 3000
```

Первый администратор: перед `db:seed` временно добавить в `.env.local` строки `ADMIN_LOGIN` и `ADMIN_PASSWORD` (не короче 10 символов), после выполнения удалить их.

Сервер:

- Держать процесс через systemd или pm2, снаружи поставить nginx с HTTPS (сайт отдаёт заголовок HSTS).
- nginx должен сам выставлять адрес клиента: по нему считаются лимиты запросов.

  ```nginx
  client_max_body_size 10m;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
  }
  ```

- Раз в сутки (сейчас в 19:05 UTC) вызывать закрытие рейтинга:

  ```bash
  curl -H "Authorization: Bearer $CRON_SECRET" https://новый-домен/api/cron/periods
  ```

- Папку `.data/files` включить в резервное копирование вместе с базой.
- Расширение `pgvector` не обязательно: без него поиск по книгам работает по тексту.

## Вариант Б. Vercel

1. Импортировать репозиторий в новый проект Vercel и добавить переменные из таблицы (без `AUTH_URL` и `AUTH_TRUST_HOST`).
2. Подключить базу Neon и закрытое хранилище Blob в разделе Storage.
3. Выполнить миграции и сид:

   ```bash
   npx vercel link
   npx vercel env run -e production -- npm run db:migrate
   npx vercel env run -e production -- npm run db:seed
   ```

4. Добавить домен в Settings → Domains и выпустить новую сборку. Ежедневный cron уже описан в `vercel.json`.

## Telegram-бот

У одного бота может быть только один сайт. Для отдельной копии нужен новый бот от @BotFather. Если перенести действующего бота, на старом сайте он перестанет работать.

- На Vercel: `SITE_URL=https://новый-домен npm run telegram`, затем новая сборка.
- На своём сервере: задать `TELEGRAM_BOT`, `TELEGRAM_TOKEN`, `TELEGRAM_SECRET` и вызвать метод Bot API `setWebhook` с параметрами `url=https://новый-домен/api/telegram`, `secret_token=<TELEGRAM_SECRET>`, `allowed_updates=["message","callback_query"]`.

## Проверка после запуска

1. Главная открывается по HTTPS, вход администратора работает, панель «Басқару» доступна.
2. Регистрация через бота доходит до конца.
3. Урок с видео Kinescope воспроизводится.
4. Материал загружается администратором и скачивается учеником.
5. QR-код на сертификате ведёт на новый домен.

Перед изменениями в коде: `npm run typecheck`, `npm run lint`, `npm test`. Подробнее о разделах сайта в [README.md](README.md) (на казахском).
