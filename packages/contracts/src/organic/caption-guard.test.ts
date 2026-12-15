import { describe, expect, test } from 'bun:test';
import {
  assertPublishableCaption,
  captionViolationFeedback,
  findCaptionViolations,
  stripCaptionFraming,
  youtubeCopyOf,
} from './caption-guard';

const labelsOf = (caption: string) => findCaptionViolations(caption).map((v) => v.label);
const kindsOf = (caption: string) => findCaptionViolations(caption).map((v) => v.kind);

// The shape the client reported: a YouTube block written into a TikTok/IG/FB/LinkedIn caption.
const YOUTUBE_FRAMED = [
  'TÍTULO: 5 errores al regar tus plantas',
  'DESCRIPCIÓN: Si tus hojas se ponen amarillas, este video es para ti.',
  'Te contamos cómo evitarlo paso a paso.',
  '',
  'HASHTAGS: #plantas #jardin',
].join('\n');

describe('findCaptionViolations — framing labels', () => {
  test('finds the YouTube framing headings, one per line, in order', () => {
    const violations = findCaptionViolations(YOUTUBE_FRAMED);
    expect(violations).toEqual([
      { kind: 'framing_label', label: 'TÍTULO', line: 1 },
      { kind: 'framing_label', label: 'DESCRIPCIÓN', line: 2 },
      { kind: 'framing_label', label: 'HASHTAGS', line: 5 },
    ]);
  });

  test.each([
    ['TÍTULO: hola'],
    ['título: hola'],
    ['Titulo: hola'],
    ['TITLE: hello'],
    ['Description: hello'],
    ['DESCRIPCION: sin tilde'],
    ['Descrição: olá'],
    ['DESCRICAO: ola'],
    ['Caption: hi'],
    ['COPY: hi'],
    ['Texto: hola'],
    ['Leyenda: hola'],
    ['Legenda: olá'],
    ['CTA: compra ya'],
    ['Call to action: buy'],
    ['Llamada a la acción: escríbenos'],
    ['Hashtags: #a #b'],
  ])('flags %p as a line heading', (caption) => {
    expect(kindsOf(caption)).toEqual(['framing_label']);
  });

  test.each([
    ['**TÍTULO:** hola', 'TÍTULO'],
    ['**Descripción**: hola', 'Descripción'],
    ['## Title: hello', 'Title'],
    ['# DESCRIPCIÓN: hola', 'DESCRIPCIÓN'],
    ['- CTA: compra', 'CTA'],
    ['  Título：hola', 'Título'],
    ['Caption (Instagram): hi', 'Caption'],
    ['Descripción para YouTube: hola', 'Descripción'],
    ['Título del video: hola', 'Título'],
  ])('reads %p through markdown and qualifiers', (caption, label) => {
    expect(labelsOf(caption)).toEqual([label]);
  });

  test('a label alone on its line still counts', () => {
    expect(labelsOf('TÍTULO:\n5 errores')).toEqual(['TÍTULO']);
  });
});

describe('findCaptionViolations — production briefs', () => {
  test('the carousel brief the client saw', () => {
    const caption =
      'Carrusel de 6 láminas individuales ordenadas, cada una con un consejo de riego.';
    expect(findCaptionViolations(caption)).toEqual([
      { kind: 'production_brief', label: 'Carrusel de 6 láminas', line: 1 },
    ]);
  });

  test.each([
    ['Carousel of 5 slides showing the process', 'Carousel of 5 slides'],
    ['Carrossel com 4 imagens', 'Carrossel com 4 imagens'],
    ['Carrusel de 8 diapositivas', 'Carrusel de 8 diapositivas'],
    ['Lámina 1: El problema', 'Lámina 1'],
    ['lamina 2: sin tilde', 'lamina 2'],
    ['Slide 3: The fix', 'Slide 3'],
    ['Slide 4 - The result', 'Slide 4'],
    ['Diapositiva 5: Cierre', 'Diapositiva 5'],
    ['Escena 1: plano general', 'Escena 1'],
    ['Scene 2: close-up', 'Scene 2'],
    ['**Lámina 1:** Hook', 'Lámina 1'],
    ['Texto en pantalla: ¡Riega menos!', 'Texto en pantalla'],
    ['On-screen text: water less', 'On-screen text'],
    ['Voz en off: hola', 'Voz en off'],
  ])('flags %p', (caption, label) => {
    expect(findCaptionViolations(caption)).toEqual([{ kind: 'production_brief', label, line: 1 }]);
  });
});

describe('findCaptionViolations — ordinary prose is not a heading', () => {
  test.each([
    ['El título de la obra: "Cien años de soledad", y lo leímos juntos.'],
    ['Hoy cambiamos la descripción de nuestro menú: más verde, más fresco.'],
    ['Esta descripción no le hace justicia al sabor.'],
    ['Leímos el título y nos encantó.'],
    ['Precio: $25.000 — escríbenos por WhatsApp.'],
    ['Horario: lunes a viernes'],
    ['Nuestro carrusel de ideas favoritas 👇'],
    ['Tres láminas, un solo mensaje: riega menos.'],
    ['Toma 2 minutos: así se riega.'],
    ['¿Sabías que el 80% de las plantas mueren por exceso de agua?'],
    ['Caption this! What would you say?'],
    ['Copy that — see you Friday.'],
    ['El slide 3 es mi favorito.'],
  ])('leaves %p alone', (caption) => {
    expect(findCaptionViolations(caption)).toEqual([]);
  });

  test('an empty caption has nothing to find', () => {
    expect(findCaptionViolations('')).toEqual([]);
  });
});

describe('stripCaptionFraming', () => {
  test('drops the labels, keeps their text, and splits out title and description', () => {
    const result = stripCaptionFraming(YOUTUBE_FRAMED);
    expect(result.caption).toBe(
      [
        '5 errores al regar tus plantas',
        'Si tus hojas se ponen amarillas, este video es para ti.',
        'Te contamos cómo evitarlo paso a paso.',
        '',
        '#plantas #jardin',
      ].join('\n'),
    );
    expect(result.title).toBe('5 errores al regar tus plantas');
    // The description section runs to the next heading, blank lines trimmed.
    expect(result.description).toBe(
      'Si tus hojas se ponen amarillas, este video es para ti.\nTe contamos cómo evitarlo paso a paso.',
    );
    expect(result.removed.map((v) => v.label)).toEqual(['TÍTULO', 'DESCRIPCIÓN', 'HASHTAGS']);
  });

  test('a heading alone on its line takes the lines below it', () => {
    const result = stripCaptionFraming(
      '**TÍTULO:**\nRiega menos\n\n**DESCRIPCIÓN:**\nUna guía corta.\nCon pasos.',
    );
    expect(result.title).toBe('Riega menos');
    expect(result.description).toBe('Una guía corta.\nCon pasos.');
    expect(result.caption).toBe('Riega menos\n\nUna guía corta.\nCon pasos.');
  });

  test('a carousel opener line goes whole; a slide heading keeps its text', () => {
    const result = stripCaptionFraming(
      [
        'Carrusel de 6 láminas individuales ordenadas:',
        'Lámina 1: ¿Tus hojas amarillean?',
        'Lámina 2: Riega solo cuando la tierra esté seca.',
      ].join('\n'),
    );
    expect(result.caption).toBe('¿Tus hojas amarillean?\nRiega solo cuando la tierra esté seca.');
    expect(result.title).toBeNull();
    expect(result.description).toBeNull();
    expect(result.removed.map((v) => v.kind)).toEqual([
      'production_brief',
      'production_brief',
      'production_brief',
    ]);
  });

  test('a clean caption comes back byte-identical', () => {
    const caption = '¿Sabías que…?\n\nRiega menos. 💧\n#plantas';
    expect(stripCaptionFraming(caption)).toEqual({
      caption,
      title: null,
      description: null,
      removed: [],
    });
  });
});

describe('assertPublishableCaption', () => {
  test('generated copy is stripped silently', () => {
    const outcome = assertPublishableCaption('CAPTION: Riega menos.', 'generated');
    expect(outcome).toMatchObject({ caption: 'Riega menos.', stripped: true, warning: null });
    expect(outcome.violations).toHaveLength(1);
  });

  test("a person's caption is kept exactly as written, with a warning naming the labels", () => {
    const outcome = assertPublishableCaption(YOUTUBE_FRAMED, 'person');
    expect(outcome.caption).toBe(YOUTUBE_FRAMED);
    expect(outcome.stripped).toBe(false);
    expect(outcome.warning).toContain('"TÍTULO:"');
    expect(outcome.warning).toContain('"DESCRIPCIÓN:"');
  });

  test('a production brief is named as one', () => {
    const outcome = assertPublishableCaption('Lámina 1: hola', 'person');
    expect(outcome.warning).toContain('production brief');
    expect(outcome.warning).toContain('"Lámina 1"');
  });

  test('a clean caption passes either way', () => {
    for (const origin of ['generated', 'person'] as const) {
      expect(assertPublishableCaption('Riega menos.', origin)).toEqual({
        caption: 'Riega menos.',
        violations: [],
        stripped: false,
        warning: null,
      });
    }
  });
});

describe('captionViolationFeedback', () => {
  test('names what broke and what to write instead', () => {
    const feedback = captionViolationFeedback(findCaptionViolations(YOUTUBE_FRAMED));
    expect(feedback).toContain('"TÍTULO:"');
    expect(feedback).toContain('copy.title');
    expect(feedback).toContain('copy.caption');
  });

  test('is empty when nothing broke', () => {
    expect(captionViolationFeedback([])).toBe('');
  });
});

describe('youtubeCopyOf', () => {
  test('reads trimmed title and description, null when absent or blank', () => {
    expect(youtubeCopyOf({ caption: 'x', title: ' Riega menos ', description: 'Guía' })).toEqual({
      title: 'Riega menos',
      description: 'Guía',
    });
    expect(youtubeCopyOf({ caption: 'x', title: '  ' })).toEqual({
      title: null,
      description: null,
    });
    expect(youtubeCopyOf(null)).toEqual({ title: null, description: null });
    expect(youtubeCopyOf(['x'])).toEqual({ title: null, description: null });
  });
});
