import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const platformRoot = path.resolve(__dirname, '..')

const repos = [
  { name: 'chatbridge-platform', dir: platformRoot },
  { name: 'chatbridge-plugin-chess', dir: path.resolve(platformRoot, '../chatbridge-plugin-chess') },
  { name: 'chatbridge-plugin-vocab-builder', dir: path.resolve(platformRoot, '../chatbridge-plugin-vocab-builder') },
  { name: 'chatbridge-plugin-math-defender', dir: path.resolve(platformRoot, '../chatbridge-plugin-math-defender') },
]

function readGitStatus(repoDir) {
  const result = spawnSync('git', ['status', '--short'], {
    cwd: repoDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  if (result.status !== 0) {
    const stderr = (result.stderr || '').trim()
    throw new Error(`Failed to read git status for ${repoDir}${stderr ? `: ${stderr}` : ''}`)
  }

  return result.stdout.trim()
}

const dirtyRepos = []

for (const repo of repos) {
  if (!existsSync(repo.dir)) {
    continue
  }

  const status = readGitStatus(repo.dir)
  if (status) {
    dirtyRepos.push({ ...repo, status })
  }
}

if (dirtyRepos.length > 0) {
  console.error('[chatbridge] Release-candidate check failed: the following repos still have uncommitted changes:\n')
  for (const repo of dirtyRepos) {
    console.error(`- ${repo.name}`)
    console.error(repo.status)
    console.error('')
  }
  console.error('[chatbridge] Commit or discard those changes before cutting the final release candidate.')
  process.exit(1)
}

console.log('[chatbridge] Release-candidate check passed: platform and sibling plugin repos are clean.')
