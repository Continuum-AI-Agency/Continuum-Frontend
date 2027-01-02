// The Organic Studio shell's copy, under `organic.studioShell`. This module is the
// translation packet handed to the catalog owner: each map is merged verbatim into
// messages/organic/<locale>.json as the `studioShell` object, and tests merge the
// English map into the test catalog until then.

const en = {
  tabStudio: 'Studio',
  panesLabel: 'Studio panes',
  paneChat: 'Chat',
  paneCanvas: 'Canvas',
  panePlanner: 'Planner',
  showPane: 'Show {pane}',
  hidePane: 'Hide {pane}',
  expandPane: 'Expand {pane}',
  restorePanes: 'Show all panes',
  closePane: 'Close {pane}',
  resizePanes: 'Resize panes',
  openChat: 'Open chat',
  popOutCanvas: 'Open canvas in its own window',
  canvasConnecting: 'Opening canvas…',
  canvasDetachedTitle: 'The canvas is open in another window',
  canvasDetachedBody:
    'Edits there save to this brand. One window edits the canvas at a time, so nothing overwrites anything.',
  focusCanvasWindow: 'Go to canvas window',
  bringCanvasBack: 'Bring canvas back here',
  popupBlockedTitle: 'Your browser blocked the canvas window',
  popupBlockedBody: 'Allow pop-ups for this site, or open the canvas in a new tab.',
  openInNewTab: 'Open in a new tab',
  dismiss: 'Dismiss',
  handoverUnsaved:
    'The canvas in the other window has changes that did not save. Save there, then try again.',
  handoverBusy: 'The canvas is moving between windows. Try again in a moment.',
  handoverTimeout: 'The other canvas window did not answer.',
  retry: 'Try again',
  canvasSaveFailed: 'The canvas could not save, so it stayed open.',
  canvasMovedTitle: 'The canvas moved to another window',
  editHereInstead: 'Edit here instead',
  returnToOrganic: 'Return to Organic',
  canvasWindowHeading: 'Organic canvas',
};

export type StudioShellMessages = typeof en;

const es: StudioShellMessages = {
  tabStudio: 'Estudio',
  panesLabel: 'Paneles del estudio',
  paneChat: 'Chat',
  paneCanvas: 'Lienzo',
  panePlanner: 'Planificador',
  showPane: 'Mostrar {pane}',
  hidePane: 'Ocultar {pane}',
  expandPane: 'Ampliar {pane}',
  restorePanes: 'Mostrar todos los paneles',
  closePane: 'Cerrar {pane}',
  resizePanes: 'Cambiar el tamaño de los paneles',
  openChat: 'Abrir chat',
  popOutCanvas: 'Abrir el lienzo en su propia ventana',
  canvasConnecting: 'Abriendo el lienzo…',
  canvasDetachedTitle: 'El lienzo está abierto en otra ventana',
  canvasDetachedBody:
    'Lo que edites allí se guarda en esta marca. Solo una ventana edita el lienzo a la vez, así nada se sobrescribe.',
  focusCanvasWindow: 'Ir a la ventana del lienzo',
  bringCanvasBack: 'Traer el lienzo aquí',
  popupBlockedTitle: 'Tu navegador bloqueó la ventana del lienzo',
  popupBlockedBody:
    'Permite las ventanas emergentes para este sitio o abre el lienzo en una pestaña nueva.',
  openInNewTab: 'Abrir en una pestaña nueva',
  dismiss: 'Descartar',
  handoverUnsaved:
    'El lienzo de la otra ventana tiene cambios que no se guardaron. Guárdalos allí y vuelve a intentarlo.',
  handoverBusy: 'El lienzo se está moviendo entre ventanas. Inténtalo de nuevo en un momento.',
  handoverTimeout: 'La otra ventana del lienzo no respondió.',
  retry: 'Reintentar',
  canvasSaveFailed: 'No se pudo guardar el lienzo, así que sigue abierto.',
  canvasMovedTitle: 'El lienzo se movió a otra ventana',
  editHereInstead: 'Editar aquí',
  returnToOrganic: 'Volver a Orgánico',
  canvasWindowHeading: 'Lienzo de Orgánico',
};

const ptBR: StudioShellMessages = {
  tabStudio: 'Studio',
  panesLabel: 'Painéis do Studio',
  paneChat: 'Chat',
  paneCanvas: 'Tela',
  panePlanner: 'Planejador',
  showPane: 'Mostrar {pane}',
  hidePane: 'Ocultar {pane}',
  expandPane: 'Expandir {pane}',
  restorePanes: 'Mostrar todos os painéis',
  closePane: 'Fechar {pane}',
  resizePanes: 'Redimensionar painéis',
  openChat: 'Abrir chat',
  popOutCanvas: 'Abrir a tela em uma janela própria',
  canvasConnecting: 'Abrindo a tela…',
  canvasDetachedTitle: 'A tela está aberta em outra janela',
  canvasDetachedBody:
    'O que você editar lá é salvo nesta marca. Só uma janela edita a tela por vez, então nada é sobrescrito.',
  focusCanvasWindow: 'Ir para a janela da tela',
  bringCanvasBack: 'Trazer a tela para cá',
  popupBlockedTitle: 'Seu navegador bloqueou a janela da tela',
  popupBlockedBody: 'Permita pop-ups para este site ou abra a tela em uma nova aba.',
  openInNewTab: 'Abrir em uma nova aba',
  dismiss: 'Dispensar',
  handoverUnsaved:
    'A tela na outra janela tem alterações que não foram salvas. Salve lá e tente de novo.',
  handoverBusy: 'A tela está mudando de janela. Tente de novo em instantes.',
  handoverTimeout: 'A outra janela da tela não respondeu.',
  retry: 'Tentar de novo',
  canvasSaveFailed: 'Não foi possível salvar a tela, então ela continua aberta.',
  canvasMovedTitle: 'A tela foi para outra janela',
  editHereInstead: 'Editar aqui',
  returnToOrganic: 'Voltar ao Orgânico',
  canvasWindowHeading: 'Tela do Orgânico',
};

export const studioShellMessages = { en, es, 'pt-BR': ptBR } as const;
