import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getApiBaseUrl } from '@/lib/api/config';
import { claimsIdentityOf } from '@/lib/auth/claims';
import {
  backendConversationMessagesResponseSchema,
  backendConversationsListResponseSchema,
  createConversationSessionRequestSchema,
  createConversationSessionResponseSchema,
  type JainaConversationListQuery,
  jainaConversationListQuerySchema,
  jainaConversationListResponseSchema,
  jainaConversationUiListResponseSchema,
  mapConversationMessageRow,
  mapConversationSessionRow,
} from '@/lib/jaina/conversations';
import { createSupabaseServerClient } from '@/lib/supabase/server';

type AuthResult = { ok: true; accessToken: string } | { ok: false; response: NextResponse };

async function authorizeConversationRequest(): Promise<AuthResult> {
  const supabase = await createSupabaseServerClient();
  const user = await claimsIdentityOf(supabase);
  if (!user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (!accessToken) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }

  return { ok: true, accessToken };
}

function buildConversationListPaths() {
  const configuredPath = process.env.JAINA_CONVERSATIONS_API_PATH?.trim();
  const candidatePaths = [
    configuredPath && configuredPath.length > 0 ? configuredPath : null,
    '/api/agents/jaina/chat/conversations',
    '/api/agents/jaina/conversations',
  ].filter((path): path is string => Boolean(path));
  return Array.from(new Set(candidatePaths));
}

function buildConversationMessagesPaths(sessionId: string) {
  const encodedSessionId = encodeURIComponent(sessionId);
  return [
    `/api/agents/jaina/chat/conversations/${encodedSessionId}/messages`,
    `/api/agents/jaina/conversations/${encodedSessionId}/messages`,
  ];
}

/** What the Backend answers for `?shape=ui`. Structural only — the SDK owns the part union. */
const backendUiMessagesResponseSchema = z.object({
  messages: z.array(
    z
      .object({ id: z.string().min(1), role: z.string().min(1), parts: z.array(z.unknown()) })
      .passthrough(),
  ),
  nextCursor: z.string().nullable().optional(),
});

function normalizePath(path: string) {
  return path.startsWith('/') ? path : `/${path}`;
}

/** Markup in an error is a page some layer answered with (a firewall, a gateway), not words. */
const carriesMarkup = (text: string): boolean => /[<>]/.test(text);

async function readErrorMessage(response: Response, fallback: string) {
  const detail = await response.text().catch(() => fallback);
  if (!detail) return fallback;
  let message = detail;
  try {
    const parsed = JSON.parse(detail);
    if (parsed && typeof parsed === 'object' && 'error' in parsed) {
      const errorMessage = (parsed as { error?: unknown }).error;
      if (typeof errorMessage === 'string' && errorMessage.length > 0) {
        message = errorMessage;
      }
    }
  } catch {
    // Not JSON: the plain-text detail is the message.
  }
  // The firewall in front of the database answers a SQL-looking search with an HTML page, which
  // the Backend's message carried and this route forwarded as the error text
  // (PP-DT-C-jaina-search-wildcards-and-firewall-500). A page is never the error; the route's own
  // sentence is, and the status still says what kind of failure it was.
  return carriesMarkup(message) ? fallback : message;
}

type BackendFetchResult =
  | { ok: true; response: Response }
  | { ok: false; errorResponse: NextResponse };

async function fetchBackendWithFallback(input: {
  accessToken: string;
  method: 'GET' | 'POST';
  paths: string[];
  query?: string;
  body?: string;
  failureMessage: string;
}) {
  const baseUrl = getApiBaseUrl();
  const attempted: string[] = [];

  for (const path of input.paths) {
    const normalizedPath = normalizePath(path);
    const url = input.query
      ? `${baseUrl}${normalizedPath}?${input.query}`
      : `${baseUrl}${normalizedPath}`;
    attempted.push(url);

    const backendResponse = await fetch(url, {
      method: input.method,
      headers: {
        ...(input.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        Accept: 'application/json',
        Authorization: `Bearer ${input.accessToken}`,
      },
      ...(input.body ? { body: input.body } : {}),
      cache: 'no-store',
    });

    if (backendResponse.status === 404) {
      continue;
    }

    if (!backendResponse.ok) {
      const message = await readErrorMessage(backendResponse, input.failureMessage);
      return {
        ok: false,
        errorResponse: NextResponse.json(
          { error: message },
          { status: backendResponse.status || 500 },
        ),
      } satisfies BackendFetchResult;
    }

    return { ok: true, response: backendResponse } satisfies BackendFetchResult;
  }

  return {
    ok: false,
    errorResponse: NextResponse.json(
      {
        error: 'Conversation endpoint not available on backend.',
        attempted,
      },
      { status: 502 },
    ),
  } satisfies BackendFetchResult;
}

function buildListQueryString(query: JainaConversationListQuery) {
  const params = new URLSearchParams({
    brand_id: query.brandId,
    limit: String(query.limit),
  });
  if (query.adAccountId) {
    params.set('ad_account_id', query.adAccountId);
  }
  // Chat-history search/filters go to the Backend, which owns the trgm search
  // and tag containment — never filtered client-side off a truncated page.
  if (query.q) {
    params.set('q', query.q);
  }
  if (query.initiator) {
    params.set('initiator', query.initiator);
  }
  if (query.initiatorAgent) {
    params.set('initiator_agent', query.initiatorAgent);
  }
  if (query.tags) {
    params.set('tags', query.tags);
  }
  return params.toString();
}

function buildMessagesQueryString(query: JainaConversationListQuery) {
  const params = new URLSearchParams({
    brand_id: query.brandId,
    limit: String(query.messagesLimit),
  });
  if (query.adAccountId) {
    params.set('ad_account_id', query.adAccountId);
  }
  if (query.before) {
    params.set('before', query.before);
  }
  // Asking the Backend for the transcript already in `JainaUIMessage` shape. The at-rest to
  // parts mapping belongs beside the live one, or the two drift and a reloaded turn renders
  // differently from the turn the reader just watched.
  if (query.shape === 'ui') {
    params.set('shape', 'ui');
  }
  return params.toString();
}

export async function GET(request: Request) {
  const auth = await authorizeConversationRequest();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const parsedQuery = jainaConversationListQuerySchema.safeParse({
    brandId: searchParams.get('brandId') ?? searchParams.get('brand_id') ?? undefined,
    adAccountId: searchParams.get('adAccountId') ?? searchParams.get('ad_account_id') ?? undefined,
    sessionId: searchParams.get('sessionId') ?? searchParams.get('session_id') ?? undefined,
    limit:
      searchParams.get('limit') ??
      searchParams.get('sessionsLimit') ??
      searchParams.get('sessions_limit') ??
      undefined,
    messagesLimit:
      searchParams.get('messagesLimit') ?? searchParams.get('messages_limit') ?? undefined,
    q: searchParams.get('q') ?? undefined,
    initiator: searchParams.get('initiator') ?? undefined,
    initiatorAgent:
      searchParams.get('initiatorAgent') ?? searchParams.get('initiator_agent') ?? undefined,
    tags: searchParams.get('tags') ?? undefined,
    shape: searchParams.get('shape') ?? undefined,
  });

  if (!parsedQuery.success) {
    return NextResponse.json(
      { error: 'Invalid query parameters.', details: parsedQuery.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const sessionsResult = await fetchBackendWithFallback({
      accessToken: auth.accessToken,
      method: 'GET',
      paths: buildConversationListPaths(),
      query: buildListQueryString(parsedQuery.data),
      failureMessage: 'Failed to load conversations.',
    });
    if (!sessionsResult.ok) return sessionsResult.errorResponse;

    const sessionsPayload = await sessionsResult.response.json().catch(() => null);
    const parsedSessions = backendConversationsListResponseSchema.safeParse(sessionsPayload);
    if (!parsedSessions.success) {
      return NextResponse.json(
        { error: 'Invalid conversations response from backend.' },
        { status: 502 },
      );
    }

    const sessions = parsedSessions.data.sessions.map(mapConversationSessionRow);

    if (!parsedQuery.data.sessionId) {
      return NextResponse.json(jainaConversationListResponseSchema.parse({ sessions }));
    }

    const messagesResult = await fetchBackendWithFallback({
      accessToken: auth.accessToken,
      method: 'GET',
      paths: buildConversationMessagesPaths(parsedQuery.data.sessionId),
      query: buildMessagesQueryString(parsedQuery.data),
      failureMessage: 'Failed to load conversation messages.',
    });
    if (!messagesResult.ok) return messagesResult.errorResponse;

    const messagesPayload = await messagesResult.response.json().catch(() => null);

    if (parsedQuery.data.shape === 'ui') {
      // Passed through unmapped: these are already the SDK's messages. Mapping them here would
      // be a second at-rest projection living one hop away from the Backend's.
      // The Backend names the array `messages`, as it does for the legacy shape; only the
      // element type differs. Renamed to `uiMessages` downstream so a caller cannot read one
      // shape while believing it has the other.
      const parsedUi = backendUiMessagesResponseSchema.safeParse(messagesPayload);
      if (!parsedUi.success) {
        return NextResponse.json(
          { error: 'Invalid UI messages response from backend.' },
          { status: 502 },
        );
      }
      return NextResponse.json(
        jainaConversationUiListResponseSchema.parse({
          sessions,
          uiMessages: parsedUi.data.messages,
          nextCursor: parsedUi.data.nextCursor ?? null,
        }),
      );
    }

    const parsedMessages = backendConversationMessagesResponseSchema.safeParse(messagesPayload);
    if (!parsedMessages.success) {
      return NextResponse.json(
        { error: 'Invalid messages response from backend.' },
        { status: 502 },
      );
    }

    const messages = parsedMessages.data.messages.map(mapConversationMessageRow);
    return NextResponse.json(
      jainaConversationListResponseSchema.parse({
        sessions,
        messages,
        nextCursor: parsedMessages.data.nextCursor ?? null,
      }),
    );
  } catch (error) {
    console.error('Error loading Jaina conversations:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await authorizeConversationRequest();
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsedBody = createConversationSessionRequestSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: 'Invalid conversation create payload.', details: parsedBody.error.flatten() },
      { status: 400 },
    );
  }

  try {
    const createResult = await fetchBackendWithFallback({
      accessToken: auth.accessToken,
      method: 'POST',
      paths: buildConversationListPaths(),
      body: JSON.stringify(parsedBody.data),
      failureMessage: 'Failed to create conversation session.',
    });
    if (!createResult.ok) return createResult.errorResponse;

    const payload = await createResult.response.json().catch(() => null);
    const parsed = createConversationSessionResponseSchema.safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid create-session response from backend.' },
        { status: 502 },
      );
    }

    return NextResponse.json(parsed.data, { status: 201 });
  } catch (error) {
    console.error('Error creating Jaina conversation session:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
