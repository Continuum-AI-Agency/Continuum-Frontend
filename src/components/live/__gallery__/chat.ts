// Answers as Jaina and the Organic agent write them for the Live chat (the grammar of contracts
// `chat-format.ts`), shaped on real turns with the names and figures invented. The gallery draws
// them with the chat's own `ChatAnswer`, at the chat's width.

import type { GalleryLocale } from './fixtures';

export type GalleryChatAnswer = {
  id: string;
  agent: 'jaina' | 'organic';
  question: string;
  answer: string;
};

const ES: GalleryChatAnswer[] = [
  {
    id: 'jaina',
    agent: 'jaina',
    question: '¿Por qué subió el costo por resultado esta semana?',
    answer: [
      'Subió 18% porque el video de `Prospección – Video 15s` se cansó.',
      '',
      'En [window: últimos 7 días] en Meta, el costo por resultado llegó a [risk: $168 MXN | +18%] y el CTR bajó a [risk: 1.2% | -0.7 pp]. Google se mantuvo en [positive: $121 MXN | 0%].',
      '',
      '- La frecuencia del video llegó a 3.8.',
      '- `Búsqueda de marca` cuesta $98 MXN por resultado.',
      '',
      '[action high: Pausar los 2 anuncios de `Prospección – Video 15s` con frecuencia mayor a 4 | −$11 MXN por resultado estimado]',
      '[action medium: Mover 20% del presupuesto a `Búsqueda de marca` | +38 resultados por semana]',
    ].join('\n'),
  },
  {
    id: 'organic',
    agent: 'organic',
    question: '¿Qué publicación orgánica funcionó mejor este mes?',
    answer: [
      'El Reel `5 razones para elegir Sucursal Centro` lideró en interacción.',
      '',
      'En [window: últimos 30 días] en Instagram alcanzó [positive: 5.9% | +2.0 pp] de interacción frente a la mediana de la cuenta (3.9%), con 149 interacciones. TikTok no tuvo publicaciones.',
      '',
      '[action high: Replicar el formato de 5 razones para las demás sucursales | Más alcance local con una estructura probada]',
      '[action low: Probar un reel que responda las dudas de los comentarios]',
    ].join('\n'),
  },
];

const EN: GalleryChatAnswer[] = [
  {
    id: 'jaina',
    agent: 'jaina',
    question: 'Why did cost per result go up this week?',
    answer: [
      'It rose 18% because the `Prospecting – Video 15s` ad wore out.',
      '',
      'Over [window: last 7 days] on Meta, cost per result reached [risk: $168 MXN | +18%] and CTR fell to [risk: 1.2% | -0.7 pp]. Google held at [positive: $121 MXN | 0%].',
      '',
      '[action high: Pause the 2 ads in `Prospecting – Video 15s` above frequency 4 | −$11 MXN per result, estimated]',
    ].join('\n'),
  },
  {
    id: 'organic',
    agent: 'organic',
    question: 'Which organic post did best this month?',
    answer: [
      'The `5 reasons to choose Downtown` Reel led on engagement.',
      '',
      'Over [window: last 30 days] on Instagram it reached [positive: 5.9% | +2.0 pp] engagement against the account median (3.9%).',
      '',
      '[action medium: Repeat the 5-reasons format for the other locations | More local reach with a tested structure]',
    ].join('\n'),
  },
];

export const galleryChatAnswers = (locale: GalleryLocale): GalleryChatAnswer[] =>
  locale === 'es' ? ES : EN;
