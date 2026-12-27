import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export default defineConfig({ plugins: [svelte()], build: { rollupOptions: { input: ['index.html', 'phone.html'] } }, server: { port: 5199, strictPort: true, host: '127.0.0.1' } })
