# HiSi: курс нұсқасы. Көшіру, қайтару және тексеру

Күні: 24.12.2026. Күйі: тірі сайтта. Миграция 0016 енгізілді, жаңа нұсқа `historica-platform-bohgphzu8`.

- Код: `D:\historica-dev`
- Алдыңғы нұсқа (қайтару үшін): `historica-platform-53k7awclu`, ол 0016-миграциядағы базада да жұмыс істейді
- Алдыңғы нұсқа кодының сақтық көшірмесі: `D:\historica-backup-2026-12-24`

## 1. Шығарғанда оқушыға не өзгереді

1. **Курсы ашылмаған әр оқушы тегін режимге түседі.** Миграция ешкімге курс ашпайды. Бұрын барлық сабақты көріп жүрген оқушыға тек тегін сабақ қалады, ал XP, прогресс және сертификат сақталады. Төлеген оқушылардың тізімі болса, курсты сайт жаңарған бойда ашу керек.
2. Тегін сабақ болып бірінші жарияланған сабақ белгіленеді. Оны «Видеосабақтар» бөлімінде ауыстырасың.
3. «Саяхат», «Қайталау», «Білім базасы», «Арена», «Дуэль», «Олимпиада» бірден жабылады.
4. HiSi AI тегін оқушыға аптасына 5 сұрақ береді. Курстағы оқушыда апталық шек жоқ, бірақ қазіргі күндік 10 сұрақ шегі техникалық қорғаныс ретінде қалады.
5. `/ubt` бетінде сынақ өзі құрастырылмайды. Бірінші сынақты өзің жариялағанша «Осы аптаның сынағы әлі жарияланбады» деп тұрады.
6. Бонус файлдар курстағы оқушыға ғана ашылады.

## 2. Көшіру реті

**1 және 2-қадам 24.12.2026 күні орындалды.** Миграцияға дейін де, кейін де 75 кестеде 4429 жол болды, бұрынғы дерек өзгерген жоқ. 3-қадамды әкімші орындайды. Командалар `D:\historica-dev` бумасынан іске қосылады. C: дискінде орын аз болса, алдымен `$env:npm_config_cache = 'D:\npm-cache'` деп жаз, әйтпесе Vercel құралы орнатылмай қалуы мүмкін.

1. Дерекқорды көшіру. Тек жаңа кесте мен баған қосылады, ескі код осы схемада да жұмыс істейді.

   ```powershell
   npx.cmd vercel env run -e production -- npx.cmd tsx --conditions=react-server scripts/migrate.ts
   ```

2. Жаңа нұсқаны шығару.

   ```powershell
   npx.cmd vercel deploy --prod --yes
   ```

3. Әкімші панелінде баптау:
   - «Видеосабақтар»: тегін сабақты таңдау, сабақтың мақсаты мен мұғалімін жазу, үш тегін тапсырманы белгілеу.
   - «Курс және бөлімдер»: ұсыныс мәтіні, WhatsApp не Telegram, тегін тапсырмалар жинағы, бонус шегі.
   - «Оқушылар»: төлеген оқушыға «Курсты ашу».
   - «Пайдаланушылар»: менеджерге «Менеджер» рөлін беру.
   - «Апталық сынақтар»: бірінші сынақты енгізіп, жариялау.

## 3. Қайтару

```powershell
npx.cmd vercel rollback https://historica-platform-53k7awclu-sayatbazargali11-9071s-projects.vercel.app
```

- Дерекқорды кері қайтарудың қажеті жоқ: 0016 ештеңе өшірмейді және ескі бағандарды өзгертпейді. Ескі кодтың тесттері жаңа схемада өтті.
- Осы аралықта жиналған өтінім, келісім, курс құқығы мен апталық сынақ нәтижесі базада сақталып қалады. Жаңа нұсқа қайта қосылса, олар қайта көрінеді.
- «Менеджер» рөлі берілген аккаунттың ескі кодтағы жұмысы тексерілген жоқ.

## 4. Миграция

`drizzle/0016_course_platform.sql`

- Жаңа кестелер: `courses`, `course_access`, `leads`, `lead_events`, `contact_consents`, `ai_requests`, `ai_weeks`, `ubt_weeks`, `ubt_versions`, `ubt_attempts`, `ubt_answers`, `ubt_events`.
- Бар кестелерге бос не әдепкі мәні бар бағандар және `manager` рөлі қосылады.
- Бастапқы жазба: `historica` курсы. Бірінші жарияланған сабақ тегін деп белгіленеді.
- Тексеру: жергілікті базаның көшірмесінде 74 кесте, 1528 жол. Бұрынғы бағандардың бірі де өзгермеді, екінші рет іске қосқанда ештеңе қайталанбады.

## 5. Баптаулар

Жаңа орта айнымалысы керек емес. Бәрі әкімші панелінде, «Курс және бөлімдер» бетінде:

| Баптау | Әдепкі мәні |
|---|---|
| Алты бөлім | бәрі жабық, әрқайсысы өз қосқышымен ашылады |
| HiSi AI, тегін оқушыға аптасына | 5, дүйсенбі 00:00-де жаңарады (Алматы) |
| Бір бонус файл | бұрын 10 МБ, енді 30 МБ (10 + 20), 1–100 МБ аралығында өзгереді |
| Тегін ойын тапсырмалары | 29 тапсырма, тізімнен белгілейсің |
| WhatsApp, Telegram | бос, толтырылғанша сілтеме шықпайды |

**Бөлімді қайта қосу:** `/admin` → «Курс және бөлімдер» → керек бөлімнің қосқышы. Бірден сақталады, басқаларына әсер етпейді.

## 6. Тексерілгені

Бәрі жергілікті компьютерде, жасанды деректермен.

- Автоматты тест: 206, бәрі өтті. `tsc`, `eslint` және build қатесіз.
- Клиентке баратын 145 файлдан 155 сұрақ пен түсіндірменің бірі де табылмады.
- Көлденең жылжу: негізгі 14 бет 320, 360, 430, 768 px енінде, негізгі беттер 390 және 1440 px енінде тексерілді, жылжу жоқ.

| Сценарий | Нәтиже |
|---|---|
| Қонақ сабақ таңдайды, тіркелген соң сол сабақ ашылады | сілтеме мен тіркелу бөлек-бөлек өтті, тіркелу жасанды SMS-пен |
| Жабық сабаққа тікелей сұрау | 402, видео сілтемесі берілмейді |
| Видеоны соңына жылжыту | 3% ғана есептелді, тапсырма жабық қалды |
| 5-ші және 6-шы AI сұрағы қатар, апта ауысуы | біреуі ғана өтеді, келесі аптада қайта ашылады |
| Курс ашу, мерзімі біту, тоқтату | құқық бірден өзгереді, прогресс сақталады |
| Келісімді қайтару | нөмір, қоңырау, кезек және экспорт бірден жабылады |
| Өтінімді қайталау | қатар жіберілген үш сұрау бір өтінім болып қалды |
| Сынақ мерзімі, интернет үзілуі, қолмен тексеру | жауап сақталады, техникалық оқиға бөлек жазылады |
| Бір әрекетке бір сертификат | расталды |
| PDF 0°, 90°, 180°, 270° | HiSi AI мен бонус терезесінде төртеуі де тік тұр |
| Бонус шегі және одан 1 байт артық файл | шектегісі өтеді, артығы қабылданбайды |
| Алты бөлімді бөлек қосу | тестте алтауы, браузерде «Олимпиада» қосылып-жабылды |

## 7. Тексерілмегені

- Нақты iPhone-дағы Safari және нақты Android телефоны. Телефон өлшемі компьютердегі Edge браузерінде көрілді.
- Kinescope видеосының жаңа есептегішпен тірі сайттағы жұмысы. Жергілікті тест өз видео файлдарымызбен өтті.
- HiSi AI-дың нағыз Claude жауабы. Шек пен дереккөздер жасанды жауаппен тексерілді.
- 30 МБ файлды тірі қоймаға жүктеу.
- Telegram бот арқылы нағыз тіркелу.

## 8. Менің шешімдерім

- Курсқа қосылмаған өтінім де қабылданады, қоңырауға келісім міндетті емес. Ондай карточкада нөмір көрінбейді.
- Телефоны расталмаған ескі аккаунт өтінім бере алады, карточкада «расталған нөмір жоқ» деп тұрады.
- Апталық 5 сұраққа чат, кітаптан іздеу және AI тесті бірге кіреді. Амандасу, қате және «кітапта жоқ» деген жауап есептелмейді.
- HiSi AI-да файлмен бірге сурет қосу да алынды.
- Сынақ «Тексерілуде» күйіне үш не одан көп белгіде, қатар ашылған сессияда не тым жылдам жауапта түседі. Интернет үзілуі белгіге саналмайды.
- Төменгі мәзір ойын мен сынақ жүріп жатқанда ғана жасырылады.
- Деректі сақтау мерзімі: қолданыстағы саясатта нақты мерзім жоқ, сондықтан автоматты өшіру қосылмады.

## 9. Өзгерген файлдар

### Жаңа: 52

- `drizzle/0016_course_platform.sql`
- `drizzle/meta/0016_snapshot.json`
- `src/admin/cards.tsx`
- `src/admin/course.tsx`
- `src/admin/funnel.tsx`
- `src/admin/kit.tsx`
- `src/admin/sales.tsx`
- `src/admin/students.tsx`
- `src/admin/weekly.tsx`
- `src/app/api/admin/certs/route.ts`
- `src/app/api/admin/course/route.ts`
- `src/app/api/admin/leads/route.ts`
- `src/app/api/admin/students/route.ts`
- `src/app/api/admin/weekly/[id]/route.ts`
- `src/app/api/admin/weekly/route.ts`
- `src/app/api/course/route.ts`
- `src/app/api/weekly/[id]/route.ts`
- `src/app/api/weekly/route.ts`
- `src/components/course.tsx`
- `src/content/base.ts`
- `src/content/local.ts`
- `src/content/none.ts`
- `src/lessons/cards.tsx`
- `src/lib/ai/fit.ts`
- `src/lib/course.ts`
- `src/lib/free.ts`
- `src/lib/games.ts`
- `src/lib/kz.ts`
- `src/lib/next.ts`
- `src/lib/report.ts`
- `src/lib/sections.ts`
- `src/lib/source.ts`
- `src/lib/use-course.ts`
- `src/lib/use-sections.ts`
- `src/lib/week.ts`
- `src/lib/weekly.ts`
- `src/screens/exam.tsx`
- `src/screens/weekly.tsx`
- `src/server/access.ts`
- `src/server/ai/quota.ts`
- `src/server/course.ts`
- `src/server/leads.ts`
- `src/server/report.ts`
- `src/server/sales.ts`
- `src/server/settings.ts`
- `src/server/weekly.ts`
- `tests/course.test.ts`
- `tests/migrate.test.ts`
- `tests/pdf.test.ts`
- `tests/quota.test.ts`
- `tests/sales.test.ts`
- `tests/weekly.test.ts`

### Өзгерген: 114

- `drizzle/meta/_journal.json`
- `next.config.ts`
- `package.json`
- `README.md`
- `src/admin/ai.tsx`
- `src/admin/bonus.tsx`
- `src/admin/duel.tsx`
- `src/admin/game-fields.tsx`
- `src/admin/olympiad.tsx`
- `src/admin/videos.tsx`
- `src/ai/composer.tsx`
- `src/ai/home.tsx`
- `src/ai/kit.tsx`
- `src/ai/message.tsx`
- `src/ai/panels.tsx`
- `src/ai/quiz.tsx`
- `src/ai/sidebar.tsx`
- `src/ai/viewer.tsx`
- `src/app/(app)/ubt/[section]/[[...topic]]/page.tsx`
- `src/app/(app)/ubt/page.tsx`
- `src/app/api/admin/analytics/route.ts`
- `src/app/api/admin/users/route.ts`
- `src/app/api/admin/videos/route.ts`
- `src/app/api/ai/chat/route.ts`
- `src/app/api/ai/status/route.ts`
- `src/app/api/arena/[code]/route.ts`
- `src/app/api/arena/route.ts`
- `src/app/api/cards/[id]/route.ts`
- `src/app/api/cards/route.ts`
- `src/app/api/content/route.ts`
- `src/app/api/duel/[id]/route.ts`
- `src/app/api/duel/invite/[code]/route.ts`
- `src/app/api/duel/route.ts`
- `src/app/api/notifications/route.ts`
- `src/app/api/olympiad/[id]/route.ts`
- `src/app/api/olympiad/route.ts`
- `src/app/api/rating/route.ts`
- `src/app/api/sessions/route.ts`
- `src/app/api/ubt/cert/route.ts`
- `src/app/api/videos/c/[id]/cover/route.ts`
- `src/app/api/videos/route.ts`
- `src/app/api/videos/v/[id]/cover/route.ts`
- `src/app/api/videos/v/[id]/route.ts`
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/app/manifest.ts`
- `src/app/privacy/page.tsx`
- `src/components/ai-explain.tsx`
- `src/components/ai-landing.tsx`
- `src/components/cards.tsx`
- `src/components/corner-eagle.tsx`
- `src/components/demo-window.tsx`
- `src/components/kinescope.tsx`
- `src/components/shell.tsx`
- `src/components/ui/button.tsx`
- `src/components/ui/form.tsx`
- `src/components/youtube.tsx`
- `src/content/extra.ts`
- `src/games/player.tsx`
- `src/games/views.tsx`
- `src/lessons/bonus.tsx`
- `src/lessons/quiz.tsx`
- `src/lib/ai/client.ts`
- `src/lib/ai/pdf.ts`
- `src/lib/ai/types.ts`
- `src/lib/arena.ts`
- `src/lib/cert.ts`
- `src/lib/consent.ts`
- `src/lib/duel-client.ts`
- `src/lib/engine.ts`
- `src/lib/nav.tsx`
- `src/lib/progress.ts`
- `src/lib/remote.ts`
- `src/lib/store.ts`
- `src/lib/video-client.ts`
- `src/lib/videos.ts`
- `src/screens/admin.tsx`
- `src/screens/ai.tsx`
- `src/screens/arena.tsx`
- `src/screens/cert.tsx`
- `src/screens/dashboard.tsx`
- `src/screens/landing.tsx`
- `src/screens/login.tsx`
- `src/screens/not-found.tsx`
- `src/screens/olympiad.tsx`
- `src/screens/play.tsx`
- `src/screens/profile.tsx`
- `src/screens/rating.tsx`
- `src/screens/shop.tsx`
- `src/screens/ubt.tsx`
- `src/screens/videos.tsx`
- `src/server/ai/chat.ts`
- `src/server/ai/docs.ts`
- `src/server/ai/quiz.ts`
- `src/server/ai/search.ts`
- `src/server/ai/store.ts`
- `src/server/arena.ts`
- `src/server/auth.ts`
- `src/server/bonus.ts`
- `src/server/cert.ts`
- `src/server/content.ts`
- `src/server/db/schema.ts`
- `src/server/duel.ts`
- `src/server/progress.ts`
- `src/server/rating.ts`
- `src/server/signup.ts`
- `src/server/users.ts`
- `src/server/videos.ts`
- `tests/ai.test.ts`
- `tests/cert.test.ts`
- `tests/reset.test.ts`
- `tests/server.test.ts`
- `tests/signup.test.ts`
- `tests/video.test.ts`

Бұдан бөлек `.env.example` пен демо нұсқаның `artifact/` бумасы осы кодқа сәйкестендірілді.

### Өшірілген: 2

- `src/components/dock.tsx` (ешқайда қолданылмаған, көшірмесі сақтық бумасында)
- `src/components/road.tsx` (ешқайда қолданылмаған, көшірмесі сақтық бумасында)
