import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { createAppRouter } from './router.ts';

afterEach(cleanup);

describe('web app shell', () => {
  it('renders the home page', async () => {
    const queryClient = new QueryClient();
    const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: ['/'] }));

    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'TrackFill' })).toBeDefined();
  });
});
