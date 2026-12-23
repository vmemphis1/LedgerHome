import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { workbookStorePlugin } from './server/workbookStore';

export default defineConfig(({ mode }) => ({
  // Keeps workbooks on the computer running LedgerHome, so every device sees the same ones.
  plugins: [react(), tailwindcss(), workbookStorePlugin()],
  server: {
    port: 5173,
    // Keep Vite defaults and prevent serving the data store as static files.
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/workbooks.json*', '**/.ledgerhome-history/**'] },
  },
  // EXTRA_ALLOWED_HOSTS adds names the built app may be reached by, separated by commas, for
  // example a Raspberry Pi's Tailscale names. pi/install.sh sets it.
  preview: {
    allowedHosts: (loadEnv(mode, '.', '').EXTRA_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((host: string) => host.trim())
      .filter(Boolean),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ['recharts'],
          spreadsheet: ['xlsx'],
          icons: ['lucide-react'],
        },
      },
    },
  },
}));
