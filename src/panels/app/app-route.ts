// An app's own page, shown in Home Assistant's address as
// /app/<slug>/<path>?app_query=<query>#<hash>. Anyone can write such an
// address, it can be guessed unlike an ingress URL, and an app may act on the
// request for a page. So a link only opens a path and query that this user has
// already seen in that app, as recorded from the app's frame.

export interface AppRoute {
  /** Path below the app's ingress URL, "" or starting with a slash */
  path: string;
  /** Without the question mark */
  query: string;
  hash: string;
}

// Traversal, protocol-relative parts and encoded separators
const UNSAFE = /\.\.|\/\/|\\|%2e|%2f|%5c/i;

export const sanitizeAppRoute = ({
  path,
  query,
  hash,
}: AppRoute): AppRoute => ({
  path: path === "/" || UNSAFE.test(path) ? "" : path,
  // A query belongs to its path
  query: UNSAFE.test(path) ? "" : query,
  hash: UNSAFE.test(hash) ? "" : hash.split("?")[0],
});

// The folder the app is served from. Its ingress URL can end in a file, or in
// two slashes as Frigate's does.
const appFolder = (ingressUrl: string) =>
  ingressUrl.replace(/[^/]*$/, "").replace(/\/+$/, "/");

// The app's current page. Path and query only count for an app that has put
// them in its address itself: a server-rendered one wouldn't show them restored.
export const readAppRoute = (
  location: Pick<Location, "pathname" | "search" | "hash">,
  ingressUrl: string,
  pathRouting: boolean
): AppRoute | undefined => {
  const folder = appFolder(ingressUrl);
  return location.pathname.startsWith(folder)
    ? sanitizeAppRoute({
        // An app can add its own slash below a folder, as Frigate's ends in one
        path: pathRouting
          ? `/${location.pathname.substring(folder.length).replace(/^\/+/, "")}`
          : "",
        query: pathRouting ? location.search.substring(1) : "",
        hash: location.hash,
      })
    : undefined;
};

const MAX_PAGES = 100;

const pagesKey = (userId: string, slug: string) => `appPages-${userId}-${slug}`;

// What a link has to match, "" for the start page
const pageOf = ({ path, query }: AppRoute) =>
  query ? `${path}?${query}` : path;

const loadPages = (key: string): string[] => {
  try {
    const pages = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(pages) ? pages : [];
  } catch (_err: any) {
    return [];
  }
};

export const rememberPage = (userId: string, slug: string, route: AppRoute) => {
  const key = pagesKey(userId, slug);
  const page = pageOf(route);
  const pages = loadPages(key);
  if (!page || pages[pages.length - 1] === page) {
    return;
  }
  // The latest visit goes last, so the cap drops the oldest
  const updated = [...pages.filter((other) => other !== page), page];
  try {
    localStorage.setItem(key, JSON.stringify(updated.slice(-MAX_PAGES)));
  } catch (_err: any) {
    // Blocked or full: a link to this page opens the start page
  }
};

// Of the page a link asks for, what the app may get: all of it once this user
// has seen it here, otherwise only the hash, which stays in the frame
export const allowedAppRoute = (
  userId: string | undefined,
  slug: string,
  route: AppRoute
): AppRoute => {
  const linked = sanitizeAppRoute(route);
  return userId && loadPages(pagesKey(userId, slug)).includes(pageOf(linked))
    ? linked
    : { ...linked, path: "", query: "" };
};

export const restoreAppRoute = (
  appWindow: Window,
  ingressUrl: string,
  route: AppRoute
) => {
  const { path, query, hash } = sanitizeAppRoute(route);
  const { history, location } = appWindow;
  if (path || query) {
    // The app's own history in its frame, not Home Assistant's
    // eslint-disable-next-line no-restricted-syntax
    history.replaceState(
      history.state,
      "",
      appFolder(ingressUrl) + path.substring(1) + (query && `?${query}`)
    );
    appWindow.dispatchEvent(
      new (appWindow as typeof window).PopStateEvent("popstate", {
        // Vue Router takes the event's state as its own, and would push from
        // the page that state names. Without one, it writes a new one.
        state: history.state?.current === undefined ? history.state : null,
      })
    );
  }
  if (hash) {
    // Only the hash differs, so this stays in the page and tells the app
    location.replace(location.pathname + location.search + hash);
  }
};
