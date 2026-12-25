import { beforeAll, describe, expect, it } from 'vitest';
import { agent, READ_TOKEN, setup, type App } from './helpers';

let app: App;
beforeAll(async () => {
  ({ app } = await setup());
});

const rpc = async (method: string, params: object = {}, token?: string) => {
  const res = await agent(app, token).post('/mcp', { jsonrpc: '2.0', id: 1, method, params })
    .set('Accept', 'application/json, text/event-stream');
  expect(res.status).toBe(200);
  return res.body;
};
const call = async (name: string, args: object, token?: string) => (await rpc('tools/call', { name, arguments: args }, token)).result;
const value = (result: any) => JSON.parse(result.content[0].text);

describe('mcp', () => {
  it('lists the tools', async () => {
    const names = (await rpc('tools/list')).result.tools.map((t: any) => t.name);
    expect(names).toEqual(expect.arrayContaining([
      'list_clients', 'get_overview', 'search', 'list_sources', 'get_source', 'add_source', 'list_items', 'get_item',
      'add_item', 'update_item', 'add_link', 'my_tasks', 'bulk_import',
    ]));
  });

  it('reads and writes through the same store', async () => {
    expect(value(await call('get_overview', { client: 'demo-bakery' })).client.name).toBe('Harbor Lane Bakery');
    const source = value(await call('add_source', { client: 'demo-bakery', kind: 'note', title: 'From MCP', content_text: 'password: abc123' }));
    expect(source.redactions).toBe(1);
    const item = value(await call('add_item', { client: 'demo-bakery', type: 'task', title: 'Via MCP', attrs: { assignee: 'writer-agent' },
      links: [{ rel: 'evidence', to_source: source.source.id }] }));
    expect(item).toMatchObject({ created_by: 'writer-agent', evidence_count: 1 });
    expect(value(await call('my_tasks', {})).items.map((t: any) => t.title)).toEqual(['Via MCP']);
    const done = value(await call('update_item', { id: item.id, status: 'done' }));
    expect(done.status).toBe('done');
    expect((await call('update_item', { id: item.id, status: 'nope' })).isError).toBe(true);
  });

  it('lets a read token read only', async () => {
    expect((await call('list_clients', {}, READ_TOKEN)).isError).toBeFalsy();
    const refused = await call('add_item', { client: 'demo-bakery', type: 'fact', title: 'no' }, READ_TOKEN);
    expect(refused).toMatchObject({ isError: true, content: [{ text: 'This token can only read.' }] });
  });

  it('refuses GET', async () => {
    expect((await agent(app).get('/mcp')).status).toBe(405);
  });
});
