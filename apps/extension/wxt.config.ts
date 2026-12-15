import { hostPatterns, SITES } from '@trackfill/parsers';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// Build-time config. The web origin is where the API lives too (ADR 0010, ADR 0011).
const webOrigin = new URL(process.env['WXT_WEB_ORIGIN'] ?? 'http://localhost:5173').origin;
// Extra host permissions for the E2E build only (local fixture pages), comma-separated origins.
const e2eHosts = (process.env['WXT_E2E_HOSTS'] ?? '')
  .split(',')
  .filter((origin) => origin !== '')
  .map((origin) => `${new URL(origin).origin}/*`);

/**
 * Public half of the development signing key: it fixes the unpacked extension's id to
 * DEV_EXTENSION_ID (packages/shared), so the web app can message it. Not a secret; the private
 * key was discarded. The Chrome Web Store signs production builds with its own key (M8).
 */
const DEV_PUBLIC_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAkWqhUO0GatO5nXgYAh6AtRqxBzf7f8q0GK0LX3jdbhAdty8HHrZU1HgsgMLxlLGfSnjau+zouPt1KbSd6fg3PrX9PES7vFRFjNB3fbg+7kL1nwHPJVQZeGt1neCD0dO0+nosSy7FQlLseWwPpQRbu5FOa3PTuj99QROMZFEB95SN1J2+tv2pvrUPFXHwykKr0pQ0BAH28c0CdFYl2Gs4Wc9Qk4uPWiw59fSLW1jwCfYe4NysWELWx8QizorpAV1E/qz0Jrc7652ZwMd7K58JDvhDtit65Fqh3s8Rd5l9XDEiDcPEab15KFTAF5fKLvx8QMbChB/YllauTR5z2C1rVwIDAQAB';

// Permissions and why: docs/architecture/extension.md. LinkedIn gets no host permission and no
// content script: the popup reads it through activeTab only (PROMPT.md §1).
export default defineConfig({
  // The E2E build goes to its own folder so it never replaces a development build.
  outDir: e2eHosts.length > 0 ? '.output/e2e' : '.output',
  modules: ['@wxt-dev/module-react'],
  manifest: ({ mode }) => ({
    name: 'TrackFill',
    description: 'Save job postings to your tracker and fill application forms when you click.',
    permissions: ['storage', 'alarms', 'activeTab', 'scripting', 'sidePanel', 'notifications'],
    host_permissions: [
      `${webOrigin}/*`,
      ...hostPatterns(SITES.filter((site) => site.inPageUi)),
      ...e2eHosts,
    ],
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    externally_connectable: { matches: [`${webOrigin}/*`] },
    action: { default_title: 'Save this job to TrackFill' },
    ...(mode === 'production' && process.env['WXT_STORE_BUILD'] === 'true'
      ? {}
      : { key: DEV_PUBLIC_KEY }),
  }),
  // WXT's dev server would take the first free port from 3000, which is the API's port.
  dev: { server: { port: 3100 } },
  vite: () => ({
    plugins: [tailwindcss()],
    define: { 'import.meta.env.WXT_WEB_ORIGIN': JSON.stringify(webOrigin) },
  }),
});
