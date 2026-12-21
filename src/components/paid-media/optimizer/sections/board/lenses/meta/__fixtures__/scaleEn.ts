import { createTranslator } from 'next-intl';
import scale from '../../../../../../../../../messages/scale/en.json';
import type { ScaleCopy } from '../../../boardText';

/** The catalogue's English, for the models that word a caption. */
export const scaleEn = createTranslator({
  locale: 'en',
  messages: { scale },
  namespace: 'scale',
}) as unknown as ScaleCopy;
