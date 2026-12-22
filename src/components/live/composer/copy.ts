// The words Live's one chat box says, in the two languages Live ships in. The router's own reasons
// and chip labels arrive from the Backend in both languages and are picked here by locale.

import type {
  ChatActionPriority,
  ChatPost,
  ChatPostFormat,
  LiveCanvasAction,
  LiveCanvasRefusal,
  LiveLocalized,
  LiveRoutedAgent,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';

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
  routing: string;
  asking: string;
  agent: Record<LiveRoutedAgent, string>;
  answeredBy: (agent: string) => string;
  switchTo: (agent: string) => string;
  why: string;
  confidence: (percent: number) => string;
  pickedByYou: string;
  thinking: string;
  reads: string;
  openFull: (agent: string) => string;
  needsAccount: string;
  failed: string;
  routeFailed: string;
  notEnabled: string;
  about: string;
  recipeNote: string;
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
  /** The answer whole in a panel beside the canvas, inside Live. */
  openBeside: string;
  /** The rows an answer's recommended actions are drawn as, and their button to Ejecutar. */
  actions: {
    label: string;
    priority: Record<ChatActionPriority, string>;
    send: string;
    sending: string;
    sent: string;
    failed: string;
    /** The owner a filed action starts with, until someone takes it in Ejecutar. */
    unassigned: string;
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
};

const ES: ChatCopy = {
  placeholder: 'Pregunta sobre pauta u orgánico — Live elige quién responde',
  send: 'Enviar',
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
  routing: 'Eligiendo quién responde…',
  asking: '¿Quién responde?',
  agent: { jaina: 'Jaina', organic: 'Agente orgánico' },
  answeredBy: (agent) => `Respondió ${agent}`,
  switchTo: (agent) => `Preguntar a ${agent}`,
  why: 'Por qué',
  confidence: (percent) => `${percent}% de seguridad`,
  pickedByYou: 'Lo elegiste tú',
  thinking: 'Leyendo…',
  reads: 'Leyó',
  openFull: (agent) => `Abrir en ${agent}`,
  needsAccount: 'Elige una cuenta publicitaria para preguntarle a Jaina.',
  failed: 'No llegó la pregunta. Intenta de nuevo.',
  routeFailed: 'No pude elegir agente; sigue con el anterior.',
  notEnabled: 'Live todavía no está activo para esta marca.',
  about: 'Sobre',
  recipeNote: 'Cambio en Live',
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
  openBeside: 'Abrir al lado',
  actions: {
    label: 'Acciones recomendadas',
    priority: { high: 'Alta', medium: 'Media', low: 'Baja' },
    send: 'A Ejecutar',
    sending: 'Enviando…',
    sent: 'Ver en Ejecutar',
    failed: 'No se pudo enviar. Inténtalo de nuevo.',
    unassigned: 'Por asignar',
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
};

const EN: ChatCopy = {
  placeholder: 'Ask about paid or organic — Live picks who answers',
  send: 'Send',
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
  routing: 'Picking who answers…',
  asking: 'Who should answer?',
  agent: { jaina: 'Jaina', organic: 'Organic agent' },
  answeredBy: (agent) => `Answered by ${agent}`,
  switchTo: (agent) => `Ask ${agent} instead`,
  why: 'Why',
  confidence: (percent) => `${percent}% sure`,
  pickedByYou: 'You picked it',
  thinking: 'Reading…',
  reads: 'Read',
  openFull: (agent) => `Open in ${agent}`,
  needsAccount: 'Pick an ad account to ask Jaina.',
  failed: 'The question did not arrive. Try again.',
  routeFailed: 'Could not pick an agent; continuing with the previous one.',
  notEnabled: 'Live is not enabled for this brand yet.',
  about: 'About',
  recipeNote: 'Live change',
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
  openBeside: 'Open beside',
  actions: {
    label: 'Recommended actions',
    priority: { high: 'High', medium: 'Medium', low: 'Low' },
    send: 'To Execute',
    sending: 'Sending…',
    sent: 'View in Execute',
    failed: "Couldn't send it. Try again.",
    unassigned: 'Unassigned',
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
};

export function chatCopy(locale: ChatLocale): ChatCopy {
  return locale === 'en' ? EN : ES;
}

export function useChatCopy(): ChatCopy {
  return chatCopy(useChatLocale());
}
