import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Relative base so the built page works from any folder or static host.
export default defineConfig({ base: './', plugins: [react()], worker: { format: 'es' }, test: { testTimeout: 30000 } });
