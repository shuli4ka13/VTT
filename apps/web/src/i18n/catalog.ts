import ru from './ru/catalog.json';
import en from './en/catalog.json';
import { register } from './index.ts';

register('ru', 'catalog', ru);
register('en', 'catalog', en);

export { useT, t, Trans, langName, i18n, UI_LANGS } from './index.ts';
