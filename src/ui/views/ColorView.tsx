import clsx from 'clsx';
import type { CSSProperties, ReactNode } from 'react';
import { colorAlpha } from '../../core/format.ts';
import type { GroupModel, TokenModel } from '../../core/types.ts';
import { modeTitle } from '../../i18n.ts';
import { ModePanel, ModeScope, ModeSurface, ModeToggle } from '../ModeScope.tsx';
import { modeItem } from '../theme-script.ts';
import { anchor, flattenGroups, surfaceFor, textOn } from '../utils.ts';
import { Block, TokenItem, GroupRules, Heading, TokenName, type ViewProps } from './shared.tsx';

const Swatch = ({
  token,
  mode,
  base,
  view,
}: {
  token: TokenModel;
  mode: string;
  base: string[];
  view: ViewProps;
}) => {
  const value = token.modes[mode];
  if (!Object.hasOwn(token.modes, mode)) return <div />;
  const alpha = colorAlpha(value.css);
  const text = textOn(value.css);

  return (
    <TokenItem
      token={token}
      view={view}
      copyTone={text}
      footer
      className={clsx(
        'tb-swatch tb:group',
        alpha < 1 && 'tb-checker',
        text === 'light' ? 'tb:text-white' : 'tb:text-gray-blue-900'
      )}
    >
      <span
        aria-hidden
        className={text === 'light' ? 'tb-swatch-fill tb-swatch-dark' : 'tb-swatch-fill'}
        style={{ background: value.css }}
      />
      <span className='tb:text-tm12 tb:relative'>
        <TokenName
          token={token}
          base={base}
          t={view.t}
        />
      </span>
      <span className='tb-swatch-meta'>
        {value.aliases[0] && <span className='tb:truncate'>{value.aliases[0]}</span>}
        <span className='tb:truncate'>{value.css}</span>
      </span>
    </TokenItem>
  );
};

/** До шести образцов в одну строку: пятый и шестой не остаются в одиночку на второй. */
const SwatchGrid = ({ count, children }: { count: number; children: ReactNode }) => (
  <div
    className='tb:sm-min:grid-cols-3 tb:lg-min:grid-cols-[repeat(var(--tb-cols),minmax(0,1fr))] tb:grid tb:grid-cols-2 tb:gap-8'
    style={{ '--tb-cols': Math.min(count, 6) } as CSSProperties}
  >
    {children}
  </div>
);

const ThemedGroup = ({
  group,
  title,
  props,
}: {
  group: GroupModel;
  title: string;
  props: ViewProps;
}) => {
  const { model, t } = props;
  return (
    <Block className='tb:mb-32'>
      <ModeScope modes={model.modes}>
        <Heading
          t={t}
          id={anchor(group)}
          level={4}
          action={
            <ModeToggle
              modes={model.modes.map((id) => ({ id, title: modeTitle(id, model) }))}
              label={t.themes}
            />
          }
        >
          {title}
        </Heading>
        <GroupRules
          group={group}
          view={props}
        />
        {/* Без isolate: подсказки плиток должны быть выше списка тем над блоком. Фон — первым, плитки — над ним. */}
        <div className='tb:relative tb:mt-16'>
          <ModeSurface
            surfaces={Object.fromEntries(
              model.modes.map((mode) => [mode, surfaceFor(mode, model.surfaces)])
            )}
          />
          <div className='tb:relative'>
            {model.modes.map((mode) => {
              return (
                <ModePanel
                  key={mode}
                  mode={mode}
                >
                  <div {...modeItem(mode)}>
                    <SwatchGrid count={group.tokens.length}>
                      {group.tokens.map((token) => (
                        <Swatch
                          key={token.id}
                          token={token}
                          mode={mode}
                          base={group.path}
                          view={props}
                        />
                      ))}
                    </SwatchGrid>
                  </div>
                </ModePanel>
              );
            })}
          </div>
        </div>
      </ModeScope>
    </Block>
  );
};

const PaletteGroup = ({
  group,
  title,
  props,
}: {
  group: GroupModel;
  title: string;
  props: ViewProps;
}) => {
  const { model } = props;
  return (
    <Block className='tb:mb-32'>
      <Heading
        t={props.t}
        id={anchor(group)}
        level={4}
      >
        {title}
      </Heading>
      <GroupRules
        group={group}
        view={props}
      />
      <SwatchGrid count={group.tokens.length}>
        {group.tokens.map((token) => (
          <Swatch
            key={token.id}
            token={token}
            mode={model.modes[0]}
            base={group.path}
            view={props}
          />
        ))}
      </SwatchGrid>
    </Block>
  );
};

const ColorView = (props: ViewProps) => {
  const { section, t } = props;
  const groups = section.groups.flatMap((root) =>
    flattenGroups(root).map((group) => ({
      group,
      title:
        group.path.slice(section.groups.length > 1 ? 0 : root.path.length).join('.') || root.name,
    }))
  );
  const semantic = groups.filter(({ group }) => group.tokens.some((token) => token.themed));
  const palette = groups.filter(({ group }) => !group.tokens.some((token) => token.themed));
  const split = semantic.length > 0 && palette.length > 0;

  // Контраст пар «текст на фоне» — в аудите: на него ведёт проверка раздела над токенами.
  return (
    <>
      {semantic.length > 0 && (
        <Block>
          {split && (
            <Heading
              id='semantic'
              level={3}
              t={t}
            >
              {t.semantic}
            </Heading>
          )}
          {semantic.map(({ group, title }) => (
            <ThemedGroup
              key={group.id}
              group={group}
              title={title}
              props={props}
            />
          ))}
        </Block>
      )}
      {palette.length > 0 && (
        <Block>
          {split && (
            <Heading
              id='palette'
              level={3}
              t={t}
            >
              {t.palette}
            </Heading>
          )}
          {palette.map(({ group, title }) => (
            <PaletteGroup
              key={group.id}
              group={group}
              title={title}
              props={props}
            />
          ))}
        </Block>
      )}
    </>
  );
};

export default ColorView;
