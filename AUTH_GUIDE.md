# Signing in, brands and people

How a session starts, how a page learns which brand is open, and how a team changes. Rules that come
from past mistakes live in the monorepo's `docs/engineering-rules.md`.

## A session

| Way in | Code |
|---|---|
| Password, email code, magic link request, Google | `src/lib/auth/actions.ts`, called by `src/hooks/useAuth.ts` |
| The emailed link | `/auth/confirm` (`src/app/auth/confirm/route.ts`) |
| Google's return | `/auth/callback` (`src/lib/auth/callback-handler.ts`) |
| An invite's link | `/invite/callback` (`src/app/invite/callback/route.ts`) |
| Staff opening a customer's account | `/auth/impersonate` (`src/app/auth/impersonate/route.ts`) |

- A sign-in action redirects by itself. The browser does not wait for an answer and then navigate.
- Every way in except impersonation calls `startOwnSession`, which clears the impersonation marker.
- Impersonation sets an http-only marker naming the customer. While it is set, "Sign out of all
  devices" refuses, because it would end the customer's own sessions.
- Who is asking comes from `src/lib/auth/claims.ts`. It checks the token's signature here, without a
  request to Supabase Auth. Do not call `auth.getUser()` to learn an id or an email.
- `src/proxy.ts` sends a signed-out visitor to `/login` and keeps the address they asked for. A new
  signed-in area is added to `PROTECTED_SEGMENTS` in `src/proxy-config.ts`.

## The open brand

`getActiveBrandContext` (`src/lib/brands/active-brand-context.ts`) makes one database call,
`brand_profiles.app_shell()`. It returns the person's brands, waiting invites, the active brand and
what that brand may open. Add a field there before adding a second call to the layout.

Switching brand is one write (`setActiveBrandPreference`) and one refresh of the open page. An action
that changes one person's view calls `refresh()`. `revalidatePath('/', 'layout')` empties the server
cache for everybody.

## The team

Invites, roles, removals and report recipients go through the `brand_invite` edge function, called
only from `callBrandInvite` (`src/lib/invites/brandInvite.server.ts`). The database decides who may do
what, in one transaction. The web app never writes `permissions` or `invites`.

An invite waits until its address is confirmed. A person who signed in with a password sees
`ConfirmInviteEmail` on `/onboarding` and joins from the link they are sent.

## Checking a change

| Command | Proves |
|---|---|
| `bun run auth:roundtrips:e2e:bench` | The real app in Chrome: what each step asks of Supabase, and where it lands |
| `bun run auth:magic-link:e2e:bench` | The emailed link and code, through the local mailbox |
| `bun run auth:access:e2e:bench` (Backend) | Who can get into a brand and who can change its team |

All three need the local Supabase stack. The last one also needs `deno`.
