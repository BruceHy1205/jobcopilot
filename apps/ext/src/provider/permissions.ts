/**
 * Host access for the user's chosen model endpoint.
 *
 * Extension pages are subject to CORS, and model APIs do not send
 * `Access-Control-Allow-Origin` for `chrome-extension://` origins, so a host permission
 * is required for the request to leave at all. The endpoint is whatever the user typed,
 * which rules out declaring it up front — hence `optional_host_permissions` plus a
 * runtime grant.
 *
 * The permission prompt naming the user's own endpoint is also the honest version of
 * this ask: the extension gets access to that one host and nothing else.
 */

export function originPatternOf(baseUrl: string): string | null {
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return `${url.protocol}//${url.host}/*`;
  } catch {
    return null;
  }
}

export async function hasEndpointPermission(baseUrl: string): Promise<boolean> {
  const pattern = originPatternOf(baseUrl);
  if (!pattern) return false;
  return chrome.permissions.contains({ origins: [pattern] });
}

/** Must be called from a user gesture — Chrome rejects the request otherwise. */
export async function requestEndpointPermission(baseUrl: string): Promise<boolean> {
  const pattern = originPatternOf(baseUrl);
  if (!pattern) return false;
  return chrome.permissions.request({ origins: [pattern] });
}

export async function revokeEndpointPermission(baseUrl: string): Promise<void> {
  const pattern = originPatternOf(baseUrl);
  if (!pattern) return;
  await chrome.permissions.remove({ origins: [pattern] });
}
