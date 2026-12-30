import { config as loadEnv } from 'dotenv';

// v0 injects project variables into .env.development.local; local runs may use .env.local / .env.
loadEnv({
  path: ['.env.development.local', '.env.local', '.env'],
  quiet: true,
});

const PLACEHOLDER_PATTERN = /^(your[_-]|my[_-]|replace|change[_-]?me|<|xxx)/i;

/**
 * Reads an environment variable, treating empty strings and the sample
 * placeholders shipped in .env.example as "not configured".
 */
export function getEnvValue(name: string): string | undefined {
  const raw = process.env[name];
  if (typeof raw !== 'string') return undefined;
  const value = raw.trim().replace(/^['"]|['"]$/g, '');
  if (!value || PLACEHOLDER_PATTERN.test(value)) return undefined;
  return value;
}

export function isEnvConfigured(name: string): boolean {
  return Boolean(getEnvValue(name));
}
