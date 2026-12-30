// The words «Llamadas» says, in the two languages Live ships in (the approved screens L1–L5,
// 2026-12-29). Spanish speaks to the person as «tú». Every name, phrase and decision on screen
// comes from the call itself, never from here.

import type { CallWordsRetainDays } from '@continuum/contracts';
import { callRetentionLabel } from '@continuum/contracts';
import type { CallsLang } from './format';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function callsCopy(lang: CallsLang) {
  const es = lang === 'es';
  const kept = (days: CallWordsRetainDays) => callRetentionLabel(days, lang);
  return {
    sectionTitle: es ? 'Llamadas' : 'Calls',
    agencyOnly: es ? 'Solo la agencia' : 'Agency only',
    clientNeverSees: es ? 'El cliente no ve esta sección.' : 'The client never sees this section.',
    subtitle: (brand: string) =>
      es
        ? `Las transcripciones de las llamadas con ${brand}: escuchadas en Live, subidas o pegadas.`
        : `Transcripts of the calls with ${brand}: heard in Live, uploaded or pasted.`,
    searchPlaceholder: es ? 'Buscar en lo que se dijo' : 'Search what was said',
    clearSearch: es ? 'Borrar la búsqueda' : 'Clear the search',
    settings: es ? 'Ajustes' : 'Settings',
    upload: es ? 'Subir transcripción' : 'Upload a transcript',
    retentionStrip: (days: CallWordsRetainDays, all: boolean) =>
      days === null
        ? es
          ? ['Las palabras se guardan ', 'hasta que alguien las borre', '.']
          : ['The words are kept ', 'until someone deletes them', '.']
        : es
          ? [
              'Las palabras se guardan ',
              kept(days),
              all
                ? '. Al vencer se borra la llamada entera, con sus decisiones.'
                : '. Al vencer se borran solo las palabras: quedan las decisiones, los pedidos y las tareas.',
            ]
          : [
              'The words are kept ',
              kept(days),
              all
                ? '. When they expire the whole call goes, with its decisions.'
                : '. When they expire only the words go: the decisions, requests and tasks stay.',
            ],
    change: es ? 'Cambiar' : 'Change',
    see: es ? 'Ver' : 'See',
    origins: {
      all: es ? 'Todas' : 'All',
      listen: es ? 'Escuchadas en Live' : 'Heard in Live',
      file: es ? 'Subidas o pegadas' : 'Uploaded or pasted',
      granola: es ? 'De Granola' : 'From Granola',
    },
    windows: {
      d30: es ? 'Últimos 30 días' : 'Last 30 days',
      m3: es ? 'Últimos 3 meses' : 'Last 3 months',
      m6: es ? 'Últimos 6 meses' : 'Last 6 months',
      y1: es ? 'Último año' : 'Last year',
      any: es ? 'Cualquier fecha' : 'Any date',
    },
    whoTookPart: es ? 'Quién participó' : 'Who took part',
    everyone: es ? 'Todos' : 'Everyone',
    columns: {
      date: es ? 'Fecha' : 'Date',
      call: es ? 'Llamada y origen' : 'Call and origin',
      length: es ? 'Duración' : 'Length',
      who: es ? 'Quiénes' : 'Who',
      left: es ? 'Lo que quedó' : 'What stayed',
      board: es ? 'Tablero conservado' : 'Kept board',
      words: es ? 'Transcripción' : 'Transcript',
    },
    source: {
      listen: es ? 'Escuchada en Live' : 'Heard in Live',
      upload: es ? 'Subida' : 'Uploaded',
      paste: es ? 'Pegada' : 'Pasted',
      granola: es ? 'De Granola' : 'From Granola',
    },
    noMinutes: es ? 'sin minutos' : 'no times',
    sides: (agency: number, client: number) =>
      es ? `${agency} agencia · ${client} cliente` : `${agency} agency · ${client} client`,
    decisions: (n: number) =>
      es ? plural(n, 'decisión', 'decisiones') : plural(n, 'decision', 'decisions'),
    tasks: (n: number) => (es ? plural(n, 'tarea', 'tareas') : plural(n, 'task', 'tasks')),
    requests: (n: number) =>
      es ? plural(n, 'pedido', 'pedidos') : plural(n, 'request', 'requests'),
    tasksDone: (done: number, total: number) =>
      done === total
        ? es
          ? total === 1
            ? 'hecha'
            : 'todas hechas'
          : total === 1
            ? 'done'
            : 'all done'
        : es
          ? `${done} ${done === 1 ? 'hecha' : 'hechas'}`
          : `${done} done`,
    kept: es ? 'Guardada' : 'Kept',
    keptUntil: (date: string) => (es ? `hasta el ${date}` : `until ${date}`),
    keptForever: es ? 'sin vencimiento' : 'no expiry',
    gone: es ? 'Ya no está guardada' : 'No longer kept',
    goneOn: (date: string) => (es ? `se borró el ${date}` : `deleted on ${date}`),
    footer: (total: number, keptN: number) =>
      es
        ? `${plural(total, 'llamada', 'llamadas')} · ${keptN} con las palabras guardadas · ${total - keptN} solo con lo que quedó`
        : `${plural(total, 'call', 'calls')} · ${keptN} with their words kept · ${total - keptN} with only what stayed`,
    empty: es
      ? 'Aún no hay llamadas. Sube o pega una transcripción, o escucha una llamada en Live.'
      : 'No calls yet. Upload or paste a transcript, or listen to a call in Live.',
    emptyFiltered: es ? 'Ninguna llamada con estos filtros.' : 'No call with these filters.',
    loadFailed: es
      ? 'No se pudieron leer las llamadas. Intenta de nuevo.'
      : 'The calls could not be read. Try again.',
    refused: es
      ? 'Las llamadas son del equipo de la agencia: con tu rol en esta marca no se ven.'
      : 'Calls belong to the agency team: your role on this brand does not see them.',
    // search (L2)
    searchSummary: (
      lines: number,
      linesCalls: number,
      decisions: number,
      decisionsCalls: number,
    ) =>
      es
        ? `${plural(lines, 'frase', 'frases')} en ${plural(linesCalls, 'llamada', 'llamadas')} · ${plural(decisions, 'decisión', 'decisiones')} en ${plural(decisionsCalls, 'llamada', 'llamadas')}`
        : `${plural(lines, 'line', 'lines')} in ${plural(linesCalls, 'call', 'calls')} · ${plural(decisions, 'decision', 'decisions')} in ${plural(decisionsCalls, 'call', 'calls')}`,
    searchAll: es ? 'Todo' : 'Everything',
    searchClient: es ? 'Solo lo que dijo el cliente' : 'Only what the client said',
    searchDecisions: es ? 'Solo decisiones' : 'Only decisions',
    openCall: es ? 'Abrir la llamada' : 'Open the call',
    minute: (clock: string) => `min ${clock}`,
    decisionKind: es ? 'Decisión' : 'Decision',
    goneSearch: (days: CallWordsRetainDays) =>
      es
        ? `La transcripción ya no está guardada${days === null ? '' : `: se guarda ${kept(days)}`}. Solo se busca en lo que quedó.`
        : `The transcript is no longer kept${days === null ? '' : `: it is kept ${kept(days)}`}. Only what stayed is searched.`,
    noHits: (q: string) => (es ? `Ninguna llamada dice «${q}».` : `No call says “${q}”.`),
    searchShort: es ? 'Escribe al menos 3 letras.' : 'Type at least 3 letters.',
    searching: es ? 'Buscando…' : 'Searching…',
    // one call (L3 / L5)
    crumbOf: (title: string, day: string) => `${title} · ${day}`,
    fromTo: (day: string, from: string, to: string | null) =>
      to ? (es ? `${day}, de ${from} a ${to}` : `${day}, ${from} to ${to}`) : `${day}, ${from}`,
    sharedBy: (name: string) => (es ? `la compartió ${name}` : `shared by ${name}`),
    uploadedBy: (format: string, name: string | null) =>
      es
        ? `Subida (.${format})${name ? ` por ${name}` : ''}`
        : `Uploaded (.${format})${name ? ` by ${name}` : ''}`,
    pastedBy: (name: string | null) =>
      es ? `Pegada${name ? ` por ${name}` : ''}` : `Pasted${name ? ` by ${name}` : ''}`,
    language: (code: 'es' | 'en') =>
      es ? (code === 'es' ? 'Español' : 'Inglés') : code === 'es' ? 'Spanish' : 'English',
    side: (side: 'client' | 'agency') => (es ? (side === 'client' ? 'cliente' : 'agencia') : side),
    keptPill: (date: string | null) =>
      date
        ? es
          ? `Guardada · las palabras se borran el ${date}`
          : `Kept · the words go on ${date}`
        : es
          ? 'Guardada · sin vencimiento'
          : 'Kept · no expiry',
    gonePill: (date: string) =>
      es ? `Ya no está guardada · se borró el ${date}` : `No longer kept · deleted on ${date}`,
    download: es ? 'Descargar .txt' : 'Download .txt',
    remove: es ? 'Borrar' : 'Delete',
    transcript: es ? 'Transcripción' : 'Transcript',
    lineCount: (n: number) => (es ? plural(n, 'frase', 'frases') : plural(n, 'line', 'lines')),
    searchInCall: es ? 'Buscar en esta llamada' : 'Search this call',
    marks: {
      decision: es ? 'Decisión' : 'Decision',
      request: es ? 'Pedido → tarea' : 'Request → task',
      platform: (platform: string) => (es ? `Cambio en ${platform}` : `Change on ${platform}`),
    },
    readOnly: (listened: boolean) =>
      es
        ? `Solo lectura. El cliente no ve esta página.${listened ? ' Quién habla: «cliente» es la pestaña de la llamada; «agencia», el micrófono de quien escucha.' : ''}`
        : `Read only. The client never sees this page.${listened ? ' Who speaks: “client” is the call’s tab; “agency”, the listener’s microphone.' : ''}`,
    clientNeverPage: es ? 'El cliente no ve esta página.' : 'The client never sees this page.',
    decisionsBox: es ? 'Decisiones' : 'Decisions',
    platformBox: (platform: string) => (es ? `Cambios en ${platform}` : `Changes on ${platform}`),
    byExecute: es ? 'por Ejecutar' : 'through Ejecutar',
    tasksBox: es ? 'Tareas en Ejecutar' : 'Tasks in Ejecutar',
    doneCount: (n: number) => (es ? `${n} ${n === 1 ? 'hecha' : 'hechas'}` : `${n} done`),
    moreDone: (n: number, allDone: boolean) =>
      es ? `Ver ${n} más${allDone ? ', hechas' : ''}` : `See ${n} more${allDone ? ', done' : ''}`,
    who: (name: string, client: boolean) =>
      client ? (es ? `${name} (cliente)` : `${name} (client)`) : name,
    keptBoard: (modules: number, notes: number) =>
      es
        ? `Tablero conservado · ${plural(modules, 'módulo', 'módulos')}${notes ? ` y ${plural(notes, 'nota', 'notas')}` : ''}`
        : `Kept board · ${plural(modules, 'module', 'modules')}${notes ? ` and ${plural(notes, 'note', 'notes')}` : ''}`,
    noBoard: es
      ? 'No se conservó un tablero de esta llamada.'
      : 'No board was kept from this call.',
    open: es ? 'Abrir' : 'Open',
    goneTitle: (days: CallWordsRetainDays, byPerson: boolean) =>
      byPerson
        ? es
          ? 'La transcripción ya no está guardada: alguien la borró.'
          : 'The transcript is no longer kept: someone deleted it.'
        : es
          ? `La transcripción ya no está guardada${days === null ? '' : `: se guarda ${kept(days)}`}.`
          : `The transcript is no longer kept${days === null ? '' : `: it is kept ${kept(days)}`}.`,
    goneBody: (when: string, days: CallWordsRetainDays, brand: string) =>
      es
        ? `Las palabras de esta llamada se borraron el ${when}, al cumplir ${kept(days)}, como pide el ajuste de ${brand}. Lo que quedó de la llamada sigue aquí.`
        : `This call’s words were deleted on ${when}, after ${kept(days)}, as ${brand}’s setting asks. What stayed of the call is still here.`,
    goneByPerson: (when: string, byName: string | null) =>
      es
        ? `Las palabras de esta llamada se borraron el ${when}${byName ? ` (las borró ${byName})` : ''}. Lo que quedó de la llamada sigue aquí.`
        : `This call’s words were deleted on ${when}${byName ? ` (by ${byName})` : ''}. What stayed of the call is still here.`,
    atTime: (date: string, time: string) => (es ? `${date} a las ${time}` : `${date} at ${time}`),
    // a «min» link of a chat answer, opened beside the chat (L6 / L6b)
    sheet: {
      kicker: (minute: string | null, kept: boolean) =>
        minute
          ? kept
            ? es
              ? `Transcripción · abierta en el ${minute}`
              : `Transcript · opened at ${minute}`
            : es
              ? `Transcripción · ${minute}`
              : `Transcript · ${minute}`
          : es
            ? 'Transcripción'
            : 'Transcript',
      pastedBy: (name: string | null) =>
        es ? `pegada${name ? ` por ${name}` : ''}` : `pasted${name ? ` by ${name}` : ''}`,
      uploadedBy: (name: string | null) =>
        es ? `subida${name ? ` por ${name}` : ''}` : `uploaded${name ? ` by ${name}` : ''}`,
      heardBy: (name: string | null) =>
        es
          ? `escuchada en Live${name ? ` por ${name}` : ''}`
          : `heard in Live${name ? ` by ${name}` : ''}`,
      fromGranola: es ? 'de Granola' : 'from Granola',
      people: (names: readonly string[]) =>
        names.length <= 1
          ? (names[0] ?? '')
          : `${names.slice(0, -1).join(', ')} ${es ? 'y' : 'and'} ${names.at(-1)}`,
      footKept: (date: string | null) =>
        date
          ? es
            ? `Solo la agencia · guardada hasta el ${date}`
            : `Agency only · kept until ${date}`
          : es
            ? 'Solo la agencia · guardada sin vencimiento'
            : 'Agency only · kept with no expiry',
      footGone: es ? 'Solo la agencia' : 'Agency only',
      openInLibrary: es ? 'Abrir en la Biblioteca' : 'Open in the Library',
      txt: '.txt',
      downloadTxt: es ? 'Descargar la transcripción (.txt)' : 'Download the transcript (.txt)',
      close: es ? 'Cerrar' : 'Close',
      goneBody: (when: string) =>
        es
          ? `Las palabras de esta llamada se borraron el ${when}. Lo que quedó sigue aquí.`
          : `This call’s words were deleted on ${when}. What stayed is still here.`,
      itemKicker: (kind: 'decision' | 'platform' | 'task', minute: string | null) => {
        const what = es
          ? kind === 'decision'
            ? 'Decisión'
            : kind === 'platform'
              ? 'Cambio'
              : 'Tarea'
          : kind === 'decision'
            ? 'Decision'
            : kind === 'platform'
              ? 'Change'
              : 'Task';
        return minute ? `${what} · ${minute}` : what;
      },
      whatStayed: es ? 'Lo que quedó' : 'What stayed',
      loading: es ? 'Abriendo la llamada…' : 'Opening the call…',
      missing: es
        ? 'Esta llamada ya no está en la Biblioteca.'
        : 'This call is no longer in the Library.',
      refused: es
        ? 'Las llamadas son del equipo de la agencia: no las puedes abrir.'
        : 'The calls belong to the agency team: you cannot open them.',
      failed: es
        ? 'No pude abrir la llamada. Inténtalo de nuevo.'
        : 'The call did not open. Try again.',
    },
    keptList: {
      title: es ? 'Título, fecha y duración' : 'Title, date and length',
      people: es ? 'Quién participó' : 'Who took part',
      decisions: (n: number) =>
        es
          ? `${plural(n, 'decisión', 'decisiones')}, con quién y en qué minuto`
          : `${plural(n, 'decision', 'decisions')}, with who and the minute`,
      tasks: (n: number) =>
        es
          ? `${plural(n, 'tarea', 'tareas')}, con su estado en Ejecutar`
          : `${plural(n, 'task', 'tasks')}, with their state in Ejecutar`,
      transcript: es ? 'La transcripción' : 'The transcript',
      quotes: es ? 'Las frases exactas que se citaban' : 'The exact phrases that were quoted',
    },
    goneSearchNote: es
      ? 'La búsqueda ya no encuentra frases de esta llamada; sí encuentra sus decisiones.'
      : 'Search no longer finds this call’s lines; it still finds its decisions.',
    seeSetting: es ? 'Ver el ajuste' : 'See the setting',
    notFound: es
      ? 'Esta llamada ya no está en la Biblioteca.'
      : 'This call is no longer in the Library.',
    pageFailed: es
      ? 'No se pudo abrir la llamada. Intenta de nuevo.'
      : 'The call could not be opened. Try again.',
    downloadFailed: es
      ? 'No se pudo descargar la transcripción.'
      : 'The transcript could not be downloaded.',
    // states
    state: {
      annotated: es ? 'Anotada' : 'Noted',
      scheduled: es ? 'Programado' : 'Scheduled',
      scheduledOn: (date: string) => (es ? `Programado · ${date}` : `Scheduled · ${date}`),
      toApprove: es ? 'Pendiente de aprobación' : 'Waiting for approval',
      applying: es ? 'Aplicando' : 'Applying',
      waitingAdmin: es ? 'Espera a un admin' : 'Waiting for an admin',
      applied: (platform: string) => (es ? `Aplicado en ${platform}` : `Applied on ${platform}`),
      notApplied: es ? 'No se aplicó' : 'Not applied',
      undone: es ? 'Deshecho' : 'Undone',
      done: es ? 'Hecho' : 'Done',
      doneInExecute: es ? 'Hecho en Ejecutar' : 'Done in Ejecutar',
      underWay: es ? 'En marcha en Ejecutar' : 'Under way in Ejecutar',
      pendingInExecute: es ? 'Pendiente en Ejecutar' : 'Pending in Ejecutar',
      discarded: es ? 'Descartado' : 'Discarded',
      noTask: es ? 'Sin tarea' : 'No task',
      proposed: es ? 'Por aprobar' : 'To approve',
    },
    // retention (L4)
    retentionTitle: es ? 'Cuánto se guardan las llamadas' : 'How long calls are kept',
    retentionWho: (brand: string) =>
      es
        ? `Para ${brand}. Lo pueden cambiar el dueño y los administradores de la marca.`
        : `For ${brand}. The brand’s owner and admins can change it.`,
    howLong: es
      ? '¿Cuánto tiempo se guardan las palabras de cada llamada?'
      : 'How long are each call’s words kept?',
    now: es ? 'Ahora' : 'Now',
    options: {
      d14: es
        ? 'Cuando preparas la revisión del mes siguiente, las palabras de la anterior ya no están.'
        : 'When you prepare next month’s review, the previous one’s words are gone.',
      d90: es
        ? 'Alcanza para preparar la revisión del trimestre.'
        : 'Enough to prepare the quarter’s review.',
      d365: es
        ? 'Para contratos largos. Más tiempo guardado, más riesgo si algo se filtra.'
        : 'For long contracts. Kept longer, more risk if something leaks.',
      forever: es ? 'No vencen nunca.' : 'They never expire.',
      foreverTitle: es ? 'Hasta que alguien la borre' : 'Until someone deletes it',
    },
    whatGoes: es ? 'Al vencer, ¿qué se borra?' : 'When they expire, what goes?',
    scopeWords: es ? 'Solo las palabras' : 'Only the words',
    scopeAll: es ? 'Todo' : 'Everything',
    wordsList: es
      ? [
          ['n', 'Se borran la transcripción y las frases citadas.'],
          ['y', 'Se quedan el título, la fecha, la duración y quién participó.'],
          ['y', 'Se quedan las decisiones y los pedidos, con quién y en qué minuto.'],
          ['y', 'Se quedan las tareas y el tablero conservado.'],
        ]
      : [
          ['n', 'The transcript and the quoted phrases go.'],
          ['y', 'The title, date, length and who took part stay.'],
          ['y', 'The decisions and requests stay, with who and the minute.'],
          ['y', 'The tasks and the kept board stay.'],
        ],
    allList: es
      ? [
          ['n', 'Se borra la llamada entera, con sus decisiones y sus tarjetas.'],
          ['n', 'La llamada siguiente ya no muestra «Lo que quedó la vez pasada».'],
          ['y', 'Las tareas siguen en Ejecutar, pero sin la llamada de donde salieron.'],
        ]
      : [
          ['n', 'The whole call goes, with its decisions and cards.'],
          ['n', 'The next call no longer shows “What stayed last time”.'],
          ['y', 'The tasks stay in Ejecutar, without the call they came from.'],
        ],
    impact: (n: number, all: boolean, before: string) =>
      es
        ? [
            'Si guardas este cambio, ',
            `esta noche a las 04:20 se ${all ? 'borran' : 'borran las palabras de'} ${plural(n, 'llamada', 'llamadas')}`,
            ` anteriores al ${before}:`,
          ]
        : [
            'If you save this change, ',
            `tonight at 04:20 ${all ? '' : 'the words of '}${plural(n, 'call', 'calls')} go`,
            ` from before ${before}:`,
          ],
    impactAfter: (all: boolean) =>
      all
        ? es
          ? 'Se borran enteras, con sus decisiones. No se pueden recuperar.'
          : 'They go whole, with their decisions. They cannot be recovered.'
        : es
          ? 'Sus decisiones, pedidos y tareas se quedan. Las palabras no se pueden recuperar.'
          : 'Their decisions, requests and tasks stay. The words cannot be recovered.',
    understand: (all: boolean) =>
      all
        ? es
          ? 'Entiendo que las llamadas no se pueden recuperar'
          : 'I understand the calls cannot be recovered'
        : es
          ? 'Entiendo que las palabras no se pueden recuperar'
          : 'I understand the words cannot be recovered',
    facts: es
      ? [
          ['El cliente nunca ve las llamadas:', ' ni la lista, ni las palabras, ni lo que quedó.'],
          [
            'Los respaldos',
            ' guardan lo borrado unos días más (hasta 7). Después desaparece también de ahí.',
          ],
          ['Las tareas de Ejecutar', ' conservan la frase del pedido que las originó.'],
        ]
      : [
          ['The client never sees the calls:', ' not the list, the words or what stayed.'],
          [
            'Backups',
            ' keep what was deleted a few more days (up to 7). Then it is gone from there too.',
          ],
          ['Ejecutar’s tasks', ' keep the phrase of the request they came from.'],
        ],
    appliesTonight: es
      ? 'Se aplica esta noche a las 04:20, hora de Ciudad de México.'
      : 'It applies tonight at 04:20, Mexico City time.',
    onlyAdmins: es
      ? 'Solo el dueño y los administradores de la marca pueden cambiarlo.'
      : 'Only the brand’s owner and admins can change it.',
    cancel: es ? 'Cancelar' : 'Cancel',
    close: es ? 'Cerrar' : 'Close',
    saveAs: (days: CallWordsRetainDays, all: boolean) =>
      es
        ? `Guardar: ${kept(days)}, ${all ? 'todo' : 'solo las palabras'}`
        : `Save: ${kept(days)}, ${all ? 'everything' : 'only the words'}`,
    saving: es ? 'Guardando…' : 'Saving…',
    saveFailed: es ? 'No se pudo guardar. Intenta de nuevo.' : 'It could not be saved. Try again.',
    // delete (from L3's note: «Borrar» asks what to delete)
    deleteTitle: es ? '¿Qué se borra de esta llamada?' : 'What goes from this call?',
    deleteWords: es ? 'Solo las palabras' : 'Only the words',
    deleteAll: es ? 'La llamada entera' : 'The whole call',
    /** Under the title: which call. */
    deleteOf: (title: string, day: string) => (es ? `«${title}» · ${day}` : `“${title}” · ${day}`),
    deleteImpact: (all: boolean, title: string) =>
      es
        ? [
            'Si confirmas, ',
            all ? `se borra «${title}» entera` : `se borran las palabras de «${title}»`,
            ' ahora mismo, sin esperar a la noche.',
          ]
        : [
            'If you confirm, ',
            all ? `“${title}” goes whole` : `the words of “${title}” go`,
            ' right now, without waiting for the night.',
          ],
    deleteImpactAfter: (all: boolean) =>
      all
        ? es
          ? 'Con ella se van sus decisiones y sus tarjetas. No se puede recuperar.'
          : 'Its decisions and cards go with it. It cannot be recovered.'
        : es
          ? 'Sus decisiones, pedidos y tareas se quedan. Las palabras no se pueden recuperar.'
          : 'Its decisions, requests and tasks stay. The words cannot be recovered.',
    deleteUnderstand: (all: boolean) =>
      all
        ? es
          ? 'Entiendo que la llamada no se puede recuperar'
          : 'I understand the call cannot be recovered'
        : es
          ? 'Entiendo que las palabras no se pueden recuperar'
          : 'I understand the words cannot be recovered',
    deleteWho: es
      ? 'Lo pueden hacer el dueño y los administradores de la marca.'
      : 'The brand’s owner and admins can do this.',
    deleteConfirm: (all: boolean) =>
      es
        ? all
          ? 'Borrar la llamada'
          : 'Borrar las palabras'
        : all
          ? 'Delete the call'
          : 'Delete the words',
    deleting: es ? 'Borrando…' : 'Deleting…',
    deleteFailed: es
      ? 'No se pudo borrar. Intenta de nuevo.'
      : 'It could not be deleted. Try again.',
    deleteLive: es
      ? 'Esta llamada se sigue escuchando en Live: ciérrala antes de borrarla.'
      : 'This call is still being heard in Live: close it before deleting it.',
    uploadTitle: es ? 'Subir una transcripción' : 'Upload a transcript',
  };
}

export type CallsCopy = ReturnType<typeof callsCopy>;
