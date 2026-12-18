import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { CommandHandler } from './dispatch/dispatch'
import {
  getPresentNonBlankRepeatedStringFlag,
  getRequiredStringFlag,
  getOptionalStringFlag
} from './arguments/flags'
import { printResult } from './output/command-result-output'
import { recordAutoRouterOutcome } from '../shared/orchestration/auto-router-learning'
import { RuntimeClientError } from './runtime/connection/types'
import { resolveCoordinatorTerminalHandle } from './orchestration/identity/terminal-identity'

export type GoalPhase = {
  id: string
  title: string
  doneMeans?: string
  status: 'pending' | 'in_progress' | 'completed'
  result?: string
}

export type GoalRecord = {
  schemaVersion: 1
  id: string
  title: string
  objective: string
  createdAt: string
  updatedAt: string
  status: 'active' | 'completed'
  currentPhase: string | null
  runId?: string
  phases: GoalPhase[]
}

const goalPath = (cwd: string, id: string): string => join(cwd, '.orca', 'goals', `${id}.json`)

async function loadGoal(cwd: string, id: string): Promise<GoalRecord> {
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the persisted goal schema is versioned and all writes use GoalRecord.
    return JSON.parse(await readFile(goalPath(cwd, id), 'utf8')) as GoalRecord
  } catch {
    throw new RuntimeClientError(
      'not_found',
      `Goal '${id}' was not found in ${join(cwd, '.orca', 'goals')}.`
    )
  }
}

async function saveGoal(cwd: string, goal: GoalRecord): Promise<void> {
  await mkdir(join(cwd, '.orca', 'goals'), { recursive: true })
  await writeFile(goalPath(cwd, goal.id), `${JSON.stringify(goal, null, 2)}\n`, { mode: 0o600 })
}

const now = (): string => new Date().toISOString()

function phases(flags: Map<string, string | boolean>): GoalPhase[] {
  const values = getPresentNonBlankRepeatedStringFlag(flags, 'phase')
  if (values.length === 0) {
    throw new RuntimeClientError('invalid_argument', 'goal create requires at least one --phase.')
  }
  return values.map((value, index) => {
    const [title, doneMeans] = value.split('::', 2)
    return {
      id: `phase-${index + 1}`,
      title: title.trim(),
      ...(doneMeans?.trim() ? { doneMeans: doneMeans.trim() } : {}),
      status: index === 0 ? 'in_progress' : 'pending'
    }
  })
}

export const GOAL_HANDLERS: Record<string, CommandHandler> = {
  'goal create': async ({ flags, cwd, json, client }) => {
    const timestamp = now()
    const goal: GoalRecord = {
      schemaVersion: 1,
      id: randomUUID().slice(0, 12),
      title: getRequiredStringFlag(flags, 'title'),
      objective: getRequiredStringFlag(flags, 'objective'),
      createdAt: timestamp,
      updatedAt: timestamp,
      status: 'active',
      currentPhase: 'phase-1',
      phases: phases(flags)
    }
    if (typeof client.call === 'function') {
      const from = await resolveCoordinatorTerminalHandle(flags, cwd, client)
      const run = await client.call<{ run: { id: string } }>('orchestration.runCreate', {
        objective: goal.objective,
        from
      })
      goal.runId = run.result.run.id
    }
    await saveGoal(cwd, goal)
    printResult(
      { id: 'goal-create', ok: true, result: goal, _meta: { runtimeId: 'local' } },
      json,
      (value) => `Created goal ${value.id}: ${value.title}`
    )
  },
  'goal show': async ({ flags, cwd, json }) => {
    const goal = await loadGoal(cwd, getRequiredStringFlag(flags, 'id'))
    printResult(
      { id: 'goal-show', ok: true, result: goal, _meta: { runtimeId: 'local' } },
      json,
      (value) =>
        `${value.id} [${value.status}] ${value.title}\n${value.phases.map((phase) => `${phase.status === 'in_progress' ? '→' : phase.status === 'completed' ? '✓' : '·'} ${phase.id}: ${phase.title}`).join('\n')}`
    )
  },
  'goal outcome': async ({ flags, cwd, json }) => {
    const outcome = getRequiredStringFlag(flags, 'outcome')
    if (outcome !== 'success' && outcome !== 'failure') {
      throw new RuntimeClientError('invalid_argument', '--outcome must be success or failure.')
    }
    const state = await recordAutoRouterOutcome(cwd, {
      taskClass: getRequiredStringFlag(flags, 'task-class'),
      route: getRequiredStringFlag(flags, 'route'),
      outcome
    })
    printResult(
      { id: 'goal-outcome', ok: true, result: state, _meta: { runtimeId: 'local' } },
      json,
      (value) =>
        `Recorded ${value.records.at(-1)?.outcome} outcome for ${value.records.at(-1)?.route}`
    )
  },
  'goal advance': async ({ flags, cwd, json }) => {
    const goal = await loadGoal(cwd, getRequiredStringFlag(flags, 'id'))
    if (goal.status === 'completed' || !goal.currentPhase) {
      throw new RuntimeClientError('invalid_argument', 'Goal is already completed.')
    }
    const current = goal.phases.find((phase) => phase.id === goal.currentPhase)
    if (!current) {
      throw new RuntimeClientError(
        'invalid_argument',
        `Goal phase '${goal.currentPhase}' is missing.`
      )
    }
    current.status = 'completed'
    const result = getOptionalStringFlag(flags, 'result')
    if (result) {
      current.result = result
    }
    const next = goal.phases.find((phase) => phase.status === 'pending')
    if (next) {
      next.status = 'in_progress'
      goal.currentPhase = next.id
    } else {
      goal.currentPhase = null
      goal.status = 'completed'
    }
    goal.updatedAt = now()
    await saveGoal(cwd, goal)
    printResult(
      { id: 'goal-advance', ok: true, result: goal, _meta: { runtimeId: 'local' } },
      json,
      (value) => `${value.status}: ${value.currentPhase ?? 'all phases complete'}`
    )
  }
}
