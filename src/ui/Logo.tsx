import clsx from 'clsx';

// Пиксельные буквы 4×7: решётка — закрашенная клетка. Слова «token» и «book» собираются из них без шрифта.
const GLYPHS: Record<string, string[]> = {
  t: ['.#..', '.#..', '####', '.#..', '.#..', '.#..', '..##'],
  o: ['....', '....', '.##.', '#..#', '#..#', '#..#', '.##.'],
  k: ['#...', '#...', '#..#', '#.#.', '##..', '#.#.', '#..#'],
  e: ['....', '....', '.##.', '#..#', '####', '#...', '.###'],
  n: ['....', '....', '###.', '#..#', '#..#', '#..#', '#..#'],
  b: ['#...', '#...', '###.', '#..#', '#..#', '#..#', '###.'],
};

// Раскрытая книга 15×9: пиксельный контур с корешком посередине и тремя строками текста на странице.
const BOOK = [
  '.######.######.',
  '#......#......#',
  '#.####.#.####.#',
  '#......#......#',
  '#.####.#.####.#',
  '#......#......#',
  '#.####.#.####.#',
  '#......#......#',
  '.######.######.',
];

const pixels = (rows: string[], offsetX = 0, offsetY = 0) =>
  rows.flatMap((row, y) =>
    [...row].flatMap((cell, x) => (cell === '#' ? [`M${x + offsetX} ${y + offsetY}h1v1h-1z`] : []))
  );

/** Слово из пиксельных букв: SVG из клеток, цвет — `currentColor`. */
const PixelWord = ({ word, cell = 1.5 }: { word: string; cell?: number }) => {
  const width = word.length * 5 - 1;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} 7`}
      width={width * cell}
      height={7 * cell}
      shapeRendering='crispEdges'
      fill='currentColor'
      className='tb:shrink-0'
    >
      <path d={[...word].flatMap((letter, index) => pixels(GLYPHS[letter], index * 5)).join('')} />
    </svg>
  );
};

/** Знак: раскрытая книга синим пиксельным контуром, клетка — 1,5 px. */
const Mark = ({ cell = 1.5 }: { cell?: number }) => (
  <svg
    aria-hidden
    viewBox='0 0 15 9'
    width={15 * cell}
    height={9 * cell}
    shapeRendering='crispEdges'
    className='tb:text-primary-400 tb:shrink-0'
    fill='currentColor'
  >
    <path d={pixels(BOOK).join('')} />
  </svg>
);

/**
 * Логотип tokenbook: знак и два пиксельных слова одной высоты — «token» акцентным цветом, «book» цветом текста.
 * Используется в строке «Собрано с помощью».
 */
export const TokenbookLogo = ({ className }: { className?: string }) => (
  <span
    className={clsx('tb:text-text-primary tb:inline-flex tb:items-center tb:gap-x-6', className)}
  >
    <Mark />
    <span className='tb:inline-flex tb:items-center tb:gap-x-4'>
      <span className='tb:text-primary-400 tb:inline-flex'>
        <PixelWord word='token' />
      </span>
      <PixelWord word='book' />
    </span>
  </span>
);
