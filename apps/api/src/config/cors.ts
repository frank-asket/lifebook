/**
 * Allowed browser origins come from CORS_ORIGINS only, so one place controls the list.
 * Production refuses to start without it: a silent default would allow an origin nobody chose.
 * Development falls back to the two local Next.js ports.
 */
export function allowedOrigins(environment: string | undefined = process.env.NODE_ENV): string[] {
  const configured = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  // An origin is a scheme and a host, never a path or a wildcard.
  const invalid = configured.filter((origin) => !/^https?:\/\/[^/\s]+$/.test(origin));
  if (invalid.length) throw new Error(`CORS_ORIGINS contains an invalid origin: ${invalid.join(', ')}`);

  const origins = [...new Set(configured)];
  if (origins.length) return origins;
  if (environment === 'production') throw new Error('CORS_ORIGINS must list the allowed web origins in production');
  return ['http://localhost:3000', 'http://localhost:3001'];
}
