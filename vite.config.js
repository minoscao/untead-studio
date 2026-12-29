import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      deny: [
        '**/.env*',
        '**/.dev.vars*',
        '**/.wrangler/**',
        '**/.git/**',
        '**/orders/**',
        '**/tmp/**',
        '**/*.{crt,pem}',
      ],
    },
  },
})
