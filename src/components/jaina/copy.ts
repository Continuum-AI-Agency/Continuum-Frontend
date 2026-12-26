// The words of Jaina's page (/jaina), in Spanish (tú) and English. The chat's own words are the
// Live chat's (`composer/copy.ts`); these are the page around it: the conversation list and what
// Jaina can do with the plans the brand has.

import type { ChatLocale } from '@/components/live/composer/copy';
import { useChatLocale } from '@/components/live/composer/copy';

export type JainaSkillArea = 'paid' | 'organic';

export type JainaPageCopy = {
  title: string;
  subtitle: string;
  threads: string;
  newThread: string;
  showThreads: string;
  hideThreads: string;
  noThreads: string;
  threadsFailed: string;
  untitled: string;
  skillsTitle: string;
  skills: Record<JainaSkillArea, { title: string; items: readonly string[] }>;
  included: string;
  locked: (plan: string) => string;
};

const ES: JainaPageCopy = {
  title: 'Jaina',
  subtitle: 'Tu pauta y tu contenido orgánico, en una sola conversación.',
  threads: 'Conversaciones',
  newThread: 'Nueva conversación',
  showThreads: 'Ver conversaciones',
  hideThreads: 'Ocultar conversaciones',
  noThreads: 'Todavía no hay conversaciones. Pregunta algo para empezar.',
  threadsFailed: 'No pude cargar tus conversaciones. Vuelve a intentarlo en un momento.',
  untitled: 'Conversación sin título',
  skillsTitle: 'Lo que Jaina puede hacer por ti',
  skills: {
    paid: {
      title: 'Pauta',
      items: [
        'Leer cómo rinden tus campañas en Meta, Google y TikTok',
        'Encontrar dónde se va el presupuesto y qué anuncio se agota',
        'Proponer cambios que nadie aplica hasta que los apruebes',
      ],
    },
    organic: {
      title: 'Contenido orgánico',
      items: [
        'Planear las publicaciones de tu semana',
        'Escribir borradores y crear sus piezas',
        'Leer cómo rinden tus redes y qué tendencias aprovechar',
      ],
    },
  },
  included: 'Incluido en tu plan',
  locked: (plan) => `Necesita ${plan}. Si preguntas, Jaina te dice qué agrega.`,
};

const EN: JainaPageCopy = {
  title: 'Jaina',
  subtitle: 'Your ads and your organic content, in one conversation.',
  threads: 'Conversations',
  newThread: 'New conversation',
  showThreads: 'Show conversations',
  hideThreads: 'Hide conversations',
  noThreads: 'No conversations yet. Ask something to start.',
  threadsFailed: 'I could not load your conversations. Try again in a moment.',
  untitled: 'Untitled conversation',
  skillsTitle: 'What Jaina can do for you',
  skills: {
    paid: {
      title: 'Ads',
      items: [
        'Read how your campaigns perform on Meta, Google and TikTok',
        'Find where the budget goes and which ad is wearing out',
        'Propose changes that nobody applies until you approve them',
      ],
    },
    organic: {
      title: 'Organic content',
      items: [
        "Plan your week's posts",
        'Write drafts and create their pieces',
        'Read how your social accounts perform and which trends to use',
      ],
    },
  },
  included: 'Included in your plan',
  locked: (plan) => `Needs ${plan}. Ask, and Jaina tells you what it adds.`,
};

export function jainaPageCopy(locale: ChatLocale): JainaPageCopy {
  return locale === 'es' ? ES : EN;
}

export function useJainaPageCopy(): JainaPageCopy {
  return jainaPageCopy(useChatLocale());
}
