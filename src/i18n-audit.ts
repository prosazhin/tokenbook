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
      'Аудит смотрит на значения токенов: читается ли текст, видны ли границы, ровная ли палитра. Он ничего не меняет — показывает, что стоит поправить.',
    legend: {
      warning: 'не проходит стандарт доступности WCAG — исправьте',
      info: 'совет или договорённость — решите сами',
      ok: 'ничего делать не нужно',
    },
    todo: 'Что делать',
    heuristic: 'порог — ориентир',
    noTheme: 'без тем',
    showAll: message(['count'], 'Показать остальные ({count})', 'ru'),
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
          '{failing, plural, =0 {{large, plural, =0 {} other {Пары с контрастом от 3:1 до 4.5:1 оставьте заголовкам и подписям от 24px. Для обычного текста возьмите цвет контрастнее.}}} other {Сделайте цвет текста темнее или фон светлее (в тёмной теме — наоборот), пока контраст не станет от 4.5:1. Проблемные пары — вверху списка.}}',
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
          '{failing, plural, =0 {} other {Если по этой границе или значку человек узнаёт поле или кнопку — сделайте цвет контрастнее. Декоративным линиям и разделителям это не нужно: их можно оставить.}}',
          'ru'
        ),
        threshold: 'порог 3:1',
        onSurface: 'на фоне темы',
      },
      apca: {
        title: 'Размер текста для каждой пары (APCA)',
        nav: 'APCA',
        rule: 'APCA — новый способ считать контраст, кандидат в WCAG 3. Он учитывает размер: чем слабее контраст, тем крупнее должен быть текст. Это справка, требований по нему пока нет.',
        more: 'Для какого размера текста годится каждая пара',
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
        rule: 'Как токены ссылаются друг на друга: нет ли лишних цветов в палитре и повторов.',
        stat: message(
          ['unused', 'duplicates', 'similar'],
          '{unused, plural, =0 {{duplicates, plural, =0 {{similar, plural, =0 {Лишнего нет} other {Почти одинаковых: {similar}}}} other {Одинаковых цветов: {duplicates}{similar, plural, =0 {} other {, почти одинаковых: {similar}}}}}} other {Цветов палитры без использования: {unused}{duplicates, plural, =0 {} other {, одинаковых цветов: {duplicates}}}{similar, plural, =0 {} other {, почти одинаковых: {similar}}}}}',
          'ru'
        ),
        fix: message(
          ['problems'],
          '{problems, plural, =0 {} other {Это не ошибки. Цвета, на которые никто не ссылается, можно удалить или оставить про запас. Одинаковые и почти одинаковые цвета лучше объединить.}}',
          'ru'
        ),
        similar: 'Почти одинаковые цвета',
        similarHint: 'На экране эти цвета не отличить. Оставьте один из пары.',
        layers: { primitive: 'Примитивы', semantic: 'Смысловые' },
        palette: 'Палитра',
        paletteUsed: message(['used', 'total'], '{used} из {total} ступеней используется', 'ru'),
        unused: 'Ступени без ссылок',
        duplicates: 'Примитивы с одинаковым цветом',
      },
      cvd: {
        title: 'Статусные цвета и дальтонизм',
        nav: 'Дальтонизм',
        rule: 'Как цвета «успех», «ошибка» и «предупреждение» видят люди с дальтонизмом. Красный и зелёный плохо различает примерно каждый двадцатый мужчина.',
        stat: message(
          ['merging', 'total'],
          '{merging, plural, =0 {Статусы различимы: пар {total}} other {Статусы легко спутать: {merging} из {total} пар}}',
          'ru'
        ),
        fix: message(
          ['merging'],
          '{merging, plural, =0 {} other {Не передавайте статус только цветом: добавьте значок или подпись — тогда это не проблема. Если хотите развести сами цвета, сделайте их разными по светлоте.}}',
          'ru'
        ),
        closeness: message(
          ['closeness'],
          '{closeness, select, same {почти не отличить} hard {отличить трудно} other {отличить легко}}',
          'ru'
        ),
        views: {
          normal: 'Норма',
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
        scale: 'меньше — похожи',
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
          '{broken, plural, =0 {} other {В отмеченной шкале одна из ступеней светлее или темнее соседней не по порядку. Проверьте её значение.}}',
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
          '{problems, plural, =0 {} other {Сетка 4px — договорённость, а не стандарт: если размеры вроде 6, 10 или 14px нужны намеренно, оставьте их. Текст мельче 12px читать трудно — берите его только для коротких подписей.}}',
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
        focusHint: 'Рамку фокуса тоньше 2px трудно заметить (WCAG 2.4.13).',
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
        rule: 'Какие токены есть в коде проекта, а какие нет, и где вместо токена значение вписано вручную.',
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
        hardcoded: 'Значения вручную вместо токена',
        replace: 'есть токен',
        noToken: 'токена с таким значением нет',
        unused: 'Токены, которых нет в коде',
        top: 'Чаще всего',
        uses: message(['count', 'files'], 'упоминаний: {count}, файлов: {files}', 'ru'),
        setup: {
          stat: 'Не настроено',
          text: 'Укажите папки с кодом: аудит найдёт токены, которых нет в коде, устаревшие токены и значения, вписанные вручную.',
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
    stats: { checks: 'Fine', violations: 'Violations', review: 'To review', score: 'Score' },
    levels: { ok: 'Fine', info: 'Review', warning: 'Violation' },
    intro:
      'The audit looks at token values: is the text readable, are the borders visible, is the palette even. It changes nothing — it shows what is worth fixing.',
    legend: {
      warning: 'fails the WCAG accessibility standard — fix it',
      info: 'advice or a convention — your call',
      ok: 'nothing to do',
    },
    todo: 'What to do',
    heuristic: 'the threshold is a guide',
    noTheme: 'no themes',
    showAll: message<[number]>(['count'], 'Show the rest ({count})'),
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
          '{failing, plural, =0 {{large, plural, =0 {} other {Keep pairs between 3:1 and 4.5:1 for headings and labels of 24px and up. Pick a stronger color for regular text.}}} other {Make the text darker or the background lighter (the other way round in a dark theme) until the contrast reaches 4.5:1. The weak pairs are at the top of the list.}}'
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
          '{failing, plural, =0 {} other {If people recognise a field or a button by this border or icon, make the color stronger. Decorative lines and dividers do not need it: leave them as they are.}}'
        ),
        threshold: 'threshold 3:1',
        onSurface: 'on the theme surface',
      },
      apca: {
        title: 'Text size for each pair (APCA)',
        nav: 'APCA',
        rule: 'APCA is a newer way to measure contrast, a candidate for WCAG 3. It takes size into account: the weaker the contrast, the larger the text must be. This is a reference, there are no requirements yet.',
        more: 'Which text size each pair is good for',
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
        rule: 'How tokens refer to each other: extra colors in the palette and repeats.',
        stat: message<[number, number, number]>(
          ['unused', 'duplicates', 'similar'],
          '{unused, plural, =0 {{duplicates, plural, =0 {{similar, plural, =0 {Nothing extra} other {Almost identical colors: {similar}}}} other {Identical colors: {duplicates}{similar, plural, =0 {} other {, almost identical: {similar}}}}}} other {Unused palette colors: {unused}{duplicates, plural, =0 {} other {, identical: {duplicates}}}{similar, plural, =0 {} other {, almost identical: {similar}}}}}'
        ),
        fix: message<[number]>(
          ['problems'],
          '{problems, plural, =0 {} other {These are not errors. Colors that nothing refers to can be removed or kept in reserve. Identical and almost identical colors are better merged.}}'
        ),
        similar: 'Almost identical colors',
        similarHint: 'These colors look the same on screen. Keep one of each pair.',
        layers: { primitive: 'Primitives', semantic: 'Semantic' },
        palette: 'Palette',
        paletteUsed: message<[number, number]>(['used', 'total'], '{used} of {total} steps in use'),
        unused: 'Steps without references',
        duplicates: 'Primitives with the same color',
      },
      cvd: {
        title: 'Status colors and color blindness',
        nav: 'Color blindness',
        rule: 'How people with color blindness see the success, error and warning colors. About one man in twenty has trouble telling red from green.',
        stat: message<[number, number]>(
          ['merging', 'total'],
          '{merging, plural, =0 {Statuses are distinct: {total} pairs} other {Statuses are easy to confuse: {merging} of {total} pairs}}'
        ),
        fix: message<[number]>(
          ['merging'],
          '{merging, plural, =0 {} other {Do not show a status by color alone: add an icon or a label, and this stops being a problem. To separate the colors themselves, make them differ in lightness.}}'
        ),
        // Насколько похожи цвета: same — почти одинаковы, hard — трудно различить, apart — различимы.
        closeness: message<[string]>(
          ['closeness'],
          '{closeness, select, same {almost the same} hard {hard to tell apart} other {easy to tell apart}}'
        ),
        views: {
          normal: 'Normal',
          prot: 'Protanopia',
          deut: 'Deuteranopia',
          trit: 'Tritanopia',
        },
        families: { success: 'Success', danger: 'Error', warning: 'Warning', info: 'Info' },
        distance: 'Distance',
        merges: message<[string]>(['view'], 'merge: {view}'),
        hard: message<[string]>(['view'], 'hard to tell apart: {view}'),
        apart: 'distinct',
        scale: 'smaller — more alike',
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
          '{broken, plural, =0 {} other {In the marked scale one step is lighter or darker than its neighbour out of order. Check its value.}}'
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
          '{problems, plural, =0 {} other {The 4px grid is a convention, not a standard: if sizes like 6, 10 or 14px are intended, keep them. Text under 12px is hard to read — use it for short labels only.}}'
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
        focusHint: 'A focus ring under 2px is hard to notice (WCAG 2.4.13).',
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
        rule: 'Which tokens are in the project code and which are not, and where a value is written by hand instead of a token.',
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
        hardcoded: 'Hand-written values instead of a token',
        replace: 'use token',
        noToken: 'no token has this value',
        unused: 'Tokens not in the code',
        top: 'Most used',
        uses: message<[number, number]>(['count', 'files'], 'mentions: {count}, files: {files}'),
        setup: {
          stat: 'Not set up',
          text: 'Point to the code folders: the audit finds tokens missing from the code, deprecated tokens and values written by hand.',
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
