'use client';

/**
 * Last-resort boundary: it replaces the root layout, so it has no providers or stylesheet.
 * It shows both languages because the language context is not available here.
 */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <html lang="en">
    <body style={{ fontFamily: 'system-ui, sans-serif', margin: 0, padding: 24, background: '#faf8f4', color: '#241f1a' }}>
      <main style={{ maxWidth: 520, margin: '15vh auto', textAlign: 'center' }}>
        <h1 style={{ fontSize: 24 }}>LifeBook could not load. / LifeBook n’a pas pu se charger.</h1>
        <p style={{ lineHeight: 1.6 }}>Your saved work is safe. Please try again. / Vos données sont conservées. Réessayez.</p>
        <button onClick={reset} style={{ padding: '12px 20px', borderRadius: 999, border: 'none', background: '#3f5d4a', color: '#fff', fontSize: 16, cursor: 'pointer' }}>
          Try again / Réessayer
        </button>
        {error.digest && <p style={{ fontSize: 12, opacity: 0.6 }}>Reference: {error.digest}</p>}
      </main>
    </body>
  </html>;
}
