import { createHash } from 'node:crypto';

export type AlphaVantageSource = 'lookup' | 'refresh' | 'agent';

export function sanitizeAlphaVantageMessage(message: string, apiKey?: string): string {
  const keys = [
    apiKey ?? '',
    process.env.ALPHA_VANTAGE_API_KEY ?? '',
    ...(process.env.ALPHA_VANTAGE_API_KEYS ?? '').split(','),
  ].map((key) => key.trim()).filter(Boolean).sort((a, b) => b.length - a.length);

  let sanitized = message;
  for (const key of keys) {
    sanitized = sanitized.replaceAll(key, '[REDACTED]').replaceAll(encodeURIComponent(key), '[REDACTED]');
  }
  return sanitized.replace(/([?&]apikey=)[^&\s"'<>]+/gi, '$1[REDACTED]');
}

export function logAlphaVantageActivity(event: {
  source: AlphaVantageSource;
  operation: string;
  apiKey?: string;
  symbol?: string;
  outcome: 'request' | 'success' | 'error' | 'blocked';
  message?: string;
}): void {
  const { apiKey, ...details } = event;
  const record = {
    timestamp: new Date().toISOString(),
    ...details,
    keyId: apiKey ? createHash('sha256').update(apiKey).digest('hex').slice(0, 12) : undefined,
    message: event.message ? sanitizeAlphaVantageMessage(event.message, apiKey) : undefined,
  };
  const line = `[AlphaVantage] ${JSON.stringify(record)}`;
  if (event.outcome === 'error' || event.outcome === 'blocked') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function classifyAlphaVantageLimit(message: string): 'daily' | 'transient' | null {
  if (/premium endpoint|requires? (?:a |an )?(?:premium|paid)|invalid.*(?:api.?key|apikey)|(?:api.?key|apikey).*invalid/i.test(message)) {
    return null;
  }
  const rateSignal = /rate.?limit|call frequency|too many requests|throttl|quota[^.]*(?:exceed|reach|exhaust)|(?:request|call)s?[^.]*limit|limit[^.]*(?:request|call)s?/i.test(message);
  if (!rateSignal) return null;
  // Messages listing both quotas do not establish which window was exceeded.
  const shortWindow = /per (?:second|minute)|a (?:second|minute)|\/(?:second|minute)|try again|retry/i.test(message);
  return !shortWindow && /per day|a day|daily|\/day/i.test(message) ? 'daily' : 'transient';
}

export class AlphaVantageRateLimitError extends Error {
  constructor(message: string, readonly daily = false) {
    super(message);
    this.name = 'AlphaVantageRateLimitError';
  }
}

export class AlphaVantageAllKeysExhaustedError extends AlphaVantageRateLimitError {
  constructor(message: string) {
    super(message, true);
    this.name = 'AlphaVantageAllKeysExhaustedError';
  }
}

export function alphaVantageErrorStatus(error: unknown): number {
  return error instanceof AlphaVantageRateLimitError ? 429 : 502;
}
