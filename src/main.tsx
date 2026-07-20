import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Hash 路由不依赖服务器回退规则，可安全刷新 GitHub Pages 详情页。 */}
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
)
