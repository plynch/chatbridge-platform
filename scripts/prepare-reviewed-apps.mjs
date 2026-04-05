import { spawnSync } from 'node:child_process'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const platformRoot = path.resolve(__dirname, '..')
const platformPublicRoot = path.join(platformRoot, 'public/reviewed-apps')
const approvedCatalogPath = path.join(platformRoot, 'src/shared/chatbridge/approvedCatalogSnapshots.json')

const apps = [
  {
    id: 'chess',
    repoDir: path.resolve(platformRoot, '../chatbridge-plugin-chess'),
  },
  {
    id: 'vocab-builder',
    repoDir: path.resolve(platformRoot, '../chatbridge-plugin-vocab-builder'),
  },
  {
    id: 'math-defender',
    repoDir: path.resolve(platformRoot, '../chatbridge-plugin-math-defender'),
  },
]

const syncMode = process.env.CHATBRIDGE_REVIEWED_APPS_MODE || 'auto'

function gitStatus(repoDir) {
  const result = spawnSync('git', ['status', '--short'], {
    cwd: repoDir,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })

  if (result.status !== 0) {
    return null
  }

  return result.stdout.trim()
}

function runBuild(repoDir, basePath) {
  const result = spawnSync('pnpm', ['build'], {
    cwd: repoDir,
    env: {
      ...process.env,
      CHATBRIDGE_BASE_PATH: basePath,
    },
    stdio: 'inherit',
  })

  if (result.status !== 0) {
    throw new Error(`Build failed for ${repoDir}`)
  }
}

async function writeSnapshotManifest(app, targetDir, approvedCatalog) {
  const manifest = approvedCatalog.find((entry) => entry.id === app.id)
  if (!manifest) {
    throw new Error(`Approved catalog entry not found for ${app.id}`)
  }

  const reviewedSnapshotManifest = {
    id: manifest.id,
    name: manifest.name,
    description: manifest.description,
    version: manifest.version,
    runtime: manifest.runtime,
    authType: manifest.authType,
    authProviders: manifest.authProviders || [],
    allowedCapabilities: manifest.allowedCapabilities || [],
    tools: manifest.tools,
  }

  await writeFile(path.join(targetDir, 'manifest.json'), `${JSON.stringify(reviewedSnapshotManifest, null, 2)}\n`)
}

async function validateReviewedSnapshot(app, targetDir) {
  const indexPath = path.join(targetDir, 'index.html')
  const html = await readFile(indexPath, 'utf8')
  const expectedBase = `/reviewed-apps/${app.id}/`

  const hasExpectedBase =
    html.includes(`href="${expectedBase}`) ||
    html.includes(`src="${expectedBase}`) ||
    html.includes(`href='${expectedBase}`) ||
    html.includes(`src='${expectedBase}`)

  if (!hasExpectedBase) {
    throw new Error(
      `Reviewed snapshot for ${app.id} is not built for ${expectedBase}. Rebuild it with CHATBRIDGE_BASE_PATH=${expectedBase}.`
    )
  }
}

async function syncSnapshot(app, approvedCatalog) {
  const basePath = `/reviewed-apps/${app.id}/`
  const distDir = path.join(app.repoDir, 'dist')
  const targetDir = path.join(platformPublicRoot, app.id)

  console.log(`\n==> Building ${app.id} for ${basePath}`)
  runBuild(app.repoDir, basePath)

  console.log(`==> Syncing ${app.id} into ${targetDir}`)
  await rm(targetDir, { recursive: true, force: true })
  await mkdir(targetDir, { recursive: true })
  await cp(distDir, targetDir, { recursive: true })
  await validateReviewedSnapshot(app, targetDir)
  await writeSnapshotManifest(app, targetDir, approvedCatalog)
}

async function verifyCommittedSnapshot(app, approvedCatalog) {
  const targetDir = path.join(platformPublicRoot, app.id)
  const indexPath = path.join(targetDir, 'index.html')
  if (!existsSync(indexPath)) {
    throw new Error(`Reviewed snapshot missing for ${app.id}: expected ${indexPath}`)
  }

  await validateReviewedSnapshot(app, targetDir)
  await writeSnapshotManifest(app, targetDir, approvedCatalog)
  console.log(`==> Using committed reviewed snapshot for ${app.id}`)
}

await mkdir(platformPublicRoot, { recursive: true })
const approvedCatalog = JSON.parse(await readFile(approvedCatalogPath, 'utf8'))
const canBuildFromSiblingRepos = apps.every((app) => existsSync(app.repoDir))

if (syncMode === 'committed') {
  for (const app of apps) {
    await verifyCommittedSnapshot(app, approvedCatalog)
  }
  console.log('\nUsing committed reviewed app snapshots in platform/public/reviewed-apps because CHATBRIDGE_REVIEWED_APPS_MODE=committed.')
} else if (syncMode === 'rebuild') {
  if (!canBuildFromSiblingRepos) {
    throw new Error('CHATBRIDGE_REVIEWED_APPS_MODE=rebuild requires sibling plugin repos to exist.')
  }
  for (const app of apps) {
    await syncSnapshot(app, approvedCatalog)
  }
  console.log('\nReviewed app snapshots rebuilt from sibling repos and synced into platform/public/reviewed-apps.')
} else if (canBuildFromSiblingRepos) {
  const dirtyRepos = apps
    .map((app) => ({ app, status: gitStatus(app.repoDir) }))
    .filter((entry) => entry.status)

  if (dirtyRepos.length > 0) {
    console.warn('\n[chatbridge] Warning: rebuilding reviewed snapshots from dirty sibling repos:')
    for (const entry of dirtyRepos) {
      console.warn(`- ${entry.app.id}: ${entry.status}`)
    }
    console.warn('[chatbridge] Use CHATBRIDGE_REVIEWED_APPS_MODE=committed (or pnpm build:web) for a clean release build.\n')
  }

  for (const app of apps) {
    await syncSnapshot(app, approvedCatalog)
  }
  console.log('\nReviewed app snapshots rebuilt from sibling repos and synced into platform/public/reviewed-apps.')
} else {
  for (const app of apps) {
    await verifyCommittedSnapshot(app, approvedCatalog)
  }
  console.log('\nUsing committed reviewed app snapshots in platform/public/reviewed-apps.')
}
