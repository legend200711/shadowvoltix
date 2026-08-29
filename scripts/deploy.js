#!/usr/bin/env node
/**
 * ShadowVoltix deploy script
 *
 * 1. Generates a unique SHADOWVOLTIX_VERSION (git short-hash + timestamp).
 * 2. Builds with Vite (version is baked into the bundle via define).
 * 3. Deploys to Cloudflare Pages.
 *
 * The version is also written to dist/version.json so it can be fetched
 * independently if needed (e.g. by a CI check or external health monitor).
 */

import { execSync, spawnSync } from 'child_process'
import { writeFileSync, mkdirSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = resolve(__dirname, '..')

// ── 1. Generate version ──────────────────────────────────────────────────────
function gitShortHash() {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: root, stdio: ['pipe','pipe','pipe'] })
      .toString().trim()
  } catch {
    return 'nogit'
  }
}

const version = `${gitShortHash()}-${Date.now()}`
console.log(`\n🔖  SHADOWVOLTIX_VERSION = ${version}\n`)

// ── 2. Build ──────────────────────────────────────────────────────────────────
const buildResult = spawnSync(
  'npx', ['vite', 'build'],
  {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, SHADOWVOLTIX_VERSION: version },
  }
)
if (buildResult.status !== 0) {
  console.error('❌  Build failed')
  process.exit(1)
}

// ── 3. Write version.json to dist for optional health checks ─────────────────
try {
  mkdirSync(resolve(root, 'dist'), { recursive: true })
  writeFileSync(
    resolve(root, 'dist', 'version.json'),
    JSON.stringify({ version, builtAt: new Date().toISOString() }, null, 2)
  )
  console.log('📄  dist/version.json written')
} catch (e) {
  console.warn('⚠️  Could not write version.json:', e.message)
}

// ── 4. Deploy to Cloudflare Pages ─────────────────────────────────────────────
const deployResult = spawnSync(
  'npx', [
    'wrangler', 'pages', 'deploy', 'dist',
    '--project-name', 'shadow-nexus-dj',
    '--branch', 'main',
    '--commit-dirty=true',
  ],
  { cwd: root, stdio: 'inherit', env: process.env }
)
if (deployResult.status !== 0) {
  console.error('❌  Deploy failed')
  process.exit(1)
}

console.log(`\n✅  Deployed ShadowVoltix ${version}\n`)
