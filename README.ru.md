# tokenbook

[![npm version](https://img.shields.io/npm/v/tokenbook)](https://www.npmjs.com/package/tokenbook)
[![npm downloads](https://img.shields.io/npm/dm/tokenbook)](https://www.npmjs.com/package/tokenbook)
[![node](https://img.shields.io/badge/Node.js-22.22.0%2B-339933)](https://nodejs.org/)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[English](https://github.com/prosazhin/tokenbook/blob/main/README.md) · **Русский**

Tokenbook собирает сайт с документацией дизайн-токенов. Подключите файлы [DTCG 2025.10](https://www.designtokens.org/tr/2025.10/format/), настройте темы и опубликуйте статический сайт или встройте документацию в Next.js.

[Пример](#пример) · [npm](https://www.npmjs.com/package/tokenbook) · [Релизы](https://github.com/prosazhin/tokenbook/releases)

## Содержание

- [Возможности](#возможности)
- [Установка](#установка)
- [Быстрый старт](#быстрый-старт)
- [Настройка](#настройка)
- [Команды](#команды)
- [Публикация сайта](#публикация-сайта)
- [Контекст для ИИ](#контекст-для-ии)
- [Next.js App Router](#nextjs-app-router)
- [Пример](#пример)
- [Разработка](#разработка)
- [Связанные проекты](#связанные-проекты)
- [Автор](#автор)
- [Лицензия](#лицензия)

## Возможности

- **Каталог токенов.** Образцы цветов, типографики, размеров и других значений. Поиск по имени и значению, карточки с цепочками ссылок и сравнением тем.
- **Правила и страницы.** Добавляйте Markdown к разделу, группе или токену. Правьте токены, правила и настройки на локальном сайте.
- **Проверка и аудит.** Проверяйте типы и ссылки, контраст, шкалы и использование токенов в коде. Записывайте изменения в журнал.
- **Импорт и экспорт.** Импортируйте Tokens Studio, Figma Variables, CSS и YAML. Собирайте файлы для CSS, Tailwind 4, SCSS, Less, SwiftUI и Android.
- **Контекст для ИИ.** Публикуйте файлы с токенами и правилами. Подключайте MCP, чтобы агент мог искать токены и проверять контраст.

## Установка

Нужны Node.js 22.22.0 или новее и Next.js 16.4.6 или новее. Для React и React DOM нужна версия от 19.2 в пределах 19-й ветки.

```bash
npm install tokenbook next react react-dom
```

## Быстрый старт

```bash
npx tokenbook init
```

В терминале мастер создаст стартовые файлы и откроет настройку в браузере. Если токены уже есть, подключите их в настройках сайта или укажите пути в `tokenbook.config.json`. Для вопросов в терминале добавьте `--terminal`, для стандартных ответов — `--yes`.

```bash
npx tokenbook dev     # открыть локальный сайт с правкой
npx tokenbook check   # проверить токены
npx tokenbook build   # собрать сайт в tokenbook-static/
```

## Настройка

Пути в `tokenbook.config.json` отсчитываются от папки с конфигом.

```json
{
  "title": "Дизайн-система",
  "locale": "ru",
  "source": ["tokens/*.json"],
  "themes": {
    "light": ["tokens/themes/light.json"],
    "dark": ["tokens/themes/dark.json"]
  },
  "generate": [{ "format": "css", "path": "styles/tokens.css" }]
}
```

| Параметр                                     | Что настраивает                                                |
| -------------------------------------------- | -------------------------------------------------------------- |
| `source`, `themes`                           | Базовые файлы и переопределения по темам                       |
| `sections`, `views`                          | Состав, порядок и вид разделов на странице токенов             |
| `locale`, `locales`, `translations`          | Язык по умолчанию, список языков и свои переводы               |
| `title`, `brand`, `links`                    | Название и логотип в меню, ссылки на обзоре                    |
| `pages`, `rules`, `changelog`                | Страницы, правила и журнал изменений                           |
| `contrast`, `themeSurface`, `audit`, `usage` | Пары для проверки контраста, фон тем, проверки и папки с кодом |
| `code`, `generate`                           | Имена токенов в коде и пути для сгенерированных стилей         |
| `publish`, `site`, `card`                    | Публикация страниц и видимость блоков сайта и карточки         |
| `context`, `designMd`, `mcp`, `mcpTools`     | Файлы для ИИ и инструменты MCP                                 |
| `css`, `output`, `basePath`, `versions`      | Дополнительные стили, папка сборки и адреса версий сайта       |

Все токены собраны на `/tokens/`. Прямая ссылка на карточку выглядит так: `/tokens/?token=color.text.primary`. В файлах токенов можно ссылаться на целый токен через `{color.text.primary}` или `$ref`. JSON Pointer также позволяет брать отдельные поля значения. `$extends` наследует группу, а локальные токены переопределяют унаследованные. Ссылки раскрываются отдельно для каждой темы.

В `tokenbook dev` на странице «Токены» можно создать токен. Укажите путь, тип, файл и значение. Чтобы изменить или удалить токен, откройте его редактор. Удаление убирает определения из базовых файлов и тем. Если на токен ссылаются другие токены, сначала замените ссылки. Унаследованные значения меняйте в исходной группе.

Чтобы добавить страницу, положите Markdown-файл в `pages/`. Общие правила храните в `rules/index.md`, правила для токена — в `rules/<id токена>.md`. Ссылка вида `{color.text.primary}` в Markdown открывает карточку токена. Примеры структуры есть в [страницах pbstyles](examples/pbstyles/pages).

Откройте «Настройки» и «Помощь» в `tokenbook dev`, чтобы изменить параметры и посмотреть примеры. Типы всех полей есть в [`TokenbookConfig`](src/core/types.ts).

## Команды

| Команда                               | Что делает                                                                    |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| `init`                                | Создаёт стартовые файлы и открывает настройку проекта                         |
| `dev`                                 | Запускает локальный сайт с правкой                                            |
| `check --strict`                      | Проверяет токены и конфиг. С `--strict` предупреждения тоже дают код выхода 1 |
| `audit`                               | Проверяет контраст, шкалы, сетку и другие свойства токенов                    |
| `usage ./src`                         | Ищет CSS-переменные токенов и совпадающие значения в коде                     |
| `import <формат> <путь> --out tokens` | Переводит `tokens-studio`, `figma-variables`, `css` или `yaml` в JSON DTCG    |
| `diff --git HEAD`                     | Показывает изменения токенов. `--record` добавляет их в журнал                |
| `build`                               | Собирает статический сайт                                                     |
| `start --port 8080`                   | Запускает собранный сайт и MCP на Node.js                                     |
| `context --out public/tokens`         | Записывает файлы для ИИ                                                       |
| `mcp --port 3100`                     | Запускает пробный MCP-сервер на localhost                                     |

Запускайте команды через `npx tokenbook <команда>`. Полный список флагов доступен в `npx tokenbook --help`. Свой конфиг можно указать через `--config путь/к/файлу.json`.

## Публикация сайта

Загрузите папку `tokenbook-static/` на статический хостинг. Если сайт расположен по адресу вроде `/docs/`, задайте `basePath: "/docs"` в конфиге или передайте `--base-path /docs` при сборке.

Для нового проекта на GitHub Pages запустите `npx tokenbook init --github`. Мастер создаст `.github/workflows/tokenbook.yml` и задаст `basePath` по имени папки. Если имя папки отличается от имени репозитория, поправьте `basePath`. В GitHub выберите **Settings → Pages → Source → GitHub Actions**. Шаблон проверяет токены и собирает сайт с `--no-mcp`. Workflow закрепляет версию Tokenbook из команды `init`.

Для ограничения доступа к сайту используйте настройки хостинга. Через `publish` и `sections[].hidden` можно выбрать содержимое публичной сборки.

## Контекст для ИИ

По умолчанию статическая сборка содержит `llms.txt`, `llms-full.txt`, `tokens.md`, `tokens.json` и `DESIGN.md`. Возьмите ссылки на странице «Контекст для ИИ» или сохраните копии через `npx tokenbook context`.

Для поиска по токенам из агента запустите сайт на хостинге с Node.js:

```bash
npx tokenbook build
npx tokenbook start --port 8080
```

Подключите адрес `https://ваш-домен/mcp` в клиенте с поддержкой MCP по HTTP. Список инструментов и настройки подключения есть на странице «Контекст для ИИ». Ключ `"mcp": "off"` отключает сервер.

## Next.js App Router

Смонтируйте документацию в существующем приложении:

```tsx
// app/docs/[[...slug]]/page.tsx
import { createTokenbook } from 'tokenbook/next';

const tokenbook = createTokenbook({
  config: 'tokenbook.config.json',
  route: '/docs',
});

export const generateStaticParams = tokenbook.generateStaticParams;
export const generateMetadata = tokenbook.generateMetadata;
export default tokenbook.Page;
```

Стили подключаются автоматически. При необходимости вынесите `createTokenbook()` в общий модуль и используйте `tokenbook.NotFound` в `not-found.tsx`, а `tokenbook.contextRoute('llms.txt')` — в обработчике `GET` файла `llms.txt/route.ts`. Передайте `contextUrl: '/docs'`, чтобы на странице «Контекст для ИИ» появились ссылки на подключённые файлы.

Если у приложения есть `basePath`, передайте его в `createTokenbook`. Для рендера по запросу с `output: 'standalone'` включите конфиг, файлы токенов, правил и страниц в `outputFileTracingIncludes`.

## Пример

[Пример pbstyles](examples/pbstyles) собирает весь сценарий в одном проекте. В нём есть светлая и тёмная темы, токены компонентов, страницы и правила на Markdown, журнал изменений и код для аудита использования.

```bash
npm run dev:pbstyles
npm run example
```

Откройте страницы «Как устроен пример» и «Правка, импорт и публикация». Они покажут, как проверять карточки токенов, пользоваться поиском, генерировать стили во всех шести форматах, импортировать тему из CSS и подключать MCP.

## Разработка

```bash
npm ci
npm run lint
npm run build
npm test
npm run example
```

`npm run example` собирает сайт pbstyles в `tokenbook-static/`. `npm run init:try` запускает мастер во временной папке.

Для браузерных тестов после сборки установите Chromium и запустите проверку поиска и карточки токена.

```bash
npx playwright install --only-shell chromium
npm run test:browser
```

Как сообщить об ошибке или открыть pull request, описано в [руководстве для участников](https://github.com/prosazhin/tokenbook/blob/main/CONTRIBUTING.md).

## Связанные проекты

- [pbstyles](https://github.com/prosazhin/pbstyles) — базовые стили и токены.
- [pbcomponents](https://github.com/prosazhin/pbcomponents) — React-компоненты интерфейса Tokenbook.

## Автор

[Евгений Сажин](https://prosazhin.dev/)

## Лицензия

[MIT](LICENSE). У примера pbstyles своя [лицензия MIT](examples/pbstyles/LICENSE).
