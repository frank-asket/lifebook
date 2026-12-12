'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { L } from '../components/language-provider';

/** Shown when a page fails to render. Members see a calm message; support gets the console log. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('LifeBook page error', error.digest || error.message);
  }, [error]);

  return <main style={{ maxWidth: 550, margin: '15vh auto', padding: 25, textAlign: 'center' }}>
    <span className="eyebrow"><L en="SOMETHING WENT WRONG" fr="UNE ERREUR EST SURVENUE" /></span>
    <h1 className="page-heading"><L en="We could not open this page." fr="Impossible d’ouvrir cette page." /></h1>
    <p className="subheading"><L en="Your saved work is safe. Please try again." fr="Vos données sont conservées. Réessayez." /></p>
    <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
      <button className="btn btn-primary" onClick={reset}><L en="Try again" fr="Réessayer" /></button>
      <Link className="btn btn-outline" href="/dashboard"><L en="Back to LifeBook" fr="Retour à LifeBook" /></Link>
    </div>
  </main>;
}
