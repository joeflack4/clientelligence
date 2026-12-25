import type { z } from 'zod';
import type { ImportResult } from '../../shared/types';
import { badRequest } from '../http/errors';
import type { importBundle } from '../http/validate';
import type { Ctx } from './common';
import { insertItem } from './items';
import { createLink } from './links';
import { ingest } from './sources';

/** Loads a whole investigation at once. Run it in a transaction: any bad part refuses the lot. */
export async function importInto(ctx: Ctx, clientId: string, bundle: z.infer<typeof importBundle>): Promise<ImportResult> {
  const { sources = [], items = [], links = [] } = bundle;
  const refs: Record<string, string> = Object.create(null);
  const named = [...sources, ...items].flatMap((x) => (x.ref ? [x.ref] : []));
  const names = new Set(named);
  if (names.size !== named.length) throw badRequest('Each ref may be used only once.');
  const id = (value: string | undefined) => (value === undefined ? undefined : (refs[value] ?? value));
  const result: ImportResult = { sources: 0, duplicates: 0, items: 0, links: 0, refs };

  // A parent may come after its child in the list, so take whatever is ready until nothing is left.
  let waiting = sources;
  while (waiting.length) {
    const later: typeof sources = [];
    for (const source of waiting) {
      const { ref, parent_ref, ...fields } = source;
      const parent = parent_ref ?? fields.parent_id;
      if (parent_ref && !names.has(parent_ref)) throw badRequest(`Unknown parent_ref "${parent_ref}".`);
      if (parent && names.has(parent) && !refs[parent]) {
        later.push(source);
        continue;
      }
      const made = await ingest(ctx, clientId, { ...fields, parent_id: id(parent) });
      if (ref) refs[ref] = made.source.id;
      result[made.duplicate ? 'duplicates' : 'sources']++;
    }
    if (later.length === waiting.length) throw badRequest('Sources name each other as parents in a circle, or a parent is not a source.');
    waiting = later;
  }

  for (const { ref, ...item } of items) {
    const made = await insertItem(ctx, clientId, item);
    if (ref) refs[ref] = made;
    result.items++;
  }

  for (const { from, ...link } of links) {
    await createLink(ctx, clientId, id(from)!, { ...link, to_item: id(link.to_item), to_source: id(link.to_source) });
    result.links++;
  }
  return result;
}
