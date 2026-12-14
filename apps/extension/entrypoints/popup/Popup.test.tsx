import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Popup } from './Popup.tsx';

afterEach(cleanup);

describe('Popup', () => {
  it('renders the product name', () => {
    render(<Popup />);
    expect(screen.getByRole('heading', { name: 'TrackFill' })).toBeDefined();
  });
});
