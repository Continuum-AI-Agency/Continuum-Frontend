// The creative card's words (option A, owner-approved 2026-12-28), in the two languages Live ships
// in, said with "tú". The card speaks the brand's language (useLiveCanvasLocale), like the canvas;
// the title and captions arrive from the engine as Jaina wrote them.

import type {
  CreativeStepFailure,
  CreativeWorkspaceReason,
  LiveLocale,
  PublishPlatform,
} from '@continuum/contracts';
import type { CreativeFicha, CreativePhase } from './ficha';

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const PLATFORM_NAME: Record<PublishPlatform, string> = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  linkedin: 'LinkedIn',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  x: 'X',
};

const list = (items: string[], and: string) =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} ${and} ${items[items.length - 1]}`;

type Output = CreativeFicha['output'];

const ES = {
  eyebrow: {
    create: 'Crear · paso 1 de 2',
    deliver: 'Publicar · paso 2 de 2',
    delivered: (platforms: string) => `Publicación · ${platforms}`,
    closed: 'Crear',
  },
  phase: {
    review: 'Por aprobar',
    applying: 'Aprobando',
    creating: 'Creando',
    ready: 'Listas',
    placed: 'En tu calendario',
    delivered: 'Programado',
    rejected: 'Descartado',
    failed: 'No se completó',
  } satisfies Record<CreativePhase, string>,
  published: 'Publicado',
  and: 'y',
  row: { changes: 'Cambia', keeps: 'Igual', formats: 'Formatos', destination: 'Destino', text: 'Texto' },
  output: ({ images, videos, videoSeconds }: Output, fresh = true) => {
    const parts: string[] = [];
    if (images)
      parts.push(`${images} ${plural(images, fresh ? 'imagen nueva' : 'imagen', fresh ? 'imágenes nuevas' : 'imágenes')}`);
    if (videos)
      parts.push(
        `${videos} ${plural(videos, fresh ? 'video nuevo' : 'video', fresh ? 'videos nuevos' : 'videos')}${videoSeconds ? ` (${videoSeconds} s)` : ''}`,
      );
    return parts.join(' y ');
  },
  fromBase: 'a partir de tu pieza base',
  /** "Cambia" when the captions give each variation its own hook. */
  hooks: (hooked: number, total: number): string =>
    total === 1 ? 'el gancho' : hooked === total ? `el gancho en las ${total}` : `el gancho en ${hooked} de ${total}`,
  moreHooks: (n: number) => `y ${n} más`,
  moreTexts: (n: number) => `+ ${n} ${plural(n, 'texto', 'textos')} más`,
  fromWhen: (when: string) => `desde el ${when}`,
  reading: 'Releyendo la propuesta…',
  base: 'Parte de una pieza de tu Canvas',
  format: (ratio: string) =>
    ({
      '4:5': '4:5 para el feed',
      '9:16': '9:16 para historias',
      '1:1': '1:1 cuadrado',
      '16:9': '16:9 horizontal',
    })[ratio] ?? ratio,
  noDestination: 'Se queda en tu Canvas: sin publicar',
  slots: (n: number) => `${n} ${plural(n, 'publicación', 'publicaciones')}`,
  updatesDraft: 'actualiza tu borrador',
  creditsMax: (n: number) => `${n} ${plural(n, 'crédito', 'créditos')} como máximo`,
  free: 'Sin costo: no genera nada nuevo',
  priceExpired: 'El precio venció',
  priceUnbounded: 'Falta el precio exacto',
  create: (n: number | null) => (n === null ? 'Crear' : `Crear · ${n} ${plural(n, 'crédito', 'créditos')}`),
  reprice: 'Actualizar precio',
  adjust: 'Ajustar',
  openCanvas: 'Abrir en Canvas',
  openPlanner: 'Ver en el planner',
  schedule: 'Programar',
  publishNow: 'Publicar ahora',
  creating: (what: string) => `Creando ${what}. Puedes seguir en el chat.`,
  applying: 'Aprobando en el Canvas…',
  readyTitle: (output: Output): string => {
    const total = output.images + output.videos;
    // Spanish agrees with the pieces: imágenes listas, videos listos, both together listos.
    const ready = output.videos
      ? plural(total, 'listo', 'listos')
      : plural(total, 'lista', 'listas');
    return `${ES.output(output, false)} ${ready}`;
  },
  approved: (credits: number | null) =>
    credits === null ? 'Crear aprobado' : `Crear aprobado · ${credits} ${plural(credits, 'crédito', 'créditos')} como máximo`,
  confirmed: (time: string) => `Confirmado al releer · ${time}`,
  inPlanner: 'Borradores guardados en tu calendario',
  rejected: 'Descartaste esta propuesta. No se gastó nada.',
  reviewNotes: (n: number) => `${n} ${plural(n, 'nota', 'notas')} de revisión: míralas en Canvas`,
  sketches: (provisional: number) =>
    `Bocetos gratis en el lienzo, con tus textos y tu logo ya puestos.${
      provisional
        ? ` ${provisional === 1 ? 'La foto en gris es provisional: la nueva la hace' : `Las ${provisional} fotos en gris son provisionales: las nuevas las hace`} la IA al crear.`
        : ''
    }`,
  sketchTag: 'Boceto',
  provisionalPhoto: 'Foto provisional',
  skippedVideos: (n: number) =>
    n === 1 ? '1 video sin boceto: se ve al crearlo' : `${n} videos sin boceto: se ven al crearlos`,
  failure: {
    approval_interrupted: 'La aprobación se cortó. Revisa el Canvas y el calendario antes de seguir.',
    run_interrupted: 'La creación se cortó antes de empezar. Revisa el Canvas.',
    run_stopped: 'La creación se detuvo. Revisa lo que quedó en el Canvas.',
    placement_check_failed: 'Revisa la pieza, la cuenta y la hora en el calendario.',
    placement_partial: 'Algunos borradores no se guardaron. Revisa los que faltan.',
    step_stopped: 'Se detuvo. Revisa lo guardado antes de empezar otra vez.',
  } satisfies Record<CreativeStepFailure, string>,
  refusal: (reason: CreativeWorkspaceReason, credits: number | null): string => {
    switch (reason) {
      case 'price_changed':
        return credits === null
          ? 'El precio cambió. Revísalo y aprueba de nuevo.'
          : `El precio cambió: ahora son ${credits} ${plural(credits, 'crédito', 'créditos')} como máximo. Revísalo y aprueba de nuevo.`;
      case 'canvas_changed':
        return 'El Canvas cambió desde que lo viste. Esto es lo que hay ahora.';
      case 'drafts_changed':
        return 'Tu calendario cambió desde que lo viste. Esto es lo que hay ahora.';
      case 'proposal_changed':
        return 'La propuesta cambió. Esta es la versión de ahora.';
      case 'room_changed':
        return 'Esta conversación ya trabaja en otra pestaña. Vuelve a elegir el proyecto.';
      case 'insufficient_credits':
        return 'No te alcanzan los créditos para crear esto.';
      case 'plan_required':
        return 'Tu plan no incluye esto todavía.';
      case 'access_denied':
        return 'Necesitas permiso de edición en esta marca.';
      case 'outputs_not_ready':
        return 'Las piezas todavía no están listas.';
      case 'account_unavailable':
        return 'La cuenta de destino no está disponible. Revisa tus conexiones.';
      case 'outcome_unknown':
        return 'No sabemos si se completó. Revisa el Canvas y el calendario antes de repetir.';
      default:
        return 'No se pudo. Inténtalo de nuevo.';
    }
  },
  picker: {
    question: 'Va. ¿En qué pestaña lo armo?',
    sub: 'Cada proyecto tiene su pestaña y su propio Canvas. La que elijas es la que cambia con lo que me pidas.',
    fresh: (name: string) => `Proyecto nuevo: “${name}”`,
    freshBlank: 'Proyecto nuevo',
    suggested: 'sugerido',
    namePlaceholder: 'Nombre del proyecto',
    make: 'Crear pestaña',
    roomLimit: 'Esta marca ya tiene 10 espacios de Canvas. Archiva uno para crear otro.',
    unavailable: 'Los proyectos todavía no están disponibles.',
    failed: 'No se pudo crear la pestaña. Inténtalo de nuevo.',
  },
  fold: {
    tab: 'Pestaña',
    fresh: 'proyecto nuevo',
  },
  pane: {
    eyebrow: (project: string) => `Proyecto · ${project}`,
    title: {
      review: (n: number): string =>
        n === 1 ? 'Así será tu pieza antes de crearla' : `Así serán las ${n} variaciones antes de crearlas`,
      creating: (n: number): string => (n === 1 ? 'Creando tu pieza' : `Creando las ${n} variaciones`),
      ready: (n: number): string => (n === 1 ? 'Tu pieza está lista' : `${n} variaciones listas`),
      scheduled: (when: string) => `Programado para el ${when}`,
      published: (platforms: string) => `Publicado en ${platforms}`,
      rejected: 'Descartaste esta propuesta',
      failed: 'No se completó',
    },
    sub: {
      review: 'Ficha: cada pieza con su texto exacto, lo que cambia y de dónde sale',
      creating: 'Puedes seguir en el chat. Esta vista se actualiza sola.',
      ready: 'Prográmalas o publícalas desde la tarjeta del chat.',
      delivered: (platforms: string) => `${platforms} · confirmado al releer`,
    },
    base: 'Base',
    variation: (i: number) => `Variación ${i}`,
    hook: 'Gancho',
    references: 'Referencias',
    logo: 'Logo',
    emptyTitle: 'Todavía no hay una ficha en este proyecto',
    emptyBody: 'Pídele a Jaina un creativo en el chat. Aquí verás cada pieza antes de crearla.',
  },
};

type Copy = typeof ES;

const EN: Copy = {
  eyebrow: {
    create: 'Create · step 1 of 2',
    deliver: 'Publish · step 2 of 2',
    delivered: (platforms: string) => `Post · ${platforms}`,
    closed: 'Create',
  },
  phase: {
    review: 'To approve',
    applying: 'Approving',
    creating: 'Creating',
    ready: 'Ready',
    placed: 'In your calendar',
    delivered: 'Scheduled',
    rejected: 'Discarded',
    failed: 'Did not finish',
  },
  published: 'Published',
  and: 'and',
  row: { changes: 'Changes', keeps: 'Stays', formats: 'Formats', destination: 'Goes to', text: 'Text' },
  output: ({ images, videos, videoSeconds }: Output, fresh = true) => {
    const parts: string[] = [];
    if (images) parts.push(`${images} ${fresh ? 'new ' : ''}${plural(images, 'image', 'images')}`);
    if (videos)
      parts.push(
        `${videos} ${fresh ? 'new ' : ''}${plural(videos, 'video', 'videos')}${videoSeconds ? ` (${videoSeconds} s)` : ''}`,
      );
    return parts.join(' and ');
  },
  fromBase: 'from your base piece',
  hooks: (hooked: number, total: number): string =>
    total === 1 ? 'the hook' : hooked === total ? `the hook in all ${total}` : `the hook in ${hooked} of ${total}`,
  moreHooks: (n: number) => `and ${n} more`,
  moreTexts: (n: number) => `+ ${n} more ${plural(n, 'text', 'texts')}`,
  fromWhen: (when: string) => `from ${when}`,
  reading: 'Re-reading the proposal…',
  base: 'Starts from a piece on your Canvas',
  format: (ratio: string) =>
    ({
      '4:5': '4:5 for the feed',
      '9:16': '9:16 for stories',
      '1:1': '1:1 square',
      '16:9': '16:9 landscape',
    })[ratio] ?? ratio,
  noDestination: 'Stays on your Canvas, not posted',
  slots: (n: number) => `${n} ${plural(n, 'post', 'posts')}`,
  updatesDraft: 'updates your draft',
  creditsMax: (n: number) => `${n} ${plural(n, 'credit', 'credits')} at most`,
  free: 'No cost: nothing new is generated',
  priceExpired: 'The price expired',
  priceUnbounded: 'The exact price is missing',
  create: (n: number | null) => (n === null ? 'Create' : `Create · ${n} ${plural(n, 'credit', 'credits')}`),
  reprice: 'Refresh price',
  adjust: 'Adjust',
  openCanvas: 'Open in Canvas',
  openPlanner: 'See in the planner',
  schedule: 'Schedule',
  publishNow: 'Publish now',
  creating: (what: string) => `Creating ${what}. You can keep chatting.`,
  applying: 'Approving on the Canvas…',
  readyTitle: (output: Output): string => `${EN.output(output, false)} ready`,
  approved: (credits: number | null) =>
    credits === null ? 'Create approved' : `Create approved · ${credits} ${plural(credits, 'credit', 'credits')} at most`,
  confirmed: (time: string) => `Confirmed on re-read · ${time}`,
  inPlanner: 'Drafts saved in your calendar',
  rejected: 'You discarded this proposal. Nothing was spent.',
  reviewNotes: (n: number) => `${n} review ${plural(n, 'note', 'notes')}: see them in Canvas`,
  sketches: (provisional: number) =>
    `Free sketches on the canvas, with your texts and logo already in place.${
      provisional
        ? ` ${provisional === 1 ? 'The grey photo is a stand-in' : `The ${provisional} grey photos are stand-ins`}: the AI makes the new ones when you create.`
        : ''
    }`,
  sketchTag: 'Sketch',
  provisionalPhoto: 'Stand-in photo',
  skippedVideos: (n: number) =>
    n === 1 ? '1 video has no sketch: you see it once created' : `${n} videos have no sketch: you see them once created`,
  failure: {
    approval_interrupted: 'The approval was cut off. Check Canvas and your calendar before going on.',
    run_interrupted: 'Creating stopped before it started. Check the Canvas.',
    run_stopped: 'Creating stopped. Check what is on the Canvas.',
    placement_check_failed: 'Check the piece, the account and the time in your calendar.',
    placement_partial: 'Some drafts were not saved. Check the ones left.',
    step_stopped: 'It stopped. Check what was saved before starting again.',
  },
  refusal: (reason: CreativeWorkspaceReason, credits: number | null): string => {
    switch (reason) {
      case 'price_changed':
        return credits === null
          ? 'The price changed. Review it and approve again.'
          : `The price changed: now ${credits} ${plural(credits, 'credit', 'credits')} at most. Review it and approve again.`;
      case 'canvas_changed':
        return 'The Canvas changed since you saw it. This is what is there now.';
      case 'drafts_changed':
        return 'Your calendar changed since you saw it. This is what is there now.';
      case 'proposal_changed':
        return 'The proposal changed. This is the current version.';
      case 'room_changed':
        return 'This conversation now works in another tab. Pick the project again.';
      case 'insufficient_credits':
        return 'You do not have enough credits to create this.';
      case 'plan_required':
        return 'Your plan does not include this yet.';
      case 'access_denied':
        return 'You need edit access to this brand.';
      case 'outputs_not_ready':
        return 'The pieces are not ready yet.';
      case 'account_unavailable':
        return 'The destination account is unavailable. Check your connections.';
      case 'outcome_unknown':
        return 'We do not know whether it finished. Check Canvas and your calendar before repeating.';
      default:
        return 'That did not work. Try again.';
    }
  },
  picker: {
    question: 'Sure. Which tab should I build it in?',
    sub: 'Each project has its own tab and its own Canvas. The one you pick is the one that changes with what you ask.',
    fresh: (name: string) => `New project: “${name}”`,
    freshBlank: 'New project',
    suggested: 'suggested',
    namePlaceholder: 'Project name',
    make: 'Create tab',
    roomLimit: 'This brand already has 10 Canvas workspaces. Archive one to make another.',
    unavailable: 'Projects are not available yet.',
    failed: 'The tab could not be created. Try again.',
  },
  fold: {
    tab: 'Tab',
    fresh: 'new project',
  },
  pane: {
    eyebrow: (project: string) => `Project · ${project}`,
    title: {
      review: (n: number): string =>
        n === 1 ? 'Your piece, before it is created' : `Your ${n} variations, before they are created`,
      creating: (n: number): string => (n === 1 ? 'Creating your piece' : `Creating the ${n} variations`),
      ready: (n: number): string => (n === 1 ? 'Your piece is ready' : `${n} variations ready`),
      scheduled: (when: string) => `Scheduled for ${when}`,
      published: (platforms: string) => `Published on ${platforms}`,
      rejected: 'You discarded this proposal',
      failed: 'Did not finish',
    },
    sub: {
      review: 'Each piece with its exact text, what changes and where it comes from',
      creating: 'You can keep chatting. This view updates on its own.',
      ready: 'Schedule or publish them from the card in the chat.',
      delivered: (platforms: string) => `${platforms} · confirmed on re-read`,
    },
    base: 'Base',
    variation: (i: number) => `Variation ${i}`,
    hook: 'Hook',
    references: 'References',
    logo: 'Logo',
    emptyTitle: 'No piece in this project yet',
    emptyBody: 'Ask Jaina for a creative in the chat. Each piece shows here before it is created.',
  },
};

export type CreativeCopy = Copy;

export const creativeCopyFor = (locale: LiveLocale): CreativeCopy => (locale === 'es' ? ES : EN);

export const platformsText = (copy: CreativeCopy, platforms: PublishPlatform[]): string =>
  list(
    platforms.map((p) => PLATFORM_NAME[p]),
    copy.and,
  );

export const formatsText = (copy: CreativeCopy, formats: string[]): string =>
  list(formats.map(copy.format), copy.and);

/** "4:5 y 9:16": the ratios alone, for a variation's line under "Cambia". */
export const ratiosText = (copy: CreativeCopy, formats: string[]): string => list(formats, copy.and);

/** "jueves 2 de enero, 10:00" in the card's language and the reader's clock. */
export function whenText(locale: LiveLocale, iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso));
}

export function timeText(locale: LiveLocale, iso: string, timeZone?: string): string {
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso));
}
