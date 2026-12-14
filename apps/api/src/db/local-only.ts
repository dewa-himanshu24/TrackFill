const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/** True when the database URL points at this machine. */
export function isLocalDatabase(databaseUrl: string): boolean {
  return LOCAL_HOSTS.has(new URL(databaseUrl).hostname);
}

/**
 * Stops scripts that write data from touching a remote database by accident
 * (PROMPT.md §0.1). Deploys set `allowRemoteEnv` explicitly.
 */
export function assertLocalDatabase(databaseUrl: string, allowRemote: boolean): void {
  if (allowRemote || isLocalDatabase(databaseUrl)) return;
  throw new Error(
    `Refusing to write to non-local database host "${new URL(databaseUrl).hostname}". ` +
      'Set ALLOW_REMOTE_DATABASE=true only for an approved deploy.',
  );
}
