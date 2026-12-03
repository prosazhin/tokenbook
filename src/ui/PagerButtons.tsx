'use client';

import { ArrowLeftIcon, ArrowRightIcon } from '@heroicons/react/16/solid';
import { Button } from '@prosazhin/pbcomponents';
import Link from './Link.tsx';

/** Соседний раздел: адрес и название. */
export interface PagerTarget {
  href: string;
  title: string;
}

interface PagerProps {
  prev?: PagerTarget;
  next?: PagerTarget;
}

/** Соседние разделы с названиями — внизу страницы. */
export const PagerLinks = ({ prev, next }: PagerProps) => (
  <nav className='tb:border-secondary-200 tb:flex tb:justify-between tb:gap-x-16 tb:border-t tb:pt-24'>
    {prev ? (
      <Button
        size='s'
        color='secondary'
        theme='ghost'
        leftIcon={ArrowLeftIcon}
        href={prev.href}
        linkComponent={Link}
        className='tb:w-auto!'
      >
        {prev.title}
      </Button>
    ) : (
      <span />
    )}
    {next && (
      <Button
        size='s'
        color='secondary'
        theme='ghost'
        rightIcon={ArrowRightIcon}
        href={next.href}
        linkComponent={Link}
        className='tb:w-auto!'
      >
        {next.title}
      </Button>
    )}
  </nav>
);
