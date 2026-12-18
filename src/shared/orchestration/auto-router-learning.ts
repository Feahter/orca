import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export type AutoRouterLearningRecord = {
  schemaVersion: 1
  taskClass: string
  route: string
  outcome: 'success' | 'failure'
  recordedAt: string
  source: 'explicit-validation'
}

export type AutoRouterLearningState = {
  schemaVersion: 1
  records: AutoRouterLearningRecord[]
}

const path = (cwd: string): string => join(cwd, '.orca', 'auto-router-learning.json')

export async function readAutoRouterLearning(cwd: string): Promise<AutoRouterLearningState> {
  try {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the learning file is written by recordAutoRouterOutcome with the same versioned schema.
    return JSON.parse(await readFile(path(cwd), 'utf8')) as AutoRouterLearningState
  } catch {
    return { schemaVersion: 1, records: [] }
  }
}

export async function recordAutoRouterOutcome(
  cwd: string,
  input: Omit<AutoRouterLearningRecord, 'schemaVersion' | 'recordedAt' | 'source'>
): Promise<AutoRouterLearningState> {
  const state = await readAutoRouterLearning(cwd)
  const next: AutoRouterLearningState = {
    schemaVersion: 1,
    records: [
      ...state.records,
      {
        ...input,
        schemaVersion: 1 as const,
        recordedAt: new Date().toISOString(),
        source: 'explicit-validation' as const
      }
    ].slice(-100)
  }
  await mkdir(join(cwd, '.orca'), { recursive: true })
  await writeFile(path(cwd), `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 })
  return next
}
