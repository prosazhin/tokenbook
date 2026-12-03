'use client';

import { EyeSlashIcon } from '@heroicons/react/16/solid';
import { Tooltip } from '@prosazhin/pbcomponents';

/** Значок «не публикуется» у пункта меню в режиме правки; пояснение — в подсказке при наведении. */
const UnpublishedMark = ({ label }: { label: string }) => (
  <Tooltip content={label}>
    <span className='tb:inline-flex'>
      <EyeSlashIcon
        className='tb:text-text-secondary tb:size-14'
        aria-label={label}
        role='img'
      />
    </span>
  </Tooltip>
);

export default UnpublishedMark;
