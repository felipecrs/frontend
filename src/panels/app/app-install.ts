import { loadImage } from "../../common/dom/load-image";
import { supervisorUrl } from "../../data/hassio/common";

// App icons are mostly 128 px, too small for a browser to offer an install, so
// draw them at the sizes it wants
const drawIcon = (image: HTMLImageElement, size: number, fill?: string) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d")!;
  if (fill) {
    context.fillStyle = fill;
    context.fillRect(0, 0, size, size);
  }
  context.drawImage(image, 0, 0, size, size);
  return canvas.toDataURL();
};

// Lets the tab be installed as the app: until the returned function is called,
// the page names the app's title, icon and start page as its own, in place of
// Home Assistant's.
export const offerAppInstall = (slug: string, name: string): (() => void) => {
  const undo: (() => void)[] = [];
  let withdrawn = false;

  const replace = (selector: string, attribute: string, value: string) => {
    const element = document.head.querySelector(selector);
    const before = element?.getAttribute(attribute);
    if (element && typeof before === "string") {
      element.setAttribute(attribute, value);
      undo.push(() => element.setAttribute(attribute, before));
    }
  };

  loadImage(supervisorUrl(`addons/${slug}/icon`), "anonymous").then((image) => {
    if (withdrawn) {
      return;
    }
    const start = `${location.origin}/app/${slug}`;
    const manifest = {
      name,
      display: "standalone",
      start_url: `${start}?kiosk=1`,
      scope: start,
      // An app without an icon gets Home Assistant's
      icons: [192, 512].map((size) => ({
        src: image
          ? drawIcon(image, size)
          : `${location.origin}/static/icons/favicon-${size}x${size}.png`,
        sizes: `${size}x${size}`,
        type: "image/png",
      })),
    };
    replace(
      'link[rel="manifest"]',
      "href",
      `data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest))}`
    );
    // Safari prefers these to the manifest, and shows transparency as black
    replace('meta[name="apple-mobile-web-app-title"]', "content", name);
    if (image) {
      replace(
        'link[rel="apple-touch-icon"]',
        "href",
        drawIcon(image, 180, "white")
      );
    }
  });

  return () => {
    withdrawn = true;
    undo.splice(0).forEach((restore) => restore());
  };
};
