# AGENTS.md

## Проект

`tokenbook` — npm-пакет для документации дизайн-токенов DTCG 2025.10. Собирает статический сайт, встраивается в Next.js и поддерживает локальную правку, аудит, файлы для ИИ и MCP.

- Node.js ≥22.22.0, TypeScript, ESM. `tsc` собирает файлы по отдельности, чтобы сохранить `'use client'`.
- Next.js App Router ≥16.4.6, React и React DOM 19.2+ в пределах 19 — peer-зависимости.
- UI использует `@prosazhin/pbcomponents`, Tailwind 4 и тему `@prosazhin/pbstyles`. CSS собирается из `src/styles/index.css` в `dist/tokenbook.css`.

## Точки входа

- `src/index.ts` — публичный API `tokenbook`. `src/next/index.tsx` — `tokenbook/next` и `createTokenbook()`, который возвращает страницы, layout, метаданные и обработчики для файлов контекста, поиска, правки и MCP. Стили доступны как `tokenbook/css`.
- `bin/tokenbook.mjs` — CLI. `dev` запускает Next.js из `.tokenbook/dev/` с правкой, настройками и помощью. `build` экспортирует статический сайт из временной папки `.tokenbook/build/run-*` в каталог из `output`, `--out` или `tokenbook-static/`. `start` отдаёт готовый сайт и HTTP MCP, если он включён. `bin/site-publication.mjs` заменяет результат сборки и восстанавливает сайт после прерванной публикации.
- `tokenbook init` в терминале обычно открывает настройку на сайте. `--terminal` включает терминальный мастер из `bin/init-wizard.mjs`. `--wizard` тоже работает и позволяет подать ответы через stdin в тестах. `--yes` и запуск без TTY и без флага мастера используют стандартные ответы.
- `src/core/init.ts` создаёт конфиг, стартовые токены, темы, стили и правило. `--github` добавляет workflow проекта для GitHub Pages с установкой текущей версии `tokenbook`. `src/core/onboarding.ts` и `src/ui/Onboarding.tsx` ведут настройку на сайте, подключение готовых токенов и извлечение значений из кода.

## Ядро

- `src/core/token-sources.ts` читает конфиг и файлы токенов, собирает базу и темы. `src/core/normalize.ts` нормализует значения. `src/core/token-document.ts` раскрывает наследование и ссылки DTCG. Загрузчик, проверка и редактор используют эту логику.
- `src/core/load.ts` собирает модель сайта. Типы модели и флаги функций описаны в `src/core/types.ts` и `src/core/features.ts`.
- `src/core/check.ts`, `src/core/audit.ts`, `src/core/contrast.ts`, `src/core/scan.ts` — проверка токенов, аудит, контраст и поиск использования в коде. `src/core/usage.ts` формирует примеры использования токенов в CSS.
- `src/core/import.ts` планирует и подключает импорт. Преобразования CSS, Tokens Studio и Figma Variables лежат в `src/core/import-css.ts`, `src/core/tokens-studio.ts` и `src/core/figma-variables.ts`. `src/core/env.ts` читает окружение, `.env` и `.env.local` для `FIGMA_TOKEN`. Ключ файла Figma хранится в `.tokenbook/figma.json` рядом с конфигом.
- `src/core/edit.ts`, `src/core/json-edit.ts`, `src/core/token-input.ts` — запись файлов проекта, точечная правка JSON с сохранением форматирования и преобразование значений для полей ввода. `src/core/settings.ts` читает и сохраняет настройки в `tokenbook.config.json`.
- `src/core/brand.ts` читает `brand.name`, `brand.logo` и `brand.logoDark` из конфига. Относительные пути считаются от каталога конфига. Локальные изображения до 200 КиБ встраиваются в HTML. Название проекта используется по умолчанию. Фирменный знак Tokenbook в подвале рисует `src/ui/Logo.tsx`.
- `src/core/css.ts` и `src/core/native.ts` генерируют файлы по `generate` для CSS, Tailwind, SCSS, Less, SwiftUI и Android. `src/core/project-assets.ts` сохраняет стили, файлы контекста, логотипы и переводы.
- `src/core/context.ts` формирует `llms.txt`, `llms-full.txt`, `tokens.md`, `tokens.json` и `DESIGN.md` с учётом настроек публикации и скрытых токенов. `src/core/design-md.ts` отвечает за формат `DESIGN.md`. `src/core/mcp.ts` обслуживает инструменты по HTTP. Значения `mcp` в конфиге — `off` и `public`.
- `src/core/diff.ts` сравнивает наборы, `src/core/changelog.ts` читает журнал, `src/core/changelog-write.ts` готовит записи для импорта и редактора, `src/core/history.ts` собирает историю токенов. `tokenbook diff --record` записывает изменения после ручной правки. Сохранение токенов и импорт через сайт добавляют записи автоматически.
- `src/core/rules.ts`, `src/core/pages.ts`, `src/ui/markdown.ts` — привязка правил, пользовательские страницы и рендер Markdown. `src/core/search.ts` и `src/core/nearest.ts` — поиск и ближайшие значения, в том числе для MCP.

## Интерфейс

- В `src/next/model.ts` находятся кэш модели и очередь запросов редактора. Обработчики файлов сайта и запросов редактора находятся в `src/next/read-routes.ts` и `src/next/edit-route.ts`.

- `src/ui/TokensPage.tsx` показывает разделы на `/tokens`. Якорь раздела совпадает с его `id`. `AnchorMenu` подсвечивает текущий блок при прокрутке, `NavAnchors` ведёт к подразделам. `TokenTile` из `src/ui/views/shared.tsx` показывает образец, имя, значение и переменную, а `src/ui/views/` задаёт образцы по типу токена.
- `TokenDialog` и `TokenCard` открывают карточку по `?token=<id>`. Соседние токены листаются кнопками и стрелками ← →. В dev `TokenEdit` открывается по `?edit=<id>`, а `TokenCreate` — по `?new-token=1`. Правка использует `EditContext` и обработчик `editRoute`.
- `SettingsPage` собирает одну страницу настроек из `SettingsForm` и `ImportForm`. Идентификаторы блоков и порядок меню задаёт `src/ui/settings-tabs.ts`. Импорт находится внутри настроек.
- `SidebarChrome` отвечает за название, логотип и подпись «Собрано с помощью». Переключатели языка, версии и темы собраны в `SettingsSelects`. Ссылки проекта из конфига отображаются на обзоре.
- Вкладки строятся на `Pills` с `Tabs theme='pill'`. `PageTabs` хранит вкладку в `#hash`. Для кнопок-иконок используйте `Tooltip` из `pbcomponents` и `aria-label`. Кнопкам с текстом тултип не нужен. Для текстовых ссылок используйте класс `tb-link`.
- Словари ru/en лежат в `src/i18n.ts` и `src/i18n-*.ts`. Готовые переводы de, es, fr, pt и zh лежат в `src/locales/`. Пользовательские переводы загружает `src/core/translations.ts`. Помощь и чат используют `src/i18n-help.ts`, `src/i18n-assistant.ts` и переводы в `src/locales/` для всех семи языков. Ссылки на темы помощи выводят `PageHeader` и `HelpLink`.

## Правила

1. Классы Tailwind в `src/` используют префикс `tb:` и токены темы pbstyles, например `tb:text-t14`, `tb:rounded-12`, `tb:p-16` (16 px).
2. Относительные импорты внутри `src/` используют расширения `.ts` и `.tsx`. При сборке TypeScript переписывает их в `.js`.
3. `src/core/` не импортирует React и Next.js. UI получает данные через модель и обработчики. Общие модули, которые импортирует клиент, держите без зависимостей Node.js.
4. В серверном коде импортируйте из файлов `'use client'` только компоненты и типы. Иконки передавайте в `Button` из клиентских файлов.
5. Сначала используйте компоненты `@prosazhin/pbcomponents` и стили `@prosazhin/pbstyles`. Для кнопок, переключателей, полей и ссылок-меток берите подходящие `Button`, `InlineRadioGroup`, `Input`, `Field`, `Checkbox` или `Tag`.
6. Меняйте `.github/workflows/*` и `publishConfig` только по отдельной задаче. `src/version.ts` обновляет `scripts/write-version.mjs` по `package.json`.

## Публикация

- `package.json` задаёт имя, версию, публичные точки входа и список `files`. `prepack` запускает сборку. В npm-архив входят `bin/`, `dist/`, `package.json`, `README.md`, `README.ru.md` и `LICENSE`.
- `.github/workflows/ci.yml` запускается для PR в `main` и вручную. Он проверяет код, сборку, тесты, актуальность `src/version.ts` и статический пример pbstyles.
- `.github/workflows/release.yml` проверяет наличие точной версии в npm при пуше в `main` или ручном запуске на `main`. Для новой версии workflow собирает пакет, публикует его с `NPM_TOKEN` и создаёт GitHub Release с тегом `tokenbook@v<версия>`.
- `.tokenbook/`, `dist/`, `tokenbook-static*/` и `node_modules/` — локальные файлы и результаты сборки. Правила исключений хранятся в `.gitignore`.

## Тексты для людей

Этот стандарт относится к интерфейсу, помощи, мастеру, CLI и ошибкам.

1. Пишите, что человек сделает и что получит. Добавляйте технические детали, когда их нужно ввести или выбрать.
2. Одна мысль на предложение. Убирайте слова, без которых смысл сохраняется. Используйте знакомые слова и объясняйте новые термины.
3. Действие в инструкции пишите в повелительном наклонении. На кнопке называйте действие, например «Сохранить» или «Добавить правило».
4. Одинаковые вещи называйте одинаково. Заголовок должен сообщать суть. В ошибке объясните, что случилось и что делать.
5. Избегайте канцелярита, восклицаний, эмодзи, слов «пожалуйста», «просто» и «легко».
6. Обновляйте русский и английский вместе. Сохраняйте смысл, порядок и сопоставимую длину.

## Проверка перед завершением

```bash
npm run lint      # ESLint и проверка типов
npm run build
npm test          # node:test, часть тестов использует dist/
npm run example   # статическая сборка pbstyles
```

- В `examples/pbstyles/` лежит единый демонстрационный проект. Он включает темы, составные и компонентные токены, правила, страницы, журнал и пример кода для аудита. Другие сценарии тесты проверяют на небольших наборах, созданных на время прогона.
- Для визуальной проверки используйте `npm run dev:pbstyles` и порт 3000. Для сценариев поиска и карточки есть `npm run test:browser` с Playwright Chromium.
- После правок в `bin/init-wizard.mjs`, `src/core/init.ts` или текстах мастера запускайте `npm run init:try -- --terminal`. Скрипт создаёт временную папку и удаляет её после выхода. Флаг `--keep` сохраняет папку.
- При изменениях публичных точек входа или состава поставки проверяйте архив через `npm pack --dry-run`.
