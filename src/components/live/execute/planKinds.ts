// The opt-in Ejecutar plan kinds this Frontend draws (contracts EXECUTION_OPT_IN_KINDS): the
// «Armar portafolio» card (PortfolioPlanCard). A server leaves a plan of an opt-in kind out of a
// reader that does not name it, so every Ejecutar read (`?planKinds=`) and the chat's turn context
// name what is drawn here. A server that predates them reads the query by key and strips the
// context field: naming them there changes nothing.

import type { ExecutionPlanKind } from '@continuum/contracts';

export const DRAWN_PLAN_KINDS: readonly ExecutionPlanKind[] = ['optimizer_portfolio'];

/** The `planKinds` query value: `optimizer_portfolio,…`. */
export const drawnPlanKindsParam = (): string => DRAWN_PLAN_KINDS.join(',');
