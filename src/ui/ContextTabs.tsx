'use client';

import { useState } from 'react';
import FileBlock from './FileBlock.tsx';
import Pills from './Pills.tsx';

interface ContextTabsProps {
  /** Файлы вкладками: имя файла — подпись пилюли. */
  files: { name: string; content: string; url?: string }[];
  labels: { open: string; copy: string; copied: string; files: string };
}

/** Файлы по пилюлям с именем файла; в блоке — содержимое с кнопками «Открыть» и «Копировать». */
const ContextTabs = ({ files, labels }: ContextTabsProps) => {
  const [index, setIndex] = useState(0);
  const selected = index < files.length ? index : 0;
  const file = files[selected];
  if (!file) return null;

  return (
    <div className='tb:flex tb:flex-col tb:gap-y-16'>
      {files.length > 1 && (
        <Pills
          items={files.map((item) => ({ label: item.name }))}
          index={selected}
          onChange={setIndex}
          label={labels.files}
        />
      )}
      <FileBlock
        key={`${selected}:${file.name}`}
        content={file.content}
        url={file.url}
        labels={labels}
      />
    </div>
  );
};

export default ContextTabs;
