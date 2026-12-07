import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const local = fileURLToPath(new URL(process.platform === 'win32' ? '../.venv/Scripts/python.exe' : '../.venv/bin/python', import.meta.url))
const script = fileURLToPath(new URL('./build_static_demo.py', import.meta.url))
const result = spawnSync(existsSync(local) ? local : (process.platform === 'win32' ? 'python' : 'python3'), [script], { stdio: 'inherit' })
if (result.error) console.error(result.error.message)
process.exit(result.status ?? 1)
