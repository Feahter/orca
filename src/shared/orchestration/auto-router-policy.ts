export const AUTO_ROUTER_COMPLEXITIES = ['low', 'medium', 'high', 'critical'] as const
export type AutoRouterComplexity = (typeof AUTO_ROUTER_COMPLEXITIES)[number]

export const AUTO_ROUTER_RISKS = ['low', 'medium', 'high'] as const
export type AutoRouterRisk = (typeof AUTO_ROUTER_RISKS)[number]

export const AUTO_ROUTER_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'] as const
export type AutoRouterEffort = (typeof AUTO_ROUTER_EFFORTS)[number]

export type AutoRouterRole = 'planner' | 'explorer' | 'executor' | 'reviewer' | 'resolver'

export type AutoRouterRoute = {
  complexity: AutoRouterComplexity
  risk: AutoRouterRisk
  topology: 'single' | 'planner-with-workers' | 'multi-lead'
  roles: AutoRouterRole[]
  plannerEffort: AutoRouterEffort
  workerEffort: AutoRouterEffort
  reviewerEffort: AutoRouterEffort
  maxWorkers: number
  maxParallelWorkers: number
  maxEscalations: number
  reasons: string[]
}

export type AutoRouterSignal = {
  text: string
  historicalFailures?: number
}

const bumpEffort = (effort: AutoRouterEffort): AutoRouterEffort => {
  const index = AUTO_ROUTER_EFFORTS.indexOf(effort)
  return AUTO_ROUTER_EFFORTS[Math.min(AUTO_ROUTER_EFFORTS.length - 1, index + 1)]
}

export function classifyAutoRouterTask(
  signal: AutoRouterSignal
): Pick<AutoRouterRoute, 'complexity' | 'risk' | 'reasons'> {
  const text = signal.text.toLocaleLowerCase()
  let complexityScore = 0
  let riskScore = 0
  const reasons: string[] = []

  if (
    signal.text.length > 500 ||
    /architecture|architect|refactor|migration|system|架构|重构|迁移|系统/.test(text)
  ) {
    complexityScore += 2
    reasons.push('design or cross-boundary work')
  }
  if (/multiple|parallel|compare|alternatives|多个|并行|比较|方案/.test(text)) {
    complexityScore += 1
    reasons.push('parallel or multi-option work')
  }
  if (/code|implement|modify|fix|代码|实现|修改|修复/.test(text)) {
    complexityScore += 1
    reasons.push('requires engineering execution')
  }
  if (
    /payment|auth|permission|secret|production|delete|security|支付|认证|权限|密钥|生产|删除|安全/.test(
      text
    )
  ) {
    riskScore += 2
    reasons.push('high blast radius or failure cost')
  }
  if (/read-only|explain|summarize|search|list|只读|解释|总结|搜索|列出/.test(text)) {
    complexityScore -= 1
    reasons.push('read-only or information gathering')
  }

  return {
    complexity: AUTO_ROUTER_COMPLEXITIES[Math.max(0, Math.min(3, complexityScore))],
    risk: riskScore >= 2 ? 'high' : riskScore === 1 ? 'medium' : 'low',
    reasons: reasons.length > 0 ? reasons : ['default task gradient']
  }
}

export function routeAutoRouterTask(signal: AutoRouterSignal): AutoRouterRoute {
  const classification = classifyAutoRouterTask(signal)
  const { complexity, risk } = classification
  const high = complexity === 'high' || complexity === 'critical'
  const critical = complexity === 'critical'
  let workerEffort: AutoRouterEffort = complexity === 'low' ? 'low' : 'medium'
  const historicalFailures = signal.historicalFailures ?? 0
  if (historicalFailures > 0) {
    for (let failure = 0; failure < historicalFailures; failure += 1) {
      workerEffort = bumpEffort(workerEffort)
    }
  }

  return {
    ...classification,
    topology: complexity === 'low' ? 'single' : critical ? 'multi-lead' : 'planner-with-workers',
    roles:
      complexity === 'low'
        ? ['executor']
        : critical
          ? ['planner', 'explorer', 'executor', 'reviewer']
          : ['planner', 'executor', 'reviewer'],
    plannerEffort: high || risk === 'high' ? 'high' : 'medium',
    workerEffort,
    reviewerEffort: high || risk !== 'low' ? 'high' : 'medium',
    maxWorkers: complexity === 'low' ? 1 : critical ? 5 : complexity === 'high' ? 3 : 2,
    maxParallelWorkers: complexity === 'low' ? 1 : 3,
    maxEscalations: risk === 'high' ? 2 : 1
  }
}

export function validateAutoRouterTaskGraph(
  tasks: readonly { id: string; dependsOn: readonly string[] }[],
  maxWorkers: number
): void {
  if (tasks.length === 0 || tasks.length > maxWorkers) {
    throw new Error('invalid AutoRouter worker count')
  }
  const ids = new Set(tasks.map((task) => task.id))
  if (ids.size !== tasks.length) {
    throw new Error('duplicate AutoRouter task id')
  }
  for (const task of tasks) {
    if (task.dependsOn.some((dependency) => !ids.has(dependency))) {
      throw new Error(`unknown AutoRouter dependency in ${task.id}`)
    }
  }
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (id: string): void => {
    if (visiting.has(id)) {
      throw new Error('cyclic AutoRouter task graph')
    }
    if (visited.has(id)) {
      return
    }
    visiting.add(id)
    const task = tasks.find((candidate) => candidate.id === id)!
    task.dependsOn.forEach(visit)
    visiting.delete(id)
    visited.add(id)
  }
  tasks.forEach((task) => visit(task.id))
}
