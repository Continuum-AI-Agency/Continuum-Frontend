// The words of the one action flow (preview, spend effect, revert, audit trail), drawn the same on
// the inbox card and the executable form. Figures and the source's own sentences arrive from the
// Backend; nothing here carries a number.

import type { LiveActionAuditStep, LiveActionRevertability } from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type ActionFlowLocale = 'es' | 'en';

export type ActionFlowCopy = {
  spend: string;
  spendDelta: (amount: string, cadence: 'per_day' | 'total') => string;
  spendNone: string;
  revert: Record<LiveActionRevertability['status'], string>;
  revertWhyNot: string;
  audit: string;
  step: Record<LiveActionAuditStep, string>;
  refusedBecause: (code: string) => string;
  agent: Record<'jaina' | 'organic' | 'mcp' | 'optimizer' | 'watchman' | 'user', string>;
  approvalNeeded: string;
};

const ES: ActionFlowCopy = {
  spend: 'Efecto en el gasto',
  spendDelta: (amount, cadence) => `${amount} ${cadence === 'per_day' ? 'por día' : 'en total'}`,
  spendNone: 'Este cambio no mueve presupuesto.',
  revert: {
    available: 'Se puede revertir después.',
    unavailable: 'No se puede revertir.',
    after_execution: 'La plataforma dirá si se puede revertir al ejecutarlo.',
  },
  revertWhyNot: 'Motivo',
  audit: 'Registro',
  step: {
    proposed: 'Propuesto',
    approved: 'Aprobado',
    rejected: 'Rechazado',
    executed: 'Ejecutado',
    failed: 'Falló',
    refused: 'Aprobación rechazada',
    revert_proposed: 'Reversa propuesta',
    reverted: 'Revertido',
  },
  refusedBecause: (code) => `motivo: ${code}`,
  agent: {
    jaina: 'Jaina',
    organic: 'Agente orgánico',
    mcp: 'Claude (MCP)',
    optimizer: 'Optimizer',
    watchman: 'Watchman',
    user: 'Una persona',
  },
  approvalNeeded: 'Nada cambia en las cuentas hasta que alguien lo apruebe.',
};

const EN: ActionFlowCopy = {
  spend: 'Spend effect',
  spendDelta: (amount, cadence) => `${amount} ${cadence === 'per_day' ? 'per day' : 'in total'}`,
  spendNone: 'This change moves no budget.',
  revert: {
    available: 'Can be reverted afterwards.',
    unavailable: 'Cannot be reverted.',
    after_execution: 'The platform says whether it can be reverted once it runs.',
  },
  revertWhyNot: 'Why',
  audit: 'Audit trail',
  step: {
    proposed: 'Proposed',
    approved: 'Approved',
    rejected: 'Rejected',
    executed: 'Executed',
    failed: 'Failed',
    refused: 'Approval refused',
    revert_proposed: 'Revert proposed',
    reverted: 'Reverted',
  },
  refusedBecause: (code) => `reason: ${code}`,
  agent: {
    jaina: 'Jaina',
    organic: 'Organic agent',
    mcp: 'Claude (MCP)',
    optimizer: 'Optimizer',
    watchman: 'Watchman',
    user: 'A person',
  },
  approvalNeeded: 'Nothing changes on the accounts until someone approves it.',
};

export function actionFlowLocaleOf(locale: string | null | undefined): ActionFlowLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useActionFlowCopy(): { copy: ActionFlowCopy; locale: ActionFlowLocale } {
  const locale = actionFlowLocaleOf(useLocale());
  return { copy: locale === 'es' ? ES : EN, locale };
}
