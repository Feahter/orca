import { getRequiredStringFlag, getOptionalStringFlag } from '../arguments/flags'
import { printResult } from '../output/command-result-output'
import type { CommandHandler } from '../dispatch/dispatch'
import type { RuntimeClient } from '../runtime/client'
import { callOrchestrationMutation } from './recovery/mutation-request'
import { resolveCoordinatorTerminalHandle } from './identity/terminal-identity'
import type { WorkerStartAgentReceipt } from './workers/worker-start-agent-view'
import {
  routeAutoRouterTask,
  validateAutoRouterTaskGraph,
  type AutoRouterTaskPlan
} from '../../shared/orchestration/auto-router-policy'
import { readAutoRouterLearning } from '../../shared/orchestration/auto-router-learning'

export type AutoPlanResult = {
  route: ReturnType<typeof routeAutoRouterTask>
  execution: 'plan-only'
}

export type AutoRunResult = {
  route: ReturnType<typeof routeAutoRouterTask>
  execution: 'planned' | 'started' | 'coordinating'
  started: { role: string; taskId: string; dispatchId?: string; state?: string }[]
  runId?: string
  coordinatorRunId?: string
  stoppedReason?: string
  complete: boolean
}

const roleSpec = (prompt: string, task: AutoRouterTaskPlan): string =>
  `AutoRouter role: ${task.role}\n\nObjective:\n${prompt}\n\nRole objective:\n${task.objective}\n\n${task.handoff ? `Required handoff from ${task.handoff.fromTaskId}: include ${task.handoff.fields.join(', ')}.` : 'This is the first stage and creates the initial plan.'}\n\nReport completion or blockers to the coordinator. Do not create additional workers.`

export const ORCHESTRATION_AUTO_HANDLER: Record<string, CommandHandler> = {
  'orchestration auto-plan': async ({ flags, cwd, json }) => {
    const prompt = getRequiredStringFlag(flags, 'prompt')
    const learning = await readAutoRouterLearning(cwd)
    const historicalFailures = learning.records.filter(
      (record) => record.outcome === 'failure'
    ).length
    const route = routeAutoRouterTask({ text: prompt, historicalFailures })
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
    const learning = await readAutoRouterLearning(cwd)
    const historicalFailures = learning.records.filter(
      (record) => record.outcome === 'failure'
    ).length
    const route = routeAutoRouterTask({ text: prompt, historicalFailures })
    const graph = route.taskPlans.map((task) => ({
      id: task.id,
      dependsOn: task.dependsOn
    }))

    validateAutoRouterTaskGraph(graph, route.maxWorkers)
    let runId = getOptionalStringFlag(flags, 'run')
    if (flags.has('execute') && !runId) {
      const from = await resolveCoordinatorTerminalHandle(flags, cwd, client)
      if (!from) {
        throw new Error('AutoRouter execution requires a coordinator terminal handle')
      }
      const run = await callOrchestrationMutation<{ run: { id: string } }>(
        client,
        flags,
        'orchestration.runCreate',
        { objective: prompt, from }
      )
      runId = run.result.run.id
    }
    let coordinatorRunId: string | undefined
    if (flags.has('execute') && flags.has('coordinator')) {
      const from = await resolveCoordinatorTerminalHandle(flags, cwd, client)
      if (!from) {
        throw new Error('Coordinator execution requires a coordinator terminal handle')
      }
      const coordinator = await callOrchestrationMutation<{ runId: string }>(
        client,
        flags,
        'orchestration.run',
        {
          from,
          maxConcurrent: route.maxParallelWorkers,
          spec: JSON.stringify({ objective: prompt, tasks: route.taskPlans })
        }
      )
      coordinatorRunId = coordinator.result.runId
    }
    const started: AutoRunResult['started'] = []
    let stoppedReason: string | undefined
    if (flags.has('execute') && !flags.has('coordinator')) {
      const from = await resolveCoordinatorTerminalHandle(flags, cwd, client)
      if (!from) {
        throw new Error('AutoRouter execution requires a coordinator terminal handle')
      }
      for (const task of route.taskPlans) {
        try {
          const result = await startAutoWorker(client, flags, {
            prompt,
            task,
            deps: started.at(-1)?.taskId,
            run: runId,
            from,
            model: getOptionalStringFlag(flags, 'model') ?? task.model,
            effort: task.effort
          })
          started.push({
            role: task.role,
            taskId: result.result.taskId,
            dispatchId: result.result.dispatchId,
            state: result.result.state
          })
          if (result.result.state !== 'ready') {
            stoppedReason = `${task.id} returned ${result.result.state}`
            break
          }
        } catch (error) {
          stoppedReason = error instanceof Error ? error.message : String(error)
          break
        }
      }
    }
    const result: AutoRunResult = {
      route,
      execution: flags.has('coordinator')
        ? 'coordinating'
        : flags.has('execute')
          ? 'started'
          : 'planned',
      runId,
      coordinatorRunId,
      started,
      complete:
        !flags.has('execute') ||
        (flags.has('coordinator') ? false : started.length === route.taskPlans.length),
      ...(stoppedReason ? { stoppedReason } : {})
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
    task: AutoRouterTaskPlan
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
      spec: roleSpec(input.prompt, input.task),
      taskTitle: `AutoRouter ${input.task.role}`,
      ...(input.deps ? { deps: JSON.stringify([input.deps]) } : {}),
      ...(input.run ? { run: input.run } : {}),
      from: input.from,
      model: input.model,
      effort: input.effort,
      devMode: false
    }
  )
}
