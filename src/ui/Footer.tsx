import { Container } from '@prosazhin/pbcomponents';
import type { TokenbookModel } from '../core/types.ts';
import type { Messages } from '../i18n.ts';

const Footer = ({ model, t }: { model: TokenbookModel; t: Messages }) => (
  <footer className='tb:border-secondary-200 tb:mt-80 tb:border-t tb:py-32'>
    <Container size='m'>
      <div className='tb:text-t12 tb:text-text-secondary tb:desktop:flex-row tb:desktop:items-center tb:desktop:justify-between tb:flex tb:flex-col tb:gap-y-12'>
        <span>
          {t.builtWith}{' '}
          <a
            href='https://github.com/prosazhin/tokenbook'
            target='_blank'
            rel='noreferrer'
            className='tb-link'
          >
            tokenbook
          </a>
          {model.version && ` ${model.version}`}
        </span>
        {model.links.length > 0 && (
          <ul className='tb:flex tb:flex-wrap tb:gap-x-16 tb:gap-y-4'>
            {model.links.map((link) => (
              <li key={link.url}>
                <a
                  href={link.url}
                  target='_blank'
                  rel='noreferrer'
                  className='tb-link'
                >
                  {link.title}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Container>
  </footer>
);

export default Footer;
