import { Route, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useTranslate } from '@/i18n/use-translate'
import { routeAutoRouterTask } from '../../../../../../shared/orchestration/auto-router-policy'

export function NativeChatComposerAutoRouter({ prompt }: { prompt: string }): React.JSX.Element {
  const t = useTranslate()
  const route = routeAutoRouterTask({ text: prompt })
  const disabled = prompt.trim().length === 0
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          aria-label={t(
            'components.native-chat.composer.autoRouterPreview',
            'Preview automatic orchestration route'
          )}
        >
          <span className="inline-flex items-center gap-1.5">
            <Route className="size-3.5" />
            <span data-composer-label>{t('components.native-chat.composer.auto', 'Auto')}</span>
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-80">
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex items-center gap-2 font-medium">
            <ShieldCheck className="size-4 text-workspace-status-review" />
            <span>
              {t('components.native-chat.composer.autoRoutePreview', 'Auto route preview')}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-muted-foreground">
            <span>{t('components.native-chat.composer.topology', 'Topology')}</span>
            <span className="text-foreground">{route.topology}</span>
            <span>{t('components.native-chat.composer.complexity', 'Complexity')}</span>
            <span className="text-foreground">{route.complexity}</span>
            <span>{t('components.native-chat.composer.risk', 'Risk')}</span>
            <span className="text-foreground">{route.risk}</span>
            <span>{t('components.native-chat.composer.workerEffort', 'Worker effort')}</span>
            <span className="text-foreground">{route.workerEffort}</span>
            <span>{t('components.native-chat.composer.maxWorkers', 'Max workers')}</span>
            <span className="text-foreground">{route.maxWorkers}</span>
            <span>{t('components.native-chat.composer.maxParallel', 'Max parallel')}</span>
            <span className="text-foreground">{route.maxParallelWorkers}</span>
          </div>
          <div>
            <div className="mb-1 text-xs text-muted-foreground">
              {t('components.native-chat.composer.roles', 'Roles')}
            </div>
            <div className="rounded-md bg-muted px-2 py-1 text-xs">{route.roles.join(' → ')}</div>
          </div>
          <div className="text-xs text-muted-foreground">
            {t(
              'components.native-chat.composer.autoRouteReviewHint',
              'Review the route before using the bounded Auto execution command.'
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
