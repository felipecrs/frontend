import { describe, expect, it, vi } from "vitest";
import {
  readAppRoute,
  restoreAppRoute,
  routeToRestore,
  sanitizeAppRoute,
} from "../../../src/panels/app/app-route";

const INGRESS = "/api/hassio_ingress/token/";

describe("sanitizeAppRoute", () => {
  it("keeps a page of the app", () => {
    expect(
      sanitizeAppRoute({ path: "/cameras/front%20door", hash: "#/logs" })
    ).toEqual({ path: "/cameras/front%20door", hash: "#/logs" });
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
    expect(sanitizeAppRoute({ path: value, hash: `#${value}` })).toEqual({
      path: "",
      hash: "",
    });
  });

  it("drops the query inside a hash, as apps act on it", () => {
    expect(sanitizeAppRoute({ path: "/", hash: "#/logs?id=1" })).toEqual({
      path: "",
      hash: "#/logs",
    });
  });
});

describe("readAppRoute", () => {
  const location = { pathname: `${INGRESS}review`, hash: "#front" };

  it("keeps the path of an app known to route on it", () => {
    expect(readAppRoute(location, INGRESS, true)).toEqual({
      path: "/review",
      hash: "#front",
    });
  });

  it("only keeps the hash of any other app", () => {
    expect(readAppRoute(location, INGRESS, false)).toEqual({
      path: "",
      hash: "#front",
    });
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
        { pathname: `${INGRESS}/review`, hash: "" },
        `${INGRESS}/`,
        true
      )?.path
    ).toBe("/review");
  });

  it("ignores a page outside the app", () => {
    expect(
      readAppRoute({ pathname: "/config", hash: "" }, INGRESS, true)
    ).toBeUndefined();
  });
});

describe("routeToRestore", () => {
  const state = { appRoute: { addon: "one", path: "/review" } };

  it("takes the path the history entry remembers for this app", () => {
    expect(routeToRestore(state, "one", "#front")).toEqual({
      path: "/review",
      hash: "#front",
    });
  });

  it.each([null, {}, state])(
    "has no path without its own history entry: %o",
    (saved) => {
      expect(routeToRestore(saved, "two", "").path).toBe("");
    }
  );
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
    restoreAppRoute(app as unknown as Window, INGRESS, {
      path: "/review",
      hash: "",
    });
    expect(app.dispatchEvent.mock.calls[0][0].state).toEqual(expected);
  });

  it("takes the app's own router to the page", () => {
    const app = appWindow();
    restoreAppRoute(app as unknown as Window, INGRESS, {
      path: "/review",
      hash: "#/logs",
    });
    expect(app.history.replaceState).toHaveBeenCalledWith(
      null,
      "",
      `${INGRESS}review`
    );
    expect(app.dispatchEvent).toHaveBeenCalledOnce();
    expect(app.location.replace).toHaveBeenCalledWith(`${INGRESS}#/logs`);
  });

  it("never leaves the app's folder", () => {
    const app = appWindow();
    restoreAppRoute(app as unknown as Window, INGRESS, {
      path: "/../../api/restart",
      hash: "#/../x",
    });
    expect(app.history.replaceState).not.toHaveBeenCalled();
    expect(app.location.replace).not.toHaveBeenCalled();
  });
});
