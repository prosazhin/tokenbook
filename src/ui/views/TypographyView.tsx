import { allTokens } from '../../core/tree.ts';
import type { GroupModel, TokenModel } from '../../core/types.ts';
import Tip from '../Tip.tsx';
import { anchor, firstValue, navBlocks } from '../utils.ts';
import {
  Block,
  TokenItem,
  GroupRules,
  Heading,
  TileGrid,
  TokenTile,
  ValueTiles,
  type ViewProps,
} from './shared.tsx';
import { TokenPreview } from './previews.tsx';

const percent = (value?: string) => {
  if (!value) return '—';
  const number = Number(value);
  return Number.isFinite(number) ? `${Math.round(number * 100)}%` : value;
};

const px = (value?: string) => value?.replace(/px$/, '') ?? '—';

const FontFamilyCard = ({
  token,
  weights,
  props,
}: {
  token: TokenModel;
  weights: TokenModel[];
  props: ViewProps;
}) => {
  const family = firstValue(token).css;
  const name = Array.isArray(firstValue(token).value)
    ? String((firstValue(token).value as unknown[])[0])
    : family;

  return (
    <TokenItem
      token={token}
      view={props}
      copyClassName='tb:top-16 tb:right-16'
      className='tb:bg-secondary-50 tb:desktop:flex-row tb:desktop:items-center tb:desktop:gap-x-64 tb:desktop:px-64 tb:flex tb:w-full tb:flex-col tb:gap-y-16 tb:rounded-16 tb:px-32 tb:py-32 tb:text-left'
    >
      <span
        className='tb:text-text-primary tb:text-[120px] tb:leading-none'
        style={{ fontFamily: family }}
      >
        Aa
      </span>
      <span className='tb:flex tb:flex-col tb:gap-y-8'>
        <span
          className='tb:text-t24 tb:text-text-primary'
          style={{ fontFamily: family }}
        >
          {name}
        </span>
        <span className='tb:flex tb:flex-wrap tb:gap-x-12 tb:gap-y-4'>
          {weights.map((weight) => (
            <span
              key={weight.id}
              className='tb:text-t14 tb:text-text-primary'
              style={{ fontFamily: family, fontWeight: firstValue(weight).css }}
            >
              {firstValue(weight).css}
            </span>
          ))}
        </span>
        <code className='tb:text-t12 tb:text-text-secondary'>{token.cssVar}</code>
      </span>
    </TokenItem>
  );
};

/** Стиль текста — широкая карточка: образец этим стилем, под ним начертание, размер и интерлиньяж. */
const TextStyleTile = ({
  token,
  base,
  family,
  props,
}: {
  token: TokenModel;
  base: string[];
  family?: string;
  props: ViewProps;
}) => {
  const fields = firstValue(token).fields ?? {};
  const { t } = props;
  return (
    <TokenTile
      token={token}
      view={props}
      base={base}
      stageClassName='tb:justify-start! tb:py-16'
      preview={
        <TokenPreview
          type='typography'
          css={firstValue(token).css}
          fields={fields}
          sample={t.sample}
          family={family}
        />
      }
      value={
        <span className='tb:text-t12 tb:text-text-primary tb:flex tb:flex-wrap tb:gap-x-12'>
          <Tip content={t.weight}>{fields.fontWeight ?? '—'}</Tip>
          <Tip content={t.size}>{px(fields.fontSize)}</Tip>
          <Tip content={t.lineHeight}>{percent(fields.lineHeight)}</Tip>
        </span>
      }
    />
  );
};

const TypographyView = (props: ViewProps) => {
  const { section, t } = props;
  const tokens = section.groups.flatMap(allTokens);
  const families = tokens.filter((token) => token.type === 'fontFamily');
  const weights = tokens.filter((token) => token.type === 'fontWeight');
  const family = families[0] ? firstValue(families[0]).css : undefined;

  const blocks = navBlocks(section);
  const styleBlocks = blocks.filter(({ group }) =>
    group.tokens.some((token) => token.type === 'typography')
  );
  const otherBlocks = blocks.filter(
    ({ group }) => !styleBlocks.some((item) => item.group === group)
  );

  const renderStyles = (group: GroupModel) => {
    const styles = group.tokens.filter((token) => token.type === 'typography');
    return (
      <>
        <TileGrid wide>
          {styles.map((token) => (
            <TextStyleTile
              key={token.id}
              token={token}
              base={group.path}
              family={family}
              props={props}
            />
          ))}
        </TileGrid>
        {group.tokens.some(
          (token) => token.type !== 'typography' && token.type !== 'fontFamily'
        ) && (
          <div className='tb:mt-12'>
            <ValueTiles
              group={{
                ...group,
                tokens: group.tokens.filter(
                  (token) => token.type !== 'typography' && token.type !== 'fontFamily'
                ),
              }}
              view={props}
            />
          </div>
        )}
      </>
    );
  };

  return (
    <>
      {families.length > 0 && (
        <Block>
          <div className='tb:flex tb:flex-col tb:gap-16'>
            {families.map((token) => (
              <FontFamilyCard
                key={token.id}
                token={token}
                weights={weights}
                props={props}
              />
            ))}
          </div>
        </Block>
      )}
      {styleBlocks.map(({ group, title }) => (
        <Block key={group.id}>
          <Heading
            t={t}
            id={anchor(group)}
            level={3}
          >
            {title || t.textStyles}
          </Heading>
          <GroupRules
            group={group}
            view={props}
          />
          {renderStyles(group)}
        </Block>
      ))}
      {otherBlocks.map(({ group, title }) => (
        <Block key={group.id}>
          <Heading
            id={anchor(group)}
            level={3}
            t={t}
          >
            {title || group.name}
          </Heading>
          <GroupRules
            group={group}
            view={props}
          />
          <ValueTiles
            group={group}
            view={props}
          />
        </Block>
      ))}
    </>
  );
};

export default TypographyView;
