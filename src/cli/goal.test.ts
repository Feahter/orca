import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GOAL_HANDLERS, type GoalRecord } from './goal'
import { REPEATED_FLAG_SEPARATOR } from './arguments/args'

const context = (cwd: string, flags: Map<string, string | boolean>) => ({
  cwd,
  flags,
  json: true,
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: goal handlers do not use the runtime client.
  client: {} as never
})

describe('goal CLI', () => {
  let cwd: string
  beforeEach(async () => {
    cwd = await mkdtemp(join(tmpdir(), 'orca-goal-'))
  })
  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true })
  })

  it('creates and persists an ordered phase plan', async () => {
    const output = vi.spyOn(console, 'log').mockImplementation(() => {})
    await GOAL_HANDLERS['goal create'](
      context(
        cwd,
        new Map([
          ['title', 'AutoRouter completion'],
          ['objective', 'Finish bounded AutoRouter integration'],
          [
            'phase',
            `Model routing::roles have model assignments${REPEATED_FLAG_SEPARATOR}Task graph::tasks are split and validated`
          ]
        ])
      )
    )
    const files = await readdir(join(cwd, '.orca', 'goals'))
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: this file was written by the goal handler and is validated by the assertions below.
    const goal = JSON.parse(
      await readFile(join(cwd, '.orca', 'goals', files[0]!), 'utf8')
    ) as GoalRecord
    expect(goal.phases.map((phase) => phase.status)).toEqual(['in_progress', 'pending'])
    output.mockRestore()
  })

  it('advances one phase and records its result', async () => {
    const output = vi.spyOn(console, 'log').mockImplementation(() => {})
    await GOAL_HANDLERS['goal create'](
      context(
        cwd,
        new Map([
          ['title', 'Goal'],
          ['objective', 'Objective'],
          ['phase', `First${REPEATED_FLAG_SEPARATOR}Second`]
        ])
      )
    )
    const files = await readdir(join(cwd, '.orca', 'goals'))
    const id = files[0]!.replace('.json', '')

    await GOAL_HANDLERS['goal advance'](
      context(
        cwd,
        new Map([
          ['id', id],
          ['result', 'verified']
        ])
      )
    )
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: this file was written by the goal handler and is validated by the assertions below.
    const goal = JSON.parse(
      await readFile(join(cwd, '.orca', 'goals', files[0]!), 'utf8')
    ) as GoalRecord
    expect(goal.phases[0]).toMatchObject({ status: 'completed', result: 'verified' })

    expect(goal.currentPhase).toBe('phase-2')
    output.mockRestore()
  })
})
