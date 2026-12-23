import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.VITE_API_TARGET || 'http://localhost:8080'
  return {
    base: '/ascend/',
    plugins: [react()],
    experimental: {
      // Scripts and styles point to each other relatively, so index.html is
      // the only file that depends on the path (docker/web/30-base-path.sh).
      renderBuiltUrl: (_file, { hostType }) => (hostType === 'html' ? undefined : { relative: true }),
    },
    server: {
      port: 8000,
      host: true,
      allowedHosts: ['.learnops.duckdns.org'],
      proxy: {
        '/api': apiTarget,
      },
    },
  }
})