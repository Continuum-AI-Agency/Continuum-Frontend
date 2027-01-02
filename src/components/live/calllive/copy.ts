// The words of «Live escucha la llamada» (screens 1a to 13, approved 2026-12-28), in the two
// languages Live ships in, with «tú». Every quote, title and figure on a card arrives from the
// Backend's reading of the call's own words; only the frame around them is written here.

import {
  CALL_WORDS_RETAIN_DAYS,
  type CallWordsRetainDays,
  callRetentionLabel,
} from '@continuum/contracts';
import { useLocale } from 'next-intl';

export type CallLiveLocale = 'es' | 'en';

export function callLiveLocaleOf(locale: string | null | undefined): CallLiveLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

const plural = (n: number, one: string, many: string) =>
  n === 1 ? one : many.replace('#', String(n));
// The brand's retention in its setting's own words (3 meses, not 90 días), when it is one of them.
const keptFor = (days: number, lang: 'es' | 'en') =>
  (CALL_WORDS_RETAIN_DAYS as readonly number[]).includes(days)
    ? callRetentionLabel(days as CallWordsRetainDays, lang)
    : null;
const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const ES = {
  locale: 'es' as CallLiveLocale,
  // 1a — the row of "…" (navigation v2: it left the bar)
  listen: 'Escuchar llamada',
  listenTip:
    'Live oye la llamada y propone tarjetas en este tablero. Nada cambia hasta que alguien las aprueba.',
  listenRole: 'Escuchar una llamada es de un operador o un admin.',
  // While a call is live on the brand: the red row's pill and line, and "…"'s dot for a reader.
  livePill: 'EN VIVO',
  liveSince: (title: string, minutes: number) => `${title} · hace ${minutes} min`,
  liveCall: 'Hay una llamada en vivo',
  // 1b / 11 — the start dialog
  dialogTitle: 'Escuchar llamada',
  dialogLead:
    'Live oye la llamada y va proponiendo tarjetas en un tablero. Cualquiera en la llamada con acceso a la marca puede aprobarlas, desde su compu o su celular.',
  name: 'Nombre',
  namePlaceholder: 'Revisión semanal',
  tabStep: 'La pestaña de la llamada',
  tabNone: 'Elige la pestaña de Meet, Zoom o Teams',
  tabWithSound: 'Pestaña de Chrome · con sonido',
  tabNoSound: 'Sin sonido: elige una pestaña y deja activado su audio',
  tabPick: 'Elegir',
  tabChange: 'Cambiar',
  micStep: 'Tu micrófono',
  micDefault: 'Micrófono',
  micNone: 'Sin micrófono',
  where: 'Dónde van las tarjetas',
  whereNew: (title: string) => `Un tablero nuevo: «En vivo · ${title}»`,
  whereCurrent: (name: string) => `El tablero abierto: «${name}»`,
  kept: 'Conservado',
  keptFrom: (day: string, modules: number, notes: number) =>
    `De la llamada del ${day} · ${plural(modules, '1 módulo', '# módulos')}${notes > 0 ? ` y ${plural(notes, '1 nota', '# notas')}` : ''}`,
  keptRereads: (modules: number) =>
    `Al empezar, Live vuelve a leer ${plural(modules, 'el módulo', 'los # módulos')}. Solo lee: no cambia nada en tus cuentas.`,
  warnEveryone: 'Antes de empezar, avísales a todos en la llamada que Live está escuchando.',
  onlyChrome: 'Solo Chrome o Edge. En Mac, la llamada tiene que estar en una pestaña.',
  cancel: 'Cancelar',
  startListening: 'Empezar a escuchar',
  starting: 'Preparando…',
  leftoverTitle: 'Lo que quedó la vez pasada',
  leftoverLead: (day: string) => `De la llamada del ${day}. El estado sale de Ejecutar.`,
  leftoverAlsoTop: 'También queda arriba del tablero durante la llamada.',
  leftoverCounts: { done: '# hechas', in_progress: '# en curso', not_yet: '# todavía no' },
  leftoverState: {
    done: 'Hecho',
    in_progress: 'En curso',
    not_yet: 'Todavía no',
    none: 'Decisión',
  },
  leftoverShort: {
    done: 'hecho',
    in_progress: 'en curso',
    not_yet: 'todavía no',
    none: 'decisión',
  },
  leftoverTask: (owner: string, client: boolean) =>
    `Tarea de ${owner}${client ? ' (cliente)' : ''}`,
  leftoverDecision: 'Decisión',
  leftoverPlatform: 'No se aplicó: nada cambió',
  overdue: (day: string) => `era para el ${day}`,
  // 2 / 5a / 8 — the banner
  listeningNow: 'Live está escuchando',
  onlyYou: 'Solo te oigo a ti',
  sharing: (name: string) => `${name} comparte`,
  tabSource: 'Meet',
  noSound: 'Sin sonido',
  yourMic: 'Tu micrófono',
  stop: 'Detener',
  stopping: 'Cerrando…',
  emptyTitle: 'Lo que pidan en la llamada aparece aquí en gris.',
  emptyBody:
    'Una cifra, un cambio en el tablero o en Meta, o una decisión. Cada tarjeta cita la frase que la originó.',
  notHearTitle: 'No oigo a los demás',
  notHearWindow:
    'Elegiste una ventana o una app. En Mac, Chrome solo comparte el sonido de una pestaña, así que Live solo oye tu micrófono.',
  notHearSilent:
    'La pestaña que elegiste no suena mientras tu micrófono sí. Live solo oye tu micrófono.',
  notHearSharedNoSound: 'Lo compartido: sin sonido',
  notHearMicGood: 'Tu micrófono: bien',
  notHearFix: 'Para que Live oiga a todos:',
  notHearSteps: [
    'Abre el enlace de la llamada en Chrome.',
    'Entra desde el navegador, no desde la app.',
    'Toca «Elegir la pestaña» y elige esa pestaña.',
  ],
  notHearTeams: 'Con Teams es igual. En Windows sí se puede compartir el sonido de la app.',
  chooseTab: 'Elegir la pestaña',
  micOnly: 'Seguir solo con mi micrófono',
  // header of the call's board
  eyebrowLive: (title: string, day: string) => `En vivo · ${title} · ${day}`,
  boardLead:
    'Lo que se pide en la llamada llega aquí en gris. Nada cambia hasta que alguien lo aprueba.',
  boardLeadKept: (day: string) =>
    `Tablero conservado de la llamada del ${day}. Lo nuevo de hoy llega en gris: nada cambia hasta que alguien lo aprueba.`,
  watching: 'Viendo el tablero',
  legendBefore: (day: string) => `De la llamada del ${day}, releído al empezar`,
  legendProposed: 'Nuevo hoy, por aprobar',
  legendApproved: 'Nuevo hoy, aprobado',
  fromCall: (day: string) => `De la llamada del ${day}`,
  newToday: 'Nuevo hoy',
  // 3a–6 — the cards
  proposals: 'Propuestas de la llamada',
  toApprove: (n: number) => plural(n, '1 por aprobar', '# por aprobar'),
  phoneToApprove: (n: number) => plural(n, '1 propuesta por aprobar', '# propuestas por aprobar'),
  approveAll: (n: number) => `Agregar todas (${n})`,
  approveAllShort: 'Agregar todas',
  kindNew: 'Módulo nuevo',
  kindChange: 'Cambio en el tablero',
  kindNote: 'Nota con fecha',
  kindPlatform: 'Cambio en Meta',
  byJaina: 'Propuesta de Jaina',
  wouldAdd: 'Lo que se agregaría',
  now: 'Ahora',
  withChange: 'Con el cambio',
  add: 'Agregar',
  change: 'Cambiar',
  applyMeta: 'Aplicar en Meta',
  discard: 'Descartar',
  undo: 'Deshacer',
  retry: 'Reintentar',
  readAgain: 'Volver a leer',
  removeFromBoard: 'Quitar del tablero',
  seeInExecute: 'Ver en Ejecutar',
  reads: (what: string) => `Lee ${what}`,
  readsChange: (what: string) => `Lee ${what} · no cambia nada en tus cuentas`,
  noMetaChange: 'No cambia nada en Meta',
  quoteBy: (speaker: string, clock: string) => `${speaker} · min ${clock}`,
  quoteInline: (speaker: string, clock: string) => `${speaker}, min ${clock}`,
  viaExecute: 'Pasa por Ejecutar al aprobar',
  credits: (n: number) =>
    plural(n, '1 crédito', `${Number.isInteger(n) ? n : n.toFixed(1)} créditos`),
  undoable: 'Se puede deshacer',
  status: 'Estado',
  budget: 'Presupuesto diario',
  statusWord: { PAUSED: 'Pausado', ACTIVE: 'Activo', ARCHIVED: 'Archivado' } as Record<
    string,
    string
  >,
  stepApproved: (name: string) => `Lo aprobó ${name}`,
  stepPreview: 'Vista previa en Meta',
  stepSent: 'Enviado a Meta desde Ejecutar',
  stepRereading: 'Releyendo Meta para confirmar…',
  notYetApplied: 'Todavía no dice «Aplicado»: falta que Meta lo confirme al releer.',
  confirmedOnRead: 'Confirmado al releer Meta',
  // 13 — the close: a platform change's state, and a request's owner and date fields
  appliedOnMeta: 'Aplicado en Meta',
  notApplied: 'No se aplicó',
  applying: 'Aplicando…',
  atMinute: (clock: string) => `, min ${clock}`,
  ownerField: 'Responsable',
  dueField: 'Fecha',
  approvedBy: (name: string, clock: string | null) =>
    `Lo aprobó ${name}${clock ? ` · min ${clock}` : ''}`,
  approvedByPhone: (name: string, clock: string | null) =>
    `Lo aprobó ${name}, desde su celular${clock ? ` · min ${clock}` : ''}`,
  approvedByYou: (clock: string | null, phone: boolean) =>
    `Lo aprobaste tú${clock ? ` · min ${clock}` : ''}${phone ? ' · desde el celular' : ''}`,
  readingMeta: 'leyendo Meta',
  waitingAdmin: 'Espera que un admin lo apruebe en Ejecutar.',
  proposedChange: 'Cambio propuesto',
  // toasts
  approvedToast: (name: string, title: string) => `${name} aprobó «${title}»`,
  approvedToastPhone: 'desde su celular',
  lateClick: (name: string) =>
    `Tu clic llegó después: ya lo había aprobado ${name}. No se agregó dos veces.`,
  refusedClick: 'Tu rol no aprueba esta tarjeta.',
  changedToast: (name: string, title: string) => `${name} cambió «${title}»`,
  appliedToast: (title: string) => `Aplicado en Meta: ${title}`,
  failed: 'No se pudo. Vuelve a intentarlo.',
  // 7 / 9 — the close
  ended: (title: string) => `La llamada terminó · ${title}`,
  endedMeta: (minutes: number, day: string, from: string, to: string) =>
    `${minutes} min · ${day}, de ${from} a ${to} · Live ya no escucha.`,
  onBoard: 'En el tablero',
  approvedCount: (n: number) => plural(n, '1 aprobada', '# aprobadas'),
  addedModules: (n: number) => plural(n, '1 módulo agregado', '# módulos agregados'),
  changedModules: (n: number) => plural(n, '1 módulo cambiado', '# módulos cambiados'),
  datedNotes: (n: number) => plural(n, '1 nota con fecha', '# notas con fecha'),
  unread: (n: number) => plural(n, '1 sin poder leer', '# sin poder leer'),
  discarded: (n: number) => plural(n, '1 descartada', '# descartadas'),
  onMeta: 'En Meta',
  byExecute: 'por Ejecutar',
  transcriptKept: 'La transcripción queda guardada con la llamada.',
  seeTranscript: 'Ver la transcripción',
  transcriptGone: (days: number | null) =>
    days
      ? `La transcripción ya no está guardada: se guarda ${keptFor(days, 'es') ?? plural(days, '1 día', '# días')}.`
      : 'La transcripción ya no está guardada.',
  transcriptTitle: 'Transcripción',
  transcriptLead: 'Solo lectura: así quedó guardada, con quién habló y en qué minuto.',
  transcriptLoading: 'Leyendo la transcripción…',
  transcriptFailed: 'No se pudo leer la transcripción. Vuelve a intentarlo.',
  transcriptEmpty: 'La llamada no dejó texto.',
  backToSummary: 'Volver al resumen',
  minute: (clock: string) => `min ${clock}`,
  speakerClient: 'Cliente',
  speakerAgency: 'Agencia',
  requests: 'Pedidos sin tarjeta',
  requestsCount: (n: number) => plural(n, '1 tarea para Ejecutar', '# tareas para Ejecutar'),
  requestsLead:
    'Cosas que Live no puede hacer sola. Cada una necesita a alguien que se haga cargo.',
  requestsNone: 'Todo lo que se pidió tuvo su tarjeta.',
  clientOwner: 'cliente',
  goesToClient: 'Va a «Qué falta del cliente»',
  boardQuestion: 'El tablero',
  boardQuestionLead: '¿lo conservas para la próxima llamada?',
  keepBoard: 'Conservar este tablero para la próxima llamada',
  keepMeans: 'Los módulos se quedan y la próxima vez los números se actualizan.',
  archive: 'Archivar',
  archiveMeans:
    'Se guarda con la llamada, con los números de hoy, y sale de tus pestañas. No se vuelve a actualizar.',
  nothingUntil:
    'Nada se guarda ni se crea hasta que tocas el botón. Las tareas van a Ejecutar con responsable.',
  notNow: 'Ahora no',
  closeButton: (keep: boolean, tasks: number) => {
    const board = keep ? 'Conservar el tablero' : 'Archivar el tablero';
    return tasks > 0 ? `${board} y crear ${plural(tasks, '1 tarea', '# tareas')}` : board;
  },
  saving: 'Guardando…',
  closeFailed: 'No se pudo guardar. Vuelve a intentarlo.',
  nothingSaid: 'La llamada terminó sin texto: no hay nada que revisar.',
  // 10 / 13 — the kept board
  keptEyebrow: 'Tablero conservado',
  refresh: 'Actualizar',
  refreshing: 'Actualizando',
  progress: (updated: number, reading: number, failed: number) =>
    [
      plural(updated, '1 actualizado', '# actualizados'),
      reading > 0 ? `${reading} leyendo` : null,
      failed > 0 ? `${failed} no se pudo leer` : null,
    ]
      .filter(Boolean)
      .join(' · '),
  refreshSafe: '«Actualizar» solo vuelve a leer los datos: no cambia nada en tus cuentas.',
  readOn: (day: string) => `Leído el ${day}`,
  sinceLast: 'desde la última llamada:',
  updated: 'Actualizado',
  reading: 'Leyendo…',
  readingShort: 'leyendo…',
  notRead: 'No se pudo leer',
  noComparison: 'sin comparación',
  noNewData: 'sin dato nuevo',
  newMonth: 'mes nuevo',
  costDownGood: 'aquí bajar es bueno',
  onDay: (day: string, value: string) => `El ${day}: ${value}`,
  monthClosed: (month: string, value: string) => `${capitalized(month)} cerró en ${value}.`,
  monthWasAt: (day: string, value: string) => `El ${day} iba en ${value}.`,
  monthCloseLater: (month: string) => `Cómo cerró ${month} se lee con «Actualizar».`,
  monthCloseFailed: (month: string) => `No se pudo leer cómo cerró ${month}.`,
  reconnect: (platform: string) => `Volver a conectar ${platform}`,
  notReadThen: (day: string) => `El ${day} no se pudo leer, así que no hay con qué comparar.`,
  stillReading: 'Todavía no dice «Actualizado».',
  notesNotReread:
    'Las notas no se releen: quedan como se escribieron. Qué pasó con esta decisión se ve al empezar la próxima llamada.',
  // problems
  problem: {
    startFailed: 'No pudimos empezar la llamada.',
    notDeployed: 'Las llamadas en vivo todavía no están disponibles en este entorno.',
    readOnly: 'Tu rol mira la llamada; un operador o un admin la empieza y la detiene.',
    chunkFailed: 'Una frase no llegó; las siguientes siguen llegando.',
    endFailed: 'No pudimos cerrar la llamada. Vuelve a intentarlo.',
    noTranscriber: 'Este navegador no transcribe la voz. Usa Chrome o Edge en una computadora.',
    denied: 'El navegador no dio permiso para escuchar.',
    modelMissing: 'Chrome todavía no tiene el idioma de la llamada en esta computadora.',
    recognizerUnavailable:
      'El reconocimiento de voz de Chrome no responde. Revisa la conexión y vuelve a elegir la pestaña.',
  },
};

export type CallLiveCopy = typeof ES;

const EN: CallLiveCopy = {
  locale: 'en',
  listen: 'Listen to call',
  listenTip:
    'Live hears the call and proposes cards on this board. Nothing changes until someone approves them.',
  listenRole: 'Listening to a call is for an operator or an admin.',
  livePill: 'LIVE',
  liveSince: (title, minutes) => `${title} · ${minutes} min ago`,
  liveCall: 'A call is live',
  dialogTitle: 'Listen to call',
  dialogLead:
    'Live hears the call and proposes cards on a board. Anyone on the call with access to the brand can approve them, from their computer or their phone.',
  name: 'Name',
  namePlaceholder: 'Weekly review',
  tabStep: "The call's tab",
  tabNone: 'Pick the Meet, Zoom or Teams tab',
  tabWithSound: 'Chrome tab · with sound',
  tabNoSound: 'No sound: pick a tab and keep its audio on',
  tabPick: 'Pick',
  tabChange: 'Change',
  micStep: 'Your microphone',
  micDefault: 'Microphone',
  micNone: 'No microphone',
  where: 'Where the cards go',
  whereNew: (title) => `A new board: “Live · ${title}”`,
  whereCurrent: (name) => `The open board: “${name}”`,
  kept: 'Kept',
  keptFrom: (day, modules, notes) =>
    `From the ${day} call · ${plural(modules, '1 module', '# modules')}${notes > 0 ? ` and ${plural(notes, '1 note', '# notes')}` : ''}`,
  keptRereads: (modules) =>
    `When it starts, Live reads ${plural(modules, 'the module', 'the # modules')} again. It only reads: nothing changes in your accounts.`,
  warnEveryone: 'Before you start, tell everyone on the call that Live is listening.',
  onlyChrome: 'Chrome or Edge only. On a Mac, the call has to be in a tab.',
  cancel: 'Cancel',
  startListening: 'Start listening',
  starting: 'Getting ready…',
  leftoverTitle: 'Left from last time',
  leftoverLead: (day) => `From the ${day} call. The state comes from Execute.`,
  leftoverAlsoTop: 'It also stays on top of the board during the call.',
  leftoverCounts: { done: '# done', in_progress: '# in progress', not_yet: '# not yet' },
  leftoverState: { done: 'Done', in_progress: 'In progress', not_yet: 'Not yet', none: 'Decision' },
  leftoverShort: { done: 'done', in_progress: 'in progress', not_yet: 'not yet', none: 'decision' },
  leftoverTask: (owner, client) => `${owner}'s task${client ? ' (client)' : ''}`,
  leftoverDecision: 'Decision',
  leftoverPlatform: 'Not applied: nothing changed',
  overdue: (day) => `was due ${day}`,
  listeningNow: 'Live is listening',
  onlyYou: 'I only hear you',
  sharing: (name) => `${name} is sharing`,
  tabSource: 'Meet',
  noSound: 'No sound',
  yourMic: 'Your microphone',
  stop: 'Stop',
  stopping: 'Closing…',
  emptyTitle: 'What is asked on the call shows up here in grey.',
  emptyBody:
    'A figure, a change on the board or on Meta, or a decision. Each card quotes the sentence it came from.',
  notHearTitle: "I can't hear the others",
  notHearWindow:
    'You picked a window or an app. On a Mac, Chrome only shares the sound of a tab, so Live only hears your microphone.',
  notHearSilent:
    'The tab you picked is silent while your microphone is not. Live only hears your microphone.',
  notHearSharedNoSound: 'What you shared: no sound',
  notHearMicGood: 'Your microphone: fine',
  notHearFix: 'So Live hears everyone:',
  notHearSteps: [
    "Open the call's link in Chrome.",
    'Join from the browser, not the app.',
    'Tap “Pick the tab” and choose that tab.',
  ],
  notHearTeams: "Teams works the same. On Windows the app's sound can be shared.",
  chooseTab: 'Pick the tab',
  micOnly: 'Keep going with my microphone only',
  eyebrowLive: (title, day) => `Live · ${title} · ${day}`,
  boardLead:
    'What is asked on the call arrives here in grey. Nothing changes until someone approves it.',
  boardLeadKept: (day) =>
    `Board kept from the ${day} call. Today's new cards arrive in grey: nothing changes until someone approves them.`,
  watching: 'Viewing the board',
  legendBefore: (day) => `From the ${day} call, read again at the start`,
  legendProposed: 'New today, to approve',
  legendApproved: 'New today, approved',
  fromCall: (day) => `From the ${day} call`,
  newToday: 'New today',
  proposals: "The call's proposals",
  toApprove: (n) => `${n} to approve`,
  phoneToApprove: (n) => plural(n, '1 proposal to approve', '# proposals to approve'),
  approveAll: (n) => `Add all (${n})`,
  approveAllShort: 'Add all',
  kindNew: 'New module',
  kindChange: 'Change on the board',
  kindNote: 'Dated note',
  kindPlatform: 'Change on Meta',
  byJaina: "Jaina's proposal",
  wouldAdd: 'What it would add',
  now: 'Now',
  withChange: 'With the change',
  add: 'Add',
  change: 'Change',
  applyMeta: 'Apply on Meta',
  discard: 'Discard',
  undo: 'Undo',
  retry: 'Try again',
  readAgain: 'Read again',
  removeFromBoard: 'Remove from the board',
  seeInExecute: 'See in Execute',
  reads: (what) => `Reads ${what}`,
  readsChange: (what) => `Reads ${what} · nothing changes in your accounts`,
  noMetaChange: 'Nothing changes on Meta',
  quoteBy: (speaker, clock) => `${speaker} · min ${clock}`,
  quoteInline: (speaker, clock) => `${speaker}, min ${clock}`,
  viaExecute: 'Goes through Execute when approved',
  credits: (n) => plural(n, '1 credit', `${Number.isInteger(n) ? n : n.toFixed(1)} credits`),
  undoable: 'Can be undone',
  status: 'Status',
  budget: 'Daily budget',
  statusWord: { PAUSED: 'Paused', ACTIVE: 'Active', ARCHIVED: 'Archived' },
  stepApproved: (name) => `${name} approved it`,
  stepPreview: 'Preview on Meta',
  stepSent: 'Sent to Meta from Execute',
  stepRereading: 'Reading Meta again to confirm…',
  notYetApplied: 'It does not say “Applied” yet: Meta has to confirm it when read again.',
  confirmedOnRead: 'Confirmed when Meta was read again',
  appliedOnMeta: 'Applied on Meta',
  notApplied: 'Not applied',
  applying: 'Applying…',
  atMinute: (clock) => `, min ${clock}`,
  ownerField: 'Owner',
  dueField: 'Due date',
  approvedBy: (name, clock) => `${name} approved it${clock ? ` · min ${clock}` : ''}`,
  approvedByPhone: (name, clock) =>
    `${name} approved it, from their phone${clock ? ` · min ${clock}` : ''}`,
  approvedByYou: (clock, phone) =>
    `You approved it${clock ? ` · min ${clock}` : ''}${phone ? ' · from your phone' : ''}`,
  readingMeta: 'reading Meta',
  waitingAdmin: 'Waiting for an admin to approve it in Execute.',
  proposedChange: 'Change proposed',
  approvedToast: (name, title) => `${name} approved “${title}”`,
  approvedToastPhone: 'from their phone',
  lateClick: (name) =>
    `Your click came later: ${name} had already approved it. It was not added twice.`,
  refusedClick: 'Your role does not approve this card.',
  changedToast: (name, title) => `${name} changed “${title}”`,
  appliedToast: (title) => `Applied on Meta: ${title}`,
  failed: 'That did not work. Try again.',
  ended: (title) => `The call ended · ${title}`,
  endedMeta: (minutes, day, from, to) =>
    `${minutes} min · ${day}, ${from} to ${to} · Live is no longer listening.`,
  onBoard: 'On the board',
  approvedCount: (n) => `${n} approved`,
  addedModules: (n) => plural(n, '1 module added', '# modules added'),
  changedModules: (n) => plural(n, '1 module changed', '# modules changed'),
  datedNotes: (n) => plural(n, '1 dated note', '# dated notes'),
  unread: (n) => `${n} could not be read`,
  discarded: (n) => `${n} discarded`,
  onMeta: 'On Meta',
  byExecute: 'through Execute',
  transcriptKept: 'The transcript stays saved with the call.',
  seeTranscript: 'See the transcript',
  transcriptGone: (days) =>
    days
      ? `The transcript is no longer saved: transcripts are kept ${keptFor(days, 'en') ?? (days === 1 ? '1 day' : `${days} days`)}.`
      : 'The transcript is no longer saved.',
  transcriptTitle: 'Transcript',
  transcriptLead: 'Read-only: as it was saved, with who spoke and at what minute.',
  transcriptLoading: 'Reading the transcript…',
  transcriptFailed: 'The transcript could not be read. Try again.',
  transcriptEmpty: 'The call left no text.',
  backToSummary: 'Back to the summary',
  minute: (clock) => `min ${clock}`,
  speakerClient: 'Client',
  speakerAgency: 'Agency',
  requests: 'Requests with no card',
  requestsCount: (n) => plural(n, '1 task for Execute', '# tasks for Execute'),
  requestsLead: "Things Live can't do alone. Each one needs someone to own it.",
  requestsNone: 'Everything asked had its card.',
  clientOwner: 'client',
  goesToClient: 'Goes to “Waiting on the client”',
  boardQuestion: 'The board',
  boardQuestionLead: 'keep it for the next call?',
  keepBoard: 'Keep this board for the next call',
  keepMeans: 'The modules stay and next time the numbers update.',
  archive: 'Archive',
  archiveMeans:
    "It is saved with the call, with today's numbers, and leaves your tabs. It is not updated again.",
  nothingUntil:
    'Nothing is saved or created until you press the button. Tasks go to Execute with an owner.',
  notNow: 'Not now',
  closeButton: (keep, tasks) => {
    const board = keep ? 'Keep the board' : 'Archive the board';
    return tasks > 0 ? `${board} and create ${plural(tasks, '1 task', '# tasks')}` : board;
  },
  saving: 'Saving…',
  closeFailed: 'It could not be saved. Try again.',
  nothingSaid: 'The call ended with no text: there is nothing to review.',
  keptEyebrow: 'Kept board',
  refresh: 'Update',
  refreshing: 'Updating',
  progress: (updated, reading, failed) =>
    [
      `${updated} updated`,
      reading > 0 ? `${reading} reading` : null,
      failed > 0 ? `${failed} could not be read` : null,
    ]
      .filter(Boolean)
      .join(' · '),
  refreshSafe: '“Update” only reads the data again: nothing changes in your accounts.',
  readOn: (day) => `Read ${day}`,
  sinceLast: 'since the last call:',
  updated: 'Updated',
  reading: 'Reading…',
  readingShort: 'reading…',
  notRead: 'Could not read',
  noComparison: 'no comparison',
  noNewData: 'no new data',
  newMonth: 'new month',
  costDownGood: 'lower is better here',
  onDay: (day, value) => `On ${day}: ${value}`,
  monthClosed: (month, value) => `${capitalized(month)} closed at ${value}.`,
  monthWasAt: (day, value) => `On ${day} it was at ${value}.`,
  monthCloseLater: (month) => `How ${month} closed is read with “Update”.`,
  monthCloseFailed: (month) => `How ${month} closed could not be read.`,
  reconnect: (platform) => `Reconnect ${platform}`,
  notReadThen: (day) => `It could not be read on ${day}, so there is nothing to compare with.`,
  stillReading: 'It does not say “Updated” yet.',
  notesNotReread:
    'Notes are not read again: they stay as written. What happened with this decision shows when the next call starts.',
  problem: {
    startFailed: 'We could not start the call.',
    notDeployed: 'Live calls are not available in this environment yet.',
    readOnly: 'Your role watches the call; an operator or admin starts and stops it.',
    chunkFailed: 'A sentence did not arrive; the next ones keep arriving.',
    endFailed: 'We could not close the call. Try again.',
    noTranscriber: "This browser can't transcribe speech. Use Chrome or Edge on a computer.",
    denied: 'The browser did not allow listening.',
    modelMissing: "Chrome doesn't have the call's language on this computer yet.",
    recognizerUnavailable:
      "Chrome's speech recognition is not responding. Check the connection and pick the tab again.",
  },
};

export function callLiveCopy(locale: CallLiveLocale): CallLiveCopy {
  return locale === 'es' ? ES : EN;
}

export function useCallLiveLocale(): CallLiveLocale {
  return callLiveLocaleOf(useLocale());
}

const MONTHS_LONG = {
  es: [
    'enero',
    'febrero',
    'marzo',
    'abril',
    'mayo',
    'junio',
    'julio',
    'agosto',
    'septiembre',
    'octubre',
    'noviembre',
    'diciembre',
  ],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
} as const;

/** "diciembre" / "December" for a "YYYY-MM". */
export function callMonthName(month: string, locale: CallLiveLocale): string {
  const index = Number(month.slice(5, 7)) - 1;
  return MONTHS_LONG[locale][index] ?? month;
}

const MONTHS = {
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
} as const;
const WEEKDAYS = {
  es: ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
} as const;

/** "lun 28 dic" / "Mon Dec 28", in the person's own time zone (a YYYY-MM-DD is that calendar day). */
export function callDayOf(iso: string, locale: CallLiveLocale, weekday = true): string {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`) : new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = date.getDate();
  const month = MONTHS[locale][date.getMonth()];
  const week = WEEKDAYS[locale][date.getDay()];
  if (locale === 'es') return weekday ? `${week} ${day} ${month}` : `${day} ${month}`;
  return weekday ? `${week} ${month} ${day}` : `${month} ${day}`;
}

/** "12:15" in the person's own time zone. */
export function callHourOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}
