'use client';

import { QuestionMarkCircleIcon } from '@heroicons/react/16/solid';
import { Button, Dialog, Tooltip } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { getMessages } from '../i18n.ts';
import { getHelpMessages, helpAnchor, type HelpTopicId } from '../i18n-help.ts';
import { useEdit } from './EditContext.tsx';
import { HelpBlockView } from './HelpBlocks.tsx';

interface HelpLinkProps {
  topic: HelpTopicId;
  /** Блок темы (якорь): окно прокручивается к нему. */
  block?: string;
  /** Только значок с подсказкой: для строки заголовка внутри страницы. Иначе — кнопка с текстом, без значка. */
  compact?: boolean;
}

/**
 * Справка в окне поверх страницы (только `tokenbook dev`): человек читает и остаётся там, где работал.
 * Вне режима правки ничего не показывает. Полный раздел «Помощь» открывается ссылкой в окне.
 */
/** Якорь блока в окне помощи: свой, чтобы не совпасть с блоками самой страницы (`#import` в «Настройках»). */
const dialogAnchor = (block: string) => `tb-help-block-${block}`;

const HelpLink = ({ topic, block, compact = false }: HelpLinkProps) => {
  const edit = useEdit();
  const [open, setOpen] = useState(false);
  // Dialog pbcomponents выбирает начальные стили по window.innerWidth: до гидрации окна нет.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );

  useEffect(() => {
    if (!open || !block) return;
    // Окно открывается с анимацией: к блоку прокручиваем, когда оно уже на месте.
    const timer = setTimeout(
      () =>
        document
          .querySelector(`[data-tb-help] [id="${dialogAnchor(block)}"]`)
          ?.scrollIntoView({ block: 'start' }),
      150
    );
    return () => clearTimeout(timer);
  }, [open, block]);

  if (!edit || process.env.TOKENBOOK_BUILD === '1') return null;
  const help = getHelpMessages(edit.locale);
  const current = help.topics[topic];
  const button = (
    <Button
      size='xs'
      color='secondary'
      theme={compact ? 'ghost' : 'light'}
      leftIcon={compact ? QuestionMarkCircleIcon : undefined}
      aria-label={compact ? edit.helpLabel : undefined}
      onClick={() => setOpen(true)}
      className='tb:w-auto! tb:shrink-0'
    >
      {compact ? undefined : edit.helpLabel}
    </Button>
  );
  return (
    <>
      {compact ? <Tooltip content={edit.helpLabel}>{button}</Tooltip> : button}
      {mounted && (
        <Dialog
          id={`tb-help-${topic}`}
          open={open}
          onOpenChange={setOpen}
        >
          <Dialog.Header className='tb-root tb:flex tb:flex-col tb:gap-y-8'>
            <h2 className='tb:text-h24 tb:desktop:text-h32 tb:text-text-primary tb:tracking-[-0.02em]'>
              {current.title}
            </h2>
            <p className='tb:text-t16 tb:text-text-primary tb:max-w-680'>{current.lead}</p>
          </Dialog.Header>
          <Dialog.Body className='tb-root'>
            <div
              data-tb-help=''
              className='tb:flex tb:flex-col tb:gap-y-32'
            >
              {current.blocks.map((item) => (
                <HelpBlockView
                  key={item.id}
                  block={item}
                  helpHref={edit.helpHref}
                  anchor={dialogAnchor(item.id)}
                />
              ))}
              <Link
                href={`${edit.helpHref}#${block ? helpAnchor(topic, block) : topic}`}
                className='tb-link tb:text-t14 tb:self-start'
              >
                {help.openFull}
              </Link>
            </div>
          </Dialog.Body>
          <Dialog.Close aria-label={getMessages(edit).close} />
        </Dialog>
      )}
    </>
  );
};

export default HelpLink;
