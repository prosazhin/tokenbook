import {
  HELP_TOPICS,
  getHelpMessages,
  helpAnchor,
  type HelpBlock,
  type HelpTopicId,
} from '../i18n-help.ts';

import { BUNDLED_LOCALES } from '../i18n-locales.ts';
import { assistantText } from '../i18n-assistant.ts';

// Заголовки и подсказки чата ведут к тем же блокам на всех языках.
const headings = new Map<string, [HelpTopicId, string]>();
for (const language of ['ru', 'en', ...BUNDLED_LOCALES]) {
  const t = assistantText(language);
  for (const [prompt, topic, block] of [
    [t.settingsPrompt, 'settings', 'import'],
    [t.languagePrompt, 'settings', 'project'],
    [t.hidePrompt, 'settings', 'hidden'],
    [t.saveStyles, 'settings', 'generate'],
    [t.findVariable, 'start', 'result'],
    [t.usagePrompt, 'audit', 'usage'],
    [t.createPrompt, 'tokens', 'manage'],
    [t.referencePrompt, 'tokens', 'refs'],
    [t.themePrompt, 'tokens', 'themes'],
    [t.connectPrompt, 'tokens', 'where'],
    [t.checkPrompt, 'tokens', 'check'],
    [t.helpPrompt, 'settings', 'build'],
    [t.searchPrompt, 'start', 'result'],
  ] as const)
    headings.set(
      prompt
        .toLowerCase()
        .replace(/[?？!.]+$/, '')
        .trim(),
      [topic, block]
    );
  const { topics } = getHelpMessages(language);
  for (const topic of HELP_TOPICS)
    for (const block of topics[topic].blocks)
      headings.set(
        block.title
          .toLowerCase()
          .replace(/[?？!.]+$/, '')
          .trim(),
        [topic, block.id]
      );
}

// Только редакторские темы из встроенной справки. Порядок задаёт приоритет точных
// названий перед общими действиями вроде «импортировать» или «опубликовать».
const topics: [HelpTopicId, string, RegExp][] = [
  [
    'audit',
    'usage',
    /токен\S*.{0,32}в коде|использовани\S* в коде|tokens?.{0,24}in (?:the |my )?code|token usage/i,
  ],
  [
    'audit',
    'off',
    /(?:отключ|выключ|убрать).{0,28}(?:проверк|контраст|аудит)|(?:disable|turn off|skip).{0,28}(?:check|contrast|audit)/i,
  ],
  [
    'start',
    'folders',
    /где.{0,32}(?:хранят|лежат|находят).{0,24}(?:файл|токен|данн)|where.{0,32}(?:token files?|tokens? stored|project files?)|where.{0,20}stor\w* tokens?/i,
  ],
  [
    'ai',
    'assistant-use',
    /(?:провер|примен|приня|отмен).{0,20}предложени|(?:review|apply|accept|undo).{0,16}suggestion/i,
  ],
  ['settings', 'assistant', /настройк\S* (?:для )?ии|\bai settings\b|settings for (?:the )?ai/i],
  [
    'tokens',
    'check',
    /как.{0,16}провер\S* (?:мои )?изменени|(?:check|validate) (?:my |the )?changes/i,
  ],
  ['settings', 'import', /\bfigma\b|фигм/i],
  [
    'settings',
    'project',
    /язык|перевод|локализ|language|translation|locale|locali[sz]|назван\S* проекта|project (name|title)/i,
  ],
  ['settings', 'github', /github pages/i],
  ['settings', 'versions', /верси\S* сайта|журнал изменен|site version|changelog/i],
  ['settings', 'hidden', /скрыть|скрыт\S* раздел|\bhide\b|hidden section/i],
  [
    'ai',
    'assistant-data',
    /какие данные.{0,20}(?:получ|уход|отправ|переда)|что получит модель|what (?:data )?.{0,16}(?:sent to|shared with|model receive)/i,
  ],
  [
    'ai',
    'assistant-chat',
    /(?:модел|глубин).{0,16}в чат|(?:model|effort).{0,16}in (?:this |the )?chat/i,
  ],
  ['ai', 'mcp', /\bmcp\b/i],
  ['ai', 'files', /llms\.txt|design\.md|контекст для ии|ai context/i],
  [
    'ai',
    'assistant',
    /ии[- ]?помощ|\bai assistant\b|ключ\S* (?:api|модел)|api key|(?:сменить|выбрать|подключить) модел|(?:choose|connect|switch|change) (?:a |the )?model|глубин\S* рассужд|reasoning effort/i,
  ],
  ['tokens', 'format', /формат\S* токен|\btoken formats?\b/i],
  ['tokens', 'import', /импорт|\bimport\b|tokens studio/i],
  [
    'settings',
    'generate',
    /(?:css|scss|tailwind|swiftui|android|файл\S* стил).*(?:publish|export|save|generate|публи|экспорт|сохран|выгруз|генер)|(?:publish|export|save|generate|публи|экспорт|сохран|выгруз|генер).*(?:css|scss|tailwind|swiftui|android|файл\S* стил)/i,
  ],
  ['settings', 'build', /опубликов|публикаци|собрать сайт|\bpublish\b|build (?:the |a )?site/i],
  [
    'tokens',
    'themes',
    /(?:добав|созда|настро)\S*.{0,24}тем[уы]|(?:add|create|configure).{0,24}theme/i,
  ],
  [
    'tokens',
    'refs',
    /сослаться|ссылк\S* на токен|token reference|reference (?:a |another )?token/i,
  ],
  ['tokens', 'where', /подключ\S* (?:файл\S* )?json|connect (?:a )?json/i],
  [
    'tokens',
    'manage',
    /(?:как|где).{0,16}(?:созда|добав|измен|поменя|удал|переимен).{0,24}токен|how.{0,16}(?:add|create|edit|change|update|delete|rename).{0,24}token/i,
  ],
  ['rules', 'add', /(?:добав|созда)\S*.{0,16}правил|(?:add|create).{0,16}rule/i],
  ['audit', 'apca', /\bapca\b/i],
  ['audit', 'text', /как провер\S* контраст|how.{0,12}check contrast/i],
  ['audit', 'read', /как (?:читать|запустить) (?:аудит|отчёт)|how.{0,16}(?:read|run).{0,16}audit/i],
  ['start', 'run', /установ\S* tokenbook|install tokenbook/i],
  ['start', 'result', /найти токен|поиск токен|token search|search for tokens|find (?:a )?token/i],
];

export function assistantHelp(prompt: string, screen: string, locale: string) {
  const question = prompt
    .trim()
    .toLowerCase()
    .replace(/[?？!.]+$/, '')
    .trim();
  const match =
    headings.get(question) ??
    headings.get(question.replace(/^(?:how (?:to|do i|can i)|как) /, '')) ??
    topics.find(([, , pattern]) => pattern.test(prompt));
  const save =
    /^(?:как (?:это )?сохранить|how (?:do i |to )?save)(?: changes| изменения)?\??$/i.test(
      prompt.trim()
    );
  const topic =
    match?.[0] ?? (save && (screen === 'settings' || screen === 'css') ? 'settings' : undefined);
  if (!topic) return;
  const id = match?.[1] ?? (screen === 'css' ? 'generate' : 'save');
  const block: HelpBlock | undefined = getHelpMessages(locale).topics[topic].blocks.find(
    (b) => b.id === id
  );
  if (!block) return;
  const lines = [...(block.text ?? []), ...(block.steps ?? []), ...(block.list ?? [])];
  return {
    link: { anchor: helpAnchor(topic, id), title: block.title },
    excerpt: [
      block.title,
      ...lines.slice(0, id === 'project' && !/перевод|translat/i.test(prompt) ? 1 : 4),
    ]
      .join('\n')
      .slice(0, 1000),
  };
}
