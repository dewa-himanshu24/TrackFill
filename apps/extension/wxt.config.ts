import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

// Permissions stay empty until a milestone needs one (PROMPT.md §5.4: least privilege).
// M2 adds storage, sidePanel, activeTab and the job-site host permissions.
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'TrackFill',
    description: 'Save job postings to your tracker and fill application forms when you click.',
    permissions: [],
  },
  vite: () => ({
    plugins: [tailwindcss()],
  }),
});
