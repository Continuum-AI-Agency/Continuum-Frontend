// Live money — the words the scenario's apply bar and the threshold handle say, es and en.

import { useArchetypeLocale } from '../archetypes/copy';

type MoneyCopy = {
  apply: string;
  applying: string;
  applyHint: string;
  applied: (count: number) => string;
  applyFailed: string;
  roas: string;
  profit: string;
  economicsBasis: string;
  dragHandle: (label: string) => string;
  dragHint: string;
  saving: string;
  moved: (value: string) => string;
  waiting: (value: string) => string;
  dragFailed: string;
};

const MONEY_COPY: Record<'es' | 'en', MoneyCopy> = {
  es: {
    apply: 'Aplicar este escenario',
    applying: 'Enviando a la Bandeja…',
    applyHint:
      'Crea una propuesta por portafolio en la Bandeja; nada cambia hasta que alguien la apruebe.',
    applied: (count) =>
      count === 1
        ? '1 cambio de presupuesto espera aprobación en la Bandeja.'
        : `${count} cambios de presupuesto esperan aprobación en la Bandeja.`,
    applyFailed: 'No se pudo enviar el escenario a la Bandeja.',
    roas: 'ROAS con estos ajustes',
    profit: 'Ganancia bruta por día',
    economicsBasis: 'Con el ticket y el margen de estos controles',
    dragHandle: (label) => `Arrastra para mover: ${label}`,
    dragHint: 'Flechas para mover, Enter para confirmar, Esc para cancelar.',
    saving: 'Guardando…',
    moved: (value) => `Alerta movida a ${value}.`,
    waiting: (value) =>
      `El cambio a ${value} espera en la Bandeja a que un operador o admin lo apruebe.`,
    dragFailed: 'No se pudo mover la alerta.',
  },
  en: {
    apply: 'Apply this scenario',
    applying: 'Sending to the inbox…',
    applyHint:
      'Files one proposal per portfolio in the inbox; nothing changes until someone approves it.',
    applied: (count) =>
      count === 1
        ? '1 budget change is waiting for approval in the inbox.'
        : `${count} budget changes are waiting for approval in the inbox.`,
    applyFailed: 'The scenario could not be sent to the inbox.',
    roas: 'ROAS at these settings',
    profit: 'Gross profit per day',
    economicsBasis: 'With the ticket and margin set on these controls',
    dragHandle: (label) => `Drag to move: ${label}`,
    dragHint: 'Arrow keys to move, Enter to confirm, Esc to cancel.',
    saving: 'Saving…',
    moved: (value) => `Alert moved to ${value}.`,
    waiting: (value) =>
      `The move to ${value} waits in the Inbox for an operator or admin to approve it.`,
    dragFailed: 'The alert could not be moved.',
  },
};

export function useMoneyCopy(): MoneyCopy {
  return MONEY_COPY[useArchetypeLocale()];
}
