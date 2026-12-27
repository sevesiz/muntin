/** Claude Code's cloud sessions that a session here started. Claude reads them and reports, as Muntin can't read them itself. */
import { blocksOf } from './pastes.ts'
import type { Turn } from './types'

export type CloudState = 'working' | 'done' | 'failed'
export type Cloud = { id: string; url: string; /** The session that started it. */ parent: string; folder: string; title: string; model?: string; state: CloudState; at: number; /** The last report, or message to it. */ heard: number; log: { who: 'user' | 'claude'; text: string; at: number }[] }
/** What a cloud session would get to see. `ahead`: commits that aren't on GitHub, null when the branch isn't there. */
export type Code = { repo: string | null; branch: string; changed: number; ahead: number | null }

export const cloudTools = ['start_cloud_session', 'message_cloud_session', 'report_cloud_session']
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** Says what leaves this computer, and what the cloud won't have. */
export function whatGoes(code: Code | null, folder: string): string {
  const usage = 'It counts toward your Claude limits.'
  if (!code) return `Muntin finds no Git repository in ${folder}, so Claude Code decides what goes to Claude’s cloud. ${usage}`
  if (!code.repo) return `This repository isn’t on GitHub, so it is packed and uploaded with its whole history${code.changed ? ', and with uncommitted changes to files that Git knows' : ''}. ${usage}`
  const missing = [code.changed && `${count(code.changed, 'changed file')}`, code.ahead && `${count(code.ahead, 'commit')} that you haven’t pushed`].filter(Boolean).join(' and ')
  return [
    `Claude’s cloud gets ${code.repo}${code.branch ? `, branch ${code.branch}` : ''}.`,
    missing && `It won’t have ${missing}.`,
    code.ahead === null && code.branch && 'This branch may not be on GitHub.',
    usage,
  ].filter(Boolean).join(' ')
}

/** Nothing was heard of it for so long that it may have ended. */
export const silent = (c: Cloud, now: number) => c.state === 'working' && now - c.heard > 3_600_000
export const stateWord = (c: Cloud, now: number) => (silent(c, now) ? 'No news' : { working: 'Working', done: 'Finished', failed: 'Failed' }[c.state])

/** The conversation as far as it is known here. */
export const turnsOf = (c: Cloud): Turn[] => c.log.map((l, i) => ({ id: `${c.id}-${i}`, role: l.who, blocks: blocksOf(l.text), at: l.at, end: l.at }))

export function report(c: Cloud, state: CloudState, text: string, now: number): Cloud {
  // The same words again are no news.
  const again = c.log.at(-1)?.who === 'claude' && c.log.at(-1)?.text === text
  return { ...c, state, heard: now, log: again || !text ? c.log : [...c.log, { who: 'claude' as const, text, at: now }].slice(-60) }
}
