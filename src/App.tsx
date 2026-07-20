import { useEffect, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AppHeader } from '@/components/layout/app-header'
import { cn } from '@/lib/utils'
import { HomePage } from '@/pages/home-page'
import { WorkspacePage } from '@/pages/workspace-page'

function AppLayout() {
  const location = useLocation()
  const isWorkspace = location.pathname.startsWith('/tasks/')
  const [isDark, setIsDark] = useState(() => {
    const storedTheme = window.localStorage.getItem('theme')

    return storedTheme ? storedTheme === 'dark' : true
  })

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark)
    window.localStorage.setItem('theme', isDark ? 'dark' : 'light')
  }, [isDark])

  return (
    <main
      className={cn(
        'bg-background text-foreground',
        isWorkspace ? 'h-dvh overflow-hidden' : 'min-h-screen',
      )}
    >
      <div
        className={cn(
          'mx-auto flex w-full max-w-7xl flex-col px-3 sm:px-4 lg:px-6 xl:px-8',
          isWorkspace
            ? 'h-full min-h-0 overflow-hidden py-2 sm:py-3 lg:py-4'
            : 'min-h-screen py-3 sm:py-4',
        )}
      >
        <AppHeader
          isDark={isDark}
          isWorkspace={isWorkspace}
          onToggleTheme={() => setIsDark((value) => !value)}
        />
        <Outlet />
      </div>
    </main>
  )
}

function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="tasks/:taskId/annotate" element={<WorkspacePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

export default App
