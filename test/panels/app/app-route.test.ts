import { describe, expect, it, vi } from "vitest";
import {
  readAppRoute,
  restoreAppRoute,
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

  it("ignores a page outside the app", () => {
    expect(
      readAppRoute({ pathname: "/config", hash: "" }, INGRESS, true)
    ).toBeUndefined();
  });
});

describe("restoreAppRoute", () => {
  const appWindow = () => ({
    history: { state: null, replaceState: vi.fn() },
    location: { pathname: INGRESS, search: "", replace: vi.fn() },
    dispatchEvent: vi.fn(),
    // Node has no PopStateEvent
    PopStateEvent: Event,
  });

  it("takes a routing app's own router to the page", () => {
    const app = appWindow();
    restoreAppRoute(
      app as unknown as Window,
      INGRESS,
      { path: "/review", hash: "" },
      true
    );
    expect(app.history.replaceState).toHaveBeenCalledWith(
      null,
      "",
      `${INGRESS}review`
    );
    expect(app.dispatchEvent).toHaveBeenCalledOnce();
    expect(app.location.replace).not.toHaveBeenCalled();
  });

  it("gives no path to an app not known to route on paths", () => {
    const app = appWindow();
    restoreAppRoute(
      app as unknown as Window,
      INGRESS,
      { path: "/review", hash: "#/logs" },
      false
    );
    expect(app.history.replaceState).not.toHaveBeenCalled();
    expect(app.location.replace).toHaveBeenCalledWith(`${INGRESS}#/logs`);
  });
});
