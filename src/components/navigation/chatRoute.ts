// The chat's page. Jaina is only the engine's internal name; users see «Chat» (owner, 2026-12-31),
// so the page lives at /chat and every old /jaina link is sent here with its query intact (the
// thread, the prepared question, its platform and account, `new=1`).

/** The chat's page. */
export const CHAT_PATH = '/chat';

/** `?prompt=` on the chat page that opens it ready for a 3D model (the menu's Modelos 3D). */
export const CAD_PROMPT = 'cad';

type Params = Record<string, string | string[] | undefined>;

/** Where an old /jaina link lands: /chat, with every query param it carried, repeats included. */
export function chatRedirectHref(params: Params): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value]) query.append(key, one);
  }
  const search = query.toString();
  return search ? `${CHAT_PATH}?${search}` : CHAT_PATH;
}
