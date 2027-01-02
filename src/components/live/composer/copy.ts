// The words Jaina's chat says (Live's drawer and the /jaina page), in the two languages it ships
// in. There is one agent: no copy here names a second one or asks who should answer.

import type {
  ChatActionPriority,
  ChatPost,
  ChatPostFormat,
  JainaLeg,
  LiveCanvasAction,
  LiveCanvasRefusal,
  LiveLocalized,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';
import type { JainaTopic } from '@/lib/jaina/turnParts';

export type ChatLocale = 'es' | 'en';

export function chatLocaleOf(locale: string | null | undefined): ChatLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export function useChatLocale(): ChatLocale {
  return chatLocaleOf(useLocale());
}

export const say = (text: LiveLocalized, locale: ChatLocale): string => text[locale];

export type ChatCopy = {
  placeholder: string;
  send: string;
  /** The send button while Jaina writes: nothing is sent until she is done. */
  writing: string;
  /** Takes off what the person pointed at, from a question waiting in the box. */
  dropPointed: string;
  /** Clears the conversation and the canvas being viewed (the drawer's header button). */
  startFresh: string;
  startFreshHint: string;
  freshCleared: (modules: number) => string;
  freshUndo: string;
  freshLocked: string;
  freshFailed: string;
  freshUndoFailed: string;
  panel: string;
  close: string;
  /** The chat before the first question: a short guide for someone who does not know Continuum. */
  guide: {
    title: string;
    intro: string;
    examples: Array<{ kind: 'paid' | 'organic' | 'decide'; topic: string; question: string }>;
    trust: string;
  };
  thinking: string;
  reads: string;
  /** The link from Live's drawer to the same conversation on the Jaina page. */
  openInJaina: string;
  failed: string;
  /** What Jaina is reading while nothing else has come back yet, by the turn's topic. */
  reading: Record<JainaTopic, string>;
  /** A part of the answer could not be read this time (a runtime failed); said by topic. */
  legFailed: Record<JainaLeg, string>;
  /** The answer to a question the brand's plan does not cover: its button to subscribe. */
  planRequired: { label: string; subscribe: (plan: string) => string };
  about: string;
  recipeNote: string;
  /** Above a question someone else asked in a shared thread; null when no name is shown. */
  askedBy: (name: string | null) => string;
  /** A finished Jaina turn: its answer shaped the canvas; the full text stays in Jaina. Says how
   *  many modules it placed and how many it updated. */
  jainaReceipt: (placed: number, updated: number) => string;
  jainaReceiptNone: string;
  jainaReceiptNew: string;
  jainaReceiptUpdated: string;
  jainaBuilding: string;
  jainaReceiptModules: string;
  openJainaAnswer: string;
  /** The answer whole, unfolded in the chat, and folded back. */
  fullAnswer: string;
  shortAnswer: string;
  /** What the full answer adds to the summary: its parts and their reading time ("3 partes · 40 s"). */
  fullAnswerMeta: (parts: number, seconds: number) => string;
  /** Beside "Ver menos": where it takes the reader. */
  shortAnswerMeta: string;
  /** The answer whole in a panel beside the canvas, inside Live. */
  openBeside: string;
  /**
   * The rows an answer's recommended actions are drawn as. A change Continuum can apply asks Jaina
   * to prepare it (the plan card then says "Aplicar en Meta"); only a task is filed, with its
   * person and date (spec 2026-12-25 §2: tasks stay for what Continuum cannot do).
   */
  actions: {
    label: string;
    priority: Record<ChatActionPriority, string>;
    /** An action line without its kind (an older answer): ask Jaina to prepare it. */
    prepare: string;
    prepareIn: (platform: string) => string;
    /** The message the row sends Jaina. */
    prepareAsk: (platform: string | null, text: string) => string;
    asked: string;
    createTask: string;
    taskOwner: string;
    taskDue: string;
    taskCreate: string;
    you: (name: string) => string;
    ownersLoading: string;
    ownersFailed: string;
    sending: string;
    sent: string;
    failed: string;
  };
  besideTitle: string;
  /** The turn changed the canvas itself and placed nothing. */
  jainaChangedCanvas: string;
  /** What it did, one line per kind, with the titles of the modules. */
  canvasDid: Record<LiveCanvasAction, (titles: string) => string>;
  canvasRefused: Record<LiveCanvasRefusal, (title: string) => string>;
  turnUndo: string;
  /** A refused change whose module has no title. */
  aModule: string;
  turnUndone: string;
  turnUndoFailed: string;
  /** The canvas on screen was locked: the answer is on Now. */
  landedOnNow: string;
  goToNow: string;
  /** The chat drawer's width handle. */
  resizeChat: string;
  /** An action row's folded reason. */
  actionWhy: string;
  /** The buttons an answer offers when it asks which one. */
  optionsLabel: string;
  /** A notice of what could not be read, and its link to make the connection again. */
  reconnect: (platform: string) => string;
  /** The content ideas an Organic answer draws as cards, and their way to the planner. */
  postsLabel: string;
  postFormat: Record<ChatPostFormat, string>;
  toPlanner: string;
  askedPlanner: string;
  plannerAsk: (post: ChatPost, platform: string, format: string) => string;
  /** The folded detail at the end of a long summary. */
  showDetail: string;
  /** What the agent is reading while it works, and the one line it folds into. */
  stepsWorking: string;
  stepsDone: (reads: number) => string;
  /** The project tab the conversation makes creative in. */
  creativeTab: (project: string) => string;
  /** The person's answer to "¿En qué pestaña lo armo?", sent as their next message. */
  buildInTab: (project: string) => string;
  /** What "Ajustar" writes in the composer, for the person to finish. */
  adjustCreative: (title: string, project: string | null) => string;
  /** The two-beat answer (5A): the block under the first conclusion while parts are on their way. */
  progressLeft: (parts: number) => string;
  progressBuilt: (ready: number, building: number) => string;
  progressReady: string;
  progressSkipped: string;
  progressFailed: string;
  progressNote: string;
  progressDone: (seconds: number) => string;
  conclusionUpdated: string;
};

/** A reading time in the chat's words: "40 s" under a minute, "2 min" from there. */
const readingTime = (seconds: number): string =>
  seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;

const ES: ChatCopy = {
  placeholder: 'Pregúntale a Jaina sobre tu pauta o tu contenido orgánico',
  send: 'Enviar',
  writing: 'Jaina está escribiendo…',
  dropPointed: 'Quitar lo que señalaste',
  startFresh: 'Empezar de cero',
  startFreshHint: 'Conversación nueva y lienzo despejado: lo fijado y lo bloqueado se queda',
  freshCleared: (modules) =>
    modules === 1
      ? 'Empezaste de cero: 1 módulo salió del lienzo'
      : `Empezaste de cero: ${modules} módulos salieron del lienzo`,
  freshUndo: 'Deshacer',
  freshLocked:
    'Este lienzo está bloqueado: la conversación empieza de cero y los módulos se quedan.',
  freshFailed: 'No se pudo despejar el lienzo. Inténtalo de nuevo.',
  freshUndoFailed: 'No se pudieron devolver los módulos al lienzo.',
  panel: 'Conversación',
  close: 'Cerrar el chat',
  guide: {
    title: 'Pregunta lo que quieras sobre tu marketing',
    intro:
      'Escribe como le hablarías a tu equipo. Continuum lee tus cuentas conectadas, te responde con datos y deja lo que encuentra en el panel que estás viendo.',
    examples: [
      { kind: 'paid', topic: 'Anuncios', question: '¿Cómo van mis anuncios esta semana?' },
      { kind: 'organic', topic: 'Redes', question: '¿Cuál fue mi mejor publicación del mes?' },
      { kind: 'decide', topic: 'Qué hacer', question: '¿Qué campaña conviene escalar?' },
    ],
    trust: 'Nada cambia en tus cuentas sin tu aprobación.',
  },
  thinking: 'Leyendo…',
  reads: 'Leyó',
  openInJaina: 'Abrir en Chat',
  failed: 'No llegó la pregunta. Intenta de nuevo.',
  reading: {
    paid: 'Leyendo tu pauta',
    organic: 'Leyendo tu contenido orgánico',
    mixed: 'Leyendo tu pauta y tu contenido orgánico',
  },
  legFailed: {
    paid: 'Esta vez no pude leer tu pauta. Vuelve a preguntar en un momento.',
    organic: 'Esta vez no pude leer tu contenido orgánico. Vuelve a preguntar en un momento.',
  },
  planRequired: { label: 'Plan necesario', subscribe: (plan) => `Activar ${plan}` },
  about: 'Sobre',
  recipeNote: 'Cambio en Live',
  askedBy: (name) => (name ? `${name} preguntó` : 'Alguien del equipo preguntó'),
  jainaReceipt: (placed, updated) => {
    const p = placed === 1 ? '1 módulo' : `${placed} módulos`;
    const u = updated === 1 ? '1 módulo' : `${updated} módulos`;
    if (placed > 0 && updated > 0) return `Jaina armó ${p} y actualizó ${updated} en el lienzo`;
    if (placed > 0) return `Jaina armó ${p} en el lienzo`;
    return `Jaina actualizó ${u} del lienzo`;
  },
  jainaReceiptNone: 'Jaina respondió sin cambiar el lienzo',
  jainaReceiptNew: 'nuevo',
  jainaReceiptUpdated: 'actualizado',
  jainaBuilding: 'Jaina está armando el lienzo…',
  jainaReceiptModules: 'Módulos de esta respuesta',
  openJainaAnswer: 'Ver respuesta completa',
  fullAnswer: 'Ver respuesta completa',
  shortAnswer: 'Ver menos',
  fullAnswerMeta: (parts, seconds) =>
    `${parts === 1 ? '1 parte' : `${parts} partes`} · ${readingTime(seconds)}`,
  shortAnswerMeta: 'volver al resumen',
  openBeside: 'Abrir al lado',
  actions: {
    label: 'Acciones recomendadas',
    priority: { high: 'Alta', medium: 'Media', low: 'Baja' },
    prepare: 'Preparar',
    prepareIn: (platform) => `Preparar en ${platform}`,
    prepareAsk: (platform, text) =>
      platform
        ? `Prepara este cambio en ${platform} para aplicarlo: ${text}`
        : `Prepara este cambio para aplicarlo: ${text}`,
    asked: 'Pedido a Jaina',
    createTask: 'Crear tarea',
    taskOwner: 'Quién la hace',
    taskDue: 'Para cuándo',
    taskCreate: 'Crear',
    you: (name) => `${name} (yo)`,
    ownersLoading: 'Cargando el equipo…',
    ownersFailed: 'No se pudo leer el equipo. Inténtalo de nuevo.',
    sending: 'Creando…',
    sent: 'Ver en Ejecutar',
    failed: 'No se pudo crear. Inténtalo de nuevo.',
  },
  besideTitle: 'Respuesta de Jaina',
  jainaChangedCanvas: 'Jaina cambió el lienzo',
  canvasDid: {
    remove: (titles) => `Quitó ${titles}`,
    move: (titles) => `Movió ${titles}`,
    pin: (titles) => `Fijó ${titles}`,
    unpin: (titles) => `Dejó de fijar ${titles}`,
    refresh: (titles) => `Volvió a leer ${titles}`,
    change: (titles) => `Cambió ${titles}`,
  },
  canvasRefused: {
    canvas_locked: () => 'Este lienzo está bloqueado: no cambió nada.',
    module_locked: (title) => `${title} sigue igual: está bloqueado.`,
    module_gone: (title) => `${title} ya no está en el lienzo.`,
    not_supported: (title) => `${title} no se puede ver así.`,
    nothing_to_change: (title) => `${title} ya estaba así.`,
    failed: (title) => `${title} no se pudo cambiar.`,
  },
  turnUndo: 'Deshacer',
  aModule: 'Un módulo',
  turnUndone: 'Deshecho: el lienzo volvió a como estaba',
  turnUndoFailed: 'No se pudo deshacer. Inténtalo de nuevo.',
  landedOnNow: 'Este lienzo está bloqueado, así que la respuesta quedó en Ahora.',
  goToNow: 'Ver en Ahora',
  resizeChat: 'Ancho del chat',
  actionWhy: 'Por qué',
  optionsLabel: 'Respuestas sugeridas',
  reconnect: (platform) => `Reconectar ${platform}`,
  postsLabel: 'Ideas de contenido',
  postFormat: {
    reel: 'Reel',
    carousel: 'Carrusel',
    post: 'Post',
    story: 'Historia',
    video: 'Video',
    short: 'Short',
  },
  toPlanner: 'Al Planner',
  askedPlanner: 'Pedido al Planner',
  plannerAsk: (post, platform, format) =>
    `Lleva esta idea al Planner como borrador: ${post.hook} (${format} en ${platform}${post.when ? `, ${post.when}` : ''}).`,
  showDetail: 'Ver detalle',
  stepsWorking: 'Preparando la respuesta',
  stepsDone: (reads) => (reads === 1 ? 'Leyó 1 fuente' : `Leyó ${reads} fuentes`),
  creativeTab: (project) => `Los creativos van a “${project}”`,
  buildInTab: (project) => `En “${project}”.`,
  adjustCreative: (title, project) =>
    project ? `En “${project}”, ajusta “${title}”: ` : `Ajusta “${title}”: `,
  progressLeft: (parts) => (parts === 1 ? 'Sigo con 1 parte' : `Sigo con ${parts} partes`),
  progressBuilt: (ready, building) =>
    `Jaina armó ${ready === 1 ? '1 módulo' : `${ready} módulos`} y está armando ${building === 1 ? '1 más' : `${building} más`}`,
  progressReady: 'listo',
  progressSkipped: 'no llegó',
  progressFailed: 'no se pudo leer',
  progressNote: 'Te aviso aquí cuando termine. Puedes seguir preguntando.',
  progressDone: (seconds) => `Listo en ${seconds} s`,
  conclusionUpdated: 'Actualizada con todas las partes',
};

const EN: ChatCopy = {
  placeholder: 'Ask Jaina about your ads or your organic content',
  send: 'Send',
  writing: 'Jaina is writing…',
  dropPointed: 'Remove what you pointed at',
  startFresh: 'Start fresh',
  startFreshHint: 'A new conversation and a clear canvas: pinned and locked modules stay',
  freshCleared: (modules) =>
    modules === 1
      ? 'Started fresh: 1 module left the canvas'
      : `Started fresh: ${modules} modules left the canvas`,
  freshUndo: 'Undo',
  freshLocked: 'This canvas is locked: the conversation starts fresh and the modules stay.',
  freshFailed: 'The canvas could not be cleared. Try again.',
  freshUndoFailed: 'The modules could not be put back on the canvas.',
  panel: 'Conversation',
  close: 'Close the chat',
  guide: {
    title: 'Ask anything about your marketing',
    intro:
      'Write the way you would talk to your team. Continuum reads your connected accounts, answers with data and leaves what it finds on the panel you are viewing.',
    examples: [
      { kind: 'paid', topic: 'Ads', question: 'How are my ads doing this week?' },
      { kind: 'organic', topic: 'Social', question: 'What was my best post this month?' },
      { kind: 'decide', topic: 'What to do', question: 'Which campaign should I scale?' },
    ],
    trust: 'Nothing changes in your accounts without your approval.',
  },
  thinking: 'Reading…',
  reads: 'Read',
  openInJaina: 'Open in Chat',
  failed: 'The question did not arrive. Try again.',
  reading: {
    paid: 'Reading your ads',
    organic: 'Reading your organic content',
    mixed: 'Reading your ads and your organic content',
  },
  legFailed: {
    paid: 'I could not read your ads this time. Ask again in a moment.',
    organic: 'I could not read your organic content this time. Ask again in a moment.',
  },
  planRequired: { label: 'Plan needed', subscribe: (plan) => `Get ${plan}` },
  about: 'About',
  recipeNote: 'Live change',
  askedBy: (name) => (name ? `${name} asked` : 'A teammate asked'),
  jainaReceipt: (placed, updated) => {
    const p = placed === 1 ? '1 module' : `${placed} modules`;
    const u = updated === 1 ? '1 module' : `${updated} modules`;
    if (placed > 0 && updated > 0) return `Jaina built ${p} and updated ${updated} on the canvas`;
    if (placed > 0) return `Jaina built ${p} on the canvas`;
    return `Jaina updated ${u} on the canvas`;
  },
  jainaReceiptNone: 'Jaina answered without changing the canvas',
  jainaReceiptNew: 'new',
  jainaReceiptUpdated: 'updated',
  jainaBuilding: 'Jaina is building the canvas…',
  jainaReceiptModules: 'Modules from this answer',
  openJainaAnswer: 'See the full answer',
  fullAnswer: 'See the full answer',
  shortAnswer: 'Show less',
  fullAnswerMeta: (parts, seconds) =>
    `${parts === 1 ? '1 part' : `${parts} parts`} · ${readingTime(seconds)}`,
  shortAnswerMeta: 'back to the summary',
  openBeside: 'Open beside',
  actions: {
    label: 'Recommended actions',
    priority: { high: 'High', medium: 'Medium', low: 'Low' },
    prepare: 'Prepare',
    prepareIn: (platform) => `Prepare in ${platform}`,
    prepareAsk: (platform, text) =>
      platform
        ? `Prepare this change in ${platform} so I can apply it: ${text}`
        : `Prepare this change so I can apply it: ${text}`,
    asked: 'Asked Jaina',
    createTask: 'Create task',
    taskOwner: 'Who does it',
    taskDue: 'Due',
    taskCreate: 'Create',
    you: (name) => `${name} (me)`,
    ownersLoading: 'Loading the team…',
    ownersFailed: "Couldn't read the team. Try again.",
    sending: 'Creating…',
    sent: 'View in Execute',
    failed: "Couldn't create it. Try again.",
  },
  besideTitle: 'Jaina’s answer',
  jainaChangedCanvas: 'Jaina changed the canvas',
  canvasDid: {
    remove: (titles) => `Removed ${titles}`,
    move: (titles) => `Moved ${titles}`,
    pin: (titles) => `Pinned ${titles}`,
    unpin: (titles) => `Unpinned ${titles}`,
    refresh: (titles) => `Read ${titles} again`,
    change: (titles) => `Changed ${titles}`,
  },
  canvasRefused: {
    canvas_locked: () => 'This canvas is locked: nothing changed.',
    module_locked: (title) => `${title} stays as it was: it is locked.`,
    module_gone: (title) => `${title} is no longer on the canvas.`,
    not_supported: (title) => `${title} cannot be shown that way.`,
    nothing_to_change: (title) => `${title} was already like that.`,
    failed: (title) => `${title} could not be changed.`,
  },
  turnUndo: 'Undo',
  aModule: 'A module',
  turnUndone: 'Undone: the canvas is back as it was',
  turnUndoFailed: 'It could not be undone. Try again.',
  landedOnNow: 'This canvas is locked, so the answer went to Now.',
  goToNow: 'See it on Now',
  resizeChat: 'Chat width',
  actionWhy: 'Why',
  optionsLabel: 'Suggested answers',
  reconnect: (platform) => `Reconnect ${platform}`,
  postsLabel: 'Content ideas',
  postFormat: {
    reel: 'Reel',
    carousel: 'Carousel',
    post: 'Post',
    story: 'Story',
    video: 'Video',
    short: 'Short',
  },
  toPlanner: 'To the planner',
  askedPlanner: 'Asked the planner',
  plannerAsk: (post, platform, format) =>
    `Put this idea in the planner as a draft: ${post.hook} (${format} on ${platform}${post.when ? `, ${post.when}` : ''}).`,
  showDetail: 'Show detail',
  stepsWorking: 'Preparing the answer',
  stepsDone: (reads) => (reads === 1 ? 'Read 1 source' : `Read ${reads} sources`),
  creativeTab: (project) => `Creatives go to “${project}”`,
  buildInTab: (project) => `In “${project}”.`,
  adjustCreative: (title, project) =>
    project ? `In “${project}”, adjust “${title}”: ` : `Adjust “${title}”: `,
  progressLeft: (parts) => (parts === 1 ? 'Still on 1 part' : `Still on ${parts} parts`),
  progressBuilt: (ready, building) =>
    `Jaina built ${ready === 1 ? '1 module' : `${ready} modules`} and is building ${building} more`,
  progressReady: 'ready',
  progressSkipped: 'did not come',
  progressFailed: 'could not be read',
  progressNote: 'I will tell you here when it is done. You can keep asking.',
  progressDone: (seconds) => `Done in ${seconds} s`,
  conclusionUpdated: 'Updated with every part',
};

export function chatCopy(locale: ChatLocale): ChatCopy {
  return locale === 'en' ? EN : ES;
}

export function useChatCopy(): ChatCopy {
  return chatCopy(useChatLocale());
}
