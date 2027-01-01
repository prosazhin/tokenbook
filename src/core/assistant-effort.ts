const order = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type Effort = (typeof order)[number];
export type Reasoning = Effort | 'auto';

/** Пустой список означает отсутствие параметра, а не отключение рассуждений. */
export function modelEfforts(company: string, model: string, advertised?: unknown): Effort[] {
  const name = model.replace(/-(?:\d{4}-\d{2}-\d{2}|\d{8})$/, '');
  const standard: Effort[] = ['low', 'medium', 'high'];
  switch (company) {
    case 'openai':
      if (/^gpt-5(?:-mini|-nano)?$/.test(name)) return ['minimal', ...standard];
      if (name === 'gpt-5.1') return ['none', ...standard];
      if (
        /^gpt-(?:5\.(?:2|4(?:-mini|-nano)?|5|6(?:-sol|-terra|-luna)?)|6-(?:sol|luna)|6\.1-terra)$/.test(
          name
        )
      )
        return ['none', ...standard, 'xhigh'];
      // Для текстовых Chat Completions не переносим max из Responses.
      if (/^gpt-(?:6-astra|6\.1-sol|6\.2-(?:sol|astra)|6\.3-astra)$/.test(name))
        return [...standard, 'xhigh'];
      return /^(?:o1|o3(?:-mini)?|o4-mini)$/.test(name) ? standard : [];
    case 'gemini':
      if (/^gemini-2\.5-flash(?:-lite)?$/.test(name)) return ['none', ...standard];
      if (name === 'gemini-3-pro-preview') return ['low', 'high'];
      if (/^gemini-(?:3-flash|3\.[15]-flash-lite|3\.6-flash)(?:-preview)?$/.test(name))
        return ['minimal', ...standard];
      if (name === 'gemini-helium') return ['minimal', ...standard, 'xhigh'];
      if (/^gemini-4-(?:neon|hydrogen)$/.test(name)) return [...standard, 'xhigh'];
      return /^gemini-(?:2\.5-pro|3\.1-pro-preview|3\.8-flash|4-carbon)$/.test(name)
        ? standard
        : [];
    case 'groq':
      if (name === 'qwen/qwen3.8-27b') return ['none', ...standard];
      if (name === 'meta-models/muse-spark-open') return [...standard, 'xhigh'];
      return /^openai\/gpt-oss-(20|120)b$/.test(name) ? standard : [];
    case 'anthropic':
      if (name === 'claude-haiku-4-5') return ['none'];
      if (name === 'claude-opus-4-5') return ['none', ...standard];
      if (/^claude-(?:opus|sonnet)-4-6$/.test(name)) return ['none', ...standard, 'max'];
      if (/^claude-(?:opus-4-[78]|opus-5|sonnet-5|haiku-5-5)$/.test(name))
        return ['none', ...standard, 'xhigh', 'max'];
      if (/^claude-(?:opus-5-[56]|sonnet-5-[56]|fable-5(?:-[12])?)$/.test(name))
        return [...standard, 'xhigh', 'max'];
      return [];
    case 'xai':
      if (name === 'grok-5-beta') return [...standard, 'max'];
      if (/^grok-4\.[67]$/.test(name)) return [...standard, 'xhigh'];
      if (name === 'grok-4.5') return standard;
      if (name === 'grok-4.3') return ['none', 'low', 'medium'];
      if (/^grok-3-mini(?:-fast)?(?:-latest)?$/.test(name)) return ['low', 'high'];
      return [];
    case 'mistral':
      if (name === 'mistral-large-4-0') return standard;
      if (/^zai-glm-5-3(?:-flash)?$/.test(name)) return ['low', 'high', 'max'];
      if (/^mistral-(?:small-2603|medium-3-5)$/.test(name)) return ['none', 'high'];
      return [];
    case 'deepseek':
      return /^deepseek-(?:v4-pro|(?:v4-)?flash)$/.test(name) ? ['none', 'low', 'high', 'max'] : [];
    case 'openrouter':
      return order.filter(
        (level) => advertised === null || (Array.isArray(advertised) && advertised.includes(level))
      );
    default:
      return [];
  }
}

/** Авто не включает дорогие xhigh/max. Уровень для обычной задачи не выше medium. */
export function taskEffort(levels: Effort[], task: 'short' | 'normal' | 'audit'): Effort | null {
  if (task === 'audit' && levels.includes('high')) return 'high';
  if (task !== 'short' && levels.includes('medium')) return 'medium';
  if (levels.includes('low')) return 'low';
  return levels.find((level) => level !== 'max' && level !== 'xhigh') ?? null;
}

export function effortChoices(levels: Effort[]): Reasoning[] {
  return taskEffort(levels, 'short') !== taskEffort(levels, 'audit') ? [...levels, 'auto'] : levels;
}

export function defaultEffort(levels: Effort[]): Effort | null {
  return (
    taskEffort(levels, 'short') ??
    levels.find((level) => level === 'xhigh' || level === 'max') ??
    null
  );
}
