import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  allowedAppRoute,
  readAppRoute,
  rememberPage,
  restoreAppRoute,
  sanitizeAppRoute,
} from "../../../src/panels/app/app-route";

const INGRESS = "/api/hassio_ingress/token/";

const route = (path: string, query = "", hash = "") => ({ path, query, hash });

describe("sanitizeAppRoute", () => {
  it("keeps a page of the app", () => {
    expect(
      sanitizeAppRoute(route("/cameras/front%20door", "zoom=1", "#/logs"))
    ).toEqual(route("/cameras/front%20door", "zoom=1", "#/logs"));
  });

  it.each([
    "/../../api/restart",
    "//evil.example",
    "/a//b",
    "/a\\b",
    "/%2e%2E/x",
    "/a%2Fb",
    "/a%5cb",
  ])("drops %s, which could lead elsewhere", (value) => {
    expect(sanitizeAppRoute(route(value, "a=1", `#${value}`))).toEqual(
      route("")
    );
  });

  it("drops the query inside a hash, as apps act on it", () => {
    expect(sanitizeAppRoute(route("/", "", "#/logs?id=1"))).toEqual(
      route("", "", "#/logs")
    );
  });
});

describe("readAppRoute", () => {
  const location = {
    pathname: `${INGRESS}review`,
    search: "?camera=front",
    hash: "#top",
  };

  it("keeps path and query of an app known to route on them", () => {
    expect(readAppRoute(location, INGRESS, true)).toEqual(
      route("/review", "camera=front", "#top")
    );
  });

  it("only keeps the hash of any other app", () => {
    expect(readAppRoute(location, INGRESS, false)).toEqual(
      route("", "", "#top")
    );
  });

  it.each([`${INGRESS}/`, `${INGRESS}index.html`])(
    "reads pages next to the ingress URL %s",
    (ingressUrl) => {
      expect(readAppRoute(location, ingressUrl, true)?.path).toBe("/review");
    }
  );

  it("reads a page the app put below its own slash", () => {
    expect(
      readAppRoute(
        { pathname: `${INGRESS}/review`, search: "", hash: "" },
        `${INGRESS}/`,
        true
      )?.path
    ).toBe("/review");
  });

  it("ignores a page outside the app", () => {
    expect(
      readAppRoute({ pathname: "/config", search: "", hash: "" }, INGRESS, true)
    ).toBeUndefined();
  });
});

describe("visited pages", () => {
  const stored = new Map<string, string>();

  beforeEach(() => {
    stored.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const opens = (path: string) =>
    allowedAppRoute("ann", "one", route(path)).path === path;

  it("opens only the exact pages this user saw in this app", () => {
    rememberPage("ann", "one", route("/review", "camera=front"));
    const link = route("/review", "camera=front", "#any");

    expect(allowedAppRoute("ann", "one", link)).toEqual(link);
    for (const [user, slug, other] of [
      ["ann", "one", route("/review", "", "#any")],
      ["ann", "one", route("/review", "camera=front&restart=1", "#any")],
      ["bob", "one", link],
      ["ann", "two", link],
      [undefined, "one", link],
    ] as const) {
      expect(allowedAppRoute(user, slug, other)).toEqual(route("", "", "#any"));
    }
  });

  it("keeps the 100 most recent pages", () => {
    for (let i = 0; i < 100; i++) {
      rememberPage("ann", "one", route(`/${i}`));
    }
    // Seen again, so it's no longer the oldest
    rememberPage("ann", "one", route("/0"));
    rememberPage("ann", "one", route("/new"));

    expect(opens("/0")).toBe(true);
    expect(opens("/new")).toBe(true);
    expect(opens("/1")).toBe(false);
  });

  it("does not record the start page", () => {
    rememberPage("ann", "one", route(""));

    expect([...stored]).toEqual([]);
  });

  it("knows no page when storage is blocked", () => {
    const blocked = () => {
      throw new Error("SecurityError");
    };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });

    rememberPage("ann", "one", route("/review"));

    expect(opens("/review")).toBe(false);
  });
});

describe("restoreAppRoute", () => {
  const appWindow = (state: unknown = null) => ({
    history: { state, replaceState: vi.fn() },
    location: { pathname: INGRESS, search: "", replace: vi.fn() },
    dispatchEvent: vi.fn(),
    // Node has no PopStateEvent
    PopStateEvent: class extends Event {
      state: unknown;

      constructor(type: string, init: { state: unknown }) {
        super(type);
        this.state = init.state;
      }
    },
  });

  it.each([
    [{ idx: 0 }, { idx: 0 }],
    [{ current: "/", position: 1 }, null],
  ])("tells the app's router with state %o", (state, expected) => {
    const app = appWindow(state);
    restoreAppRoute(app as unknown as Window, INGRESS, route("/review"));
    expect(app.dispatchEvent.mock.calls[0][0].state).toEqual(expected);
  });

  it("takes the app's own router to the page", () => {
    const app = appWindow();
    restoreAppRoute(
      app as unknown as Window,
      INGRESS,
      route("/review", "camera=front", "#/logs")
    );
    expect(app.history.replaceState).toHaveBeenCalledWith(
      null,
      "",
      `${INGRESS}review?camera=front`
    );
    expect(app.dispatchEvent).toHaveBeenCalledOnce();
    expect(app.location.replace).toHaveBeenCalledWith(`${INGRESS}#/logs`);
  });

  it("restores a query on the start page", () => {
    const app = appWindow();
    restoreAppRoute(app as unknown as Window, INGRESS, route("", "tab=2"));
    expect(app.history.replaceState).toHaveBeenCalledWith(
      null,
      "",
      `${INGRESS}?tab=2`
    );
  });

  it("never leaves the app's folder", () => {
    const app = appWindow();
    restoreAppRoute(
      app as unknown as Window,
      INGRESS,
      route("/../../api/restart", "", "#/../x")
    );
    expect(app.history.replaceState).not.toHaveBeenCalled();
    expect(app.location.replace).not.toHaveBeenCalled();
  });
});
