import { configure } from '@testing-library/react';

// Routes are code-split, so the first test to open one waits for its chunk to load. On CI runners
// that has taken 1.4 s, past Testing Library's 1 s default for `findBy*` and `waitFor`. A query
// for something that never appears still fails, just later.
configure({ asyncUtilTimeout: 5000 });
