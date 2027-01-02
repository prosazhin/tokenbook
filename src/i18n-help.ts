import de from './locales/help-de.ts';
import es from './locales/help-es.ts';
import fr from './locales/help-fr.ts';
import pt from './locales/help-pt.ts';
import zh from './locales/help-zh.ts';
import type { Locale } from './core/types.ts';

// Тексты раздела «Помощь» (только `tokenbook dev`): отдельно от i18n.ts и i18n-edit.ts, чтобы не попадать в статичный сайт
// и в шаблон перевода.
// Писать в инфостиле (см. AGENTS.md): коротко, по делу, без технических подробностей.

/** Темы помощи: якоря на одной странице, `/help#<id>`. */
export const HELP_TOPICS = ['start', 'tokens', 'rules', 'audit', 'ai', 'settings'] as const;
export type HelpTopicId = (typeof HELP_TOPICS)[number];

export interface HelpBlock {
  /** Якорь: на блок можно сослаться из любого места, `/help#audit-cvd`. */
  id: string;
  related?: { topic: HelpTopicId; block: string; label: string };
  title: string;
  /** Абзацы; `код` в обратных кавычках. */
  text?: string[];
  /** Шаги по порядку. */
  steps?: string[];
  /** Список без порядка. */
  list?: string[];
  /** Пример файла или команды. */
  code?: string;
}

export interface HelpTopic {
  title: string;
  lead: string;
  blocks: HelpBlock[];
}

const builtIn = {
  ru: {
    title: 'Помощь',
    breadcrumbs: 'Вы здесь',
    topicsLabel: 'Темы помощи',
    link: 'Справка',
    openFull: 'Открыть в разделе «Помощь»',
    onThisPage: 'На этой странице',
    topics: {
      start: {
        title: 'Начало',
        lead: 'Запустите Tokenbook в папке проекта и выберите источник токенов.',
        blocks: [
          {
            id: 'run',
            title: 'Первый запуск',
            steps: [
              'Чтобы сохранить зависимости приложения, выполните `npm install --prefix .tokenbook tokenbook`. В командах ниже заменяйте `npx tokenbook` на `npx --prefix .tokenbook tokenbook`.',
              'Если в проекте ещё нет `tokenbook.config.json`, запустите `npx --prefix .tokenbook tokenbook init`. Откройте адрес из терминала и выберите язык и источник токенов. Для настройки в терминале добавьте `--terminal`.',
              'Если конфиг уже есть, выполните `npx --prefix .tokenbook tokenbook dev`. Откройте адрес из терминала. По умолчанию это `http://localhost:3000`.',
            ],
          },
          {
            id: 'sources',
            title: 'Как выбрать источник токенов',
            list: [
              'Выберите «Стартовый набор». Укажите цвет в HEX и решите, нужна ли тёмная тема. Если появится кнопка «Создать набор», нажмите её.',
              'Откройте «Файлы проекта». Выберите найденные файлы или введите путь, например `design/*.json`. Выберите нужные темы из `design/themes/`. Нажмите «Подключить». Tokenbook удалит неизменённые файлы стартового набора.',
              'В «Figma или Tokens Studio» проверьте результат импорта и нажмите «Записать файлы». Если записали их отдельно, подключите через «Файлы проекта».',
              'Выберите «Стили в коде». Укажите папки и нажмите «Найти значения». Проверьте список. Нажмите «Создать токены», чтобы записать значения в `tokens/extracted.json`.',
            ],
            related: {
              topic: 'tokens',
              block: 'import',
              label: 'Как проверить и записать файлы при импорте',
            },
          },
          {
            id: 'folders',
            title: 'Где хранятся данные',
            list: [
              '`tokenbook.config.json` задаёт настройки и пути. Указывайте пути от папки с этим файлом.',
              '`tokens/` содержит исходные токены. В стартовом проекте файлы тем лежат в `tokens/themes/`.',
              '`rules/` хранит правила, `pages/` — страницы в Markdown, `tokenbook-changes/` — историю изменений.',
            ],
          },
          {
            id: 'result',
            title: 'Как найти токен',
            text: [
              'Нажмите `/`, Ctrl+K или ⌘K. Введите имя, CSS-переменную или значение. Если точного цвета или размера нет, посмотрите ближайшие варианты.',
              'Выберите результат стрелками и нажмите Enter. В каталоге нажмите на плитку, чтобы открыть карточку.',
              'Сравните значения по темам и скопируйте код из карточки. Клавиши ← и → открывают соседние карточки. Escape закрывает карточку.',
            ],
          },
          {
            id: 'edit',
            title: 'Как опубликовать правки',
            text: [
              'В режиме `dev` редактор сохраняет изменения в файлах проекта. Проверьте их в Git.',
              'Выполните `npx tokenbook build` и загрузите содержимое `tokenbook-static/` на хостинг. На опубликованном сайте редактор недоступен.',
            ],
          },
        ],
      },
      tokens: {
        title: 'Токены',
        lead: 'Добавляйте токены в редакторе, подключайте JSON-файлы или импортируйте исходники.',
        blocks: [
          {
            id: 'manage',
            title: 'Как создать, изменить или удалить токен',
            text: [
              'На странице «Токены» нажмите «Создать токен». Укажите путь, например `space.card.gap`, тип, файл и значение.',
              'Для правки откройте карточку и нажмите «Редактировать». Базовое значение действует во всех темах, где у токена нет своего значения.',
              'При переименовании Tokenbook обновит ссылки в токенах и правилах. Проверьте старое имя в коде проекта.',
              'Перед удалением проверьте входящие ссылки. Например, если `legacyFill` ссылается на `fill`, сначала измените ссылку в `legacyFill`. Обновите правила и страницы. Кнопка «Удалить токен» удаляет токен из базы и всех тем.',
            ],
          },
          {
            id: 'format',
            title: 'Формат токенов',
            text: [
              'Используйте JSON по DTCG 2025.10. Запишите значение в `$value`. Укажите `$type` у токена или один раз для всей группы.',
            ],
            code: `{
  "color": {
    "$type": "color",
    "blue": {
      "600": {
        "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] }
      }
    }
  }
}`,
          },
          {
            id: 'where',
            title: 'Как подключить JSON',
            text: [
              'Откройте `tokenbook.config.json` и добавьте путь к файлу в `source`. Шаблон `tokens/*.json` подключает все JSON-файлы в папке `tokens/`, кроме вложенных папок.',
              'Файлы с переопределениями подключайте отдельно в `themes`. Проверьте результат командой `npx tokenbook check`.',
            ],
          },
          {
            id: 'refs',
            title: 'Как сослаться на другой токен',
            text: [
              'Укажите в `$value` путь в фигурных скобках, например `{color.blue.600}`. Если цвет меняется в тёмной теме, токен по ссылке тоже меняется.',
              'Чтобы взять одно поле значения, используйте `$ref` с JSON Pointer. Чтобы унаследовать группу, используйте `$extends`. Унаследованные значения меняйте в исходной группе.',
            ],
          },
          {
            id: 'themes',
            title: 'Как добавить тему',
            text: [
              'Создайте файл с теми же путями токенов, что в базовом наборе. Укажите только значения, которые меняются в этой теме.',
              'Откройте «Настройки → Оформление → Темы». Нажмите «Добавить тему», укажите имя и путь к файлу. Сохраните настройки и сравните значения в карточке токена.',
            ],
          },
          {
            id: 'foreign',
            title: 'Совместимость форматов',
            text: [
              'Tokenbook читает файлы Style Dictionary с `value` и `type`, а также значения вроде `#2563eb` и `16px`. Команда `check` проверяет соответствие DTCG и может сообщить об этих записях.',
              'Для плоских ключей вроде `button-primary-hover` задайте в конфиге `"nameSeparator": "-"`. На сайте токен попадёт в группу, а его CSS-переменная сохранит имя.',
            ],
          },
          {
            id: 'import',
            title: 'Как импортировать токены',
            steps: [
              'В «Настройках» откройте «Импорт». Выберите формат, загрузите файл или вставьте его содержимое. Нажмите «Показать результат». Для прямого импорта нажмите «Получить из Figma».',
              'Если сменили папку, нажмите «Обновить результат». Проверьте, какие файлы Tokenbook создаст, а какие пропустит. Существующие файлы останутся без изменений.',
              'Чтобы добавить файлы и темы в конфиг, оставьте «Подключить к проекту» включённым. Для отдельной копии выберите новую папку и выключите эту опцию.',
              'Нажмите «Записать файлы». Проверьте результат и путь к файлам.',
            ],
          },
          {
            id: 'check',
            title: 'Как проверить изменения',
            text: [
              'Запустите `npx tokenbook check`. В отчёте найдите путь к файлу и имя токена. Исправьте тип, значение или ссылку и повторите проверку.',
              'Перед отправкой изменений выполните `npx tokenbook build --check`. Команда проверит токены и контраст, затем соберёт сайт во временной папке. Текущая сборка сохранится.',
              'Добавьте `--strict` к любой из этих команд, чтобы предупреждения о токенах тоже останавливали проверку.',
            ],
          },
        ],
      },
      rules: {
        title: 'Правила',
        lead: 'В правилах объясняйте, какие токены брать для конкретных задач.',
        blocks: [
          {
            id: 'add',
            title: 'Как добавить правило',
            text: [
              'Откройте «Правила» или нужный раздел на странице «Токены». Нажмите «Добавить правило», выберите раздел, группу или токен, напишите текст и сохраните.',
              'Чтобы добавить правило вручную, создайте Markdown-файл в `rules/`.',
            ],
          },
          {
            id: 'names',
            title: 'Имя файла',
            list: [
              '`index.md` для общих правил на обзоре.',
              '`colors.md` для раздела с ID `colors`.',
              '`color.text.md` для группы или токена с таким ID.',
            ],
          },
          {
            id: 'write',
            title: 'Что написать в правиле',
            text: [
              'Укажите, где применять токен и чем его можно заменить. Вставьте `{color.fg.default}` в текст Markdown, чтобы читатель мог открыть карточку. Внутри блока кода ссылка останется текстом.',
            ],
            code: `## Можно

- Используйте {color.bg.default} вместе с {color.fg.default}.

## Нельзя

- Не подставляйте цвет из палитры напрямую.`,
          },
          {
            id: 'pages',
            title: 'Как добавить страницу в меню',
            steps: [
              'Создайте `pages/usage.md`. Начните с заголовка `# Как пользоваться токенами`. Он появится в меню.',
              'Для ссылки на карточку укажите имя токена в фигурных скобках, например `{color.text.primary}`.',
              'Откройте «Настройки → Публикация → Страницы». Проверьте, что путь `pages/*.md` включает ваш файл. Сохраните изменения и проверьте ссылку на странице.',
            ],
          },
        ],
      },
      audit: {
        title: 'Аудит',
        lead: 'Проверьте контраст, шкалы и использование токенов в коде.',
        blocks: [
          {
            id: 'read',
            title: 'Как читать отчёт',
            list: [
              '«Нарушение» — контраст ниже порога. Исправьте пару цветов и повторите проверку.',
              '«Проверить» — посмотрите, как токен используется в интерфейсе. Если выбор осознанный, оставьте значение.',
              '«В порядке» — проверка не нашла проблем.',
            ],
          },
          {
            id: 'text',
            title: 'Контраст текста',
            text: [
              'Для уровня WCAG AA ориентируйтесь на 4.5:1 для обычного текста и 3:1 для крупного. Проверьте пару во всех темах.',
              'Tokenbook подбирает пары по именам токенов. Чтобы задать свои пары текста и фона, используйте `contrast` в конфиге.',
            ],
          },
          {
            id: 'nonText',
            title: 'Контраст границ и иконок',
            text: [
              'Проверьте, что цвет значимой границы, иконки или фокуса отличается от соседнего цвета минимум на 3:1. Посмотрите находку в той теме, где она отмечена.',
            ],
          },
          {
            id: 'apca',
            title: 'Как сравнить APCA и WCAG',
            text: [
              'Найдите пару текста и фона. Сравните оценку APCA с результатом WCAG и проверьте, для каких размеров шрифта подходит пара. Если оценки расходятся, посмотрите текст в реальном интерфейсе.',
            ],
          },
          {
            id: 'graph',
            title: 'Связи с палитрой',
            text: [
              'Посмотрите, какие цвета палитры используются через ссылки. Перед удалением цвета без ссылок проверьте, не используется ли он напрямую в коде.',
            ],
          },
          {
            id: 'cvd',
            title: 'Цвета статусов',
            text: [
              'Сравните цвета успеха, ошибки и предупреждения в симуляции дальтонизма. Если их трудно различить, добавьте подпись или значок в интерфейс.',
            ],
          },
          {
            id: 'scale',
            title: 'Шкалы цветов',
            text: [
              'Проверьте ступени, которые выбиваются из порядка по светлоте. Сравните также ступени с одинаковым номером в разных цветовых шкалах.',
            ],
          },
          {
            id: 'grid',
            title: 'Сетка и шрифт',
            text: [
              'Аудит отмечает размеры отступов вне сетки 4 px и мелкие размеры шрифта ниже 12 px. Сверьте находки с правилами вашей системы.',
            ],
          },
          {
            id: 'system',
            title: 'Состояния и темы',
            text: [
              'Проверьте пропуски в состояниях и совпадения цветов и теней между темами. Аудит также отмечает рамки фокуса тоньше 2 px и отсутствие варианта для уменьшенного движения.',
            ],
          },
          {
            id: 'usage',
            title: 'Как найти токены в коде',
            text: [
              'В «Настройках» откройте «Аудит → Использование в коде». Укажите папки относительно конфига и сохраните настройки. Для разовой проверки запустите `npx tokenbook usage ./src`.',
              'Отчёт показывает ссылки на CSS-переменные, цвета в HEX и размеры в пикселях, совпадающие с токенами. Перед удалением токена проверьте, попали ли в поиск все нужные папки.',
              'Если для `8px` отчёт предлагает `size.8`, откройте строку в коде и карточку токена. Проверьте, подходит ли он для этого свойства во всех темах.',
            ],
          },
          {
            id: 'cli',
            title: 'Проверка из терминала',
            text: [
              'Запустите `npx tokenbook audit`. При нарушениях контраста команда возвращает код 1. Для отчёта в JSON добавьте `--json`.',
            ],
          },
          {
            id: 'off',
            title: 'Как отключить проверку',
            text: [
              'Откройте «Настройки → Аудит → Проверки аудита». Выключите проверку и сохраните настройки. Команда `npx tokenbook audit` тоже пропустит её.',
            ],
          },
        ],
      },
      ai: {
        title: 'Для ИИ',
        lead: 'Подключите модель в настройках или передайте внешнему помощнику файлы контекста и доступ к MCP.',
        blocks: [
          {
            id: 'assistant',
            title: 'Как подключить ИИ-помощника',
            steps: [
              'Откройте «Настройки → Для ИИ». В карточке помощника нажмите «Подключить ИИ». В окне «Настройки ИИ» выберите компанию.',
              'Если ключа нет, нажмите «Получить ключ». Скопируйте шаблон строки из окна в `.env.local` рядом с `tokenbook.config.json`. Вставьте ключ после знака =. Исключите файл из Git. Ниже приведён пример для OpenAI.',
              'Для своего сервера задайте `AI_BASE_URL` и `AI_API_KEY` вместе. Для локального достаточно `AI_BASE_URL=http://127.0.0.1:11434/v1`.',
              'Сохраните файл и вернитесь в окно. «Ключ найден» означает, что редактор прочитал ключ. Список моделей загрузится автоматически, без данных проекта и генерации ответа.',
              'Выберите модель. Если можно менять глубину рассуждений, ползунком выберите уровень или «Авто». В этом режиме помощник подбирает уровень по задаче.',
              'Чтобы выключить рассуждения, выберите «Без рассуждений». Если этого пункта нет, попробуйте другую модель. Низкая глубина оставляет рассуждения включёнными.',
              'Нажмите «Сохранить». Выбор проекта хранится в `.tokenbook/ai.json`. Чтобы изменить его, нажмите «Настроить» в карточке.',
              'Если список недоступен, проверьте доступ и нажмите «Повторить». Сохранённая модель остаётся в списке. Доступ к каталогу не гарантирует, что модель ответит.',
              'Выключите помощника переключателем в карточке. При выключении или смене компании переписка и черновик очищаются. Ключ останется в окружении. Включите помощника тем же переключателем, чтобы вернуться к сохранённой модели и глубине рассуждений.',
            ],
            code: 'OPENAI_API_KEY=your-openai-key',
          },
          {
            id: 'assistant-chat',
            title: 'Как сменить модель в чате',
            text: [
              'Нажмите «Спросить ИИ» в правом нижнем углу редактора. Введите вопрос или выберите пример по теме страницы. Перед отправкой его можно изменить.',
              'Внизу поля ввода выберите модель той же компании. Если модель позволяет менять глубину рассуждений, выберите уровень в соседнем списке. Выбор действует со следующего сообщения. Настройки проекта не изменятся.',
              'Если доступен один уровень, он фиксирован. «По умолчанию» означает, что глубину определяет провайдер. Если после смены модели появилась кнопка «Подтвердить», проверьте новый режим перед отправкой.',
              'Введите до 4 000 символов. Enter отправляет вопрос, Shift+Enter добавляет строку. Во время ответа можно писать следующий вопрос. Остановка и повтор сохраняют черновик.',
              '«Новый чат» очищает историю, черновик и прикреплённую тему и возвращает выбор проекта. Отменить правку из прежней переписки уже не получится.',
            ],
          },
          {
            id: 'assistant-data',
            title: 'Какие данные получит модель',
            text: [
              'С вопросом уходят язык и тип экрана. Для вопросов о функциях помощник подбирает фрагмент встроенной справки. Ссылка под ответом открывает нужный раздел. Если вы указали токен, в запрос могут войти его значения.',
              'Для работы с проектом помощник может добавить до восьми последних сообщений актуальной версии, выборку видимых токенов и правил, результаты аудита и выбранные изменения. Действуют настройки публикации и контекста.',
              'При генерации описания или правила модель получает и черновик поля. Убедитесь, что эти данные можно передавать. Не вставляйте ключи в чат.',
            ],
          },
          {
            id: 'assistant-use',
            title: 'Как проверить предложение',
            steps: [
              'В карточке токена нажмите «Спросить ИИ», в аудите — «Предложить исправление», в журнале — «Объяснить изменения». Проверьте вопрос и отправьте его. Крестик рядом с темой снимает прикрепление.',
              'Если модель предложила значение, нажмите «Проверить правку». Сравните значения, зависимые токены и прогноз аудита. Файл пока не изменился.',
              '«Применить правку» меняет одно определение. «Отменить правку» возвращает прежнее значение в том же чате, пока версия проекта не изменилась. При конфликте повторите запрос.',
              'Описание и правило сначала вставьте в форму, отредактируйте и сохраните. Если вы меняете текст во время ожидания, помощник отменяет запрос.',
            ],
          },
          {
            id: 'files',
            title: 'Файлы для ИИ',
            list: [
              '`llms.txt` — краткий обзор и ссылки.',
              '`llms-full.txt` — подробный контекст в одном файле.',
              '`tokens.md` — токены в Markdown. `tokens.json` — данные для программ.',
              '`DESIGN.md` — краткое описание дизайн-системы.',
            ],
          },
          {
            id: 'update',
            title: 'Как обновить копии файлов',
            text: [
              'Редактор обновляет копии после сохранения токенов, правил, настроек и импорта. По умолчанию они лежат в папке сборки. Измените путь на странице «Контекст для ИИ» или на вкладке «Для ИИ» в настройках.',
              'Если вы меняли исходники вне редактора, сохраните ручные правки в копиях отдельно. Нажмите «Обновить копии». Tokenbook перезапишет выбранные файлы. У каждого появится отметка «обновлён» или «без изменений».',
              'Если редактор предупредил о сбое обновления, правки уже сохранены. Проверьте путь и права на запись. Повторите обновление.',
              'Для разовой выгрузки в другую папку выполните `npx tokenbook context --out docs-context`.',
            ],
          },
          {
            id: 'mcp',
            title: 'Как подключить MCP',
            steps: [
              'Откройте «Настройки → Для ИИ → MCP-сервер». Включите сервер и выберите инструменты. Для локальной проверки запустите `npx tokenbook mcp --port 3100`.',
              'Укажите адрес из терминала в клиенте с поддержкой MCP по HTTP. В редакторе откройте «Контекст для ИИ → MCP-сервер». Скопируйте запрос из блока «Что можно попросить» в клиент. Список зависит от выбранных инструментов.',
              'Для работы с проектом раскройте сценарий в блоке «Задачи для агента». Чтобы запускать команды и сравнивать изменения с Git, агенту нужен доступ к локальному проекту.',
              'Для публикации выполните `npx tokenbook build`, затем `npx tokenbook start --port 8080` на сервере с Node.js. Оставьте на сервере конфиг и исходники. Если данные закрытые, ограничьте доступ на хостинге.',
            ],
          },
        ],
      },
      settings: {
        title: 'Настройки и публикация',
        lead: 'Настройте документацию для команды и выберите, что опубликовать.',
        blocks: [
          {
            id: 'project',
            title: 'Название, языки и темы',
            text: [
              'На вкладке «Основное» укажите название, описание и ссылки. В разделе «Языки» выберите основной язык и включите дополнительные. На вкладке «Оформление» настройте темы.',
              'Для своего перевода скачайте шаблон, переведите значения и загрузите файл. Сохраните имена переменных и знак `#`. Для русского используйте формы `{count, plural, one {# токен} few {# токена} many {# токенов} other {# токена}}`.',
            ],
          },
          {
            id: 'assistant',
            title: 'ИИ-помощник',
            text: [
              'На вкладке «Для ИИ» подключите модель или измените настройки. Чат открывается кнопкой в правом нижнем углу редактора.',
            ],
            related: {
              topic: 'ai',
              block: 'assistant',
              label: 'Как подключить и использовать помощника',
            },
          },
          {
            id: 'generate',
            title: 'Как сохранить файлы стилей',
            steps: [
              'На странице «CSS» выберите форматы. На вкладках можно посмотреть содержимое файлов.',
              'Укажите пути от папки с `tokenbook.config.json`. Например, `src/styles/tokens.swift` для SwiftUI и `src/styles/tokens.xml` для Android. Оставьте поле пустым для просмотра без записи.',
              'Нажмите «Сохранить» на странице «CSS», чтобы записать файлы. На вкладке «Публикация» в настройках сохраняются только форматы и пути.',
            ],
          },
          {
            id: 'show',
            title: 'Что увидят посетители',
            text: [
              'На вкладке «Публикация» выберите разделы токенов и страницы. На вкладке «Оформление» настройте меню и карточку токена. Сохраните настройки и соберите сайт заново.',
            ],
          },
          {
            id: 'import',
            title: 'Как получить переменные из Figma',
            text: [
              'Добавьте `FIGMA_TOKEN` с правом `file_variables:read` в `.env.local` рядом с `tokenbook.config.json`. Перезапустите `npx tokenbook dev`.',
              'На вкладке «Импорт» укажите адрес или ключ файла Figma. Сохраните настройки и нажмите «Получить из Figma». Если у вас нет доступа к API, загрузите JSON с переменными.',
            ],
          },
          {
            id: 'agents',
            title: 'Аудит и контекст для ИИ',
            text: [
              'На вкладке «Аудит» выберите проверки и укажите папки с кодом. На вкладке «Для ИИ» выберите файлы контекста, их содержимое и инструменты MCP.',
            ],
          },
          {
            id: 'save',
            title: 'Как сохранить изменения',
            text: [
              'Нажмите «Сохранить». Если проверка нашла ошибку, исправьте указанное поле и повторите попытку.',
              'Если файл изменился, раскройте «Сравнить с файлом». Чтобы отказаться от черновика и загрузить настройки с диска, нажмите «Сбросить».',
              'Чтобы перенести правки в новую версию, нажмите «Продолжить с моими правками». Проверьте списки. Изменённый список заменит весь список из файла. Запись произойдёт только после нажатия «Сохранить».',
              'Если сравнение недоступно, скопируйте черновик, откройте форму заново и перенесите правки.',
            ],
          },
          {
            id: 'build',
            title: 'Как собрать и запустить сайт',
            text: [
              'Запустите `npx tokenbook build`. Загрузите содержимое `tokenbook-static/` на статический хостинг. Для другой папки задайте `output` или передайте `--out`.',
              'Для первой сборки выберите пустую папку или папку с копиями контекста и файлом `.tokenbook-context`. При повторной сборке Tokenbook сохранит добавленные вручную файлы, например `CNAME`. Если пути совпали, перенесите свой файл и повторите сборку.',
              'Для локального просмотра запустите `npx tokenbook start --host 127.0.0.1 --no-mcp`. Если при сборке указали `--out` или `--base-path`, повторите их при запуске.',
            ],
          },
          {
            id: 'github',
            title: 'GitHub Pages',
            steps: [
              'При создании проекта запустите `npx tokenbook init --github`. Команда добавит workflow и задаст `basePath` по имени папки. Для проекта с готовым конфигом добавьте workflow вручную.',
              'Если имя папки отличается от имени репозитория, уточните `basePath`. На GitHub выберите Settings → Pages → Source → GitHub Actions.',
              'Workflow проверяет токены в pull request и публикует сайт при отправке изменений в `main`.',
            ],
          },
          {
            id: 'hidden',
            title: 'Скрытые материалы',
            text: [
              'В режиме `dev` видны скрытые разделы и отключённые встроенные страницы. В сборку они не попадут. Список Markdown-страниц задайте отдельно в разделе «Страницы». Ограничить доступ к сайту можно на хостинге.',
            ],
          },
          {
            id: 'versions',
            title: 'Версии сайта и журнал изменений',
            text: [
              'Для каждой версии соберите сайт в свою папку. Например, `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Разместите сборку по этому адресу и добавьте ссылку в «Настройки → Основное → Версии сайта».',
              'Откройте «Журнал изменений → Рабочая копия». Нажмите «Сменить версию». Укажите ветку, тег или коммит Git и нажмите «Сравнить». Выберите тему, чтобы найти изменившиеся значения и новые нарушения контраста. Вкладка «История» показывает сохранённые записи.',
              'На телефоне раскройте «Фильтры». Выберите «Через ссылку», чтобы найти токены, унаследовавшие новое значение. Если список пуст, нажмите «Сбросить фильтры».',
              'В блоке «Сравнить на компонентах» выберите пример, ширину и состояние. Блок доступен, если в конфиге задан `playground`. Ссылка сохраняет версию Git и параметры примера. Чтобы увидеть те же изменения, откройте её в том же проекте с теми же файлами.',
            ],
          },
          {
            id: 'snapshots',
            title: 'Как сохранить снимки компонентов',
            text: [
              'Установите Playwright и Chromium. Скопируйте ссылку на пример и подставьте её вместо `URL` в `npx tokenbook snapshots "URL" --out shots-01`. Выберите новую папку.',
            ],
          },
          {
            id: 'history',
            title: 'Как записать изменения и проверить сборку',
            text: [
              'Когда правка или импорт в редакторе меняют токены сайта, Tokenbook добавляет запись в `tokenbook-changes/`. Для ручных изменений запустите `npx tokenbook diff --git HEAD --record` до коммита. Чтобы назвать запись, добавьте `--name 1.2.0`.',
              'В CI загрузите целевую ветку запроса на слияние. Для `origin/main` выполните `npx tokenbook diff --git origin/main --impact --fail-on-new-warnings`. Если ветка другая, подставьте её имя. Новые предупреждения остановят проверку.',
            ],
            related: {
              topic: 'tokens',
              block: 'check',
              label: 'Как проверить сборку перед публикацией',
            },
          },
        ],
      },
    } satisfies Record<HelpTopicId, HelpTopic>,
  },
  en: {
    title: 'Help',
    breadcrumbs: 'You are here',
    topicsLabel: 'Help topics',
    link: 'Help',
    openFull: 'Open in Help',
    onThisPage: 'On this page',
    topics: {
      start: {
        title: 'Start',
        lead: 'Run Tokenbook in your project folder and choose a token source.',
        blocks: [
          {
            id: 'run',
            title: 'First run',
            steps: [
              'Run `npm install --prefix .tokenbook tokenbook` to keep your app dependencies unchanged. In the commands below, replace `npx tokenbook` with `npx --prefix .tokenbook tokenbook`.',
              'If the project has no `tokenbook.config.json` yet, run `npx --prefix .tokenbook tokenbook init`. Open the URL printed in the terminal and choose a language and token source. Add `--terminal` to answer the questions in the terminal.',
              'If you already have a configuration, run `npx --prefix .tokenbook tokenbook dev`. Open the URL printed in the terminal. The default is `http://localhost:3000`.',
            ],
          },
          {
            id: 'sources',
            title: 'Choose a token source',
            list: [
              'In Starter set, enter a hex color and choose whether to add a dark theme. If Create the set appears, select it.',
              'In Project files, select the files found or enter a path such as `design/*.json`. Choose the themes to include from `design/themes/`. Select Connect. Tokenbook removes unchanged starter files.',
              'In Figma or Tokens Studio, check the file list and select Write files. If you saved the files separately, connect them under Project files.',
              'In Styles in code, enter the folders and select Find values. Review the list. Select Create the tokens to write the values to `tokens/extracted.json`.',
            ],
            related: {
              topic: 'tokens',
              block: 'import',
              label: 'Preview and write imported files',
            },
          },
          {
            id: 'folders',
            title: 'Project files',
            list: [
              '`tokenbook.config.json` stores the settings and file paths. Enter paths relative to its directory.',
              '`tokens/` contains the source tokens. The starter project puts theme files in `tokens/themes/`.',
              'Use `rules/` for guidelines, `pages/` for Markdown pages, and `tokenbook-changes/` for the changelog.',
            ],
          },
          {
            id: 'result',
            title: 'Find a token',
            text: [
              'Press `/`, Ctrl+K or ⌘K. Enter a name, CSS variable or value. If no color or size matches exactly, check the nearest values.',
              'Use the arrow keys to select a result and press Enter. In the catalog, select a tile to open its card.',
              'Compare values across themes and copy the code from the card. Use ← and → to browse adjacent cards. Press Escape to close the card.',
            ],
          },
          {
            id: 'edit',
            title: 'Publish your changes',
            text: [
              'In `dev`, the editor saves changes to project files. Review them in Git.',
              'Run `npx tokenbook build` and upload the contents of `tokenbook-static/` to your host. The published site is read-only.',
            ],
          },
        ],
      },
      tokens: {
        title: 'Tokens',
        lead: 'Add tokens in the editor, connect JSON files, or import from another format.',
        blocks: [
          {
            id: 'manage',
            title: 'Create, edit, or delete a token',
            text: [
              'On the Tokens page, select Create token. Enter a path such as `space.card.gap`, then choose a type, file, and value.',
              'Open a card and select Edit. The base value applies to every theme without an override.',
              'When you rename a token, Tokenbook updates references in tokens and guidelines. Check your project code for the old name.',
              'Check incoming references before deleting a token. If `legacyFill` points to `fill`, change the reference in `legacyFill` first. Update guidelines and pages. Delete token removes the token from the base and all themes.',
            ],
          },
          {
            id: 'format',
            title: 'Token format',
            text: [
              'Use DTCG 2025.10 JSON. Put the value in `$value`. Set `$type` on a token or once for the whole group.',
            ],
            code: `{
  "color": {
    "$type": "color",
    "blue": {
      "600": {
        "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] }
      }
    }
  }
}`,
          },
          {
            id: 'where',
            title: 'Connect JSON files',
            text: [
              'Add the file path to `source` in `tokenbook.config.json`. The pattern `tokens/*.json` includes JSON files directly inside `tokens/` and skips subdirectories.',
              'Add overrides separately under `themes`. Run `npx tokenbook check` to validate the result.',
            ],
          },
          {
            id: 'refs',
            title: 'Reference another token',
            text: [
              'Set `$value` to a path in braces, such as `{color.blue.600}`. If the color changes in the dark theme, the referencing token changes too.',
              'Use `$ref` with a JSON Pointer to read a field within a value. Use `$extends` to inherit a group. Edit inherited values in the source group.',
            ],
          },
          {
            id: 'themes',
            title: 'Add a theme',
            text: [
              'Use the same token paths as in the base set. Include only values that change in this theme.',
              'Go to Settings → Appearance → Themes. Select Add theme, enter the name and file path, and save. Compare the values in a token card.',
            ],
          },
          {
            id: 'foreign',
            title: 'Format compatibility',
            text: [
              'Tokenbook reads Style Dictionary files with `value` and `type` and values such as `#2563eb` and `16px`. The `check` command validates against DTCG and can flag these entries.',
              'For flat keys such as `button-primary-hover`, set `"nameSeparator": "-"` in the config. The site groups the token and keeps its CSS variable name.',
            ],
          },
          {
            id: 'import',
            title: 'Import tokens',
            steps: [
              'Go to Settings → Import. Choose a format, upload a file or paste its contents, and select Preview import. To import directly from Figma, select Get from Figma.',
              'If you change the folder, select Refresh preview. Check which files Tokenbook will create or skip. Existing files stay intact.',
              'Leave Add to project on to include files and themes in the configuration. For a separate copy, choose a new folder and turn this option off.',
              'Select Write files. Check the result and the destination folder.',
            ],
          },
          {
            id: 'check',
            title: 'Validate changes',
            text: [
              'Run `npx tokenbook check`. Find the file and token in the report. Correct the type, value, or reference and run the check again.',
              'Before pushing, run `npx tokenbook build --check` to validate tokens, check contrast, and test the build in a temporary directory. The current build stays in place.',
              'Add `--strict` to either command to fail on token validation warnings too.',
            ],
          },
        ],
      },
      rules: {
        title: 'Rules',
        lead: 'Use rules to explain which tokens to use for specific tasks.',
        blocks: [
          {
            id: 'add',
            title: 'Add a rule',
            text: [
              'Open Guidelines or a section on the Tokens page. Select Add rule, choose a section, group, or token, write the rule, and save.',
              'To add a rule by hand, create a Markdown file in `rules/`.',
            ],
          },
          {
            id: 'names',
            title: 'File names',
            list: [
              '`index.md` for shared rules on the overview.',
              '`colors.md` for the section with ID `colors`.',
              '`color.text.md` for a group or token with that ID.',
            ],
          },
          {
            id: 'write',
            title: 'Write a rule',
            text: [
              'Explain when to use the token and what to use instead. Include `{color.fg.default}` in Markdown to link to the card. References inside code blocks remain plain text.',
            ],
            code: `## Do

- Use {color.bg.default} with {color.fg.default}.

## Don't

- Avoid using palette colors directly.`,
          },
          {
            id: 'pages',
            title: 'Add a page to the menu',
            steps: [
              'Create `pages/usage.md`. Start with `# Using tokens`. This heading appears in the menu.',
              'To link to a card, put the token name in braces, for example `{color.text.primary}`.',
              'Open Settings → Publishing → Pages. Check that `pages/*.md` matches your file. Save any changes and test the link on the page.',
            ],
          },
        ],
      },
      audit: {
        title: 'Audit',
        lead: 'Check contrast, scales, and token usage in code.',
        blocks: [
          {
            id: 'read',
            title: 'Read the report',
            list: [
              'Violation means the contrast is below the threshold. Adjust the colors and run the check again.',
              'Review means you should check how the token is used in the interface. Keep the value if it serves its purpose.',
              'Passed means the check found no issues.',
            ],
          },
          {
            id: 'text',
            title: 'Text contrast',
            text: [
              'For WCAG AA, look for 4.5:1 for regular text and 3:1 for large text. Check the pair in each theme.',
              'Tokenbook finds pairs by token name. To choose your own text and background pairs, set `contrast` in the config.',
            ],
          },
          {
            id: 'nonText',
            title: 'Border and icon contrast',
            text: [
              'Check that an essential border, icon, or focus indicator has at least 3:1 contrast against the adjacent color. Review the finding in the theme where it was flagged.',
            ],
          },
          {
            id: 'apca',
            title: 'Compare APCA and WCAG',
            text: [
              'Find the text and background pair. Compare APCA with WCAG and check which font sizes suit the pair. If the results differ, inspect the text in the actual interface.',
            ],
          },
          {
            id: 'graph',
            title: 'Palette references',
            text: [
              'See which palette colors are referenced by other tokens. Before removing a color with no references, check whether code uses it directly.',
            ],
          },
          {
            id: 'cvd',
            title: 'Status colors',
            text: [
              'Compare success, error, and warning colors in the color vision simulations. If they are hard to tell apart, add a label or icon in the interface.',
            ],
          },
          {
            id: 'scale',
            title: 'Color scales',
            text: [
              'Review steps that break the lightness order. Also compare steps with the same number across color scales.',
            ],
          },
          {
            id: 'grid',
            title: 'Spacing and type',
            text: [
              'The audit flags spacing values off a 4 px grid and font sizes below 12 px. Compare the findings with your system’s rules.',
            ],
          },
          {
            id: 'system',
            title: 'States and themes',
            text: [
              'Review missing states and colors or shadows that stay the same across themes. The audit also flags focus rings under 2 px and missing reduced-motion variants.',
            ],
          },
          {
            id: 'usage',
            title: 'Find tokens in code',
            text: [
              'Go to Settings → Audit → Usage in code. Enter folders relative to the configuration file and save. For a one-time scan, run `npx tokenbook usage ./src`.',
              'The report shows CSS variable references, hex colors, and pixel sizes that match tokens. Before removing a token, check that the scan included all relevant folders.',
              'If the report suggests `size.8` for `8px`, check the line in your code and open the token card. Make sure the token suits this property in every theme.',
            ],
          },
          {
            id: 'cli',
            title: 'Run the audit from the terminal',
            text: [
              'Run `npx tokenbook audit`. The command exits with code 1 on contrast violations. Add `--json` for JSON output.',
            ],
          },
          {
            id: 'off',
            title: 'Turn off a check',
            text: [
              'Go to Settings → Audit → Audit checks. Turn off the check and save. The `npx tokenbook audit` command will skip it too.',
            ],
          },
        ],
      },
      ai: {
        title: 'For AI',
        lead: 'Choose a model in Settings or share context files and MCP access with an external assistant.',
        blocks: [
          {
            id: 'assistant',
            title: 'Connect the AI assistant',
            steps: [
              'Open Settings → AI. Click Connect AI on the assistant card. Select a company in the AI settings dialog.',
              'If you need a key, click Get an API key. Copy the template from the dialog into `.env.local` next to `tokenbook.config.json`. Paste your key after the equals sign. Exclude the file from Git. The example below uses OpenAI.',
              'For a custom server, set `AI_BASE_URL` and `AI_API_KEY` together. A local server only needs `AI_BASE_URL=http://127.0.0.1:11434/v1`.',
              'Save the file and return to the dialog. “API key found” means the editor has read the key. It requests the model list automatically, without sending project data or generating an answer.',
              'Choose a model. If reasoning effort is adjustable, use the slider to select a level or Auto to let the assistant match the effort to the task.',
              'To turn off reasoning, select No reasoning. If the option is missing, try another model. Low effort keeps reasoning enabled.',
              'Click Save. Tokenbook stores project defaults in `.tokenbook/ai.json`. Click Configure on the card to change them.',
              'If the list is unavailable, check your access and click Retry. The saved model stays in the list. Catalog access does not guarantee that the model will respond.',
              'Use the switch on the card to turn off the assistant. Turning it off or switching providers clears your conversation and draft. The key stays in the environment. Turn the assistant back on with the same switch to use your saved model and reasoning effort.',
            ],
            code: 'OPENAI_API_KEY=your-openai-key',
          },
          {
            id: 'assistant-chat',
            title: 'Change the model in chat',
            text: [
              'Click Ask AI at the bottom right of the editor. Type a question or choose an example for the current page. You can edit it before sending.',
              'At the bottom of the message box, choose a model from the same provider. If the model supports adjustable reasoning effort, choose a level from the list next to it. Your choice takes effect with the next message. The project defaults stay intact.',
              'If only one level is available, it is fixed. Model default leaves the choice to the provider. If Confirm appears after you switch models, check the new setting before sending.',
              'Enter up to 4,000 characters. Press Enter to send or Shift+Enter for a new line. You can draft a follow-up while waiting. Stopping or retrying keeps the draft.',
              'New chat clears the conversation, draft and attached topic, then restores the project defaults. You lose the undo action for edits in the previous conversation.',
            ],
          },
          {
            id: 'assistant-data',
            title: 'What the model receives',
            text: [
              'Requests include your question, language and screen type. For product questions, the assistant looks up an excerpt from local help. A link below the reply opens that section. Questions about a specific token can include its values.',
              'For project work, the assistant may include up to eight recent messages from the current revision, a sample of visible tokens and rules, audit findings and selected changes. Publication and context settings apply.',
              'Draft generation also sends the unsaved description or rule text. Make sure you can share this data. Keep keys out of chat.',
            ],
          },
          {
            id: 'assistant-use',
            title: 'Review a suggestion',
            steps: [
              'Select Ask AI on a token card, Suggest a fix in the audit or Explain changes in the changelog. Review the question and send it. Use the cross beside the topic to detach it.',
              'If the model suggests a value, click Check edit. Compare values, affected tokens and expected audit results. The file stays intact.',
              'Apply edit updates one definition. Undo edit restores the previous value in the same chat while the project revision is unchanged. After a conflict, ask again.',
              'Insert descriptions and rules into the form, edit them and save. Editing text while waiting cancels the request.',
            ],
          },
          {
            id: 'files',
            title: 'AI context files',
            list: [
              '`llms.txt` contains an overview and links.',
              '`llms-full.txt` puts detailed context in one file.',
              '`tokens.md` lists tokens in Markdown. `tokens.json` provides structured data.',
              '`DESIGN.md` summarizes the design system.',
            ],
          },
          {
            id: 'update',
            title: 'Update file copies',
            text: [
              'The editor updates copies when you save tokens, guidelines, settings, or an import. By default, copies go in the build directory. Change the path on the AI context page or in Settings → AI.',
              'If you changed source files outside the editor, back up any manual edits to the copies. Select Update copies. Tokenbook overwrites the selected files and marks each one as updated or unchanged.',
              'If the editor warns that the copies could not be updated, your edits are already saved. Check the path and write permissions, then try again.',
              'For a one-time export to another directory, run `npx tokenbook context --out docs-context`.',
            ],
          },
          {
            id: 'mcp',
            title: 'Connect an MCP client',
            steps: [
              'Go to Settings → AI → MCP server. Enable the server and choose the tools. Run `npx tokenbook mcp --port 3100` for a local test.',
              'Enter the URL from the terminal in a client that supports MCP over HTTP. Open AI context → MCP server in the editor. Copy a prompt from What to ask into the client. The examples depend on the tools you enabled.',
              'For project work, expand a scenario under Agent tasks. The agent needs access to the local project to run commands and compare changes with Git.',
              'To publish, run `npx tokenbook build`, then `npx tokenbook start --port 8080` on a Node.js host. Keep the config and source files on the server. Restrict access on your host if the data is private.',
            ],
          },
        ],
      },
      settings: {
        title: 'Settings and publishing',
        lead: 'Configure the documentation for your team and choose what to publish.',
        blocks: [
          {
            id: 'project',
            title: 'Site name, languages, and themes',
            text: [
              'On the General tab, enter a name, description, and links. In Languages, choose the default language and enable additional languages. Set up themes on the Appearance tab.',
              'For a custom translation, download the template, translate the values, and upload the file. Keep variable names and `#` intact. For English, use `{count, plural, one {# token} other {# tokens}}`.',
            ],
          },
          {
            id: 'assistant',
            title: 'AI assistant',
            text: [
              'Connect a model or change its settings on the AI tab. Open chat from the bottom right corner of the editor.',
            ],
            related: { topic: 'ai', block: 'assistant', label: 'Connect and use the assistant' },
          },
          {
            id: 'generate',
            title: 'Save style files',
            steps: [
              'Open CSS and select the formats you need. Use the tabs to preview each file.',
              'Enter paths relative to `tokenbook.config.json`. For example, use `src/styles/tokens.swift` for SwiftUI and `src/styles/tokens.xml` for Android. Leaving a field blank skips that file, even if a sample path is visible.',
              'Select Save on the CSS page to write the files. Settings → Publishing only saves the formats and paths.',
            ],
          },
          {
            id: 'show',
            title: 'Choose what visitors see',
            text: [
              'Choose token sections and pages on the Publishing tab. Configure the menu and token card on the Appearance tab. Save the settings and rebuild the site.',
            ],
          },
          {
            id: 'import',
            title: 'Import Figma variables',
            text: [
              'Set `FIGMA_TOKEN` with the `file_variables:read` scope in `.env.local` next to `tokenbook.config.json`. Restart `npx tokenbook dev`.',
              'On the Import tab, enter the Figma file URL or key. Save the settings and select Get from Figma. If you cannot access the API, upload a variables JSON file.',
            ],
          },
          {
            id: 'agents',
            title: 'Audit and AI context',
            text: [
              'On the Audit tab, choose checks and folders to scan. On the AI tab, choose context files, the data to include, and the MCP tools to enable.',
            ],
          },
          {
            id: 'save',
            title: 'Save changes',
            text: [
              'Select Save. If validation fails, correct the field named in the message and try again.',
              'If the file changed, expand Compare with file. To discard your draft and load the settings from disk, select Reset.',
              'To apply your edits to the latest version, select Continue with my edits. Check the lists. Each list you edited will replace the entire list from the file. Nothing is written until you select Save.',
              'If you cannot compare versions, copy your draft, reopen the form and reapply your edits.',
            ],
          },
          {
            id: 'build',
            title: 'Build and serve the site',
            text: [
              'Run `npx tokenbook build`. Upload the contents of `tokenbook-static/` to a static host. To choose another directory, set `output` or pass `--out`.',
              'Start with an empty directory or one containing context copies and `.tokenbook-context`. Rebuilds preserve files you added, such as `CNAME`. If a path conflicts with the build, move your file and try again.',
              'To preview locally, run `npx tokenbook start --host 127.0.0.1 --no-mcp`. If you built with `--out` or `--base-path`, pass the same options when starting the server.',
            ],
          },
          {
            id: 'github',
            title: 'GitHub Pages',
            steps: [
              'For a new project, run `npx tokenbook init --github`. It adds a workflow and sets `basePath` to the folder name. If the project already has a config, add the workflow manually.',
              'If the folder name differs from the repository name, adjust `basePath`. On GitHub, choose Settings → Pages → Source → GitHub Actions.',
              'The workflow checks tokens on pull requests and publishes the site on pushes to `main`.',
            ],
          },
          {
            id: 'hidden',
            title: 'Hidden content',
            text: [
              'In `dev`, you can still see hidden sections and disabled built-in pages. The build excludes them. Choose Markdown pages separately under Pages. To limit who can visit the site, configure access on your host.',
            ],
          },
          {
            id: 'versions',
            title: 'Site versions and the changelog',
            text: [
              'Build each version into its own directory. For example, run `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Host the build at that path and add its URL under Settings → General → Site versions.',
              'Open Changelog → Working tree and select Change version. Enter a Git branch, tag or commit and select Compare. Filter by theme to find changed values and new contrast violations. History shows saved entries.',
              'On a phone, expand Filters. Select Via reference to see tokens that inherited a new value. If the list is empty, select Reset filters.',
              'Under Compare components, choose an example, width and state. Set `playground` in the config to enable the panel. The link keeps the Git revision and preview settings. Open it in the same project with the same files to reproduce the comparison.',
            ],
          },
          {
            id: 'snapshots',
            title: 'Capture component previews',
            text: [
              'Install Playwright and Chromium. Copy the example link and replace `URL` in `npx tokenbook snapshots "URL" --out shots-01`. Use a new directory.',
            ],
          },
          {
            id: 'history',
            title: 'Record changes and check the build',
            text: [
              'Editor changes and imports that change site tokens add entries to `tokenbook-changes/`. For changes made by hand, run `npx tokenbook diff --git HEAD --record` before committing. Add `--name 1.2.0` to name the entry.',
              'In CI, fetch the base branch of the pull request. For `origin/main`, run `npx tokenbook diff --git origin/main --impact --fail-on-new-warnings`. Replace `origin/main` if the base branch differs. New warnings fail the check.',
            ],
            related: {
              topic: 'tokens',
              block: 'check',
              label: 'Check the build before publishing',
            },
          },
        ],
      },
    } satisfies Record<HelpTopicId, HelpTopic>,
  },
};

const dictionary = { ...builtIn, de, es, fr, pt, zh };
export type HelpMessages = Omit<typeof builtIn.en, 'topics'> & {
  topics: Record<HelpTopicId, HelpTopic>;
};

export const getHelpMessages = (locale: Locale): HelpMessages =>
  Object.hasOwn(dictionary, locale) ? dictionary[locale as keyof typeof dictionary] : dictionary.en;

/** Якорь блока на общей странице помощи: тема и блок, `audit-cvd`. У разных тем бывают блоки с одним id. */
export const helpAnchor = (topic: HelpTopicId, block: string) => `${topic}-${block}`;

/** Адрес блока помощи: `helpPath('audit', 'cvd')` → `help#audit-cvd`, тема целиком — `help#audit`. */
export const helpPath = (topic?: HelpTopicId, block?: string) =>
  topic ? `help#${block ? helpAnchor(topic, block) : topic}` : 'help';
