import { v7 as uuidv7 } from 'uuid';

/** Time-ordered UUIDv7 ids (PROMPT.md §4). */
export type IdGenerator = () => string;

export const generateId: IdGenerator = () => uuidv7();
