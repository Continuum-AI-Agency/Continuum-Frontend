// The words Ahora's own presentations say (approved screens S1, S2, S5), in the brand's language:
// a card always speaks the brand's language, never the reader's (owner, 2026-12-28).

import type { LiveLocale } from '@continuum/contracts';

const ES = {
  waiting: {
    dateLocale: 'es-MX',
    empty: 'Nada espera de ti ahora.',
    sub: 'un botón por fila · nada cambia sin ti',
    subPaused: 'quedan aquí · se aplican cuando se pague',
    more: (n: number, what: string) => `${n} más: ${what}`,
    seeAll: (n: number) => `Ver las ${n}`,
    doneToday: (done: number, of: number) =>
      `Hiciste ${done} de ${of} hoy · lo hecho está en Ejecutar › Hecho`,
    and: 'y',
    planner: 'Planner',
    optimizer: 'Optimizer',
    scout: 'Scout',
    claude: 'Claude',
    jaina: 'Jaina',
    reschedule: 'Reprogramar',
    running: 'Activo',
    daily: 'diarios',
    pausedState: 'En pausa',
    askWhy: 'Preguntar por qué',
    apply: (platform: string) => `Aplicar en ${platform}`,
    /** An Action that changes nothing on a network (a draft to create, a Scout rule). */
    approve: 'Aprobar',
    applying: 'Aplicando…',
    applied: (platform: string) => `Aplicado en ${platform}`,
    done: 'Hecho',
    approvedOnly: 'Aprobado · se aplica en un momento',
    review: 'Revisar',
    reviewApprove: 'Revisar y aprobar',
    paused: 'En pausa',
    /** The platform took it and nothing read it back (QE-03): never «Aplicado». */
    sent: 'Enviado · sin confirmar',
    /** A draft put on the planner's clock, read back there (RR2): nothing went out yet. */
    scheduled: 'Programado',
    undo: 'Deshacer',
    undoing: 'Deshaciendo…',
    undone: 'Deshecho',
    undoSent: 'Deshacer enviado · sin confirmar',
    undoApproved: 'Deshacer aprobado · se aplica en un momento',
    failed: 'No se pudo aplicar.',
    whyQuestion: (headline: string) => `¿Por qué ${lowerFirst(headline)}?`,
    notOut: 'no salió',
    notOutMany: 'no salieron',
    maybeOut: 'quizá no salió',
    decide: 'espera una decisión',
    postsOf: (n: number, network: string) => `${n} publicaciones de ${network}`,
    postsShort: (n: number, network: string) => `${n} de ${network}`,
    unconfirmed: (network: string) => `${network} sin confirmar`,
    draftsShort: (n: number) =>
      n === 1 ? '1 borrador por aprobar' : `${n} borradores por aprobar`,
    draftsToday: (n: number) => (n === 1 ? '1 borrador sale hoy' : `${n} borradores salen hoy`),
    draftsTomorrow: (n: number) =>
      n === 1 ? '1 borrador sale mañana' : `${n} borradores salen mañana`,
    draftsOn: (n: number, weekday: string) =>
      n === 1 ? `1 borrador para el ${weekday}` : `${n} borradores para el ${weekday}`,
    /** Drafts whose day passed before anyone approved them: approving one publishes it now. */
    draftsLate: (n: number) =>
      n === 1 ? '1 borrador con la fecha vencida' : `${n} borradores con la fecha vencida`,
    lateOn: (day: string) => `venció el ${day}`,
    lateBetween: (from: string, to: string) => `vencieron entre el ${from} y el ${to}`,
    /** The names a row shows (two) and how many more it stands for. */
    andMore: (n: number) => `${n} más`,
    fromChat: (n: number, agent: string) =>
      n === 1
        ? `1 aprobación de tu conversación con ${agent}`
        : `${n} aprobaciones de tus conversaciones con ${agent}`,
    optimizerShort: (n: number) =>
      n === 1 ? '1 cambio del Optimizer' : `${n} cambios del Optimizer`,
    scoutShort: (n: number) => (n === 1 ? '1 alerta de Scout' : `${n} alertas de Scout`),
    approvals: (n: number) => (n === 1 ? '1 aprobación' : `${n} aprobaciones`),
  },
  pacing: {
    closesToday: 'cierra hoy',
    closesTomorrow: 'cierra mañana',
    closesIn: (n: number) => `cierra en ${n} días`,
    ofPlan: (plan: string, month: string) => `de ${plan} del plan · ${month}`,
    under: (pct: string) => `Vas ${pct} abajo del plan: a este ritmo cierras en `,
    over: (pct: string) => `Vas ${pct} arriba del plan: a este ritmo cierras en `,
    onPlan: 'Vas en el plan: a este ritmo cierras en ',
    noPlan: 'Sin plan para este mes: a este ritmo cierras en ',
    plan: 'plan',
  },
  fading: {
    paused: 'En pausa',
  },
  studio: {
    ready: (n: number) => (n === 1 ? '1 lista para revisar' : `${n} listas para revisar`),
    badge: 'Lista',
    foot: 'Al aprobarlas quedan listas en tu biblioteca',
    review: 'Revisar',
    reviewAll: (n: number) => `Revisar las ${n}`,
  },
  best: {
    ads: 'Anuncios',
    posts: 'Publicaciones',
    open: 'Abrir',
  },
  competition: { today: 'hoy', yesterday: 'ayer' },
  /** A read taken before yesterday says its day rather than pass for today's. */
  readOn: (day: string) => `lectura del ${day}`,
  organicWeek: {
    of: (total: number) => `de ${total.toLocaleString('en-US')}`,
    /** A figure the networks have not measured yet: said in words, never «—». */
    unmeasured: 'Sin medir todavía',
    /** The figure the week drew as a gain, «+212» (the Backend's label for it). */
    newFollowers: 'Seguidores nuevos',
  },
  planner: {
    open: 'Abrir el planner',
    today: 'hoy',
    empty: 'Sin nada programado',
    /** «Sábado y domingo no tienen nada programado.» (the days are already joined). */
    gaps: (days: string, count: number) =>
      count === 1
        ? `El ${days} no tiene nada programado.`
        : `${upperFirst(days)} no tienen nada programado.`,
    drafts: (day: string, count: number) =>
      count === 1
        ? `El ${day} sale 1 borrador que espera tu aprobación.`
        : `El ${day} salen ${count} borradores que esperan tu aprobación.`,
  },
  overnight: {
    window: 'de 22:00 a 7:00',
    until: (hour: number) => `hasta las ${hour}:00`,
    foot: 'Lo hecho queda en Ejecutar › Hecho',
    seeAll: 'Ver todo',
    /** «Anoche» folded once Scout read the night too: one line for both. */
    quietWithScout: 'Nada corrió solo anoche y Scout no vio cambios',
  },
  /** The folded lines of «Sin novedades» that say what is missing (design rule 5). */
  lines: {
    connect: 'Conectar',
    toConnect: (platforms: string) => `Falta conectar ${platforms}`,
    allConnected: 'Todo está conectado',
    /** A slot whose read has not landed yet: it claims nothing about the account. */
    unread: {
      waiting: 'Todavía no leí lo que espera de ti',
      overnight: 'Todavía no leí la noche',
      pacing: 'Todavía no leí el ritmo del mes',
      fading: 'Todavía no leí tus anuncios',
      studio: 'Todavía no leí tu estudio',
      best: 'Todavía no leí lo que mejor funcionó',
      planner: 'Todavía no leí tu semana',
      organicWeek: 'Todavía no leí tu semana orgánica',
      competition: 'Todavía no leí a tu competencia',
    },
    /** A one-product slot whose read found no data and gave no words of its own. */
    empty: {
      overnight: 'Anoche no quedó nada registrado',
      pacing: 'Todavía no hay datos de gasto este mes',
      fading: 'Todavía no hay anuncios con datos que revisar',
      studio: 'Nada espera tu revisión',
      planner: 'No hay nada programado esta semana',
      organicWeek: 'Sin publicaciones medidas esta semana',
      competition: 'Todavía no sigues a ningún competidor',
    },
    /** The month read without a spend plan to compare against (and no status of its own). */
    noPlan: 'Sin plan de gasto para este mes',
  },
  questions: {
    title: 'Tus preguntas',
    count: (n: number) => (n === 1 ? '1 pregunta' : `${n} preguntas`),
    note: 'solo tú las ves · cada una abre su tablero',
    readOnly: 'solo lectura',
    seeAll: (n: number) => `Ver las ${n}`,
    seeFewer: 'Ver menos',
    wait: 'Espera tu aprobación',
    none: 'Sin cambios',
    justNow: 'ahora',
    minutesAgo: (n: number) => `hace ${n} min`,
    hoursAgo: (n: number) => `hace ${n} h`,
    yesterday: 'ayer',
    open: (title: string) => `Abrir la conversación: ${title}`,
  },
};

const EN: typeof ES = {
  waiting: {
    dateLocale: 'en-US',
    empty: 'Nothing is waiting on you now.',
    sub: 'one button per row · nothing changes without you',
    subPaused: 'they stay here · they apply once it is paid',
    more: (n: number, what: string) => `${n} more: ${what}`,
    seeAll: (n: number) => `See all ${n}`,
    doneToday: (done: number, of: number) =>
      `You did ${done} of ${of} today · what's done is in Execute › Done`,
    and: 'and',
    planner: 'Planner',
    optimizer: 'Optimizer',
    scout: 'Scout',
    claude: 'Claude',
    jaina: 'Jaina',
    reschedule: 'Reschedule',
    running: 'Active',
    daily: 'a day',
    pausedState: 'Paused',
    askWhy: 'Ask why',
    apply: (platform: string) => `Apply on ${platform}`,
    approve: 'Approve',
    applying: 'Applying…',
    applied: (platform: string) => `Applied on ${platform}`,
    done: 'Done',
    approvedOnly: 'Approved · it applies in a moment',
    review: 'Review',
    reviewApprove: 'Review and approve',
    paused: 'Paused',
    sent: 'Sent · not confirmed',
    scheduled: 'Scheduled',
    undo: 'Undo',
    undoing: 'Undoing…',
    undone: 'Undone',
    undoSent: 'Undo sent · not confirmed',
    undoApproved: 'Undo approved · it applies in a moment',
    failed: 'It could not be applied.',
    whyQuestion: (headline: string) => `Why: ${headline}?`,
    notOut: 'did not go out',
    notOutMany: 'did not go out',
    maybeOut: 'may not have gone out',
    decide: 'waits for a decision',
    postsOf: (n: number, network: string) => `${n} ${network} posts`,
    postsShort: (n: number, network: string) => `${n} on ${network}`,
    unconfirmed: (network: string) => `${network} unconfirmed`,
    draftsShort: (n: number) => (n === 1 ? '1 draft to approve' : `${n} drafts to approve`),
    draftsToday: (n: number) => (n === 1 ? '1 draft goes out today' : `${n} drafts go out today`),
    draftsTomorrow: (n: number) =>
      n === 1 ? '1 draft goes out tomorrow' : `${n} drafts go out tomorrow`,
    draftsOn: (n: number, weekday: string) =>
      n === 1 ? `1 draft for ${weekday}` : `${n} drafts for ${weekday}`,
    draftsLate: (n: number) => (n === 1 ? '1 draft past its date' : `${n} drafts past their date`),
    lateOn: (day: string) => `was due ${day}`,
    lateBetween: (from: string, to: string) => `were due between ${from} and ${to}`,
    andMore: (n: number) => `${n} more`,
    fromChat: (n: number, agent: string) =>
      n === 1
        ? `1 approval from your conversation with ${agent}`
        : `${n} approvals from your conversations with ${agent}`,
    optimizerShort: (n: number) => (n === 1 ? '1 Optimizer change' : `${n} Optimizer changes`),
    scoutShort: (n: number) => (n === 1 ? '1 Scout alert' : `${n} Scout alerts`),
    approvals: (n: number) => (n === 1 ? '1 approval' : `${n} approvals`),
  },
  pacing: {
    closesToday: 'closes today',
    closesTomorrow: 'closes tomorrow',
    closesIn: (n: number) => `closes in ${n} days`,
    ofPlan: (plan: string, month: string) => `of the ${plan} plan · ${month}`,
    under: (pct: string) => `You're ${pct} under plan: at this pace you close at `,
    over: (pct: string) => `You're ${pct} over plan: at this pace you close at `,
    onPlan: "You're on plan: at this pace you close at ",
    noPlan: 'No plan for this month: at this pace you close at ',
    plan: 'plan',
  },
  fading: {
    paused: 'Paused',
  },
  studio: {
    ready: (n: number) => (n === 1 ? '1 ready to review' : `${n} ready to review`),
    badge: 'Ready',
    foot: 'Once approved they are ready in your library',
    review: 'Review',
    reviewAll: (n: number) => `Review all ${n}`,
  },
  best: {
    ads: 'Ads',
    posts: 'Posts',
    open: 'Open',
  },
  competition: { today: 'today', yesterday: 'yesterday' },
  readOn: (day: string) => `read ${day}`,
  organicWeek: {
    of: (total: number) => `of ${total.toLocaleString('en-US')}`,
    unmeasured: 'Not measured yet',
    newFollowers: 'New followers',
  },
  planner: {
    open: 'Open the planner',
    today: 'today',
    empty: 'Nothing scheduled',
    gaps: (days: string, count: number) =>
      `${upperFirst(days)} ${count === 1 ? 'has' : 'have'} nothing scheduled.`,
    drafts: (day: string, count: number) =>
      count === 1
        ? `1 draft waiting for your approval goes out ${day}.`
        : `${count} drafts waiting for your approval go out ${day}.`,
  },
  overnight: {
    window: '10 PM to 7 AM',
    until: (hour: number) => `until ${hour % 12 || 12} ${hour < 12 ? 'AM' : 'PM'}`,
    foot: 'What was done stays in Execute › Done',
    seeAll: 'See all',
    quietWithScout: 'Nothing ran on its own overnight and Scout saw no changes',
  },
  lines: {
    connect: 'Connect',
    toConnect: (platforms: string) => `${platforms} still to connect`,
    allConnected: 'Everything is connected',
    unread: {
      waiting: 'I have not read what is waiting on you yet',
      overnight: 'I have not read the night yet',
      pacing: 'I have not read the month pacing yet',
      fading: 'I have not read your ads yet',
      studio: 'I have not read your studio yet',
      best: 'I have not read what worked best yet',
      planner: 'I have not read your week yet',
      organicWeek: 'I have not read your organic week yet',
      competition: 'I have not read your competitors yet',
    },
    empty: {
      overnight: 'Nothing was logged overnight',
      pacing: 'No spend data this month yet',
      fading: 'No ads with data to check yet',
      studio: 'Nothing is waiting for review',
      planner: 'Nothing is scheduled this week',
      organicWeek: 'No measured posts this week',
      competition: 'You do not follow any competitor yet',
    },
    noPlan: 'No spend plan for this month',
  },
  questions: {
    title: 'Your questions',
    count: (n: number) => (n === 1 ? '1 question' : `${n} questions`),
    note: 'only you see them · each opens its board',
    readOnly: 'read only',
    seeAll: (n: number) => `See all ${n}`,
    seeFewer: 'See fewer',
    wait: 'Waiting for your approval',
    none: 'No changes',
    justNow: 'now',
    minutesAgo: (n: number) => `${n} min ago`,
    hoursAgo: (n: number) => `${n} h ago`,
    yesterday: 'yesterday',
    open: (title: string) => `Open the conversation: ${title}`,
  },
};

export type AhoraPlaceCopy = typeof ES;

export const ahoraPlaceCopy = (locale: LiveLocale): AhoraPlaceCopy => (locale === 'es' ? ES : EN);

const PROPER =
  /^(Meta|Google|Facebook|Instagram|LinkedIn|TikTok|YouTube|Scout|Jaina|Claude|Optimizer)\b/;

/** A sentence's first letter in lower case, after «·» or inside a question; names keep theirs. */
export function lowerFirst(text: string): string {
  if (!text || PROPER.test(text)) return text;
  const [first = '', second = ''] = text;
  // An acronym or a name with a capital inside ("ROAS", "TikTok") keeps its case.
  if (second && second === second.toUpperCase() && second !== second.toLowerCase()) return text;
  return first.toLocaleLowerCase() + text.slice(1);
}

/** A sentence's first letter in upper case («sábado y domingo» → «Sábado y domingo»). */
export function upperFirst(text: string): string {
  return text ? text.charAt(0).toLocaleUpperCase() + text.slice(1) : text;
}

/** "a, b y c" in the brand's language. */
export function joinWords(parts: readonly string[], and: string): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]}`;
}
