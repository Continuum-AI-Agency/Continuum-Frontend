// Answers as Jaina and the Organic agent write them for the Live chat (the grammar of contracts
// `chat-format.ts`), shaped on real turns with the names and figures invented. The gallery draws
// them with the chat's own `ChatAnswer`, at the chat's width. An entry with `fold` is an answer that
// placed modules: the chat shows its summary and the "Ver respuesta completa" button (FoldedAnswer,
// owner pick 1A), folded or open.

import type { GalleryLocale } from './fixtures';

export type GalleryChatAnswer = {
  id: string;
  agent: 'jaina' | 'organic';
  question: string;
  answer: string;
  fold?: 'folded' | 'open';
};

const FOLD_ES = [
  'Subió 18% porque el video de `Prospección – Video 15s` se cansó. En los últimos 7 días en Meta, el costo por resultado llegó a [risk: $168 MXN | +18%] y el CTR bajó a [risk: 1.2% | -0.7 pp].',
  '',
  '## Qué pasó',
  'El video lleva 24 días activo y su frecuencia llegó a **4.6**: la misma gente lo vio casi cinco veces. Desde el martes, cada clic cuesta 22% más.',
  '',
  '## Por qué',
  'Los otros dos anuncios de la campaña siguen en su costo de siempre ([positive: $131 MXN] y [positive: $138 MXN]). El alza está en un solo anuncio, que se lleva **61%** del gasto de la campaña.',
  '',
  '## Qué haría',
  'Pausar el video y pasar su presupuesto a `Carrusel – Clase gratis`, que trae resultados a $131 MXN. Renovar el video con un gancho nuevo esta semana.',
  '',
  '[action high: Pausar `Prospección – Video 15s` | −$11 MXN por resultado, estimado | why: Su frecuencia pasó de 4]',
  '[action medium: Mover 20% del presupuesto a `Carrusel – Clase gratis` | +38 resultados por semana]',
].join('\n');

const FOLD_EN = [
  'It rose 18% because the `Prospecting – Video 15s` ad wore out. Over the last 7 days on Meta, cost per result reached [risk: $168 MXN | +18%] and CTR fell to [risk: 1.2% | -0.7 pp].',
  '',
  '## What happened',
  'The video has run for 24 days and its frequency reached **4.6**: the same people saw it almost five times. Since Tuesday each click costs 22% more.',
  '',
  '## Why',
  'The other two ads in the campaign hold their usual cost ([positive: $131 MXN] and [positive: $138 MXN]). The rise sits in one ad, which takes **61%** of the campaign spend.',
  '',
  '## What I would do',
  'Pause the video and move its budget to `Carousel – Free class`, which brings results at $131 MXN. Refresh the video with a new hook this week.',
  '',
  '[action high: Pause `Prospecting – Video 15s` | −$11 MXN per result, estimated | why: Its frequency passed 4]',
].join('\n');

const ES: GalleryChatAnswer[] = [
  {
    id: 'jaina',
    agent: 'jaina',
    question: '¿Por qué subió el costo por resultado esta semana?',
    answer: [
      'Subió 18% porque el video de `Prospección – Video 15s` se cansó.',
      '',
      'En los últimos 7 días en Meta, el costo por resultado llegó a [risk: $168 MXN | +18%] y el CTR bajó a [risk: 1.2% | -0.7 pp]. Google se mantuvo en [positive: $121 MXN | 0%].',
      '',
      '[action high: Pausar los 2 anuncios de `Prospección – Video 15s` con frecuencia mayor a 4 | −$11 MXN por resultado estimado | why: Llevan 3 semanas y su CTR cayó a la mitad]',
      '[action medium: Mover 20% del presupuesto a `Búsqueda de marca` | +38 resultados por semana | why: Cuesta $98 MXN por resultado]',
    ].join('\n'),
  },
  {
    id: 'compare',
    agent: 'jaina',
    question: 'Compara Meta y Google este mes',
    answer: [
      'Google consigue resultados 28% más baratos; Meta trae 3 veces más volumen.',
      '',
      '| | Meta | Google |',
      '|---|---|---|',
      '| Resultados | [positive: 912] | 346 |',
      '| Costo por resultado | $156 MXN | [positive: $112 MXN] |',
      '| CTR | 1.4% | [positive: 4.8%] |',
    ].join('\n'),
  },
  {
    id: 'summary',
    agent: 'jaina',
    question: 'Dame el resumen de la semana',
    answer: [
      'Semana mixta: más ventas, pero más caras.',
      '',
      '## Lo bueno',
      'Las compras subieron a [positive: 214 | +9%].',
      '',
      '## Lo malo',
      'El costo por compra llegó a [risk: $188 MXN | +6%] por `Prospección – Video 15s`.',
      '',
      '## Qué sigue',
      '[action high: Renovar el creativo de `Prospección – Video 15s` | −$7 MXN por compra estimado]',
      '',
      '## Detalle',
      '- Meta: 168 compras a $201 MXN.',
      '- Google: 46 compras a $142 MXN.',
    ].join('\n'),
  },
  {
    id: 'ask',
    agent: 'jaina',
    question: '¿Cómo van las ventas?',
    answer: [
      '¿De qué cuenta quieres verlas?',
      '',
      '[option: Meta · Tienda en línea]',
      '[option: Google · Marca]',
      '[option: Las dos]',
    ].join('\n'),
  },
  {
    id: 'organic',
    agent: 'organic',
    question: '¿Cómo le fue a Instagram esta semana?',
    answer: [
      'No pude leer Instagram; en Facebook la semana fue buena.',
      '',
      'En los últimos 7 días el alcance en Facebook llegó a [positive: 18,400 | +22%] y la interacción a [neutral: 3.1% | 0%].',
      '',
      '[notice reconnect instagram: Instagram necesita reconectarse para leerlo.]',
    ].join('\n'),
  },
  {
    id: 'ideas',
    agent: 'organic',
    question: 'Dame 3 ideas de Reels para la próxima semana',
    answer: [
      'Tres Reels que repiten lo que ya te funcionó.',
      '',
      '[post reel instagram: "5 razones para elegir Sucursal Norte" | why: Mismo formato que tu mejor Reel | when: lun 22 · 7 pm]',
      '[post reel instagram: "Respondemos tus dudas" | why: Las 4 preguntas más repetidas | when: mié 24 · 1 pm]',
      '[post reel tiktok: "Un día en Centro" | why: TikTok lleva 30 días sin publicar | when: vie 26 · 6 pm]',
    ].join('\n'),
  },
];

const ES_FOLDS: GalleryChatAnswer[] = [
  {
    id: 'fold',
    agent: 'jaina',
    question: '¿Por qué subió el costo por resultado esta semana?',
    answer: FOLD_ES,
    fold: 'folded',
  },
  {
    id: 'fold-open',
    agent: 'jaina',
    question: '¿Por qué subió el costo por resultado esta semana?',
    answer: FOLD_ES,
    fold: 'open',
  },
];

const EN_FOLDS: GalleryChatAnswer[] = [
  {
    id: 'fold',
    agent: 'jaina',
    question: 'Why did cost per result go up this week?',
    answer: FOLD_EN,
    fold: 'folded',
  },
  {
    id: 'fold-open',
    agent: 'jaina',
    question: 'Why did cost per result go up this week?',
    answer: FOLD_EN,
    fold: 'open',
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
      'Over the last 7 days on Meta, cost per result reached [risk: $168 MXN | +18%] and CTR fell to [risk: 1.2% | -0.7 pp]. Google held at [positive: $121 MXN | 0%].',
      '',
      '[action high: Pause the 2 ads in `Prospecting – Video 15s` above frequency 4 | −$11 MXN per result, estimated | why: They have run 3 weeks and their CTR halved]',
    ].join('\n'),
  },
  {
    id: 'ideas',
    agent: 'organic',
    question: 'Give me 2 Reel ideas for next week',
    answer: [
      'Two Reels that repeat what already worked.',
      '',
      '[post reel instagram: "5 reasons to choose Downtown" | why: Same format as your best Reel | when: Mon 22 · 7 pm]',
      '[post reel tiktok: "A day Downtown" | why: TikTok has had no post in 30 days]',
    ].join('\n'),
  },
];

export const galleryChatAnswers = (locale: GalleryLocale): GalleryChatAnswer[] =>
  locale === 'es' ? [...ES, ...ES_FOLDS] : [...EN, ...EN_FOLDS];
