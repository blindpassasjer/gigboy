/** The editor's HTML as plain text, for a .txt file: lists keep their bullets, links their address. */
export function richTextToPlain(html: string): string {
  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? '').replace(/\s+/g, ' ');
    if (!(node instanceof Element)) return '';
    if (node.tagName === 'BR') return '\n';
    const text = [...node.childNodes].map(inline).join('');
    if (node.tagName !== 'A') return text;
    const href = (node.getAttribute('href') ?? '').replace(/^mailto:/i, '');
    return !href || href.replace(/^https?:\/\//i, '').replace(/\/$/, '') === text.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '')
      ? text
      : `${text} (${href})`;
  };
  const list = (element: Element, indent: string): string => [...element.children].map((item, index) => {
    const marker = element.tagName === 'OL' ? `${index + 1}. ` : '- ';
    const inner = `${indent}${' '.repeat(marker.length)}`;
    const parts = [...item.childNodes].map((child) => (
      child instanceof Element && /^(UL|OL)$/.test(child.tagName) ? `\n${list(child, inner)}` : inline(child)
    ));
    return `${indent}${marker}${parts.join('').trim()}`;
  }).join('\n');

  const body = new DOMParser().parseFromString(html, 'text/html').body;
  return [...body.childNodes].map((node) => {
    if (node instanceof Element && /^(UL|OL)$/.test(node.tagName)) return list(node, '');
    if (node instanceof Element && node.tagName === 'HR') return '---';
    if (node instanceof Element && node.tagName === 'BLOCKQUOTE') return [...node.children].map((child) => inline(child).trim()).join('\n');
    return inline(node).trim();
  }).filter(Boolean).join('\n\n');
}
