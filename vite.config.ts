import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
// En dev, un backend local n'est pas toujours lancé : viser le backend déployé
// par défaut évite « impossible de contacter le serveur » au premier essai.
// Pour tester un backend local : VITE_PROXY_TARGET=http://127.0.0.1:3001.
// Le backend refuse les écritures si l'Origin n'est pas celui du site déployé
// (« Origine de la requête non autorisée ») : le proxy renvoie donc l'origine
// de production, surchargeable avec VITE_PROXY_ORIGIN.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: env.VITE_PROXY_TARGET || 'https://back-transport.onrender.com',
          changeOrigin: true,
          headers: {
            origin: env.VITE_PROXY_ORIGIN || 'https://front-transport-chi.vercel.app',
          },
        },
      },
    },
  }
})
