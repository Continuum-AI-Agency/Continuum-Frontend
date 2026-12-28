// Answers shaped like production ones: Jaina's marked report prose, a Live chat answer, a table.
export const MARKED_ANSWER = [
  'El costo por resultado de **Cursos** subió a [risk: $168 MXN | +18%] durante [window: últimos 7 días].',
  'La campaña `Prospección – Video 15s` gastó [neutral: $12,400 MXN] y trajo [watch: 74 mensajes], contra [positive: 91 mensajes] de `Remarketing` con un costo de [positive: $98 MXN | -12%].',
  '## Lo bueno\n\n- `Remarketing` bajó su costo a [positive: $98 MXN].\n- El CTR del video subió a [positive: 2.4% | +0.6 pp].\n- Los tonos #5A48F9 y #FF4F00 siguen siendo los más vistos.',
  '## Lo malo\n\n- La frecuencia llegó a [risk: 4.8].\n- El anuncio "Hazlo hoy" perdió la mitad de sus clics: [risk: 1.1% CTR | -52%].',
  '| Campaña | Gasto | Costo |\n|---|---|---|\n| Prospección | $12,400 | [risk: $168 MXN] |\n| Remarketing | $6,100 | [positive: $98 MXN] |\n| Marca | $2,050 | $130 MXN |',
  '## Qué sigue\n\n1. Pausa los 2 anuncios con frecuencia mayor a 4.\n2. Mueve $3,000 MXN a `Remarketing`.\n3. Prueba un gancho nuevo durante [window: 14 días].',
].join('\n\n');

export const PLAIN_ANSWER = MARKED_ANSWER.replace(/\[(?:risk|watch|positive|neutral|window): ([^\]|]+)(?:\| [^\]]+)?\]/g, '$1');

/** The answer as a stream delivers it: prefixes that grow by a few words. */
export function deltas(text: string, size = 24): string[] {
  const out: string[] = [];
  for (let end = size; end < text.length; end += size) out.push(text.slice(0, end));
  out.push(text);
  return out;
}
