import { Github, Globe2, Moon, ScanSearch, Sun } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const personalSiteUrl = 'https://dnxbhhz.github.io/'
const githubRepoUrl = 'https://github.com/dnxbhhz/modalmark-studio'

type AppHeaderProps = {
  isDark: boolean
  isWorkspace: boolean
  onToggleTheme: () => void
}

export function AppHeader({
  isDark,
  isWorkspace,
  onToggleTheme,
}: AppHeaderProps) {
  return (
    <header
      className={cn(
        'flex h-14 shrink-0 items-center justify-between border-b bg-background',
        !isWorkspace && 'sticky top-0 z-40',
      )}
    >
      <Link
        to="/"
        className="flex min-w-0 items-center gap-2 text-left sm:gap-3"
      >
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs sm:size-10">
          <ScanSearch className="size-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="hidden text-sm text-muted-foreground md:block">
            Multimodal annotation
          </p>
          <h1 className="truncate text-base font-semibold tracking-tight sm:text-xl">
            ModalMark<span className="hidden sm:inline"> Studio</span>
          </h1>
        </div>
      </Link>

      <nav
        className="flex shrink-0 items-center gap-0.5 sm:gap-1"
        aria-label="Project links"
      >
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 sm:size-9"
          asChild
        >
          <a
            href={personalSiteUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="Open personal website"
            title="个人网站"
          >
            <Globe2 className="size-4" aria-hidden="true" />
          </a>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 sm:size-9"
          asChild
        >
          <a
            href={githubRepoUrl}
            target="_blank"
            rel="noreferrer"
            aria-label="Open GitHub repository"
            title="GitHub 源码"
          >
            <Github className="size-4" aria-hidden="true" />
          </a>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-8 sm:size-9"
          aria-label="Toggle theme"
          title="切换主题"
          onClick={onToggleTheme}
        >
          {isDark ? (
            <Sun className="size-4" aria-hidden="true" />
          ) : (
            <Moon className="size-4" aria-hidden="true" />
          )}
        </Button>
      </nav>
    </header>
  )
}
