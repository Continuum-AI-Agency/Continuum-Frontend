// The words of Live's navigation (demo 2026-12-14: "it's hard to understand where answers land
// and where chats are saved"): the Archivo, where an answer or a conversation was saved, and the
// presenter's extras. Spanish first; English for an English reader.

import { useLocale } from 'next-intl';

export type NavLocale = 'es' | 'en';

export const navLocaleOf = (locale: string | null | undefined): NavLocale =>
  locale?.toLowerCase().startsWith('en') ? 'en' : 'es';

export type NavCopy = {
  now: string;
  yourQuestions: string;
  archive: string;
  archiveHint: string;
  archiveTitle: string;
  archiveBody: string;
  archiveBoards: string;
  archiveConversations: string;
  archiveEmpty: string;
  archiveBoard: string;
  archiveConversation: string;
  restore: string;
  open: string;
  archived: (name: string) => string;
  restored: (name: string) => string;
  archiveFailed: string;
  archiveUnavailable: string;
  savedIn: string;
  savedInNowMine: string;
  openCanvas: (name: string) => string;
  wroteTo: string;
  noCanvas: string;
  archivedTag: string;
  // Presentation
  presentByModule: string;
  presentBySection: string;
  presentClientSafe: string;
  presentClientSafeHint: string;
  presentKeys: string;
  presentSection: (index: number, total: number) => string;
  presentWindow: (window: string) => string;
};

const ES: NavCopy = {
  now: 'Ahora',
  yourQuestions: 'Tus preguntas',
  archive: 'Archivo',
  archiveHint: 'Lienzos y conversaciones archivados',
  archiveTitle: 'Archivo',
  archiveBody:
    'Lo que archivas sale de la lista, pero no se borra: puedes abrirlo o restaurarlo cuando quieras.',
  archiveBoards: 'Lienzos',
  archiveConversations: 'Conversaciones',
  archiveEmpty: 'No hay nada archivado.',
  archiveBoard: 'Archivar',
  archiveConversation: 'Archivar conversación',
  restore: 'Restaurar',
  open: 'Abrir',
  archived: (name) => `“${name}” se movió al Archivo.`,
  restored: (name) => `“${name}” volvió a la lista.`,
  archiveFailed: 'No se pudo cambiar el Archivo. Prueba de nuevo.',
  archiveUnavailable: 'El Archivo todavía no está disponible.',
  savedIn: 'Guardado en',
  savedInNowMine: 'Ahora · Tus preguntas',
  openCanvas: (name) => `Abrir ${name}`,
  wroteTo: 'Respuestas en',
  noCanvas: 'Sin módulos en un lienzo',
  archivedTag: 'archivado',
  presentByModule: 'Un módulo por pantalla',
  presentBySection: 'Una sección por pantalla',
  presentClientSafe: 'Solo lo que ve el cliente',
  presentClientSafeHint: 'Deja fuera notas del equipo, costos internos y acciones.',
  presentKeys: '← → para moverte · Inicio / Fin · Esc para salir',
  presentSection: (index, total) => `Sección ${index} de ${total}`,
  presentWindow: (window) => `Periodo: ${window}`,
};

const EN: NavCopy = {
  now: 'Now',
  yourQuestions: 'Your questions',
  archive: 'Archive',
  archiveHint: 'Archived canvases and conversations',
  archiveTitle: 'Archive',
  archiveBody:
    'What you archive leaves the list but is never deleted: open or restore it whenever you want.',
  archiveBoards: 'Canvases',
  archiveConversations: 'Conversations',
  archiveEmpty: 'Nothing is archived.',
  archiveBoard: 'Archive',
  archiveConversation: 'Archive conversation',
  restore: 'Restore',
  open: 'Open',
  archived: (name) => `“${name}” moved to the Archive.`,
  restored: (name) => `“${name}” is back in the list.`,
  archiveFailed: 'The Archive could not be changed. Try again.',
  archiveUnavailable: 'The Archive is not available yet.',
  savedIn: 'Saved in',
  savedInNowMine: 'Now · Your questions',
  openCanvas: (name) => `Open ${name}`,
  wroteTo: 'Answers in',
  noCanvas: 'No modules on a canvas',
  archivedTag: 'archived',
  presentByModule: 'One module per slide',
  presentBySection: 'One section per slide',
  presentClientSafe: 'Only what the client sees',
  presentClientSafeHint: 'Leaves out team notes, internal costs and actions.',
  presentKeys: '← → to move · Home / End · Esc to exit',
  presentSection: (index, total) => `Section ${index} of ${total}`,
  presentWindow: (window) => `Period: ${window}`,
};

export const navCopy = (locale: NavLocale): NavCopy => (locale === 'en' ? EN : ES);

export function useNavCopy(): NavCopy {
  return navCopy(navLocaleOf(useLocale()));
}
