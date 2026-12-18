import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'
import type { CommandSpec } from '../discovery/command-spec'

export const GOAL_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['goal', 'create'],
    summary: 'Create a resumable, staged goal',
    usage:
      'orca goal create --title <text> --objective <text> --phase <title[::done-means]> [--phase ...] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'title', 'objective', 'phase', 'from'],
    repeatableFlags: ['phase'],
    notes: [
      'Goals persist under .orca/goals in the current workspace.',
      'A goal advances one phase at a time; it never starts background workers by itself.',
      'Goal creation binds a real orchestration Run when invoked with a connected runtime.'
    ]
  },
  {
    path: ['goal', 'show'],
    summary: 'Show a goal and its current phase',
    usage: 'orca goal show --id <goal_id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id']
  },
  {
    path: ['goal', 'outcome'],
    summary: 'Record a validated AutoRouter outcome for bounded learning',
    usage:
      'orca goal outcome --task-class <class> --route <route> --outcome success|failure [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'task-class', 'route', 'outcome']
  },
  {
    path: ['goal', 'advance'],
    summary: 'Complete the current phase and move to the next one',
    usage: 'orca goal advance --id <goal_id> [--result <text>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'id', 'result']
  }
]
