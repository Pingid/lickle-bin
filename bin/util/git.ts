import { promises as fs } from 'node:fs'
import { resolve } from 'node:path'
import { $ } from 'execa'

import { fix_owner, getUserOpts } from './util.js'

export const git = {
  current_hash: async () => {
    const diff = await $`git diff HEAD`.then((r) => r.stdout.trim())
    const hash = await $({ input: diff })`git hash-object --stdin`.then((r) => r.stdout.trim())
    return hash
  },
  has_changes: async () =>
    !(await $`git diff --quiet`.catch(() => false)) || !(await $`git diff --cached --quiet`.catch(() => false)),
  worktree: async <R>(opts: { hash: string; dir: string }, fn: (p: { cwd: string }) => Promise<R>) => {
    const worktree_dir = resolve(opts.dir)
    const path = resolve(worktree_dir, opts.hash)
    await fs.mkdir(worktree_dir, { recursive: true })
    await fix_owner(worktree_dir)
    const user_opts = getUserOpts()
    try {
      await $({ ...user_opts })`git worktree add --detach ${path} ${opts.hash}`
      await $({ cwd: path, ...user_opts })`pnpm install`
      return await fn({ cwd: path })
    } finally {
      await $({ ...user_opts })`git worktree remove --force ${path}`.catch(() => null)
    }
  },
  info: async (hash: string) => {
    const output = await $`git show -s --pretty=format:%h\ %s ${hash}`
    return output.stdout.trim()
  },
  rev: (rev: string) => $`git rev-parse ${rev}`.then((r) => r.stdout.trim()),
}
