import type { QueryParamConfig } from "./query-params";

// `?kiosk=1` opens an app panel without the sidebar and header
export const appPanelQueryParamConfig = {
  boolean: [{ key: "kiosk", trueValue: "1" }],
} as const satisfies QueryParamConfig;

// The query of the app's own page, kept apart from Home Assistant's params
export const appPageQueryParamConfig = {
  string: ["app_query"],
} as const satisfies QueryParamConfig;
