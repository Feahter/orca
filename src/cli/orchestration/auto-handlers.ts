import { getRequiredStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import type { CommandHandler } from '../dispatch/dispatch'
import { routeAutoRouterTask } from '../../shared/orchestration/auto-router-policy'

export type AutoPlanResult = {
  route: ReturnType<typeof routeAutoRouterTask>
  execution: 'plan-only'
}

export const ORCHESTRATION_AUTO_HANDLER: Record<string, CommandHandler> = {
  'orchestration auto-plan': async ({ flags, json }) => {
    const prompt = getRequiredStringFlag(flags, 'prompt')
    const route: AutoPlanResult['route'] = routeAutoRouterTask({ text: prompt })
    const result: AutoPlanResult = { route, execution: 'plan-only' }
    if (flags.has('full')) {
      printResult(
        { id: 'auto-plan', ok: true, result, _meta: { runtimeId: 'local' } },
        json,
        (value) => {
          const roles = value.route.roles.join(' → ')
          return `${value.route.topology}: ${roles} (${value.route.complexity}/${value.route.risk})`
        }
      )
      return
    }
    printResult(
      { id: 'auto-plan', ok: true, result, _meta: { runtimeId: 'local' } },
      json,
      (value) =>
        `${value.route.topology} · ${value.route.complexity}/${value.route.risk} · ${value.route.roles.join(' → ')}`
    )
  }
}
