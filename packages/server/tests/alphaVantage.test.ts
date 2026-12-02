import assert from 'node:assert/strict';
import { after, before, beforeEach, test, type TestContext } from 'node:test';
import { fetchAlphaVantageMetrics } from '../src/apps/stocks/lib/alphaVantage.js';
import {
  AlphaVantageAllKeysExhaustedError,
  AlphaVantageRateLimitError,
  alphaVantageErrorStatus,
  classifyAlphaVantageLimit,
  sanitizeAlphaVantageMessage,
} from '../src/apps/stocks/lib/alphaVantageDiagnostics.js';

const firstKey = 'test-first-secret';
const secondKey = 'test-second-secret';
const originalKeys = process.env.ALPHA_VANTAGE_API_KEYS;
const originalKey = process.env.ALPHA_VANTAGE_API_KEY;
let day = 0;

before(() => {
  process.env.ALPHA_VANTAGE_API_KEYS = `${firstKey},${secondKey}`;
  process.env.ALPHA_VANTAGE_API_KEY = 'test-agent-secret';
});

after(() => {
  if (originalKeys === undefined) delete process.env.ALPHA_VANTAGE_API_KEYS;
  else process.env.ALPHA_VANTAGE_API_KEYS = originalKeys;
  if (originalKey === undefined) delete process.env.ALPHA_VANTAGE_API_KEY;
  else process.env.ALPHA_VANTAGE_API_KEY = originalKey;
});

beforeEach((t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 10, 17 + day++ * 3, 18) });
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Unexpected upstream request in test');
  });
});

function respond(t: TestContext, body: Record<string, unknown>, status = 200) {
  return t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(body), { status }));
}

test('classifies message content, not Information or Note field names', () => {
  const cases: Array<[string, 'daily' | 'transient' | null]> = [
    ['Our standard API rate limit is 25 requests per day. Please subscribe to a premium plan.', 'daily'],
    ['Daily API quota exceeded.', 'daily'],
    ['API call frequency is 5 calls per minute and 25 calls per day.', 'transient'],
    ['Our standard API rate limit is 1 request per second.', 'transient'],
    ['Too many requests. Please retry later.', 'transient'],
    ['This is a premium endpoint. Please subscribe.', null],
    ['This endpoint requires a paid subscription.', null],
    ['Invalid API key. The standard rate limit is 25 requests per day.', null],
    ['An informational message without any quota claim.', null],
  ];
  for (const [message, expected] of cases) assert.equal(classifyAlphaVantageLimit(message), expected, message);
});

test('premium Information never poisons the key or rotates to other keys', async (t) => {
  const message = 'This is a premium endpoint. Please subscribe.';
  const fetchMock = respond(t, { Information: message });
  for (let attempt = 0; attempt < 2; attempt++) {
    await assert.rejects(fetchAlphaVantageMetrics('TEST'), (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.equal(error.message, message);
      assert.equal(alphaVantageErrorStatus(error), 502);
      return true;
    });
  }
  assert.equal(fetchMock.mock.callCount(), 2);
});

test('unknown Note and invalid key errors remain provider errors without lockout', async (t) => {
  for (const field of ['Note', 'Information', 'Error Message']) {
    const fetchMock = respond(t, { [field]: 'Invalid API key supplied.' });
    await assert.rejects(fetchAlphaVantageMetrics('TEST'), /Invalid API key supplied/);
    await assert.rejects(fetchAlphaVantageMetrics('TEST'), /Invalid API key supplied/);
    assert.equal(fetchMock.mock.callCount(), 2);
  }
});

test('daily limits rotate and retain redacted original reasons on locally blocked retries', async (t) => {
  const message = `Our standard API rate limit is 25 requests per day. Key ${firstKey}.`;
  const fetchMock = respond(t, { Information: message });
  let originalMessage = '';
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), (error: unknown) => {
    assert.ok(error instanceof AlphaVantageAllKeysExhaustedError);
    assert.equal(alphaVantageErrorStatus(error), 429);
    assert.match(error.message, /25 requests per day/);
    assert.ok(!error.message.includes(firstKey));
    originalMessage = error.message;
    return true;
  });
  assert.equal(fetchMock.mock.callCount(), 2);
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), { message: originalMessage });
  assert.equal(fetchMock.mock.callCount(), 2);
});

test('ambiguous and transient limits return 429 but permit later attempts', async (t) => {
  for (const field of ['Information', 'Note']) {
    const message = 'Our API call frequency is 5 calls per minute and 25 calls per day.';
    const fetchMock = respond(t, { [field]: message });
    for (let attempt = 0; attempt < 2; attempt++) {
      await assert.rejects(fetchAlphaVantageMetrics('TEST'), (error: unknown) => {
        assert.ok(error instanceof AlphaVantageRateLimitError);
        assert.ok(!(error instanceof AlphaVantageAllKeysExhaustedError));
        assert.equal(error.daily, false);
        assert.equal(error.message, message);
        assert.equal(alphaVantageErrorStatus(error), 429);
        return true;
      });
    }
    assert.equal(fetchMock.mock.callCount(), 4);
  }
});

test('a mixed transient/daily pool reports the transient reason, not all keys exhausted', async (t) => {
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const key = new URL(String(input)).searchParams.get('apikey')!;
    requests.push(key);
    return Response.json({ Information: key === firstKey ? 'Rate limit: 1 request per second.' : 'Rate limit: 25 requests per day.' });
  });
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), { message: 'Rate limit: 1 request per second.', daily: false });
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), { message: 'Rate limit: 1 request per second.', daily: false });
  assert.deepEqual(requests, [firstKey, secondKey, firstKey]);
});

test('HTTP 429 is transient without an explicit daily claim; other HTTP failures stay 502', async (t) => {
  const fetchMock = respond(t, { message: 'Too many requests' }, 429);
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), (error: unknown) => {
    assert.equal(alphaVantageErrorStatus(error), 429);
    return true;
  });
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), /Too many requests/);
  assert.equal(fetchMock.mock.callCount(), 4);
  respond(t, { message: 'Service unavailable' }, 503);
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), (error: unknown) => {
    assert.equal(alphaVantageErrorStatus(error), 502);
    assert.match(String(error), /503.*Service unavailable/);
    return true;
  });
});

test('daily Note and HTTP 429 responses also retain their reasons', async (t) => {
  respond(t, { Note: 'Daily API quota exceeded.' }, 429);
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), AlphaVantageAllKeysExhaustedError);
  t.mock.timers.tick(86_400_000);
  const fetchMock = respond(t, { Note: 'Daily API quota exceeded.' });
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), AlphaVantageAllKeysExhaustedError);
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), /Daily API quota exceeded/);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test('key rotation preserves successful overview/quote metrics and labels lookup requests', async (t) => {
  const logs: string[] = [];
  t.mock.method(console, 'log', (line: string) => logs.push(line));
  const requests: Array<{ key: string | null; fn: string | null }> = [];
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const key = url.searchParams.get('apikey');
    const fn = url.searchParams.get('function');
    requests.push({ key, fn });
    if (key === firstKey) return Response.json({ Information: 'Rate limit: 25 requests per day.' });
    return Response.json(fn === 'OVERVIEW'
      ? { Symbol: 'TEST', Name: 'Test Company', PERatio: '12.5', AnalystTargetPrice: '150.25' }
      : { 'Global Quote': { '05. price': '123.45' } });
  });
  const result = await fetchAlphaVantageMetrics('test', 'lookup');
  assert.equal(result.companyName, 'Test Company');
  assert.equal(result.currentPrice, 12345);
  assert.equal(result.analystTargetPrice, 15025);
  assert.equal(result.peRatio, 12.5);
  assert.deepEqual(requests, [
    { key: firstKey, fn: 'OVERVIEW' },
    { key: secondKey, fn: 'OVERVIEW' },
    { key: secondKey, fn: 'GLOBAL_QUOTE' },
  ]);
  assert.match(logs.join('\n'), /"source":"lookup"/);
  assert.match(logs.join('\n'), /"keyId":"[a-f0-9]{12}"/);
  assert.ok(!logs.join('\n').includes(firstKey));
  assert.ok(!logs.join('\n').includes(secondKey));
});

test('exhausted keys become usable when the local ET date rolls over', async (t) => {
  respond(t, { Information: 'Rate limit: 25 requests per day.' });
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), AlphaVantageAllKeysExhaustedError);
  // 18:00 UTC is 13:00 ET; crossing UTC midnight alone must not unblock keys.
  t.mock.timers.tick(6 * 60 * 60 * 1000);
  const fetchMock = respond(t, { Information: 'This is a premium endpoint.' });
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), AlphaVantageAllKeysExhaustedError);
  assert.equal(fetchMock.mock.callCount(), 0);
  t.mock.timers.tick(5 * 60 * 60 * 1000);
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), /premium endpoint/);
  assert.equal(fetchMock.mock.callCount(), 1);
});

test('network failures and provider messages redact credentials in errors and logs', async (t) => {
  const logs: string[] = [];
  t.mock.method(console, 'warn', (line: string) => logs.push(line));
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error(`Failed https://example.test/query?apikey=${firstKey}&symbol=TEST`);
  });
  await assert.rejects(fetchAlphaVantageMetrics('TEST'), (error: unknown) => {
    assert.ok(!String(error).includes(firstKey));
    assert.match(String(error), /\[REDACTED\]/);
    return true;
  });
  assert.match(logs.join('\n'), /"source":"refresh"/);
  assert.ok(!logs.join('\n').includes(firstKey));
  const message = `${firstKey} ${secondKey} test-agent-secret https://example.test/?apikey=unknown-secret&symbol=TEST`;
  const sanitized = sanitizeAlphaVantageMessage(message);
  for (const secret of [firstKey, secondKey, 'test-agent-secret', 'unknown-secret']) {
    assert.ok(!sanitized.includes(secret));
  }
  assert.equal(sanitizeAlphaVantageMessage('key=a%2Bb%2Fc', 'a+b/c'), 'key=[REDACTED]');
});
