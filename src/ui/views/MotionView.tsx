import { allTokens } from '../../core/tree.ts';
import type { GroupModel, TokenModel } from '../../core/types.ts';
import { anchor, firstValue, KEYFRAMES_ROOT, motionBlocks } from '../utils.ts';
import {
  AnimationDemo,
  curveOf,
  EasingCurve,
  isAnimation,
  keyframesFrom,
  MotionDemo,
} from './motion-parts.tsx';
import {
  Block,
  GroupRules,
  Heading,
  TileGrid,
  TokenItem,
  TokenName,
  TokenTile,
  type ViewProps,
} from './shared.tsx';

/**
 * Кадры анимаций — карточкой на анимацию, как остальные токены: образец играет кадры при наведении,
 * под ним кадры строками. Карточка открывает первый токен анимации.
 */
const KeyframeTiles = ({
  root,
  names,
  props,
}: {
  root: GroupModel;
  names: Set<string>;
  props: ViewProps;
}) => {
  const byName = new Map<string, TokenModel[]>();
  for (const token of allTokens(root)) {
    const name = token.path[1];
    if (name) byName.set(name, [...(byName.get(name) ?? []), token]);
  }
  return (
    <TileGrid>
      {[...byName].map(([name, tokens]) => (
        <TokenTile
          key={name}
          token={tokens[0]}
          view={props}
          base={root.path}
          title={name}
          className='tb-motion-trigger'
          stageClassName='tb:px-12'
          preview={
            <AnimationDemo
              css={`
                ${name} 1.2s ease-in-out infinite alternate
              `}
              names={names}
            />
          }
          value={
            <span className='tb:flex tb:flex-col'>
              {tokens.map((token) => (
                <code
                  key={token.id}
                  className='tb-tile-value'
                >
                  <span className='tb:text-text-secondary'>{token.path.slice(2).join('.')}: </span>
                  {firstValue(token).css}
                </code>
              ))}
            </span>
          }
        />
      ))}
    </TileGrid>
  );
};

const MotionTiles = ({
  group,
  names,
  props,
}: {
  group: GroupModel;
  names: Set<string>;
  props: ViewProps;
}) => (
  <div className='tb:sm-min:grid-cols-2 tb:lg-min:grid-cols-3 tb:grid tb:grid-cols-1 tb:gap-12'>
    {group.tokens.map((token) => {
      const { css } = firstValue(token);
      const curve = curveOf(token);
      return (
        <TokenItem
          key={token.id}
          token={token}
          view={props}
          footer
          className='tb-motion-trigger tb-tile'
        >
          <span className='tb:flex tb:flex-col tb:gap-y-2 tb:px-4'>
            <span className='tb:text-tm14 tb:text-text-primary'>
              <TokenName
                token={token}
                base={group.path}
                t={props.t}
              />
            </span>
            <code className='tb:text-t12 tb:text-text-secondary tb:break-all'>{css}</code>
          </span>
          {curve !== undefined && (
            <EasingCurve
              value={curve}
              className='tb:mx-auto tb:h-96 tb:w-64'
            />
          )}
          <span className='tb:mt-auto tb:block'>
            {isAnimation(token, css) ? (
              <AnimationDemo
                css={css}
                names={names}
              />
            ) : (
              <MotionDemo
                type={token.type}
                css={css}
              />
            )}
          </span>
        </TokenItem>
      );
    })}
  </div>
);

const MotionView = (props: ViewProps) => {
  const keyframes = keyframesFrom(props.section.groups.flatMap(allTokens));
  return (
    <>
      {keyframes.css && <style>{keyframes.css}</style>}
      {motionBlocks(props.section).map(({ group, title }) => (
        <Block key={group.id}>
          {title && (
            <Heading
              id={anchor(group)}
              level={group.path.length > 1 ? 4 : 3}
              meta={group.description}
              t={props.t}
            >
              {title}
            </Heading>
          )}
          <GroupRules
            group={group}
            view={props}
          />
          {KEYFRAMES_ROOT.test(group.path[0] ?? '') ? (
            <KeyframeTiles
              root={group}
              names={keyframes.names}
              props={props}
            />
          ) : (
            <MotionTiles
              group={group}
              names={keyframes.names}
              props={props}
            />
          )}
        </Block>
      ))}
    </>
  );
};

export default MotionView;
