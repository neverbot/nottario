// Setup snippets shown after an access token is issued. No DOM: the
// unit tests import this module directly.
//
// Nottario does not assume which MCP client an agent runs. Clients
// with a one-line install get an entry here; everything else uses the
// generic JSON config, which most clients accept in some form.

// mcpEndpoint is the MCP URL for a given web origin.
export function mcpEndpoint(origin) {
  return `${String(origin || '').replace(/\/+$/, '')}/mcp`;
}

const genericJSON = (url, token) =>
  JSON.stringify(
    {
      mcpServers: {
        nottario: {
          type: 'http',
          url,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    },
    null,
    2,
  );

// MCP_CLIENTS lists the setup snippets, generic first so it is the
// default for anyone whose client is not named.
export const MCP_CLIENTS = [
  { key: 'generic', label: 'Any MCP client (JSON config)', snippet: genericJSON },
  {
    key: 'claude-code',
    label: 'Claude Code',
    snippet: (url, token) =>
      `claude mcp add nottario ${url} \\\n  --transport http \\\n  --header "Authorization: Bearer ${token}" \\\n  --scope local`,
  },
];

// setupSnippet returns the snippet for a client key, falling back to
// the generic JSON config for an unknown key.
export function setupSnippet(clientKey, url, token) {
  const c = MCP_CLIENTS.find((x) => x.key === clientKey) || MCP_CLIENTS[0];
  return c.snippet(url, token);
}
