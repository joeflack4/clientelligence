import type { ItemDetail, LinkView } from '../../shared/types.ts';
import { words } from './format.ts';
import { TYPE_META } from './meta.ts';

export const evidenceOf = (item: ItemDetail) => item.links_out.filter((l) => l.rel === 'evidence');

const evidenceLine = (l: LinkView) => {
  const from = l.to_source
    ? `source "${l.to_source.title}" (id ${l.to_source.id})`
    : l.to_item
      ? `${words(l.to_item.type)} "${l.to_item.title}" (id ${l.to_item.id})`
      : 'unknown';
  return `- ${l.quote ? `"${l.quote}"\n  from ` : ''}${from}${l.locator ? `, ${l.locator}` : ''}`;
};

/** A ready prompt for an agent: what the item is, what supports it and how to report back. */
export function agentBrief(item: ItemDetail): string {
  const slug = item.client.slug;
  const evidence = evidenceOf(item);
  return [
    `You are working on ${/^[aeiou]/i.test(item.type) ? 'an' : 'a'} ${TYPE_META[item.type].one.toLowerCase()} for the client "${item.client.name}" (Clientelligence client "${slug}").`,
    '',
    `# ${item.title}`,
    `Item id: ${item.id} · status: ${words(item.status)}`,
    '',
    item.body.trim() || '(no details written yet)',
    '',
    '## Evidence',
    evidence.length ? evidence.map(evidenceLine).join('\n') : '(none linked yet)',
    '',
    '## Reading more and reporting back (the `ci` command line)',
    `ci item ${item.id}`,
    'ci source <sourceId> --raw',
    `ci update-item ${item.id} --status <status>`,
    `ci add-item ${slug} --type fact --title "…" --body "…" --evidence <sourceId>:"exact quote"`,
  ].join('\n');
}

export function issueUrl(repo: string, item: ItemDetail, pageUrl: string): string {
  const evidence = evidenceOf(item);
  const tail = `\n\n---\nFrom Clientelligence: ${pageUrl}`;
  const main = [
    item.body.trim(),
    evidence.length ? `## Evidence\n${evidence.map(evidenceLine).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  // GitHub refuses very long addresses.
  const build = (body: string) =>
    `https://github.com/${repo}/issues/new?title=${encodeURIComponent(item.title)}&body=${encodeURIComponent(body + tail)}`;
  let cut = main.slice(0, 5000);
  while (build(cut).length > 7500 && cut.length > 200) cut = cut.slice(0, Math.floor(cut.length * 0.8));
  return build(cut.length < main.length ? `${cut.replace(/[\uD800-\uDBFF]$/, '')}…` : cut);
}
