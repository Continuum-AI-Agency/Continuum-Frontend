// The words the live-call panel says, in the two languages Live ships in. Every question and quote
// on it arrives from the Backend's reading of the call's own words.

import { useLocale } from 'next-intl';

export type CallLiveLocale = 'es' | 'en';

export function callLiveLocaleOf(locale: string | null | undefined): CallLiveLocale {
  return locale?.toLowerCase().startsWith('es') ? 'es' : 'en';
}

export type CallLiveCopy = {
  title: string;
  description: string;
  nothingRuns: string;
  callTitle: string;
  callTitlePlaceholder: string;
  start: string;
  starting: string;
  startFailed: string;
  notDeployed: string;
  readOnly: string;
  resume: (title: string) => string;
  live: string;
  openCanvas: string;
  micOn: string;
  micOff: string;
  micUnsupported: string;
  micNote: string;
  micDenied: string;
  micNoDevice: string;
  micUnavailable: string;
  indicatorOpen: string;
  listeningShort: string;
  hearing: string;
  paste: string;
  pastePlaceholder: string;
  send: string;
  sendHint: string;
  chunkFailed: string;
  questions: (n: number) => string;
  noQuestions: string;
  placedIn: (seconds: string) => string;
  at: (clock: string) => string;
  capped: string;
  end: string;
  ending: string;
  endFailed: string;
  filed: (actions: number, events: number) => string;
  nothingSaid: string;
};

const ES: CallLiveCopy = {
  title: 'Llamada en vivo',
  description:
    'Live escucha la llamada y arma un módulo por cada pregunta del cliente, en un lienzo propio para mostrar en pantalla compartida.',
  nothingRuns:
    'Durante la llamada solo se colocan módulos. Nada se ejecuta: al cerrar la llamada, los pedidos llegan a la Bandeja como propuestas.',
  callTitle: 'Nombre de la llamada',
  callTitlePlaceholder: 'Revisión semanal',
  start: 'Empezar la llamada',
  starting: 'Preparando el lienzo…',
  startFailed: 'No pudimos empezar la llamada.',
  notDeployed: 'Las llamadas en vivo todavía no están disponibles en este entorno.',
  readOnly: 'Tu rol lee la llamada; un operador o un admin la empieza, la transmite y la cierra.',
  resume: (title) => `Seguir con «${title}»`,
  live: 'En vivo',
  openCanvas: 'Mostrar el lienzo',
  micOn: 'Escuchar con el micrófono',
  micOff: 'Dejar de escuchar',
  micUnsupported:
    'Este navegador no transcribe la voz. Pega el texto de la llamada a medida que avanza.',
  micNote:
    'El micrófono escucha a quien está frente a esta computadora. Si el cliente habla por la llamada, activa el altavoz o pega su parte.',
  micDenied: 'El navegador no dio permiso para usar el micrófono.',
  micNoDevice: 'No encontramos un micrófono en esta computadora.',
  micUnavailable:
    'El reconocimiento de voz de este navegador no responde (funciona en Chrome o Edge, con internet). Pega el texto de la llamada mientras tanto.',
  indicatorOpen: 'Abrir la llamada en vivo',
  listeningShort: 'Escuchando',
  hearing: 'Escuchando…',
  paste: 'Pegar lo que se va diciendo',
  pastePlaceholder: 'Cliente: ¿Cuánto gastamos esta semana?',
  send: 'Enviar',
  sendHint: 'Ctrl + Enter para enviar',
  chunkFailed: 'Un fragmento no llegó; lo dejamos en el cuadro para volver a enviarlo.',
  questions: (n) => (n === 1 ? '1 pregunta en el lienzo' : `${n} preguntas en el lienzo`),
  noQuestions: 'Todavía no hay preguntas. Cada pregunta del cliente aparece aquí y en el lienzo.',
  placedIn: (seconds) => `en ${seconds} s`,
  at: (clock) => `min ${clock}`,
  capped: 'La llamada llegó a 30 preguntas: las siguientes se leen al cerrarla.',
  end: 'Terminar y revisar',
  ending: 'Revisando la llamada…',
  endFailed: 'No pudimos cerrar la llamada. Vuelve a intentarlo.',
  filed: (actions, events) =>
    `${actions === 1 ? '1 pedido' : `${actions} pedidos`} en la Bandeja (propuestos, sin ejecutar) y ${events === 1 ? '1 decisión' : `${events} decisiones`} en la línea de tiempo.`,
  nothingSaid: 'La llamada terminó sin texto: no hay nada que revisar.',
};

const EN: CallLiveCopy = {
  title: 'Live call',
  description:
    "Live listens to the call and builds a module for each of the client's questions, on a canvas of its own to show on a shared screen.",
  nothingRuns:
    'During the call only modules are placed. Nothing runs: when the call ends, requests reach the Inbox as proposals.',
  callTitle: 'Call name',
  callTitlePlaceholder: 'Weekly review',
  start: 'Start the call',
  starting: 'Preparing the canvas…',
  startFailed: 'We could not start the call.',
  notDeployed: 'Live calls are not available in this environment yet.',
  readOnly: 'Your role reads the call; an operator or admin starts, streams and closes it.',
  resume: (title) => `Continue “${title}”`,
  live: 'Live',
  openCanvas: 'Show the canvas',
  micOn: 'Listen with the microphone',
  micOff: 'Stop listening',
  micUnsupported: "This browser can't transcribe speech. Paste the call's text as it goes.",
  micNote:
    'The microphone hears whoever is at this computer. If the client speaks through the call, turn the speaker on or paste their part.',
  micDenied: 'The browser did not allow the microphone.',
  micNoDevice: 'We could not find a microphone on this computer.',
  micUnavailable:
    "This browser's speech recognition is not responding (it works in Chrome or Edge, online). Paste the call's text in the meantime.",
  indicatorOpen: 'Open the live call',
  listeningShort: 'Listening',
  hearing: 'Listening…',
  paste: 'Paste what is being said',
  pastePlaceholder: 'Client: How much did we spend this week?',
  send: 'Send',
  sendHint: 'Ctrl + Enter to send',
  chunkFailed: 'A piece did not arrive; it is back in the box to send again.',
  questions: (n) => (n === 1 ? '1 question on the canvas' : `${n} questions on the canvas`),
  noQuestions: "No questions yet. Each of the client's questions shows here and on the canvas.",
  placedIn: (seconds) => `in ${seconds} s`,
  at: (clock) => `min ${clock}`,
  capped: 'The call reached 30 questions: the next ones are read when it ends.',
  end: 'End and review',
  ending: 'Reviewing the call…',
  endFailed: 'We could not end the call. Try again.',
  filed: (actions, events) =>
    `${actions === 1 ? '1 request' : `${actions} requests`} in the Inbox (proposed, not run) and ${events === 1 ? '1 decision' : `${events} decisions`} on the timeline.`,
  nothingSaid: 'The call ended with no text: there is nothing to review.',
};

export function callLiveCopy(locale: CallLiveLocale): CallLiveCopy {
  return locale === 'es' ? ES : EN;
}

export function useCallLiveLocale(): CallLiveLocale {
  return callLiveLocaleOf(useLocale());
}
