// Demo data. Harbor Lane Bakery, its people and everything about it are made up.
import type { ImportBundle } from '../../shared/types';
import type { Queryable } from '../db';
import { importBundle } from '../http/validate';
import { importInto } from '../store/bundle';
import { createClient } from '../store/clients';

export const DEMO_SLUG = 'demo-bakery';

type Bundle = Required<ImportBundle>;
type Source = Bundle['sources'][number];
type Item = Bundle['items'][number];
type Link = Bundle['links'][number];

const lines = (...all: string[]) => all.join('\n');

const sources: Source[] = [
  {
    ref: 'email-intro', kind: 'email', title: 'Could you look at our ordering mess?', origin: 'sent to Joe',
    author: 'Rosa Marin <rosa@harborlane.example.com>', authored_at: '2026-03-02T09:14:00Z', sensitivity: 'confidential',
    uri: 'gmail://thread/demo-intro',
    content_text: lines(
      'Hi Joe,', '',
      'I run Harbor Lane Bakery. We have two shops and a growing wholesale side, mostly cafés.',
      'Wholesale orders arrive by text, email and phone, and I retype all of them into a spreadsheet every night. It takes about two hours.',
      'Last month we missed three cafe orders because a text got buried.',
      'I attached our current order sheet. Our website is at https://harborlane.example.com.', '',
      'Thanks,', 'Rosa',
    ),
  },
  {
    ref: 'sheet', parent_ref: 'email-intro', kind: 'document', title: 'Wholesale order sheet (attachment)',
    origin: 'attached to the intro email', uri: 'file://demo/order-sheet.csv', mime: 'text/csv',
    content_text: lines(
      'cafe,item,qty,day,taken_by,notes',
      'Pier Coffee,sourdough,12,Tue,text,',
      'Pier Coffee,croissant,40,Tue,text,sometimes 48',
      'Fennel Cafe,rye,6,Wed,phone,',
      'Slate and Salt,morning buns,24,Fri,email,invoice monthly',
      'Fennel Cafe,rye,6,Wed,phone,entered twice?',
    ),
  },
  {
    ref: 'web-home', parent_ref: 'email-intro', kind: 'web_page', title: 'Harbor Lane Bakery: home page',
    origin: 'linked from the intro email', uri: 'https://harborlane.example.com', sensitivity: 'public', content_kind: 'notes',
    content_text: lines(
      'Notes on the home page.',
      'Two locations: Harbor Lane and Mill Street.',
      'Wholesale is mentioned once: "For wholesale, give us a call."',
      'No online ordering of any kind. The holiday pre-order link leads to a form that says it is closed.',
    ),
  },
  {
    ref: 'web-wholesale', parent_ref: 'web-home', kind: 'web_page', title: 'Wholesale page', origin: 'linked from the home page',
    uri: 'https://harborlane.example.com/wholesale', sensitivity: 'public', content_kind: 'notes',
    content_text: lines(
      'Notes on the wholesale page.',
      'Orders are due by 2 pm the day before delivery.',
      'Delivery Tuesday to Saturday. No Monday delivery.',
      'The page asks cafés to "text or email your order".',
    ),
  },
  {
    ref: 'meeting', kind: 'meeting_note', title: 'First call with Rosa', origin: 'written by Joe after the call',
    author: 'Joe', authored_at: '2026-03-06T16:00:00Z', content_kind: 'notes',
    content_text: lines(
      'Call with Rosa and Theo, 40 minutes.',
      'Rosa said the nightly retyping is the thing she most wants gone.',
      'Theo bakes from a printed sheet taped to the oven at 3 am. Changes after 9 pm do not reach him.',
      'They do not want cafés to have to install an app.',
      'Invoices are made by hand at the end of the month and are often two weeks late.',
      'Budget: they could spend about $100 a month on tools.',
      'Rosa will send last week\'s texts as screenshots.',
    ),
  },
  {
    ref: 'email-follow', kind: 'email', title: 'Re: Could you look at our ordering mess?', origin: 'reply in the same thread',
    author: 'Rosa Marin <rosa@harborlane.example.com>', authored_at: '2026-03-08T21:40:00Z', sensitivity: 'confidential',
    uri: 'gmail://thread/demo-intro#2',
    content_text: lines(
      'Joe, two things I forgot.',
      'We throw out roughly 30 pastries on a slow day because we guess the retail bake.',
      'And Slate and Salt wants a proper invoice every week now, not monthly.',
      'Rosa',
    ),
  },
  {
    ref: 'texts', parent_ref: 'email-follow', kind: 'chat', title: 'Sample order texts from cafés', origin: 'screenshots typed out from the reply',
    content_text: lines(
      'Pier Coffee: hey can we do 48 croissants tmrw not 40',
      'Fennel Cafe: same as usual but no rye this week',
      'Slate and Salt: did you get our order??',
      'Pier Coffee: also 6 more sourdough sorry so late',
    ),
  },
  {
    ref: 'reviews', kind: 'note', title: 'What public reviews say', origin: 'Joe read the public review pages',
    sensitivity: 'public', content_kind: 'notes', author: 'Joe',
    content_text: lines(
      'Reviews are warm about the bread.',
      'Several mention that the morning buns are often sold out by 10 am.',
      'One says a holiday pre-order was lost.',
    ),
  },
];

const fact = (ref: string, title: string, category: string, confidence: number, status = 'verified'): Item =>
  ({ ref, type: 'fact', title, status, attrs: { category, confidence } });
const problem = (ref: string, title: string, severity: number, who: string, impact: string, status = 'validated', body = ''): Item =>
  ({ ref, type: 'problem', title, body, status, attrs: { severity, who, impact } });
const idea = (ref: string, title: string, impact: number, effort: number, confidence: number, version: number, status: string, body: string): Item =>
  ({ ref, type: 'idea', title, body, status, attrs: { impact, effort, confidence, version } });
const task = (ref: string, title: string, assignee: string, kind: string, status = 'todo', due?: string): Item =>
  ({ ref, type: 'task', title, status, attrs: { assignee, kind, ...(due && { due }) } });

const items: Item[] = [
  fact('f-shops', 'Two shops: Harbor Lane and Mill Street', 'business', 1),
  fact('f-wholesale', 'Wholesale is a growing side, mostly cafés', 'business', 0.9),
  fact('f-channels', 'Wholesale orders arrive by text, email and phone', 'operations', 1),
  fact('f-retype', 'Every order is retyped into a spreadsheet each night, taking about two hours', 'operations', 0.95),
  fact('f-missed', 'Three café orders were missed last month', 'operations', 0.9),
  fact('f-cutoff', 'Orders are due by 2 pm the day before delivery', 'policy', 0.8),
  fact('f-late-changes', 'Cafés change orders late', 'customers', 0.85, 'inferred'),
  fact('f-oven', 'The baker works from a printed sheet; changes after 9 pm do not reach him', 'operations', 0.9),
  fact('f-noapp', 'Cafés must not have to install an app', 'constraint', 1),
  fact('f-budget', 'Tool budget is about $100 a month', 'constraint', 0.8),
  fact('f-invoices', 'Invoices are made by hand monthly and are often late', 'finance', 0.9),
  fact('f-waste', 'About 30 pastries are thrown out on a slow day', 'finance', 0.6, 'inferred'),

  problem('p-retype', 'Two hours a night go to retyping orders', 5, 'Rosa', 'About 50 hours a month of the owner\'s time'),
  problem('p-missed', 'Orders get lost in text threads', 5, 'Rosa, cafés', 'Lost sales and trust'),
  problem('p-changes', 'Late changes do not reach the oven', 4, 'Theo', 'Wrong quantities are baked'),
  problem('p-invoices', 'Invoicing is manual and late', 3, 'Rosa', 'Cash arrives weeks later', 'open'),
  problem('p-waste', 'The retail bake is guessed', 2, 'Both shops', 'Waste on slow days, sold out on busy ones', 'open'),

  idea('i-inbox', 'One order inbox that reads texts and emails', 5, 4, 3, 1, 'rejected',
    'Read every incoming message and turn it into an order. Rejected for the first version: too much to get right.'),
  idea('i-link', 'A no-login order link for each café', 5, 2, 4, 1, 'picked',
    'Each café gets a private link with its usual order filled in. Changing it takes three taps.'),
  idea('i-link2', 'Order link plus a text reminder before the cutoff', 5, 2, 5, 2, 'building',
    'The order link, with a text at noon to cafés that have not confirmed.'),
  idea('i-sheet', 'A live bake sheet for the oven', 4, 2, 4, 1, 'demoed',
    'A tablet page that totals the day and highlights what changed since last viewed.'),
  idea('i-invoice', 'Weekly invoices made from confirmed orders', 3, 2, 4, 1, 'shortlisted',
    'Turn each week of confirmed orders into an invoice to review and send.'),
  idea('i-forecast', 'Suggest the retail bake from past sales', 3, 4, 2, 1, 'new',
    'Needs sales data that nobody collects yet.'),

  { ref: 'd-link', type: 'demo', title: 'Order link demo', status: 'building', body: 'Made-up cafés and orders.',
    attrs: { version: 2, url: 'https://demo.example.com/order-link', repo: 'example/bakery-order-link' } },
  { ref: 'd-sheet', type: 'demo', title: 'Bake sheet demo', status: 'shown',
    attrs: { version: 1, url: 'https://demo.example.com/bake-sheet', feedback: 'Theo wants larger numbers.' } },

  task('t-texts', 'Get last week\'s order texts from Rosa', 'joe', 'follow_up', 'done'),
  task('t-show', 'Show Rosa the order link demo', 'joe', 'onboard', 'todo', '2026-03-18'),
  task('t-cafes', 'Ask two cafés whether a link would work for them', 'joe', 'investigate', 'todo', '2026-03-20'),
  task('t-reminder', 'Build the cutoff reminder', 'demo-agent', 'build', 'doing'),
  task('t-numbers', 'Make bake sheet numbers larger', 'demo-agent', 'build'),
  task('t-invoice', 'Sketch the weekly invoice', 'demo-agent', 'ideate', 'blocked'),

  { ref: 'q-software', type: 'question', title: 'Which accounting software do they use?' },
  { ref: 'q-cutoff', type: 'question', title: 'Is the 2 pm cutoff enforced?', status: 'asked' },
  { ref: 'q-phone', type: 'question', title: 'Do cafés have one person who orders?', status: 'answered',
    attrs: { answer: 'Mostly yes; Pier Coffee has two.' } },

  { ref: 'rosa', type: 'person', title: 'Rosa Marin', attrs: { role: 'Owner', email: 'rosa@harborlane.example.com', org: 'Harbor Lane Bakery' } },
  { ref: 'theo', type: 'person', title: 'Theo Okafor', attrs: { role: 'Head baker', org: 'Harbor Lane Bakery' } },

  { ref: 'brief', type: 'brief', title: 'Where Harbor Lane stands', status: 'current', attrs: { audience: 'Joe' },
    body: lines(
      '**The problem that matters:** orders arrive in three places and are retyped by hand, so some are lost.', '',
      '**What we would build:** a no-login order link per café, feeding a live bake sheet.', '',
      '**Constraints:** no app to install; about $100 a month.',
    ) },
];

const evidence = (from: string, source: string, quote: string): Link => ({ from, rel: 'evidence', to_source: source, quote });
const rel = (from: string, type: Link['rel'], to: string): Link => ({ from, rel: type, to_item: to });

const links: Link[] = [
  evidence('f-shops', 'web-home', 'Two locations: Harbor Lane and Mill Street.'),
  evidence('f-wholesale', 'email-intro', 'a growing wholesale side, mostly cafés'),
  evidence('f-channels', 'email-intro', 'Wholesale orders arrive by text, email and phone'),
  evidence('f-channels', 'sheet', 'Fennel Cafe,rye,6,Wed,phone'),
  evidence('f-retype', 'email-intro', 'I retype all of them into a spreadsheet every night. It takes about two hours.'),
  evidence('f-missed', 'email-intro', 'we missed three cafe orders because a text got buried'),
  evidence('f-cutoff', 'web-wholesale', 'Orders are due by 2 pm the day before delivery.'),
  evidence('f-late-changes', 'texts', 'also 6 more sourdough sorry so late'),
  evidence('f-oven', 'meeting', 'Changes after 9 pm do not reach him.'),
  evidence('f-noapp', 'meeting', 'They do not want cafés to have to install an app.'),
  evidence('f-budget', 'meeting', 'they could spend about $100 a month on tools'),
  evidence('f-invoices', 'meeting', 'Invoices are made by hand at the end of the month and are often two weeks late.'),
  evidence('f-waste', 'email-follow', 'We throw out roughly 30 pastries on a slow day'),

  evidence('p-retype', 'email-intro', 'It takes about two hours.'),
  evidence('p-retype', 'meeting', 'the nightly retyping is the thing she most wants gone'),
  evidence('p-missed', 'email-intro', 'we missed three cafe orders'),
  evidence('p-missed', 'texts', 'did you get our order??'),
  evidence('p-missed', 'reviews', 'a holiday pre-order was lost'),
  evidence('p-changes', 'meeting', 'Theo bakes from a printed sheet taped to the oven at 3 am.'),
  evidence('p-invoices', 'email-follow', 'wants a proper invoice every week now'),
  evidence('p-waste', 'email-follow', 'because we guess the retail bake'),
  evidence('p-waste', 'reviews', 'the morning buns are often sold out by 10 am'),

  evidence('q-software', 'meeting', 'Invoices are made by hand'),
  evidence('rosa', 'email-intro', 'I run Harbor Lane Bakery.'),
  evidence('theo', 'meeting', 'Call with Rosa and Theo'),

  rel('i-inbox', 'addresses', 'p-missed'),
  rel('i-link', 'addresses', 'p-retype'),
  rel('i-link', 'addresses', 'p-missed'),
  rel('i-link2', 'iterates', 'i-link'),
  rel('i-link2', 'addresses', 'p-missed'),
  rel('i-link2', 'addresses', 'p-retype'),
  rel('i-sheet', 'addresses', 'p-changes'),
  rel('i-invoice', 'addresses', 'p-invoices'),
  rel('i-forecast', 'addresses', 'p-waste'),
  rel('d-link', 'implements', 'i-link2'),
  rel('d-sheet', 'implements', 'i-sheet'),
  rel('t-show', 'for', 'd-link'),
  rel('t-reminder', 'for', 'i-link2'),
  rel('t-numbers', 'for', 'd-sheet'),
  rel('t-invoice', 'for', 'i-invoice'),
  rel('t-texts', 'about', 'rosa'),
  rel('f-phone-answer', 'answers', 'q-phone'),
  rel('brief', 'relates', 'p-missed'),
  rel('brief', 'relates', 'i-link2'),
  rel('q-software', 'blocks', 't-invoice'),
];

items.push(fact('f-phone-answer', 'Most cafés have one person who places orders', 'customers', 0.7, 'inferred'));
links.push(evidence('f-phone-answer', 'texts', 'Pier Coffee: hey can we do 48 croissants'));

export const demoBundle: Bundle = { sources, items, links };

/** Adds the demo client once. Runs inside the migration transaction. */
export async function seedDemo(q: Queryable): Promise<void> {
  if ((await q.query('SELECT 1 FROM clients WHERE slug = $1', [DEMO_SLUG])).length) return;
  const ctx = { q, actor: 'demo-seed' };
  const client = await createClient(ctx, {
    slug: DEMO_SLUG,
    name: 'Harbor Lane Bakery',
    stage: 'building',
    summary: 'A made-up two-shop bakery with a growing wholesale side. **Demo data.** Orders arrive by text, email and phone and are retyped by hand every night.',
    attrs: { links: [{ label: 'Website', url: 'https://harborlane.example.com' }], github_repo: 'example/bakery-demo' },
  });
  await importInto(ctx, client.id, importBundle.parse(demoBundle));
}
