/*
 * The tab that shows a decrypted file. PDFs, text, audio and video use the
 * browser's own viewer on a blob: address. Images are placed in the tab by the
 * app: the browser's image viewer relies on inline styles, which the Content
 * Security Policy doesn't allow. A click switches a large image between the
 * size of the window and its real size.
 */
const URL_LIFETIME = 60000;

function showImage(url, name, tab) {
  const { document } = tab;
  const image = document.createElement("img");
  let zoomed = false;

  function layout() {
    const limit = zoomed ? "none" : "100%";
    const fits = image.naturalWidth <= tab.innerWidth && image.naturalHeight <= tab.innerHeight;
    Object.assign(image.style, {
      maxWidth: limit,
      maxHeight: limit,
      cursor: zoomed ? "zoom-out" : fits ? "default" : "zoom-in",
    });
  }

  document.title = name;
  document.documentElement.style.height = "100%";
  Object.assign(document.body.style, { margin: "0", height: "100%", display: "flex", background: "#0e0e0e" });
  Object.assign(image.style, { margin: "auto", flexShrink: "0", background: "#e6e6e6" });
  image.alt = name;
  image.addEventListener("load", layout);
  image.addEventListener("click", () => {
    zoomed = !zoomed && image.style.cursor === "zoom-in";
    layout();
  });
  tab.addEventListener("resize", layout);
  layout();
  image.src = url;
  document.body.replaceChildren(image);
}

export function showInTab(blob, file, tab) {
  const url = URL.createObjectURL(new Blob([blob], { type: file.mimeType }));
  if (file.mimeType.startsWith("image/")) showImage(url, file.name, tab);
  else tab.location.href = url;
  setTimeout(() => URL.revokeObjectURL(url), URL_LIFETIME);
}
