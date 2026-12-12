import type { AuditLevel } from './core/audit.ts';
import { message, pickMessages, type MessageLocale } from './i18n-custom.ts';

// Тексты страницы «Аудит»: отдельно от i18n.ts, чтобы словарь сайта не разрастался от одной страницы.
const dictionary = {
  ru: {
    title: 'Аудит',
    breadcrumbs: 'Вы здесь',
    stats: { checks: 'В порядке', violations: 'Нарушения', review: 'Проверить', score: 'Балл' },
    levels: { ok: 'В порядке', info: 'Проверить', warning: 'Нарушение' },
    intro:
      'Выберите проверку, чтобы перейти к результатам. В начале списка — нарушения контраста, затем рекомендации.',
    legend: {
      warning: 'не проходит стандарт доступности WCAG — исправьте',
      info: 'сверьте с правилами дизайн-системы',
      ok: 'ничего делать не нужно',
    },
    todo: 'Что делать',
    noTheme: 'без тем',
    ratio: 'Контраст',
    token: 'Токен',
    // Находки проверок у токена: карточка токена и сводка раздела.
    findings: {
      title: 'Проверки',
      sectionTitle: 'Проверки раздела',
      all: 'Все проверки',
      flagged: message(['count'], 'к проверке: {count}', 'ru'),
      clean: 'всё в порядке',
      families: {
        success: 'успех',
        danger: 'ошибка',
        warning: 'предупреждение',
        info: 'информация',
      } as Record<string, string>,
      // Текст находки по её виду: уровень, число (value — два знака, whole — целое) и связанные токены.
      kinds: {
        text: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {Контраст с {other}: {value}:1} info {Контраст с {other}: {value}:1, только для крупного текста} other {Контраст с {other}: {value}:1, мало для текста}}',
          'ru'
        ),
        nonText: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {Контраст к фону: {value}:1} other {Контраст к фону: {value}:1, нужно от 3:1}}',
          'ru'
        ),
        apca: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'С {other} WCAG и APCA расходятся (Lc {whole})',
          'ru'
        ),
        unused: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Ступень палитры, на которую никто не ссылается',
          'ru'
        ),
        duplicate: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Тот же цвет, что у {other}',
          'ru'
        ),
        cvd: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {Отличим от других статусов при дальтонизме} other {Сливается со статусом {other} при дальтонизме}}',
          'ru'
        ),
        scale: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {Светлота шкалы растёт ровно} other {Светлота нарушает порядок шкалы}}',
          'ru'
        ),
        offGrid: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {{whole}px — на сетке 4px} other {{whole}px — не кратно 4px}}',
          'ru'
        ),
        smallText: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Размер {whole}px — мелкий текст',
          'ru'
        ),
        tightLine: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Интерлиньяж {value} — плотный для абзаца',
          'ru'
        ),
        states: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Нет состояний: {other}',
          'ru'
        ),
        sameTheme: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Одинаковый во всех темах, хотя соседи меняются',
          'ru'
        ),
        thinFocus: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Рамка фокуса {value}px — нужно от 2px',
          'ru'
        ),
        darkShadow: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Та же тень в тёмной теме',
          'ru'
        ),
      },
    },
    checks: {
      text: {
        title: 'Контраст текста',
        nav: 'Текст',
        rule: 'Насколько текст отличается от фона. Обычному тексту нужен контраст от 4.5:1, крупному (от 24px) — от 3:1.',
        stat: message(
          ['failing', 'large', 'total'],
          '{failing, plural, =0 {{large, plural, =0 {Текст хорошо читается во всех парах: {total}} other {В {large} из {total} пар годится только крупный текст}}} other {Текст трудно прочитать в {failing} из {total} пар}}',
          'ru'
        ),
        fix: message(
          ['failing', 'large'],
          '{failing, plural, =0 {{large, plural, =0 {} other {Пары с контрастом от 3:1 до 4.5:1 оставьте заголовкам и подписям от 24px. Для обычного текста возьмите цвет контрастнее.}}} other {Увеличьте контраст до 4.5:1 для обычного текста и до 3:1 для крупного.}}',
          'ru'
        ),
        levels: { aaa: 'AAA', aa: 'AA', large: 'AA крупный', fail: 'Мало', unknown: '—' },
        translucent: 'Не проверено',
        translucentHint: 'Фон прозрачный: контраст зависит от того, что под ним.',
        threshold: 'пороги 3:1, 4.5:1 и 7:1',
      },
      nonText: {
        title: 'Контраст границ и иконок',
        nav: 'Границы',
        rule: 'Видны ли на фоне границы полей, значки и рамка фокуса. Им нужен контраст от 3:1.',
        stat: message(
          ['failing', 'total'],
          '{failing, plural, =0 {Хорошо видны на фоне: {total}} other {Плохо видны на фоне: {failing} из {total}}}',
          'ru'
        ),
        fix: message(
          ['failing'],
          '{failing, plural, =0 {} other {Для значимых границ и иконок увеличьте контраст до 3:1. Декоративные линии можно оставить.}}',
          'ru'
        ),
        threshold: 'порог 3:1',
      },
      apca: {
        title: 'Размер текста для каждой пары (APCA)',
        nav: 'APCA',
        rule: 'Рядом с каждой парой указан рекомендуемый размер текста по APCA. Эти рекомендации не влияют на балл.',
        stat: message(
          ['diverging', 'total'],
          '{diverging, plural, =0 {Пар, где методы сходятся: {total}} other {{diverging} из {total} пар: методы расходятся}}',
          'ru'
        ),
        wcag: 'WCAG 2',
        lc: 'APCA, Lc',
        sizeFrom: message(['px'], 'текст от {px}px', 'ru'),
        anySize: 'любой текст',
        labelsOnly: 'только подписи',
        unfit: 'не для текста',
        fits: message(['fit', 'total'], '{fit} из {total} размеров шрифта', 'ru'),
        wcagSofter: 'WCAG пропускает, APCA — нет',
        apcaSofter: 'WCAG не пропускает, APCA — да',
      },
      graph: {
        title: 'Слои и ссылки токенов',
        nav: 'Слои',
        rule: 'Проверьте цвета без ссылок, одинаковые и близкие оттенки.',
        stat: message(
          ['unused', 'duplicates', 'similar'],
          '{unused, plural, =0 {{duplicates, plural, =0 {{similar, plural, =0 {Лишнего нет} other {Почти одинаковых: {similar}}}} other {Одинаковых цветов: {duplicates}{similar, plural, =0 {} other {, почти одинаковых: {similar}}}}}} other {Цветов палитры без ссылок: {unused}{duplicates, plural, =0 {} other {, одинаковых цветов: {duplicates}}}{similar, plural, =0 {} other {, почти одинаковых: {similar}}}}}',
          'ru'
        ),
        fix: message(
          ['problems'],
          '{problems, plural, =0 {} other {Проверьте, нужны ли цвета без ссылок. Объедините похожие цвета, если они выполняют одну задачу.}}',
          'ru'
        ),
        similar: 'Почти одинаковые цвета',
        similarHint: 'Сравните цвета в интерфейсе. Если они выполняют одну задачу, оставьте один.',
        layers: { primitive: 'Примитивы', semantic: 'Смысловые' },
        palette: 'Палитра',
        paletteUsed: message(['used', 'total'], '{used} из {total} ступеней используется', 'ru'),
        unused: 'Ступени без ссылок',
        duplicates: 'Примитивы с одинаковым цветом',
      },
      cvd: {
        title: 'Статусные цвета и дальтонизм',
        nav: 'Дальтонизм',
        rule: 'Сравните цвета успеха, ошибки и предупреждения при разных типах цветового зрения.',
        stat: message(
          ['merging', 'total'],
          '{merging, plural, =0 {Статусы различимы: пар {total}} other {Статусы легко спутать: {merging} из {total} пар}}',
          'ru'
        ),
        fix: message(
          ['merging'],
          '{merging, plural, =0 {} other {Добавьте к статусам значки или подписи, чтобы их можно было различить без цвета.}}',
          'ru'
        ),
        closeness: message(
          ['closeness'],
          '{closeness, select, same {почти не отличить} hard {отличить трудно} other {отличить легко}}',
          'ru'
        ),
        views: {
          normal: 'Без симуляции',
          prot: 'Протанопия',
          deut: 'Дейтеранопия',
          trit: 'Тританопия',
        },
        families: {
          success: 'Успех',
          danger: 'Ошибка',
          warning: 'Предупреждение',
          info: 'Информация',
        },
        distance: 'Расстояние',
        merges: message(['view'], 'сливаются: {view}', 'ru'),
        hard: message(['view'], 'различимы с трудом: {view}', 'ru'),
        apart: 'различимы',
      },
      scale: {
        title: 'Светлота шкал палитры',
        nav: 'Шкалы',
        rule: 'Идут ли ступени палитры по порядку — от светлой к тёмной, без скачков назад.',
        stat: message(
          ['broken'],
          '{broken, plural, =0 {Все шкалы идут ровно} other {Шкал со сбоем порядка: {broken}}}',
          'ru'
        ),
        fix: message(
          ['broken'],
          '{broken, plural, =0 {} other {Сравните выделенные ступени с соседними и выровняйте переход светлоты.}}',
          'ru'
        ),
        lightness: 'Светлота OKLab',
        step: 'Ступень',
        spread: 'Разброс на ступени',
        broken: 'Шкалы с нарушением направления',
        cohort: message(['count'], 'Шкалы палитры: {count}', 'ru'),
      },
      grid: {
        title: 'Сетка размеров и шкала шрифта',
        nav: 'Сетка',
        rule: 'Кратны ли размеры и отступы 4px и нет ли слишком мелкого текста.',
        stat: message(
          ['off', 'total', 'notes'],
          '{off, plural, =0 {{notes, plural, =0 {Размеры и шрифты в порядке} other {Мелкий текст или тесный интерлиньяж: {notes}}}} other {{off} из {total} размеров не кратны 4px}}',
          'ru'
        ),
        fix: message(
          ['problems'],
          '{problems, plural, =0 {} other {Сверьте отмеченные размеры с правилами вашей системы. Намеренные отклонения от сетки 4 px можно оставить.}}',
          'ru'
        ),
        onlyOff: 'Показаны только размеры вне сетки.',
        space: 'Размеры и отступы',
        offGrid: 'не на сетке 4px',
        type: 'Размеры шрифта',
        modular: message(['ratio:2'], 'модульная шкала ×{ratio}', 'ru'),
        manual: message(['min:2', 'max:2'], 'шкала вручную: шаг от ×{min} до ×{max}', 'ru'),
        small: 'Мельче 12px',
        tight: 'Тесный интерлиньяж мелкого текста',
        ratio: 'Шаг',
      },
      system: {
        title: 'Состояния, темы, фокус и движение',
        nav: 'Полнота',
        rule: 'Всё ли есть у системы: состояния элементов, цвета для каждой темы, заметный фокус, вариант без движения и тени для тёмной темы.',
        stat: message(
          ['notes'],
          '{notes, plural, =0 {Всё на месте} other {Проверить: {notes}}}',
          'ru'
        ),
        fix: message(
          ['notes'],
          '{notes, plural, =0 {} other {Это подсказки, а не нарушения: если решение намеренное, оставьте как есть.}}',
          'ru'
        ),
        states: 'Не хватает состояний',
        statesHint: 'Есть наведение, но нет нажатия или отключённого вида.',
        missing: 'нет',
        themes: 'Одинаковые во всех темах',
        themesHint:
          'Соседи по группе меняются с темой, а эти цвета — нет. Проверьте, что они читаются в каждой теме.',
        focus: 'Тонкая рамка фокуса',
        focusHint: 'Проверьте, заметна ли рамка фокуса тоньше 2 px на фоне компонента и страницы.',
        motion: 'Нет варианта без движения',
        motionHint: message(
          ['count'],
          'Токенов движения: {count}. Добавьте токены для режима «уменьшить движение» (prefers-reduced-motion), например duration.reduced.',
          'ru'
        ),
        shadows: 'Тени не меняются в тёмной теме',
        shadowsHint:
          'На тёмном фоне тень почти не видна: сделайте её сильнее или замените светлой поверхностью.',
      },
      usage: {
        title: 'Использование в коде',
        nav: 'В коде',
        rule: 'Проверьте, где в выбранных файлах встречаются CSS-переменные токенов и значения, заданные вручную.',
        stat: message(
          ['unused', 'total', 'hardcoded', 'files'],
          '{unused, plural, =0 {{hardcoded, plural, =0 {Все {total} токенов в коде (файлов: {files})} other {Без использования: {unused} из {total}, вручную: {hardcoded} (файлов: {files})}}} other {Без использования: {unused} из {total}, вручную: {hardcoded} (файлов: {files})}}',
          'ru'
        ),
        scope: message(
          ['files', 'tokens', 'used'],
          'Файлов: {files}. Токенов в коде: {used} из {tokens}',
          'ru'
        ),
        deprecated: 'Устаревшие токены в коде',
        deprecatedIn: message(['files'], 'файлов: {files}', 'ru'),
        hardcoded: 'Значения, заданные вручную',
        replace: 'есть токен',
        noToken: 'токена с таким значением нет',
        unused: 'Токены без упоминаний в выбранных файлах',
        top: 'Прямые упоминания токенов',
        uses: message(['count', 'files'], 'упоминаний: {count}, файлов: {files}', 'ru'),
        setup: {
          stat: 'Не настроено',
          text: 'Выберите папки с кодом. Аудит найдёт CSS-переменные, устаревшие токены и значения, заданные вручную.',
          failed: 'Код по этим путям прочитать не удалось. Проверьте пути.',
          label: 'Папки и файлы с кодом',
          suggest: 'Найдено в проекте:',
          save: 'Включить проверку',
        },
      },
    },
  },
  en: {
    title: 'Audit',
    breadcrumbs: 'You are here',
    stats: { checks: 'Passed', violations: 'Violations', review: 'To review', score: 'Score' },
    levels: { ok: 'Passed', info: 'Review', warning: 'Violation' },
    intro:
      'Select a check to jump to its results. Contrast violations appear first, followed by recommendations.',
    legend: {
      warning: 'fails the WCAG accessibility standard — fix it',
      info: 'check against your design guidelines',
      ok: 'nothing to do',
    },
    todo: 'What to do',
    noTheme: 'no themes',
    ratio: 'Contrast',
    token: 'Token',
    // Findings of the checks on one token: the token card and the section summary.
    findings: {
      title: 'Checks',
      sectionTitle: 'Section checks',
      all: 'All checks',
      flagged: message<[number]>(['count'], 'to review: {count}'),
      clean: 'all fine',
      families: {
        success: 'success',
        danger: 'danger',
        warning: 'warning',
        info: 'info',
      } as Record<string, string>,
      // Текст находки по её виду: уровень, число (value — два знака, whole — целое) и связанные токены.
      kinds: {
        text: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {Contrast with {other}: {value}:1} info {Contrast with {other}: {value}:1, large text only} other {Contrast with {other}: {value}:1, too low for text}}'
        ),
        nonText: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {Contrast with the background: {value}:1} other {Contrast with the background: {value}:1, needs 3:1}}'
        ),
        apca: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'WCAG and APCA disagree with {other} (Lc {whole})'
        ),
        unused: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Palette step nothing refers to'
        ),
        duplicate: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Same color as {other}'
        ),
        cvd: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {Stays distinct from other statuses with color blindness} other {Merges with the {other} status with color blindness}}'
        ),
        scale: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {Scale lightness grows steadily} other {Lightness breaks the order of the scale}}'
        ),
        offGrid: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{level, select, ok {{whole}px — on the 4px grid} other {{whole}px — not a multiple of 4px}}'
        ),
        smallText: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          '{whole}px — small text'
        ),
        tightLine: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Line height {value} — tight for a paragraph'
        ),
        states: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Missing states: {other}'
        ),
        sameTheme: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Same in every theme, while its neighbours change'
        ),
        thinFocus: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Focus ring {value}px — needs 2px or more'
        ),
        darkShadow: message<[AuditLevel, string, string, string]>(
          ['level', 'value', 'whole', 'other'],
          'Same shadow in the dark theme'
        ),
      },
    },
    checks: {
      text: {
        title: 'Text contrast',
        nav: 'Text',
        rule: 'How much the text stands out from its background. Regular text needs 4.5:1 or more, large text (24px and up) 3:1 or more.',
        stat: message<[number, number, number]>(
          ['failing', 'large', 'total'],
          '{failing, plural, =0 {{large, plural, =0 {Text reads well in all {total} pairs} other {{large} of {total} pairs fit large text only}}} other {Text is hard to read in {failing} of {total} pairs}}'
        ),
        fix: message<[number, number]>(
          ['failing', 'large'],
          '{failing, plural, =0 {{large, plural, =0 {} other {Keep pairs between 3:1 and 4.5:1 for headings and labels of 24px and up. Pick a stronger color for regular text.}}} other {Increase contrast to at least 4.5:1 for regular text and 3:1 for large text.}}'
        ),
        levels: { aaa: 'AAA', aa: 'AA', large: 'AA large', fail: 'Low', unknown: '—' },
        translucent: 'Not checked',
        translucentHint: 'The background is transparent: contrast depends on what is underneath.',
        threshold: 'thresholds 3:1, 4.5:1 and 7:1',
      },
      nonText: {
        title: 'Border and icon contrast',
        nav: 'Borders',
        rule: 'Whether field borders, icons and the focus ring are visible on the background. They need 3:1 or more.',
        stat: message<[number, number]>(
          ['failing', 'total'],
          '{failing, plural, =0 {Easy to see on the background: {total}} other {Hard to see on the background: {failing} of {total}}}'
        ),
        fix: message<[number]>(
          ['failing'],
          '{failing, plural, =0 {} other {Increase contrast to at least 3:1 for essential borders and icons. Decorative lines can stay as they are.}}'
        ),
        threshold: 'threshold 3:1',
      },
      apca: {
        title: 'Text size for each pair (APCA)',
        nav: 'APCA',
        rule: 'Each pair shows the text size recommended by APCA. These recommendations do not affect the score.',
        stat: message<[number, number]>(
          ['diverging', 'total'],
          '{diverging, plural, =0 {Pairs where the methods agree: {total}} other {{diverging} of {total} pairs: the methods disagree}}'
        ),
        wcag: 'WCAG 2',
        lc: 'APCA, Lc',
        sizeFrom: message<[number]>(['px'], 'text from {px}px'),
        anySize: 'any text',
        labelsOnly: 'labels only',
        unfit: 'not for text',
        fits: message<[number, number]>(['fit', 'total'], '{fit} of {total} font sizes'),
        wcagSofter: 'WCAG passes it, APCA does not',
        apcaSofter: 'WCAG fails it, APCA passes it',
      },
      graph: {
        title: 'Token layers and references',
        nav: 'Layers',
        rule: 'Check for unreferenced colors, duplicates, and similar shades.',
        stat: message<[number, number, number]>(
          ['unused', 'duplicates', 'similar'],
          '{unused, plural, =0 {{duplicates, plural, =0 {{similar, plural, =0 {Nothing extra} other {Almost identical colors: {similar}}}} other {Identical colors: {duplicates}{similar, plural, =0 {} other {, almost identical: {similar}}}}}} other {Unreferenced palette colors: {unused}{duplicates, plural, =0 {} other {, identical: {duplicates}}}{similar, plural, =0 {} other {, almost identical: {similar}}}}}'
        ),
        fix: message<[number]>(
          ['problems'],
          '{problems, plural, =0 {} other {Review colors with no references. Merge similar colors if they serve the same purpose.}}'
        ),
        similar: 'Almost identical colors',
        similarHint:
          'Compare the colors in the interface. Merge them if they serve the same purpose.',
        layers: { primitive: 'Primitives', semantic: 'Semantic' },
        palette: 'Palette',
        paletteUsed: message<[number, number]>(['used', 'total'], '{used} of {total} steps in use'),
        unused: 'Steps without references',
        duplicates: 'Primitives with the same color',
      },
      cvd: {
        title: 'Status colors and color blindness',
        nav: 'Color blindness',
        rule: 'Compare success, error, and warning colors in each color vision simulation.',
        stat: message<[number, number]>(
          ['merging', 'total'],
          '{merging, plural, =0 {Statuses are distinct: {total} pairs} other {Statuses are easy to confuse: {merging} of {total} pairs}}'
        ),
        fix: message<[number]>(
          ['merging'],
          '{merging, plural, =0 {} other {Add icons or labels so people can distinguish statuses without relying on color.}}'
        ),
        // Насколько похожи цвета: same — почти одинаковы, hard — трудно различить, apart — различимы.
        closeness: message<[string]>(
          ['closeness'],
          '{closeness, select, same {almost the same} hard {hard to tell apart} other {easy to tell apart}}'
        ),
        views: {
          normal: 'Original',
          prot: 'Protanopia',
          deut: 'Deuteranopia',
          trit: 'Tritanopia',
        },
        families: { success: 'Success', danger: 'Error', warning: 'Warning', info: 'Info' },
        distance: 'Distance',
        merges: message<[string]>(['view'], 'merge: {view}'),
        hard: message<[string]>(['view'], 'hard to tell apart: {view}'),
        apart: 'distinct',
      },
      scale: {
        title: 'Palette scale lightness',
        nav: 'Scales',
        rule: 'Whether palette steps go in order, from light to dark, without stepping back.',
        stat: message<[number]>(
          ['broken'],
          '{broken, plural, =0 {All scales run evenly} other {Scales out of order: {broken}}}'
        ),
        fix: message<[number]>(
          ['broken'],
          '{broken, plural, =0 {} other {Compare the highlighted steps with their neighbors and adjust their lightness.}}'
        ),
        lightness: 'OKLab lightness',
        step: 'Step',
        spread: 'Spread on the step',
        broken: 'Scales that break their direction',
        cohort: message<[number]>(['count'], 'Palette scales: {count}'),
      },
      grid: {
        title: 'Size grid and type scale',
        nav: 'Grid',
        rule: 'Whether sizes and spacing are multiples of 4px and whether any text is too small.',
        stat: message<[number, number, number]>(
          ['off', 'total', 'notes'],
          '{off, plural, =0 {{notes, plural, =0 {Sizes and fonts are fine} other {Small text or tight line height: {notes}}}} other {{off} of {total} sizes are not multiples of 4px}}'
        ),
        fix: message<[number]>(
          ['problems'],
          '{problems, plural, =0 {} other {Check the flagged sizes against your design system. Keep intentional exceptions to the 4 px grid.}}'
        ),
        onlyOff: 'Only the sizes off the grid are shown.',
        space: 'Sizes and spacing',
        offGrid: 'off the 4px grid',
        type: 'Font sizes',
        modular: message<[number]>(['ratio:2'], 'modular scale ×{ratio}'),
        manual: message<[number, number]>(
          ['min:2', 'max:2'],
          'manual scale: step from ×{min} to ×{max}'
        ),
        small: 'Under 12px',
        tight: 'Tight line height on small text',
        ratio: 'Step',
      },
      system: {
        title: 'States, themes, focus and motion',
        nav: 'Completeness',
        rule: 'Whether the system has it all: element states, colors for each theme, a visible focus, a no-motion option and shadows for the dark theme.',
        stat: message<[number]>(
          ['notes'],
          '{notes, plural, =0 {All in place} other {To review: {notes}}}'
        ),
        fix: message<[number]>(
          ['notes'],
          '{notes, plural, =0 {} other {These are hints, not violations: if the choice is intended, keep it.}}'
        ),
        states: 'Missing states',
        statesHint: 'There is hover, but no pressed or disabled state.',
        missing: 'no',
        themes: 'Same in every theme',
        themesHint:
          'Their group neighbours change with the theme, these colors do not. Check that they read well in each theme.',
        focus: 'Thin focus ring',
        focusHint:
          'Check whether focus rings thinner than 2 px stand out against the component and the page.',
        motion: 'No reduced motion option',
        motionHint: message<[number]>(
          ['count'],
          'Motion tokens: {count}. Add tokens for reduced motion (prefers-reduced-motion), for example duration.reduced.'
        ),
        shadows: 'Shadows do not change in the dark theme',
        shadowsHint:
          'A shadow is barely visible on a dark background: make it stronger or use a lighter surface instead.',
      },
      usage: {
        title: 'Token usage in code',
        nav: 'In code',
        rule: 'Find token CSS variables and hardcoded values in the selected files.',
        stat: message<[number, number, number, number]>(
          ['unused', 'total', 'hardcoded', 'files'],
          '{unused, plural, =0 {{hardcoded, plural, =0 {All {total} tokens are in the code (files: {files})} other {Unused: {unused} of {total}, hand-written: {hardcoded} (files: {files})}}} other {Unused: {unused} of {total}, hand-written: {hardcoded} (files: {files})}}'
        ),
        scope: message<[number, number, number]>(
          ['files', 'tokens', 'used'],
          'Files: {files}. Tokens in the code: {used} of {tokens}'
        ),
        deprecated: 'Deprecated tokens in the code',
        deprecatedIn: message<[number]>(['files'], 'files: {files}'),
        hardcoded: 'Hardcoded values',
        replace: 'use token',
        noToken: 'no token has this value',
        unused: 'Tokens not found in scanned files',
        top: 'Direct token references',
        uses: message<[number, number]>(['count', 'files'], 'mentions: {count}, files: {files}'),
        setup: {
          stat: 'Not set up',
          text: 'Choose folders to scan for CSS variables, deprecated tokens, and hardcoded values.',
          failed: 'The code at these paths could not be read. Check the paths.',
          label: 'Folders and files with code',
          suggest: 'Found in the project:',
          save: 'Turn the check on',
        },
      },
    },
  },
};

export type AuditMessages = (typeof dictionary)['en'];
export const auditEnglish = dictionary.en;

export const getAuditMessages = (locale: MessageLocale): AuditMessages =>
  pickMessages('audit', dictionary as Record<string, AuditMessages>, locale);
