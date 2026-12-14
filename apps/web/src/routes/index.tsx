import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/')({
  component: HomePage,
});

// Placeholder until the tracker lands in M1.
function HomePage() {
  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-semibold">TrackFill</h1>
      <p className="mt-2 text-slate-600">Your job tracker is on its way.</p>
    </main>
  );
}
