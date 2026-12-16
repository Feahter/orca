import { describe, expect, test } from 'vitest'
import {
  classifyAutoRouterTask,
  routeAutoRouterTask,
  validateAutoRouterTaskGraph
} from './auto-router-policy'

describe('auto router policy', () => {
  test('keeps read-only tasks on a single low-effort executor', () => {
    expect(routeAutoRouterTask({ text: 'List the source files' })).toMatchObject({
      complexity: 'low',
      risk: 'low',
      topology: 'single',
      roles: ['executor'],
      workerEffort: 'low',
      maxWorkers: 1
    })
  })

  test('raises the gradient for risky architectural work', () => {
    const route = routeAutoRouterTask({
      text: 'Design and implement a production payment migration'
    })
    expect(route).toMatchObject({
      complexity: 'critical',
      risk: 'high',
      topology: 'multi-lead',
      plannerEffort: 'high',
      reviewerEffort: 'high',
      maxWorkers: 5,
      maxEscalations: 2
    })
  })

  test('adapts effort after repeated failures without exceeding the ceiling', () => {
    expect(
      routeAutoRouterTask({ text: 'Fix the login code', historicalFailures: 2 }).workerEffort
    ).toBe('xhigh')
    expect(
      routeAutoRouterTask({ text: 'Fix the login code', historicalFailures: 99 }).workerEffort
    ).toBe('max')
  })

  test('rejects unknown dependencies and cycles', () => {
    expect(() => validateAutoRouterTaskGraph([{ id: 'a', dependsOn: ['missing'] }], 2)).toThrow(
      'unknown AutoRouter dependency'
    )
    expect(() =>
      validateAutoRouterTaskGraph(
        [
          { id: 'a', dependsOn: ['b'] },
          { id: 'b', dependsOn: ['a'] }
        ],
        2
      )
    ).toThrow('cyclic AutoRouter task graph')
  })

  test('always provides a reason for the route', () => {
    expect(classifyAutoRouterTask({ text: 'do something' }).reasons.length).toBeGreaterThan(0)
  })
})
