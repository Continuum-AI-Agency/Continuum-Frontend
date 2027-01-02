// What a person reads when a Live request is refused (finding surfaces-14, 2026-12-16).
//
// A Live route answers a refusal with `{ error: code, message }`. The message is English, written
// for logs and agents; a page never prints it. Each code says its own words here, in both languages
// Live ships in; a code this file does not know (a newer Backend) reads as a sentence chosen by the
// answer's status. The codes are the contract's (LIVE_ERROR_CODES), so a code with no words fails
// the typecheck and errorCopy.test.ts.

import { isLiveErrorCode, type LiveErrorCode, type LiveLocale } from '@continuum/contracts';
import { useLocale } from 'next-intl';
import { useCallback } from 'react';
import { ApiError } from '@/lib/api/errors';

type Words = { readonly es: string; readonly en: string };

export const LIVE_ERROR_COPY: Readonly<Record<LiveErrorCode, Words>> = {
  action_conflict: {
    es: 'Alguien ya cambió esta propuesta. Recarga para ver la versión actual.',
    en: 'Someone already changed this proposal. Reload to see the current one.',
  },
  action_not_found: { es: 'Esta acción ya no existe.', en: 'This action no longer exists.' },
  ad_not_found: {
    es: 'No encontramos ese anuncio en esta marca.',
    en: 'That ad is not on this brand.',
  },
  agency_only: {
    es: 'Solo el equipo de la agencia puede hacer esto.',
    en: 'Only the agency team can do this.',
  },
  agent_cannot_approve: {
    es: 'Un agente propone cambios; una persona los aprueba y los ejecuta.',
    en: 'An agent proposes changes; a person approves and runs them.',
  },
  ahora_always_first: {
    es: 'El resumen va siempre primero en Ahora.',
    en: 'The brief always comes first in Now.',
  },
  ahora_cannot_hide: {
    es: 'Este módulo no se puede quitar de Ahora.',
    en: 'This module cannot be removed from Now.',
  },
  ahora_pins_full: {
    es: 'Ya fijaste 3 módulos. Quita uno para fijar otro.',
    en: 'You already pinned 3 modules. Unpin one to pin another.',
  },
  pause_ask_not_allowed: {
    es: 'Solo un admin o un operador puede avisarle a la dueña de la cuenta.',
    en: 'Only an admin or operator can tell the account owner.',
  },
  pause_not_locked: {
    es: 'La cuenta ya no está en pausa.',
    en: 'The account is no longer paused.',
  },
  already_launched: { es: 'Esto ya se lanzó.', en: 'This was already launched.' },
  approval_required: {
    es: 'Un admin tiene que aprobar este cambio antes de confirmarlo.',
    en: 'An admin must approve this change before it can be confirmed.',
  },
  archive_unavailable: {
    es: 'El Archivo todavía no está disponible.',
    en: 'The Archive is not available yet.',
  },
  audio_too_large: {
    es: 'La grabación pesa más de 2 MB.',
    en: 'The recording is larger than 2 MB.',
  },
  audio_too_long: {
    es: 'La grabación dura más de 60 segundos.',
    en: 'The recording is longer than 60 seconds.',
  },
  brand_access_denied: {
    es: 'No tienes acceso a esta marca.',
    en: 'You do not have access to this brand.',
  },
  brand_mismatch: { es: 'Esto pertenece a otra marca.', en: 'This belongs to another brand.' },
  call_not_extracted: {
    es: 'Esta llamada todavía no tiene una lectura para armar una sesión.',
    en: 'This call has no reading to build a session from yet.',
  },
  call_board_not_found: {
    es: 'Este tablero no se conservó para la próxima llamada.',
    en: 'This board was not kept for a next call.',
  },
  call_not_found: { es: 'Esta llamada ya no existe.', en: 'This call no longer exists.' },
  call_stream_closed: {
    es: 'Esta llamada ya terminó; su revisión está lista.',
    en: 'This call has ended; its review is done.',
  },
  call_stream_not_found: {
    es: 'No hay una llamada en curso con ese nombre.',
    en: 'No call in progress by that name.',
  },
  calllive_not_deployed: {
    es: 'Las llamadas en vivo todavía no están disponibles.',
    en: 'Live calls are not available yet.',
  },
  cannot_approve: { es: 'Tu rol no puede aprobar esto.', en: 'Your role cannot approve this.' },
  cannot_draft: { es: 'No se pudo preparar el borrador.', en: 'The draft could not be prepared.' },
  cannot_move: { es: 'Esto no se puede mover.', en: 'This cannot be moved.' },
  cannot_propose: { es: 'Tu rol no propone cambios.', en: 'Your role does not propose changes.' },
  canvas_locked: {
    es: 'Este lienzo está bloqueado; no cambia.',
    en: 'This canvas is locked; it does not change.',
  },
  canvas_not_fixed: {
    es: 'El lienzo del resumen ya no está guardado y bloqueado.',
    en: 'The pulse canvas is no longer saved and locked.',
  },
  canvas_not_found: { es: 'Este lienzo ya no existe.', en: 'This canvas no longer exists.' },
  canvas_quote_refused: {
    es: 'Revisa los pasos seleccionados y el límite de gasto antes de ejecutar.',
    en: 'Check the selected steps and spending limit before running.',
  },
  canvas_room_limit: {
    es: 'Esta marca ya tiene 10 espacios de Canvas. Archiva uno para crear otro.',
    en: 'This brand already has 10 Canvas workspaces. Archive one to make another.',
  },
  canvas_run_refused: {
    es: 'No se confirmó la ejecución. Actualiza el lienzo y revisa los pasos y el límite de gasto.',
    en: 'The run was not confirmed. Refresh the canvas and review the steps and spending limit.',
  },
  card_follows_data: {
    es: 'Esta tarjeta sigue a sus datos y no se mueve a mano.',
    en: 'This card follows its data and cannot be moved by hand.',
  },
  card_not_found: { es: 'Esta tarjeta ya no existe.', en: 'This card no longer exists.' },
  chunk_out_of_order: {
    es: 'Una parte de la grabación llegó fuera de orden. Intenta de nuevo.',
    en: 'Part of the recording arrived out of order. Try again.',
  },
  client_forbidden: {
    es: 'Los cambios y su bandeja son del equipo de la agencia.',
    en: 'Changes and their inbox belong to the agency team.',
  },
  client_link_not_found: {
    es: 'Este enlace para el cliente ya no existe.',
    en: 'This client link no longer exists.',
  },
  client_not_found: {
    es: 'Este cliente ya no está en la marca.',
    en: 'This client is no longer on the brand.',
  },
  client_role: {
    es: 'Las conversaciones son de la agencia.',
    en: 'Conversations belong to the agency.',
  },
  confirm_failed: {
    es: 'La plataforma no confirmó el cambio. Intenta de nuevo.',
    en: 'The platform did not confirm the change. Try again.',
  },
  cost_changed: {
    es: 'El costo cambió desde la vista previa. Revísala de nuevo.',
    en: 'The cost changed since the preview. Preview it again.',
  },
  csv_unreadable: { es: 'No pudimos leer ese CSV.', en: 'That CSV could not be read.' },
  day_in_past: { es: 'Ese día ya pasó.', en: 'That day has already passed.' },
  destination_not_deliverable: {
    es: 'No se puede entregar a ese destino.',
    en: 'That destination cannot be delivered to.',
  },
  discarded: {
    es: 'Este plan se descartó; no se aplica.',
    en: 'This plan was discarded; it will not be applied.',
  },
  draft_not_found: {
    es: 'Ese borrador no es de esta marca.',
    en: 'That draft is not one of this brand’s.',
  },
  duplicate_move: { es: 'Un borrador aparece dos veces.', en: 'A draft appears twice.' },
  duration_required: {
    es: 'Falta la duración de la grabación.',
    en: 'The recording’s length is missing.',
  },
  empty_answer: { es: 'Escribe una respuesta.', en: 'An answer is required.' },
  empty_audio: { es: 'La grabación está vacía.', en: 'The recording is empty.' },
  empty_fact: { es: 'El dato necesita texto.', en: 'A fact needs text.' },
  empty_transcript: {
    es: 'La transcripción no tiene palabras.',
    en: 'The transcript has no words.',
  },
  empty_value: { es: 'Escribe un valor.', en: 'A value is required.' },
  event_exists: { es: 'Esa fecha ya está marcada.', en: 'That date is already marked.' },
  event_not_deletable: {
    es: 'Solo se puede borrar una marca que agregó una persona.',
    en: 'Only a mark a person added can be deleted.',
  },
  event_not_found: { es: 'Esa marca ya no existe.', en: 'That mark no longer exists.' },
  execution_failed: {
    es: 'La ejecución falló. Revisa el paso y vuelve a intentar.',
    en: 'The execution failed. Check the step and try again.',
  },
  execution_moved: {
    es: 'La ejecución avanzó; recárgala.',
    en: 'The execution moved on; reload it.',
  },
  execution_not_found: {
    es: 'Esta ejecución ya no existe.',
    en: 'This execution no longer exists.',
  },
  fact_not_found: { es: 'Ese dato ya no existe.', en: 'That fact no longer exists.' },
  goal_not_found: { es: 'Esa meta ya no existe.', en: 'That goal no longer exists.' },
  granola_brand_not_admin: {
    es: 'Tus llamadas solo van a marcas donde eres dueño o admin.',
    en: 'Your calls go only to brands where you are owner or admin.',
  },
  granola_call_assigned: {
    es: 'Esta llamada ya pertenece a una marca.',
    en: 'This call already belongs to a brand.',
  },
  granola_call_not_found: {
    es: 'Esa llamada de Granola ya no existe.',
    en: 'That Granola call no longer exists.',
  },
  granola_connection_broken: {
    es: 'Pega primero una clave nueva de Granola.',
    en: 'Paste a new Granola key first.',
  },
  granola_connection_not_found: {
    es: 'Esa conexión ya no existe.',
    en: 'That connection no longer exists.',
  },
  granola_folder_not_found: {
    es: 'Granola no tiene esa carpeta.',
    en: 'Granola has no such folder.',
  },
  granola_key_refused: {
    es: 'Granola no aceptó esta clave.',
    en: 'Granola did not accept this key.',
  },
  granola_no_transcript: {
    es: 'Granola todavía no tiene la transcripción de esta llamada.',
    en: 'Granola has no transcript for this call yet.',
  },
  granola_not_connected: {
    es: 'Primero conecta tu cuenta de Granola.',
    en: 'Connect your Granola account first.',
  },
  granola_note_not_found: {
    es: 'Granola ya no tiene esta nota.',
    en: 'Granola no longer has this note.',
  },
  granola_unavailable: {
    es: 'Granola no respondió; intenta de nuevo.',
    en: 'Granola did not answer; try again.',
  },
  handoff_invalid: {
    es: 'El plan no se pudo armar. Intenta de nuevo.',
    en: 'The plan could not be put together. Try again.',
  },
  inbox_unavailable: {
    es: 'La bandeja no está disponible ahora.',
    en: 'The inbox is not available right now.',
  },
  inspection_not_found: {
    es: 'Esa revisión ya no existe.',
    en: 'That inspection no longer exists.',
  },
  inspection_not_ready: {
    es: 'La revisión todavía no está lista.',
    en: 'The inspection is not ready yet.',
  },
  insufficient_credits: {
    es: 'No hay créditos suficientes para esto.',
    en: 'There are not enough credits for this.',
  },
  invalid_brand_id: { es: 'La marca no es válida.', en: 'The brand is not valid.' },
  invalid_channels: { es: 'Elige al menos un canal.', en: 'Pick at least one channel.' },
  invalid_choice: { es: 'Esa opción no está disponible.', en: 'That choice is not available.' },
  invalid_date: { es: 'La fecha no es válida.', en: 'The date is not valid.' },
  invalid_expiry: {
    es: 'La duración del enlace no es válida.',
    en: 'The link’s duration is not valid.',
  },
  invalid_fact_id: { es: 'Ese dato no es válido.', en: 'That fact is not valid.' },
  invalid_filename: { es: 'Falta el nombre del archivo.', en: 'The file name is missing.' },
  invalid_name: {
    es: 'El nombre debe tener de 1 a 120 caracteres.',
    en: 'A name has 1 to 120 characters.',
  },
  invalid_occurred_at: { es: 'La fecha no es válida.', en: 'The date is not valid.' },
  invalid_ops: { es: 'El cambio no es válido.', en: 'The change is not valid.' },
  invalid_pin: {
    es: 'El pin necesita qué fija y un nombre.',
    en: 'A pin needs what it pins and a name.',
  },
  invalid_range: {
    es: 'Ese periodo no está disponible para este módulo.',
    en: 'That window is not available for this module.',
  },
  invalid_recipient: {
    es: 'Cada destinatario debe ser de la marca.',
    en: 'Every recipient must belong to the brand.',
  },
  invalid_ref: { es: 'Esa referencia no es válida.', en: 'That reference is not valid.' },
  invalid_rule: { es: 'La regla no es válida.', en: 'The rule is not valid.' },
  invalid_schedule: { es: 'El horario no es válido.', en: 'The schedule is not valid.' },
  invalid_selection: { es: 'La selección no es válida.', en: 'The selection is not valid.' },
  invalid_threshold: {
    es: 'El umbral debe ser mayor que cero.',
    en: 'A threshold sits above zero.',
  },
  invalid_transition: {
    es: 'La ejecución ya no está en ese paso.',
    en: 'The execution is no longer at that step.',
  },
  invalid_values: { es: 'Revisa los valores.', en: 'Check the values.' },
  invalid_window: { es: 'Ese periodo no está disponible.', en: 'That window is not available.' },
  item_not_found: { es: 'Ese elemento ya no existe.', en: 'That item no longer exists.' },
  knowledge_lost: {
    es: 'Se guardó, pero no pudimos leerlo de vuelta. Recarga.',
    en: 'It was saved but could not be read back. Reload.',
  },
  knowledge_write_failed: {
    es: 'No se pudo guardar en el conocimiento de la marca.',
    en: 'Could not save this to brand knowledge.',
  },
  level_not_modelled: {
    es: 'El escenario se modela por portafolio.',
    en: 'A scenario is modelled per portfolio.',
  },
  library_item_not_found: {
    es: 'Ese archivo ya no está en la biblioteca.',
    en: 'That item is no longer in the Library.',
  },
  live_answer_invalid: {
    es: 'Live respondió algo inesperado. Intenta de nuevo.',
    en: 'Live answered something unexpected. Try again.',
  },
  live_failed: {
    es: 'Algo falló en Live. Intenta de nuevo.',
    en: 'Something failed in Live. Try again.',
  },
  live_not_enabled: {
    es: 'Live todavía no está activo para esta marca.',
    en: 'Live is not enabled for this brand yet.',
  },
  metric_not_watchable: {
    es: 'Esa métrica no se puede vigilar.',
    en: 'That metric cannot be watched.',
  },
  module_not_changed: {
    es: 'El módulo no tomó el cambio.',
    en: 'The module did not take the change.',
  },
  module_not_found: { es: 'Este módulo ya no existe.', en: 'This module no longer exists.' },
  module_not_updated: {
    es: 'No se pudo actualizar el módulo.',
    en: 'The module could not be updated.',
  },
  module_on_other_canvas: {
    es: 'Este módulo está en otro lienzo.',
    en: 'This module sits on another canvas.',
  },
  module_type_not_found: {
    es: 'La biblioteca no tiene ese módulo.',
    en: 'The library has no such module.',
  },
  needs_exception: {
    es: 'Esto necesita una excepción aprobada.',
    en: 'This needs an approved exception.',
  },
  needs_own_session: { es: 'Esto necesita tu propia sesión.', en: 'This needs your own session.' },
  network_not_deployed: {
    es: 'Esta función todavía no está disponible.',
    en: 'This feature is not available yet.',
  },
  no_brief: {
    es: 'Todavía no hay un resumen para esta marca.',
    en: 'There is no brief for this brand yet.',
  },
  no_confirm_token: {
    es: 'La plataforma no devolvió una confirmación. Intenta de nuevo.',
    en: 'The platform did not return a confirmation. Try again.',
  },
  no_created_ads: {
    es: 'Este plan no dejó anuncios para activar.',
    en: 'This plan left no ads to turn on.',
  },
  no_daily_budget: {
    es: 'Este portafolio no tiene presupuesto diario que mover; configúralo primero.',
    en: 'This portfolio has no daily budget to move; set one first.',
  },
  no_fatigue_signal: {
    es: 'Ese módulo no marca fatiga ahora.',
    en: 'That module flags no fatigue right now.',
  },
  no_portfolio: {
    es: 'Esta marca no tiene un portafolio del Optimizador.',
    en: 'This brand has no Optimizer portfolio.',
  },
  no_preview: { es: 'Primero haz la vista previa del cambio.', en: 'Preview the change first.' },
  no_preview_token: {
    es: 'La plataforma no devolvió una confirmación. Intenta de nuevo.',
    en: 'The platform did not return a confirmation. Try again.',
  },
  no_proposal_job: {
    es: 'No se pudo empezar la propuesta. Intenta de nuevo.',
    en: 'The proposal could not be started. Try again.',
  },
  no_results: { es: 'No hay resultados.', en: 'No results.' },
  no_such_ingredient: {
    es: 'Este módulo no tiene esa opción.',
    en: 'This module has no such option.',
  },
  no_version: { es: 'No hay una versión para esto.', en: 'There is no version of this.' },
  not_a_line: {
    es: 'Esta regla vigila un cambio en %, que no tiene nivel para arrastrar; edítala en Scout.',
    en: 'This rule watches a % change, which has no level to drag; edit it in Scout.',
  },
  not_confirmable: {
    es: 'Esto se lee de las plataformas y se actualiza solo.',
    en: 'This is read from the platforms; it refreshes itself.',
  },
  not_deployed: {
    es: 'Esta función todavía no está disponible.',
    en: 'This feature is not available yet.',
  },
  not_editable: {
    es: 'Esto se lee de las plataformas y se actualiza solo.',
    en: 'This is read from the platforms; it refreshes itself.',
  },
  not_executable: {
    es: 'Este módulo no ejecuta cambios.',
    en: 'This module does not run changes.',
  },
  not_executed: {
    es: 'Solo se puede revertir una acción ejecutada.',
    en: 'Only an executed action can be reverted.',
  },
  not_finished: {
    es: 'Los anuncios todavía no están todos creados y verificados.',
    en: 'The ads are not all created and verified yet.',
  },
  not_in_review: { es: 'Esto ya no está en revisión.', en: 'This is no longer in review.' },
  not_ready: { es: 'Todavía no está listo.', en: 'It is not ready yet.' },
  not_revertible: { es: 'Esto no se puede revertir.', en: 'This cannot be reverted.' },
  not_the_launch_column: {
    es: 'Esto solo se lanza desde la columna de lanzamiento.',
    en: 'This launches only from the launch column.',
  },
  not_waiting: {
    es: 'Solo se marca como hecha una tarea que espera a su dueño.',
    en: 'Only a task waiting for its owner is marked done.',
  },
  not_yet: {
    es: 'Está programado para más tarde; correrá entonces.',
    en: 'It is scheduled for later; it runs then.',
  },
  not_your_preview: {
    es: 'Otra persona preparó esta vista previa.',
    en: 'Someone else prepared this preview.',
  },
  nothing_changed: {
    es: 'Llena al menos un valor para cambiar.',
    en: 'Fill in at least one value to change.',
  },
  nothing_to_apply: { es: 'Primero mueve un presupuesto.', en: 'Move a budget first.' },
  nothing_to_confirm: {
    es: 'Todavía no hay un valor que confirmar.',
    en: 'There is no value to confirm yet.',
  },
  nothing_to_move: { es: 'No hay nada que mover.', en: 'There is nothing to move.' },
  nothing_to_share: {
    es: 'Ningún módulo de este lienzo está listo para compartir.',
    en: 'No module on this canvas is ready to share yet.',
  },
  nothing_to_undo: {
    es: 'Este módulo no tiene un cambio que deshacer.',
    en: 'This module has no change to undo.',
  },
  now_canvas: {
    es: 'El lienzo Ahora no se puede borrar.',
    en: 'The Now canvas cannot be deleted.',
  },
  pin_not_found: { es: 'Ese pin ya no existe.', en: 'That pin no longer exists.' },
  paid_budget_short: {
    es: 'Este plan necesita más llamadas a la plataforma de las que quedan en esta hora. Intenta más tarde.',
    en: 'This plan needs more platform calls than are left this hour. Try again later.',
  },
  plan_not_placed: {
    es: 'No se pudo preparar el plan de la semana.',
    en: 'The week plan could not be prepared.',
  },
  plan_not_ready: { es: 'El plan todavía no está listo.', en: 'The plan is not ready yet.' },
  platform_required: {
    es: 'El borrador no tiene red; elige una.',
    en: 'The draft has no network; pick one.',
  },
  prelaunch_blocked: {
    es: 'La revisión previa al lanzamiento bloquea esto.',
    en: 'The pre-launch check blocks this.',
  },
  preview_expired: {
    es: 'La vista previa venció. Haz una nueva.',
    en: 'The preview expired. Preview again.',
  },
  preview_pending: {
    es: 'La semana todavía se está planeando. Vuelve a intentar en un minuto.',
    en: 'The week is still being planned. Try again in a minute.',
  },
  preview_spent: {
    es: 'Esta vista previa ya se decidió. Haz una nueva.',
    en: 'This preview was already decided. Preview again.',
  },
  preview_unavailable: {
    es: 'La vista previa no está disponible ahora. Intenta de nuevo.',
    en: 'The preview is not available right now. Try again.',
  },
  proposal_failed: {
    es: 'No se pudo planear la semana. Haz una nueva vista previa.',
    en: 'Planning the week failed. Preview again.',
  },
  proposal_incomplete: {
    es: 'La propuesta volvió vacía. Intenta de nuevo.',
    en: 'The proposal came back empty. Try again.',
  },
  protocol_misrouted: {
    es: 'Algo falló al preparar el cambio. Intenta de nuevo.',
    en: 'Something failed preparing the change. Try again.',
  },
  pulse_not_deployed: {
    es: 'El resumen por correo todavía no está disponible.',
    en: 'The email pulse is not available yet.',
  },
  read_only: {
    es: 'Tu rol solo puede ver este lienzo.',
    en: 'Your role can only view this canvas.',
  },
  recipe_not_editable: {
    es: 'Este módulo no tiene una receta que se pueda cambiar.',
    en: 'This module has no recipe that can change.',
  },
  request_not_movable: {
    es: 'Esta solicitud no se puede mover.',
    en: 'This request cannot be moved.',
  },
  role_cannot_write: {
    es: 'Solo quien puede editar la marca cambia sus fechas.',
    en: 'Only a member who can edit the brand may change its dates.',
  },
  role_unreadable: {
    es: 'No pudimos revisar tu rol; intenta de nuevo.',
    en: 'Your role could not be checked; try again.',
  },
  room_not_found: {
    es: 'Esa sala no es de las salas de Slack de esta marca.',
    en: 'That room is not one of this brand’s Slack rooms.',
  },
  rule_not_armable: { es: 'Esta regla no se puede activar.', en: 'This rule cannot be turned on.' },
  rule_not_found: { es: 'Esa regla ya no existe.', en: 'That rule no longer exists.' },
  rule_not_understood: {
    es: 'No entendimos la regla. Dila de otra forma.',
    en: 'The rule was not understood. Say it another way.',
  },
  same_brand: {
    es: 'Una plantilla va a otra marca; guarda el lienzo para quedarte una copia aquí.',
    en: 'A template goes to another brand; save the canvas to keep a copy here.',
  },
  same_column: { es: 'Ya está en esa columna.', en: 'It is already in that column.' },
  same_statement: {
    es: 'La copia sería el mismo módulo.',
    en: 'The copy would be the same module.',
  },
  selection_brand_mismatch: {
    es: 'La selección es de otra marca.',
    en: 'The selection belongs to another brand.',
  },
  selection_type_mismatch: {
    es: 'La selección no coincide con el módulo.',
    en: 'The selection does not match the module.',
  },
  settings_not_deployed: {
    es: 'Esta configuración todavía no está disponible.',
    en: 'These settings are not available yet.',
  },
  snapshot_not_found: {
    es: 'Esta foto del lienzo ya no existe.',
    en: 'This snapshot no longer exists.',
  },
  staff_only: {
    es: 'Solo el equipo de Continuum trabaja con llamadas de Granola.',
    en: 'Only the Continuum team works with Granola calls.',
  },
  stale_preview: {
    es: 'La vista previa ya no está al día. Haz una nueva.',
    en: 'The preview is out of date. Preview again.',
  },
  stale_undo: {
    es: 'Ya no se puede deshacer; algo cambió después.',
    en: 'It can no longer be undone; something changed after it.',
  },
  step_not_found: { es: 'Ese paso ya no existe.', en: 'That step no longer exists.' },
  suggestion_decided: {
    es: 'Esa sugerencia ya se decidió.',
    en: 'That suggestion was already decided.',
  },
  suggestion_malformed: {
    es: 'Esta sugerencia no dice su periodo.',
    en: 'This suggestion names no window.',
  },
  suggestion_not_found: { es: 'Esa sugerencia ya no existe.', en: 'That suggestion is gone.' },
  task_needs_owner: {
    es: 'Una tarea del plan necesita una persona a cargo.',
    en: 'A task in the plan needs a person in charge.',
  },
  team_unavailable: {
    es: 'El servicio del equipo no respondió. Intenta de nuevo.',
    en: 'The team service did not answer. Try again.',
  },
  too_many_rounds: {
    es: 'Estos anuncios ya se activaron y deshicieron demasiadas veces. Actívalos en Meta.',
    en: 'These ads were turned on and undone too many times. Turn them on in Meta.',
  },
  too_many_rules: {
    es: 'Esta marca llegó al máximo de reglas; quita una primero.',
    en: 'This brand has reached its rule limit; remove one first.',
  },
  tool_unavailable: {
    es: 'Esta herramienta no está disponible ahora.',
    en: 'This tool is not available right now.',
  },
  transcript_too_long: {
    es: 'La llamada es demasiado larga para una transcripción.',
    en: 'The call is longer than a transcript can hold.',
  },
  trend_not_found: { es: 'Esa tendencia ya no existe.', en: 'That trend no longer exists.' },
  type_retired: {
    es: 'Ese módulo ya no está en el catálogo y ningún otro muestra sus cifras.',
    en: 'That module is no longer in the catalog, and no other module shows its figures.',
  },
  unauthorized: { es: 'Inicia sesión de nuevo.', en: 'Sign in again.' },
  undo_expired: { es: 'Ya pasó el tiempo para deshacer.', en: 'The time to undo has passed.' },
  unknown_entity: {
    es: 'Eso no es uno de los portafolios del escenario.',
    en: 'That is not one of the scenario’s portfolios.',
  },
  unknown_knowledge: {
    es: 'No hay una tarjeta de conocimiento con eso.',
    en: 'No knowledge card holds that.',
  },
  unknown_portfolio: {
    es: 'Uno de esos portafolios no es de esta marca.',
    en: 'One of those portfolios is not this brand’s.',
  },
  unknown_question: { es: 'Esa pregunta no existe.', en: 'That question does not exist.' },
  unknown_scope: {
    es: 'Esa campaña o conjunto no es de esta marca.',
    en: 'That campaign or ad set is not this brand’s.',
  },
  unknown_type: {
    es: 'Ese módulo no está en el catálogo de Live.',
    en: 'That module is not in the Live catalog.',
  },
  unreadable_audio: { es: 'No pudimos leer la grabación.', en: 'The recording could not be read.' },
  unsupported_audio: {
    es: 'Envía la grabación como webm, ogg o wav.',
    en: 'Send the recording as webm, ogg or wav.',
  },
  usecase_empty: {
    es: 'Ningún módulo de este panel tiene datos todavía; intenta más tarde.',
    en: 'None of this panel’s modules has data yet; try again later.',
  },
  usecase_unavailable: {
    es: 'Este panel no está disponible para esta marca.',
    en: 'This panel is not available for this brand.',
  },
  waiting_for_admin: {
    es: 'Este cambio espera a que un admin lo apruebe; todavía no se aplicó nada.',
    en: 'This change waits for an admin to approve it; nothing has been applied yet.',
  },
  waiting_for_team: {
    es: 'Esto espera a alguien del equipo.',
    en: 'This is waiting for someone on the team.',
  },
  window_not_published: {
    es: 'Ese periodo no está disponible.',
    en: 'That window is not available.',
  },
  window_not_switchable: {
    es: 'Este módulo no se lee por periodo, así que no se puede cambiar.',
    en: 'This module is not read over a window, so it cannot be switched.',
  },
  granola_not_deployed: {
    es: 'Las llamadas de Granola todavía no están disponibles.',
    en: 'Granola calls are not available yet.',
  },
  invalid_action_id: { es: 'Esa acción no es válida.', en: 'That action is not valid.' },
  invalid_canvas_id: { es: 'Ese lienzo no es válido.', en: 'That canvas is not valid.' },
  invalid_event_id: { es: 'Esa marca no es válida.', en: 'That mark is not valid.' },
  invalid_module_id: { es: 'Ese módulo no es válido.', en: 'That module is not valid.' },
  invalid_module_ids: { es: 'Esos módulos no son válidos.', en: 'Those modules are not valid.' },
  invalid_month: { es: 'Ese mes no es válido.', en: 'That month is not valid.' },
  invalid_pin_id: { es: 'Ese pin no es válido.', en: 'That pin is not valid.' },
  invalid_request: {
    es: 'Revisa lo que enviaste e intenta de nuevo.',
    en: 'Check what you sent and try again.',
  },
  invalid_rule_id: { es: 'Esa regla no es válida.', en: 'That rule is not valid.' },
  invalid_session_id: { es: 'Esa sesión no es válida.', en: 'That session is not valid.' },
  invalid_suggestion_id: {
    es: 'Esa sugerencia no es válida.',
    en: 'That suggestion is not valid.',
  },
  invalid_type: { es: 'Ese tipo de módulo no es válido.', en: 'That module type is not valid.' },
  invalid_usecase: { es: 'Ese panel no es válido.', en: 'That panel is not valid.' },
  invalid_visibility: { es: 'Esa visibilidad no es válida.', en: 'That visibility is not valid.' },
  live_money_failed: {
    es: 'No se pudo leer el dinero de la cuenta. Intenta de nuevo.',
    en: 'The account’s money could not be read. Try again.',
  },
  live_scout_failed: {
    es: 'Scout no respondió. Intenta de nuevo.',
    en: 'Scout did not answer. Try again.',
  },
  live_vitals_failed: {
    es: 'No se pudieron leer las señales de Live.',
    en: 'Live’s vitals could not be read.',
  },
  live_watchman_failed: {
    es: 'Scout no respondió. Intenta de nuevo.',
    en: 'Scout did not answer. Try again.',
  },
  rate_limited: {
    es: 'Demasiadas solicitudes. Espera un momento.',
    en: 'Too many requests. Wait a moment.',
  },
  // Ajustes · Conexiones «Quitar esta conexión»: one link of an account linked twice.
  invalid_account_id: {
    es: 'No reconocemos esa conexión. Recarga Conexiones e intenta de nuevo.',
    en: 'That connection is not one we recognize. Reload Connections and try again.',
  },
  twin_not_found: {
    es: 'Esta cuenta ya no está conectada dos veces a la marca. Recarga Conexiones para ver cómo quedó.',
    en: 'This account is no longer linked twice to the brand. Reload Connections to see how it stands.',
  },
  twin_remove_not_allowed: {
    es: 'Solo los dueños y admins de la marca, o quien conectó la cuenta, pueden quitar esta conexión. Pídeselo a alguno de ellos.',
    en: 'Only the brand’s owners and admins, or whoever connected the account, can remove this connection. Ask one of them.',
  },
  twin_is_read: {
    es: 'Live lee los datos de la cuenta por esta conexión, así que no se puede quitar. Quita la otra.',
    en: 'Live reads the account’s data through this connection, so it cannot be removed. Remove the other one.',
  },
  twin_has_scheduled_posts: {
    es: 'Todavía hay publicaciones programadas que salen por esta conexión. Cámbialas a la otra conexión o espera a que se publiquen, y luego quítala.',
    en: 'Scheduled posts still publish through this connection. Move them to the other connection or wait until they publish, then remove it.',
  },
  twin_already_removed: {
    es: 'Esta conexión ya se quitó. Recarga Conexiones para ver cómo quedó.',
    en: 'This connection was already removed. Reload Connections to see how it stands.',
  },
  // Ejecutar's Optimizer recommendations.
  optimizer_unavailable: {
    es: 'El Optimizador no respondió y no cambió nada. Intenta de nuevo en un momento.',
    en: 'The Optimizer did not answer, and nothing changed. Try again in a moment.',
  },
  recommendation_gone: {
    es: 'Esta recomendación ya no está pendiente: venció o alguien más la decidió. Recarga Ejecutar para ver las actuales.',
    en: 'This recommendation is no longer pending: it expired or someone else decided it. Reload Execute to see the current ones.',
  },
  // Calls.
  owner_or_admin_only: {
    es: 'Solo los dueños o admins de la marca cambian cuánto tiempo se guardan las llamadas o borran una. Pídeselo a alguno de ellos.',
    en: 'Only the brand’s owners or admins change how long calls are kept or delete one. Ask one of them.',
  },
  call_words_gone: {
    es: 'Las palabras de esta llamada ya no se guardan (se borraron o venció el tiempo que se conservan), así que no hay texto que descargar. Recarga la lista de llamadas para ver cómo quedó.',
    en: 'This call’s words are no longer kept (they were deleted or their keeping time ran out), so there is no text to download. Reload the call list to see how it stands.',
  },
  call_is_live: {
    es: 'La llamada todavía se está escuchando. Ciérrala primero y luego vuelve a intentarlo.',
    en: 'The call is still being heard. Close it first, then try again.',
  },
  consent_required: {
    es: 'Sin confirmar que las personas de la llamada saben que se transcribe y se guarda, no la guardamos. Marca esa confirmación y vuelve a enviarla.',
    en: 'Without confirming that the people on the call know it is transcribed and kept, it is not kept. Tick that confirmation and send it again.',
  },
  reached_platform: {
    es: 'La plataforma pudo haber tomado este cambio. Revísalo en Ejecutar antes de descartarlo.',
    en: 'The platform may have taken this change. Check it in Execute before you discard it.',
  },
  live_store_failed: {
    es: 'No se pudieron leer los módulos de Live. Intenta de nuevo en un momento.',
    en: 'Live’s modules could not be read. Try again in a moment.',
  },
  payment_required: {
    es: 'La marca tiene un pago pendiente, así que esto queda en pausa. Quien lleva la facturación lo resuelve en Facturación; luego vuelve a intentarlo.',
    en: 'The brand has a payment due, so this is paused. Whoever handles billing can settle it in Billing; then try again.',
  },
};

/** A refusal whose code is not known here, said by the kind of answer. */
const BY_STATUS: Readonly<Record<number, Words>> = {
  400: {
    es: 'Revisa lo que enviaste e intenta de nuevo.',
    en: 'Check what you sent and try again.',
  },
  401: { es: 'Inicia sesión de nuevo.', en: 'Sign in again.' },
  402: { es: 'Esto necesita un plan o créditos.', en: 'This needs a plan or credits.' },
  403: { es: 'Tu rol no puede hacer esto.', en: 'Your role cannot do this.' },
  404: { es: 'Esto ya no existe.', en: 'This no longer exists.' },
  409: {
    es: 'Esto cambió mientras tanto. Recarga e intenta de nuevo.',
    en: 'This changed meanwhile. Reload and try again.',
  },
  429: {
    es: 'Demasiadas solicitudes. Espera un momento.',
    en: 'Too many requests. Wait a moment.',
  },
};

const GENERIC: Words = {
  es: 'Algo falló. Intenta de nuevo.',
  en: 'Something failed. Try again.',
};

/** The Live code an error carries (`error` in the answer's body, or its `code`), if any. */
export function liveErrorCodeOf(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const said = error.payload?.error;
  if (typeof said === 'string' && said) return said;
  return error.code ?? null;
}

/**
 * The words a reader in `locale` sees for `error`: the surface's `own` words for its code (a
 * shared code such as read_only said for what this surface does), else its code's, else its
 * status's, else `fallback` (the surface's own "could not save"), else a generic sentence. Never
 * the Backend's message.
 */
export function liveErrorText(
  error: unknown,
  locale: LiveLocale,
  fallback?: string,
  own?: Partial<Record<LiveErrorCode, string>>,
): string {
  const code = liveErrorCodeOf(error);
  if (isLiveErrorCode(code)) return own?.[code] ?? LIVE_ERROR_COPY[code][locale];
  if (error instanceof ApiError) {
    const byStatus = BY_STATUS[error.status];
    if (byStatus) return byStatus[locale];
  }
  return fallback ?? GENERIC[locale];
}

/** liveErrorText in the page's language. */
export function useLiveErrorText(): (
  error: unknown,
  fallback?: string,
  own?: Partial<Record<LiveErrorCode, string>>,
) => string {
  const locale: LiveLocale = useLocale().toLowerCase().startsWith('es') ? 'es' : 'en';
  return useCallback(
    (error: unknown, fallback?: string, own?: Partial<Record<LiveErrorCode, string>>) =>
      liveErrorText(error, locale, fallback, own),
    [locale],
  );
}
