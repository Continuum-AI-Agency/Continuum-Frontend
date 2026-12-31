// Ask Home (H14): three or four questions worth asking Jaina about this brand right now, read
// from the Home's reading and board — the mode first (what Continuum is doing for the brand),
// then the goal, then what the board shows. A question names only what the reading already
// holds (an issue's title, a waiting opportunity's title, the goal's label); it never carries a
// figure the reading does not. Every question is in the reading's language (the brand's), as the
// titles it quotes are (2026-12-30: a Spanish brand's Home suggested English questions).
//
// Pure. The bar opens Jaina with the chosen question written in; nothing is asked from the Home.

import type { HomeBoard, HomeBoardLanguage, HomeBrandReading } from '@continuum/contracts';

export type AskSuggestion = { key: string; question: string };

const MAX_SUGGESTIONS = 4;

const QUESTIONS = {
  es: {
    setupStart: '¿Qué conecto primero para empezar con esta marca?',
    setupGoal: (goal: string) => `¿La meta correcta para este negocio es ${goal}?`,
    setupPlan: '¿Qué hará Continuum por esta marca cuando haya una cuenta conectada?',
    fixIssue: (title: string) => `¿Cómo arreglo esto: ${title}?`,
    fixBlocking: '¿Qué más frena los resultados esta semana?',
    operateOvernight: '¿Qué cambió el piloto automático anoche, y por qué?',
    operateWaiting: (title: string) => `¿Qué hay detrás de esto: ${title}?`,
    approveWaiting: (title: string) => `¿Qué apruebo primero: ${title}?`,
    approveNone: '¿Hay algo que valga la pena aprobar esta semana?',
    recommendFirst: '¿Qué le recomendamos al cliente cambiar primero esta semana?',
    recommendWaiting: (title: string) => `Explícale esto al cliente: ${title}`,
    goalPace: (goal: string) => `¿Vamos al ritmo de la meta de ${goal} este mes?`,
    goalResults: '¿Qué resultado traen más mis anuncios este mes?',
    boardPortfolios: '¿Cómo agrupo mis campañas en carteras?',
    boardCreative: '¿Qué anuncio renuevo primero, y por qué?',
    boardOrganic: '¿Qué publico esta semana?',
    fallbackWeek: '¿Qué cambió en mis cuentas esta semana?',
  },
  en: {
    setupStart: 'What should I connect first to get this brand started?',
    setupGoal: (goal: string) => `Is ${goal} the right goal for this business?`,
    setupPlan: 'What will Continuum do for this brand once an account is connected?',
    fixIssue: (title: string) => `How do I fix this: ${title}?`,
    fixBlocking: 'What else is holding results back this week?',
    operateOvernight: 'What did Autopilot change overnight, and why?',
    operateWaiting: (title: string) => `What is behind this: ${title}?`,
    approveWaiting: (title: string) => `What should I approve first: ${title}?`,
    approveNone: 'Is there anything worth approving this week?',
    recommendFirst: 'What should we recommend the client change first this week?',
    recommendWaiting: (title: string) => `Explain this for the client: ${title}`,
    goalPace: (goal: string) => `Are we on pace for ${goal} this month?`,
    goalResults: 'Which result are my ads bringing most this month?',
    boardPortfolios: 'How should I group my campaigns into portfolios?',
    boardCreative: 'Which ad should I refresh first, and why?',
    boardOrganic: 'What should I post this week?',
    fallbackWeek: 'What changed in my accounts this week?',
  },
} satisfies Record<HomeBoardLanguage, Record<string, string | ((value: string) => string)>>;

type Questions = (typeof QUESTIONS)[HomeBoardLanguage];

function modeQuestions(reading: HomeBrandReading, q: Questions): AskSuggestion[] {
  const waiting = reading.opportunities.filter((opportunity) => opportunity.count > 0);
  switch (reading.mode) {
    case 'setup': {
      const [first] = reading.goal.suggested;
      return [
        { key: 'setup-start', question: q.setupStart },
        ...(first ? [{ key: 'setup-goal', question: q.setupGoal(first.label.toLowerCase()) }] : []),
        { key: 'setup-plan', question: q.setupPlan },
      ];
    }
    case 'fix':
      return [
        ...reading.issues.slice(0, 2).map((issue, index) => ({
          key: `fix-issue-${index}`,
          question: q.fixIssue(issue.title),
        })),
        { key: 'fix-blocking', question: q.fixBlocking },
      ];
    case 'operate':
      return [
        { key: 'operate-overnight', question: q.operateOvernight },
        ...waiting.slice(0, 1).map((opportunity) => ({
          key: 'operate-waiting',
          question: q.operateWaiting(opportunity.title),
        })),
      ];
    case 'approve':
      return waiting.length > 0
        ? waiting.slice(0, 2).map((opportunity, index) => ({
            key: `approve-waiting-${index}`,
            question: q.approveWaiting(opportunity.title),
          }))
        : [{ key: 'approve-none', question: q.approveNone }];
    case 'recommend':
      return [
        { key: 'recommend-first', question: q.recommendFirst },
        ...waiting.slice(0, 1).map((opportunity) => ({
          key: 'recommend-waiting',
          question: q.recommendWaiting(opportunity.title),
        })),
      ];
  }
}

function goalQuestion(reading: HomeBrandReading, q: Questions): AskSuggestion | null {
  if (reading.mode === 'setup') return null;
  const { goal } = reading;
  if (goal.source === 'team' || goal.source === 'business') {
    return { key: 'goal-pace', question: q.goalPace(goal.label.toLowerCase()) };
  }
  if (goal.source === 'results') {
    return { key: 'goal-results', question: q.goalResults };
  }
  return null;
}

function boardQuestions(
  reading: HomeBrandReading,
  board: HomeBoard,
  q: Questions,
): AskSuggestion[] {
  const out: AskSuggestion[] = [];
  if (reading.opportunities.some((opportunity) => opportunity.portfolioId === null)) {
    out.push({ key: 'board-portfolios', question: q.boardPortfolios });
  }
  const tiles = new Set(board.tiles.map((tile) => tile.id));
  if (tiles.has('creative')) {
    out.push({ key: 'board-creative', question: q.boardCreative });
  }
  if (tiles.has('organic')) {
    out.push({ key: 'board-organic', question: q.boardOrganic });
  }
  return out;
}

export function askSuggestions(reading: HomeBrandReading, board: HomeBoard): AskSuggestion[] {
  const q = QUESTIONS[reading.language];
  const goal = goalQuestion(reading, q);
  const candidates = [
    ...modeQuestions(reading, q),
    ...(goal ? [goal] : []),
    ...boardQuestions(reading, board, q),
    // A brand with no account has no week to ask about.
    ...(reading.mode === 'setup' ? [] : [{ key: 'fallback-week', question: q.fallbackWeek }]),
  ];
  const seen = new Set<string>();
  const unique = candidates.filter((candidate) => {
    if (seen.has(candidate.question)) return false;
    seen.add(candidate.question);
    return true;
  });
  return unique.slice(0, MAX_SUGGESTIONS);
}
