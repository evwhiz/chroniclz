// Placeholder root component created by @architect so tsc & vite build pass.
// @ui will replace this file with the full game shell.
import { DIFFICULTY_ORDER, FACTIONS, MAP_SIZE_ORDER } from '@/core';

export default function App() {
  return (
    <main
      style={{
        display: 'grid',
        placeItems: 'center',
        width: '100%',
        height: '100%',
        background:
          'radial-gradient(circle at 50% 30%, #1c2238 0%, #0d0f17 55%, #07080c 100%)',
      }}
    >
      <section className="homm-panel" style={{ padding: '2rem 2.5rem', textAlign: 'center' }}>
        <h1 style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>
          Heroes of Might &amp; Magic
        </h1>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          Scaffold ready — {FACTIONS.length} factions, {DIFFICULTY_ORDER.length} difficulties,{' '}
          {MAP_SIZE_ORDER.length} map sizes.
        </p>
      </section>
    </main>
  );
}
