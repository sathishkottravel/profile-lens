/** A bracketed number in reply text, such as `[1]`. */
export const MARKER_PATTERN = /\[(\d+)\]/g;

/** Attribute on the element that holds a citation chip, set to its marker number. */
export const MARKER_HOST_ATTR = 'data-citation-marker';

/** Text inside these elements is never converted: code stays exactly as written. */
const SKIP = new Set(['CODE', 'PRE', 'SCRIPT', 'STYLE', 'TEXTAREA', 'A', 'BUTTON']);

export interface MarkerHost {
  host: HTMLElement;
  marker: number;
}

function skipped(node: Node, root: Node): boolean {
  for (let el = node.parentElement; el && el !== root; el = el.parentElement) {
    if (SKIP.has(el.tagName) || el.hasAttribute(MARKER_HOST_ATTR)) return true;
  }
  return false;
}

/**
 * Replaces each `[n]` in the text nodes under `root` whose `n` is one of `markers` with an empty
 * `<span data-citation-marker="n">`, to be filled with a citation chip. Works on DOM text nodes
 * only (never on HTML), skips code, links and existing chips, and leaves other numbers as text.
 * Returns the inserted hosts in document order.
 */
export function insertMarkerHosts(root: HTMLElement, markers: ReadonlySet<number>): MarkerHost[] {
  if (markers.size === 0) return [];
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text;
    if (text.data.includes('[') && !skipped(text, root)) texts.push(text);
  }

  const hosts: MarkerHost[] = [];
  for (const text of texts) {
    const data = text.data;
    const parts: (string | MarkerHost)[] = [];
    let last = 0;
    for (const match of data.matchAll(MARKER_PATTERN)) {
      const marker = Number(match[1]);
      if (!markers.has(marker)) continue;
      if (match.index > last) parts.push(data.slice(last, match.index));
      const host = doc.createElement('span');
      host.setAttribute(MARKER_HOST_ATTR, String(marker));
      parts.push({ host, marker });
      last = match.index + match[0].length;
    }
    if (!parts.length) continue;
    if (last < data.length) parts.push(data.slice(last));
    const fragment = doc.createDocumentFragment();
    for (const part of parts) {
      if (typeof part === 'string') fragment.append(part);
      else {
        fragment.append(part.host);
        hosts.push(part);
      }
    }
    text.replaceWith(fragment);
  }
  return hosts;
}
