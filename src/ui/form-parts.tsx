import { Badge, Checkbox, Field, Input, Toggle } from '@prosazhin/pbcomponents';
import clsx from 'clsx';
import type { ReactElement, ReactNode } from 'react';

/** Блок настроек без рамок и разделителей: заголовок, пояснение, под ними поля. */
export const Group = ({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) => (
  <section className='tb:flex tb:flex-col tb:gap-y-20'>
    <div className='tb:flex tb:max-w-680 tb:flex-col tb:gap-y-4'>
      <h2 className='tb:text-h20 tb:text-text-primary'>{title}</h2>
      {hint && <p className='tb:text-t14 tb:text-text-primary'>{hint}</p>}
    </div>
    <div className='tb:min-w-0'>{children}</div>
  </section>
);

/** Вертикальный стек блоков настроек. */
export const Groups = ({ children }: { children: ReactNode }) => (
  <div className='tb:flex tb:flex-col tb:gap-y-48 tb:sm-min:gap-y-72'>{children}</div>
);

/** Поле формы: подпись, элемент ввода и пояснение под ним — через `Field` из дизайн-системы. */
export const Label = ({
  text,
  description,
  children,
}: {
  text: string;
  description?: ReactNode;
  children: ReactElement;
}) => (
  <Field>
    <Field.Label>{text}</Field.Label>
    <Field.Control>{children}</Field.Control>
    {description && <Field.Description>{description}</Field.Description>}
  </Field>
);

/** Подпись над группой переключателей или радиокнопок: у них нет одного поля ввода, поэтому без `Field`. */
export const LabelGroup = ({ text, children }: { text: string; children: ReactNode }) => (
  <div className='tb:flex tb:w-full tb:flex-col tb:gap-y-4'>
    <span className='tb:text-tm14 tb:text-text-primary'>{text}</span>
    {children}
  </div>
);

/** Строка с переключателем: название слева, переключатель у правого края. Без подсветки — её нет у переключателя в библиотеке. */
export const ToggleRow = ({
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  description?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <Toggle
    size='s'
    labelPlace='left'
    checked={checked}
    disabled={disabled}
    description={description}
    onChange={onChange}
    wrapperClassName='tb:w-full tb:py-6'
  >
    {title}
  </Toggle>
);

/** Список строк с переключателями или флажками. */
export const ToggleList = ({ children }: { children: ReactNode }) => (
  <div className='tb:flex tb:flex-col tb:gap-y-4'>{children}</div>
);

/** Ячейка поля в строке: растёт по ширине, но не уже `min`. */
export const Cell = ({ children, grow = 1 }: { children: ReactNode; grow?: number }) => (
  <div
    className='tb:min-w-120 tb:basis-120'
    style={{ flexGrow: grow }}
  >
    {children}
  </div>
);

/** Статус ключа или токена из переменной окружения: значок «подключён / не подключён» и имя переменной. */
export const KeyStatus = ({
  configured,
  connected,
  missing,
  label,
  env,
}: {
  configured: boolean;
  connected: string;
  missing: string;
  label: string;
  env: string;
}) => (
  <div className='tb:flex tb:flex-wrap tb:items-center tb:gap-x-12 tb:gap-y-4'>
    <Badge
      size='xs'
      color={configured ? 'success' : 'secondary'}
      theme='light'
      className='tb:w-fit tb:max-w-full tb:h-auto!'
      textClassName='tb:min-w-0! tb:text-center tb:whitespace-normal tb:wrap-anywhere'
    >
      {configured ? connected : missing}
    </Badge>
    <span className='tb:text-t14 tb:text-text-secondary'>{label}</span>
    <code className='tb:text-t12 tb:text-text-primary'>{env}</code>
  </div>
);

/** Короткие названия помещаются в три колонки, пояснениям оставляем больше места. */
export const OptionGrid = ({
  children,
  columns = 2,
}: {
  children: ReactNode;
  /** Три колонки — для коротких пунктов (языки, разделы). */
  columns?: 2 | 3;
}) => (
  <div
    className={clsx(
      'tb:grid tb:grid-cols-1 tb:gap-8 tb:sm-min:grid-cols-2',
      columns === 3 && 'tb:lg-min:grid-cols-3'
    )}
  >
    {children}
  </div>
);

/** Карточка варианта: вся карточка — подпись переключателя, включённая обведена цветом. */
export const OptionCard = ({
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  description?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) => (
  <div
    className={clsx(
      'tb:flex tb:rounded-12 tb:border tb:px-12 tb:py-8 tb:transition-colors tb:duration-150',
      checked ? 'tb:border-primary-200' : 'tb:border-secondary-200'
    )}
  >
    <Toggle
      size='s'
      labelPlace='left'
      checked={checked}
      disabled={disabled}
      description={description}
      onChange={onChange}
      wrapperClassName='tb:w-full tb:py-2'
    >
      {title}
    </Toggle>
  </div>
);

export interface GenerateItem {
  format: string;
  path: string;
}

/**
 * Файлы стилей: формат включается флажком, а поле пути лежит в той же подсвечиваемой строке.
 * Один компонент на страницу «Настройки» и страницу «CSS».
 */
export const GenerateFields = ({
  formats,
  value,
  onChange,
  text,
}: {
  formats: readonly string[];
  value: GenerateItem[];
  onChange: (next: GenerateItem[]) => void;
  text: {
    formats: Record<string, string>;
    hints: Record<string, string>;
    path: string;
    examples: Record<string, string>;
  };
}) => (
  <div className='tb:-mx-12 tb:flex tb:flex-col'>
    {formats.map((format) => {
      const items = value.filter((entry) => entry.format === format);
      return (
        <div
          key={format}
          className='tb:hover:bg-secondary-50 tb:rounded-8 tb:transition-colors tb:duration-150'
        >
          <Checkbox
            size='s'
            checked={items.length > 0}
            description={text.hints[format]}
            onChange={(on) =>
              onChange(
                on
                  ? [...value, { format, path: '' }]
                  : value.filter((entry) => entry.format !== format)
              )
            }
            wrapperClassName='tb:w-full tb:px-12 tb:py-8'
          >
            {text.formats[format]}
          </Checkbox>
          {items.map((item, index) => (
            <div
              key={index}
              className='tb:px-12 tb:pb-8 tb:pl-40'
            >
              <Input size='s'>
                <Input.Control
                  value={item.path}
                  placeholder={text.examples[format]}
                  aria-label={text.path}
                  onChange={(path) =>
                    onChange(value.map((entry) => (entry === item ? { ...entry, path } : entry)))
                  }
                />
              </Input>
            </div>
          ))}
        </div>
      );
    })}
  </div>
);
