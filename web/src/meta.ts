import { STATUSES, type Item, type ItemType, type Rel } from '../../shared/types.ts';

export const TYPE_META: Record<ItemType, { one: string; many: string; route: string }> = {
  problem: { one: 'Problem', many: 'Problems', route: 'problems' },
  fact: { one: 'Fact', many: 'Facts', route: 'facts' },
  idea: { one: 'Idea', many: 'Ideas', route: 'ideas' },
  demo: { one: 'Demo', many: 'Demos', route: 'demos' },
  task: { one: 'Task', many: 'Tasks', route: 'tasks' },
  question: { one: 'Question', many: 'Questions', route: 'questions' },
  person: { one: 'Person', many: 'People', route: 'people' },
  org: { one: 'Brand', many: 'Brands', route: 'orgs' },
  brief: { one: 'Brief', many: 'Briefs', route: 'briefs' },
  decision: { one: 'Decision', many: 'Decisions', route: 'decisions' },
};

export const NAV_TYPES = Object.keys(TYPE_META) as ItemType[];

export const typeOfRoute = (route: string) => NAV_TYPES.find((t) => TYPE_META[t].route === route);

export interface AttrSpec {
  name: string;
  label: string;
  type?: 'text' | 'number' | 'url' | 'email' | 'date' | 'textarea' | 'select';
  options?: string[];
  min?: number;
  max?: number;
  step?: number;
  suggestions?: string[];
}

const scale = ['1', '2', '3', '4', '5'];

export const ATTRS: Record<ItemType, AttrSpec[]> = {
  fact: [
    { name: 'category', label: 'Category' },
    { name: 'confidence', label: 'Confidence (0 to 1)', type: 'number', min: 0, max: 1, step: 0.05 },
  ],
  problem: [
    { name: 'severity', label: 'Severity (1 to 5)', type: 'select', options: scale },
    { name: 'who', label: 'Who it affects' },
    { name: 'impact', label: 'Impact' },
  ],
  idea: [
    { name: 'impact', label: 'Impact (1 to 5)', type: 'select', options: scale },
    { name: 'effort', label: 'Effort (1 to 5)', type: 'select', options: scale },
    { name: 'confidence', label: 'Confidence (1 to 5)', type: 'select', options: scale },
    { name: 'version', label: 'Version', type: 'number', min: 1, step: 1 },
  ],
  demo: [
    { name: 'url', label: 'URL', type: 'url' },
    { name: 'repo', label: 'Repository' },
    { name: 'version', label: 'Version' },
    { name: 'feedback', label: 'Feedback', type: 'textarea' },
  ],
  task: [
    { name: 'assignee', label: 'Assignee', suggestions: ['joe'] },
    { name: 'kind', label: 'Kind', type: 'select', options: ['investigate', 'ideate', 'build', 'onboard', 'follow_up'] },
    { name: 'due', label: 'Due', type: 'date' },
    { name: 'issue_url', label: 'Issue link', type: 'url' },
    { name: 'brief', label: 'Brief for whoever does it', type: 'textarea' },
  ],
  question: [{ name: 'answer', label: 'Answer', type: 'textarea' }],
  person: [
    { name: 'role', label: 'Role' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'phone', label: 'Phone' },
    { name: 'org', label: 'Organisation' },
  ],
  org: [
    { name: 'url', label: 'URL', type: 'url' },
    { name: 'launch', label: 'Launch' },
  ],
  brief: [{ name: 'audience', label: 'Audience' }],
  decision: [],
};

export const defaultStatus = (type: ItemType) => STATUSES[type][0]!;

const OUT: Record<Rel, string> = {
  evidence: 'Evidence', addresses: 'Addresses problem', implements: 'Implements idea', iterates: 'Iterates on',
  about: 'About', blocks: 'Blocks', relates: 'Related to', answers: 'Answers', for: 'Task for',
};
const IN: Record<Rel, string> = {
  evidence: 'Used as evidence by', addresses: 'Addressed by idea', implements: 'Implemented by demo', iterates: 'Later iterations',
  about: 'Mentioned by', blocks: 'Blocked by', relates: 'Related from', answers: 'Answered by', for: 'Tasks for this',
};
export const relLabel = (rel: Rel, direction: 'out' | 'in') => (direction === 'out' ? OUT : IN)[rel];

export const attr = (item: Pick<Item, 'attrs'>, name: string): string => {
  const v = item.attrs[name];
  return v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
};

export const itemPath = (slug: string, id: string) => `/c/${slug}/item/${id}`;
export const sourcePath = (slug: string, id: string) => `/c/${slug}/sources/${id}`;
