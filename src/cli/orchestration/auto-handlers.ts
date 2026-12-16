import { getRequiredStringFlag, getOptionalStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import type { CommandHandler } from '../dispatch/dispatch'
import type { RuntimeClient } from '../runtime/client'
import { callOrchestrationMutation } from './recovery/mutation-request'
import { resolveCoordinatorTerminalHandle } from './identity/terminal-identity'
import type { WorkerStartAgentReceipt } from './workers/worker-start-agent-view'
import {
  routeAutoRouterTask,
  validateAutoRouterTaskGraph
} from '../../shared/orchestration/auto-router-policy'

export type AutoPlanResult = {
  route: ReturnType<typeof routeAutoRouterTask>
  execution: 'plan-only'
}

export type AutoRunResult = {
  route: ReturnType<typeof routeAutoRouterTask>
  execution: 'planned' | 'started'
  started: { role: string; taskId: string; dispatchId?: string; state?: string }[]
}

const roleSpec = (prompt: string, role: string): string =>
  `AutoRouter role: ${role}\n\nObjective:\n${prompt}\n\nReport completion or blockers to the coordinator. Do not create additional workers.`

export const ORCHESTRATION_AUTO_HANDLER: Record<string, CommandHandler> = {
  'orchestration auto-plan': async ({ flags, json }) => {
    const prompt = getRequiredStringFlag(flags, 'prompt')
    const route = routeAutoRouterTask({ text: prompt })
    const result: AutoPlanResult = { route, execution: 'plan-only' }
    printResult(
      { id: 'auto-plan', ok: true, result, _meta: { runtimeId: 'local' } },
      json,
      (value) =>
        `${value.route.topology}: ${value.route.roles.join(' → ')} (${value.route.complexity}/${value.route.risk})`
    )
  },

  'orchestration auto-run': async ({ flags, client, cwd, json }) => {
    const prompt = getRequiredStringFlag(flags, 'prompt')
    const route = routeAutoRouterTask({ text: prompt })
    const graph = route.roles.map((role, index) => ({
      id: role,
      dependsOn: route.roles.slice(0, index)
    }))
    validateAutoRouterTaskGraph(graph, route.maxWorkers)
    const started: AutoRunResult['started'] = []
    if (flags.has('execute')) {
      const from = await resolveCoordinatorTerminalHandle(flags, cwd, client)
      if (!from) {
        throw new Error('AutoRouter execution requires a coordinator terminal handle')
      }
      for (const role of route.roles) {
        const result = await startAutoWorker(client, flags, {
          prompt,
          role,
          deps: started.at(-1)?.taskId,
          run: getOptionalStringFlag(flags, 'run'),
          from,
          model: getOptionalStringFlag(flags, 'model'),
          effort:
            role === 'planner'
              ? route.plannerEffort
              : role === 'reviewer'
                ? route.reviewerEffort
                : route.workerEffort
        })
        started.push({
          role,
          taskId: result.result.taskId,
          dispatchId: result.result.dispatchId,
          state: result.result.state
        })
        if (result.result.state !== 'ready') {
          break
        }
      }
    }
    const result: AutoRunResult = {
      route,
      execution: flags.has('execute') ? 'started' : 'planned',
      started
    }
    printResult(
      { id: 'auto-run', ok: true, result, _meta: { runtimeId: 'local' } },
      json,
      (value) =>
        `${value.execution}: ${value.route.roles.join(' → ')}; started=${value.started.length}/${value.route.maxWorkers}`
    )
  }
}

async function startAutoWorker(
  client: RuntimeClient,
  flags: Map<string, string | boolean>,
  input: {
    prompt: string
    role: string
    deps?: string
    run?: string
    from: string
    model?: string
    effort: string
  }
) {
  return callOrchestrationMutation<WorkerStartAgentReceipt>(
    client,
    flags,
    'orchestration.workerStart',
    {
      spec: roleSpec(input.prompt, input.role),
      taskTitle: `AutoRouter ${input.role}`,
      ...(input.deps ? { deps: JSON.stringify([input.deps]) } : {}),
      ...(input.run ? { run: input.run } : {}),
      from: input.from,
      model: input.model,
      effort: input.effort,
      devMode: false
    }
  )
}
