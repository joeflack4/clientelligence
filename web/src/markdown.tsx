import type { ReactNode } from 'react';

// A small markdown subset rendered straight to React elements. No HTML is ever parsed,
// so anything in the text is shown as text.

const INLINE = /(`[^`\n]+`)|\[([^\]\n]+)\]\(([^()\s]+)\)|(\*\*[^*\n]+(?:\*[^*\n]+)*\*\*)|(\*[^*\s\n][^*\n]*\*)|((?<![A-Za-z0-9])_[^_\n]+_(?![A-Za-z0-9]))|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

const link = (href: string, children: ReactNode, key: number) => (
  <a key={key} href={href} target="_blank" rel="noopener noreferrer">{children}</a>
);

function inline(text: string, depth = 0): ReactNode[] {
  if (depth > 3) return [text];
  const out: ReactNode[] = [];
  let last = 0;
  let key = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [all, code, label, href, bold, star, under, bare] = m;
    if (code) out.push(<code key={key++}>{code.slice(1, -1)}</code>);
    else if (label && href) out.push(/^https?:\/\//i.test(href) ? link(href, inline(label, depth + 1), key++) : all);
    else if (bold) out.push(<strong key={key++}>{inline(bold.slice(2, -2), depth + 1)}</strong>);
    else if (star || under) out.push(<em key={key++}>{inline((star ?? under)!.slice(1, -1), depth + 1)}</em>);
    else if (bare) out.push(link(bare, bare, key++));
    last = m.index + all.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const HEADING = /^(#{1,6})\s+(.*)$/;

export function Markdown({ text, className = '' }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const key = i;
    if (!line.trim()) { i++; continue; }
    if (line.startsWith('```')) {
      const code: string[] = [];
      for (i++; i < lines.length && !lines[i]!.startsWith('```'); i++) code.push(lines[i]!);
      i++;
      blocks.push(<pre key={key}><code>{code.join('\n')}</code></pre>);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const Tag = `h${Math.min(6, heading[1]!.length + 2)}` as 'h3';
      blocks.push(<Tag key={key}>{inline(heading[2]!)}</Tag>);
      i++;
      continue;
    }
    if (line.startsWith('>')) {
      const quoted: string[] = [];
      for (; i < lines.length && lines[i]!.startsWith('>'); i++) quoted.push(lines[i]!.replace(/^>\s?/, ''));
      blocks.push(<blockquote key={key}>{inline(quoted.join(' '))}</blockquote>);
      continue;
    }
    const first = ITEM.exec(line);
    if (first) {
      const ordered = /\d/.test(first[2]!);
      const items: { depth: number; text: string }[] = [];
      for (; i < lines.length; i++) {
        const m = ITEM.exec(lines[i]!);
        if (m) items.push({ depth: Math.min(3, Math.floor(m[1]!.length / 2)), text: m[3]! });
        else if (/^\s+\S/.test(lines[i]!)) items[items.length - 1]!.text += ` ${lines[i]!.trim()}`;
        else break;
      }
      const List = ordered ? 'ol' : 'ul';
      blocks.push(
        <List key={key}>
          {items.map((it, n) => <li key={n} className={it.depth ? `depth-${it.depth}` : undefined}>{inline(it.text)}</li>)}
        </List>,
      );
      continue;
    }
    const para: string[] = [];
    for (; i < lines.length && lines[i]!.trim() && !HEADING.test(lines[i]!) && !ITEM.test(lines[i]!) && !lines[i]!.startsWith('```') && !lines[i]!.startsWith('>'); i++) para.push(lines[i]!);
    blocks.push(<p key={key}>{inline(para.join(' '))}</p>);
  }
  return <div className={`md ${className}`}>{blocks}</div>;
}
