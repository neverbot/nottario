import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';

import { MCP_CLIENTS, mcpEndpoint, setupSnippet } from '../mcp-setup.js';

describe('mcpEndpoint', () => {
  it('appends /mcp to the origin', () => {
    assert.equal(mcpEndpoint('http://localhost:8080'), 'http://localhost:8080/mcp');
  });
  it('drops trailing slashes', () => {
    assert.equal(mcpEndpoint('https://h.example/'), 'https://h.example/mcp');
  });
});

describe('setupSnippet', () => {
  const url = 'https://h.example/mcp';
  it('defaults to the generic JSON config', () => {
    assert.equal(MCP_CLIENTS[0].key, 'generic');
    const cfg = JSON.parse(setupSnippet('generic', url, 'tok'));
    assert.deepEqual(cfg.mcpServers.nottario, {
      type: 'http',
      url,
      headers: { Authorization: 'Bearer tok' },
    });
  });
  it('falls back to generic for an unknown client', () => {
    assert.equal(setupSnippet('nope', url, 'tok'), setupSnippet('generic', url, 'tok'));
  });
  it('builds the Claude Code command with the URL and header', () => {
    const s = setupSnippet('claude-code', url, 'tok');
    assert.match(s, /^claude mcp add nottario https:\/\/h\.example\/mcp/);
    assert.match(s, /--header "Authorization: Bearer tok"/);
  });
});
