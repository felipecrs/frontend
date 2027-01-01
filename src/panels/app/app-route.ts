// An app's own page, shown in Home Assistant's address as
// /app/<slug>/<path>#<hash>. Anyone can write such an address, and unlike the
// ingress URL it can be guessed. So it is never loaded from the app's server:
// the app loads as always, and its own router is then taken there. Queries are
// left out, as apps act on them.

export interface AppRoute {
  /** Path below the app's ingress URL, "" or starting with a slash */
  path: string;
  hash: string;
}

// Traversal, protocol-relative parts and encoded separators
const UNSAFE = /\.\.|\/\/|\\|%2e|%2f|%5c/i;

export const sanitizeAppRoute = ({ path, hash }: AppRoute): AppRoute => ({
  path: path === "/" || UNSAFE.test(path) ? "" : path,
  hash: UNSAFE.test(hash) ? "" : hash.split("?")[0],
});

// The folder the app is served from. Its ingress URL can end in a file, or in
// two slashes as Frigate's does.
const appFolder = (ingressUrl: string) =>
  ingressUrl.replace(/[^/]*$/, "").replace(/\/+$/, "/");

// The app's current page. The path only counts for apps known to route on it,
// see restoreAppRoute.
export const readAppRoute = (
  location: Pick<Location, "pathname" | "hash">,
  ingressUrl: string,
  pathRouting: boolean
): AppRoute | undefined => {
  const folder = appFolder(ingressUrl);
  return location.pathname.startsWith(folder)
    ? sanitizeAppRoute({
        path: pathRouting
          ? `/${location.pathname.substring(folder.length)}`
          : "",
        hash: location.hash,
      })
    : undefined;
};

// A path is only given to an app that has put paths in its address itself. For
// any other app, the relative requests it sends next would reach its server
// below a path that the link chose.
export const restoreAppRoute = (
  appWindow: Window,
  ingressUrl: string,
  { path, hash }: AppRoute,
  pathRouting: boolean
) => {
  const { history, location } = appWindow;
  if (path && pathRouting) {
    // The app's own history in its frame, not Home Assistant's
    // eslint-disable-next-line no-restricted-syntax
    history.replaceState(
      history.state,
      "",
      appFolder(ingressUrl) + path.substring(1)
    );
    appWindow.dispatchEvent(
      new (appWindow as typeof window).PopStateEvent("popstate", {
        state: history.state,
      })
    );
  }
  if (hash) {
    // Only the hash differs, so this stays in the page and tells the app
    location.replace(location.pathname + location.search + hash);
  }
};

const pathRoutingKey = (slug: string) => `appPathRouting-${slug}`;

export const loadPathRouting = (slug: string): boolean => {
  try {
    return localStorage.getItem(pathRoutingKey(slug)) !== null;
  } catch (_err: any) {
    return false;
  }
};

export const storePathRouting = (slug: string) => {
  try {
    localStorage.setItem(pathRoutingKey(slug), "1");
  } catch (_err: any) {
    // Blocked or full: paths are then only restored until the page is left
  }
};
