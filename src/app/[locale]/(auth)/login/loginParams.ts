import { buildInviteCallbackPath } from '@/lib/invites/urls';

const ERROR_MESSAGES = {
  auth_callback_failed: 'callbackFailed',
  link_used: 'linkUsed',
  link_other_browser: 'linkOtherBrowser',
  unexpected_error: 'unexpectedError',
} as const;

export type LoginErrorKey = (typeof ERROR_MESSAGES)[keyof typeof ERROR_MESSAGES];

export type LoginParams = {
  /** Where to go after sign-in; undefined sends the person to the default page. */
  redirectTo?: string;
  /** The `auth` message explaining why a callback sent them back here. */
  errorKey?: LoginErrorKey;
};

// A path on this origin only. Browsers read a backslash as a slash, so `/\\host` leaves the site
// exactly as `//host` does.
function safeRedirectPath(path: string | null): string | undefined {
  return path && /^\/(?![/\\])/.test(path) ? path : undefined;
}

export function readLoginParams(search: string): LoginParams {
  const params = new URLSearchParams(search);
  const token = params.get('token');
  const brand = params.get('brand');
  const error = params.get('error');
  return {
    redirectTo:
      token && brand
        ? buildInviteCallbackPath(token, brand)
        : safeRedirectPath(params.get('redirectTo')),
    errorKey:
      error && Object.hasOwn(ERROR_MESSAGES, error)
        ? ERROR_MESSAGES[error as keyof typeof ERROR_MESSAGES]
        : undefined,
  };
}
