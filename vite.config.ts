import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// 生产版本部署在 GitHub Pages 的仓库子路径，本地开发继续使用根路径。
export default defineConfig(({ mode }) => ({
  base: mode === 'production' ? '/modalmark-studio/' : '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
}))
