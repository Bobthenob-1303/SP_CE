import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './', // relative paths, so the site also works from a GitHub Pages sub-folder (user.github.io/repo/)
})
