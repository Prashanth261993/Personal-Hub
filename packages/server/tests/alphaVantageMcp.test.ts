import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { callTool, disconnect } from '../src/apps/stocks/lib/mcpClient.js';

test('agent calls log source, key fingerprint and outcome without exposing arguments or credentials', async (t) => {
  const originalKey = process.env.ALPHA_VANTAGE_API_KEY;
  process.env.ALPHA_VANTAGE_API_KEY = 'test-mcp-secret';
  const logs: string[] = [];
  t.mock.method(console, 'log', (line: string) => logs.push(line));
  t.mock.method(console, 'warn', (line: string) => logs.push(line));
  t.mock.method(Client.prototype, 'connect', async () => {});
  t.mock.method(StdioClientTransport.prototype, 'close', async () => {});
  const toolMock = t.mock.method(Client.prototype, 'callTool', async () => ({
    content: [{ type: 'text', text: 'Quote result' }],
  }));
  try {
    assert.equal(await callTool('quote', { symbol: 'PRIVATE_INPUT' }), 'Quote result');
    toolMock.mock.mockImplementation(async () => ({
      isError: true,
      content: [{ type: 'text', text: 'Invalid key test-mcp-secret' }],
    }));
    assert.equal(await callTool('quote', {}), 'Invalid key [REDACTED]');
    toolMock.mock.mockImplementation(async () => { throw new Error('Failed with test-mcp-secret'); });
    await assert.rejects(callTool('quote', {}), { message: 'Failed with [REDACTED]' });
    const output = logs.join('\n');
    assert.match(output, /"source":"agent"/);
    assert.match(output, /"keyId":"[a-f0-9]{12}"/);
    assert.match(output, /"outcome":"success"/);
    assert.match(output, /"outcome":"error"/);
    assert.ok(!output.includes('test-mcp-secret'));
    assert.ok(!output.includes('PRIVATE_INPUT'));
  } finally {
    await disconnect();
    if (originalKey === undefined) delete process.env.ALPHA_VANTAGE_API_KEY;
    else process.env.ALPHA_VANTAGE_API_KEY = originalKey;
  }
});
