// A PICTURE OF A DRAWN CARD, for sharing (the owner's pick, Jan 2 2027: a
// student who finishes a day of the climb can send that day's card to
// Telegram or Instagram). Runs in the browser only.
//
// The cards are <svg> drawn in code. To make a PNG the svg is written out as a
// file, drawn onto a canvas and read back. Two things do not survive that trip
// on their own, and both are handled here:
//
// 1. CSS variables. The card's text asks for var(--font-unbounded); inside a
//    standalone picture no variable exists, so each var() is replaced by the
//    font names it stands for on this page.
// 2. The fonts themselves. A picture drawn from an svg may not load fonts from
//    the page, so the page's own Unbounded and Onest files are fetched (same
//    site, already cached) and put inside the svg. If that fails the card is
//    still made, with the phone's own font.

const FONT_VARS = ["--font-unbounded", "--font-onest"];

function resolvedFontVars(el: Element): Record<string, string> {
  // Read where the card stands: next/font sets the font names on <body>.
  const style = getComputedStyle(el);
  const out: Record<string, string> = {};
  for (const name of FONT_VARS) {
    const value = style.getPropertyValue(name).trim();
    if (value) out[name] = value;
  }
  return out;
}

function familiesOf(stack: string): string[] {
  return stack
    .split(",")
    .map((f) => f.trim().replace(/^['"]|['"]$/g, ""))
    .filter((f) => f && !/^(sans-serif|serif|system-ui|monospace)$/i.test(f));
}

async function toDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

// The @font-face rules of this page for the given families, with their files
// inlined. Cross-site stylesheets cannot be read and are skipped.
async function embeddedFontCss(families: string[]): Promise<string> {
  const wanted = new Set(families.map((f) => f.toLowerCase()));
  const rules: CSSFontFaceRule[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let list: CSSRuleList;
    try {
      list = sheet.cssRules;
    } catch {
      continue;
    }
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSFontFaceRule) {
        const family = rule.style.getPropertyValue("font-family").trim().replace(/^['"]|['"]$/g, "");
        if (wanted.has(family.toLowerCase())) rules.push(rule);
      }
    }
  }
  const parts = await Promise.all(
    rules.map(async (rule) => {
      const src = rule.style.getPropertyValue("src");
      const match = /url\(["']?([^"')]+)["']?\)/.exec(src);
      if (!match) return "";
      const base = rule.parentStyleSheet?.href ?? location.href;
      const data = await toDataUrl(new URL(match[1], base).href);
      if (!data) return "";
      return rule.cssText.replace(match[0], `url("${data}")`);
    })
  );
  return parts.filter(Boolean).join("\n");
}

// The svg as a PNG file, `width` pixels wide.
export async function svgToPng(svg: SVGSVGElement, width: number, fileName: string): Promise<File | null> {
  const vars = resolvedFontVars(svg);
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const box = svg.viewBox.baseVal;
  const height = Math.round((width * box.height) / box.width);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  clone.removeAttribute("class");

  let markup = new XMLSerializer().serializeToString(clone);
  for (const [name, value] of Object.entries(vars)) {
    markup = markup.split(`var(${name})`).join(value.replace(/"/g, "'"));
  }
  const fontCss = await embeddedFontCss(Object.values(vars).flatMap(familiesOf));
  if (fontCss) {
    markup = markup.replace(/^<svg([^>]*)>/, `<svg$1><style>${fontCss.replace(/</g, "\\3c ")}</style>`);
  }

  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("card image"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    return blob ? new File([blob], fileName, { type: "image/png" }) : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Hands the picture to the phone's own share sheet (Telegram, Instagram, ...)
// where it can take a file; anywhere else the picture is saved.
export async function sharePicture(file: File, text: string): Promise<"shared" | "saved" | "cancelled"> {
  const data = { files: [file], text };
  if (typeof navigator.canShare === "function" && navigator.canShare(data)) {
    try {
      await navigator.share(data);
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "saved";
}
