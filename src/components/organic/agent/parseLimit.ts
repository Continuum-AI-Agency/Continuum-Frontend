export function parseLimit(input: string): number | null {
  const parts = /^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  return parts ? Number(parts[1]) * 100 + Number((parts[2] ?? '').padEnd(2, '0')) : null;
}

// A suggestion for the explicit grant button. Never submit a limit with chat.
export function suggestedLimit(text: string): number | null {
  if (
    text.split('$').length !== 2 ||
    /\b(?:ads?|paid|media spend|anuncios?|publicidad|publicidade|m[ií]dia paga)\b/i.test(text)
  )
    return null;
  const match =
    /(?:^|[.!?\n])\s*(?:(?:budget|presupuesto|orçamento)\s*:?\s*\$([\d.,]+?)|\$([\d.,]+)\s+(?:budget|presupuesto|orçamento))\s*\.?\s*$/iu.exec(
      text,
    );
  return parseLimit(match?.[1] ?? match?.[2] ?? '') || null;
}
