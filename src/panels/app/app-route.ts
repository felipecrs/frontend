// An app's own page, shown in Home Assistant's address as
// /app/<slug>/<path>#<hash>. Anyone can write such an address, and unlike the
// ingress URL it can be guessed. Its path is therefore never given to the app:
// once in the app's frame, the next reload would send it to the app's server.
// A path only comes back from the history entry, which the app's own navigation
// wrote and a link can't. Queries are left out, as apps act on them.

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

// The app's current page. The path only counts for an app that has put paths in
// its address itself: a server-rendered one wouldn't show a restored path.
export const readAppRoute = (
  location: Pick<Location, "pathname" | "hash">,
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
        hash: location.hash,
      })
    : undefined;
};

// What a history entry of Home Assistant remembers about the app it showed
export interface AppRouteState {
  appRoute?: { addon: string; path: string };
}

// A link can choose the hash, which stays in the page, but not the path
export const routeToRestore = (
  state: AppRouteState | null | undefined,
  addon: string,
  hash: string
): AppRoute => ({
  path: state?.appRoute?.addon === addon ? state.appRoute.path : "",
  hash,
});

export const restoreAppRoute = (
  appWindow: Window,
  ingressUrl: string,
  route: AppRoute
) => {
  const { path, hash } = sanitizeAppRoute(route);
  const { history, location } = appWindow;
  if (path) {
    // The app's own history in its frame, not Home Assistant's
    // eslint-disable-next-line no-restricted-syntax
    history.replaceState(
      history.state,
      "",
      appFolder(ingressUrl) + path.substring(1)
    );
    appWindow.dispatchEvent(
      new (appWindow as typeof window).PopStateEvent("popstate", {
        // Vue Router keeps its page in the state, and reads the address only
        // without one
        state: history.state?.current === undefined ? history.state : null,
      })
    );
  }
  if (hash) {
    // Only the hash differs, so this stays in the page and tells the app
    location.replace(location.pathname + location.search + hash);
  }
};
