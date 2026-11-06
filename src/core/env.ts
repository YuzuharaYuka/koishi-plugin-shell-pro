import type { ResolvedConfig } from '../config'
import { DEFAULT_ENV, ENV_ALLOWLIST } from '../constants'

/**
 * 默认只把可执行文件运行所需的变量传给子进程，避免把 Token/Key
 * 无意间暴露给用户命令；inheritEnv 是明确的风险开关。
 */
export function buildEnv(config: ResolvedConfig): NodeJS.ProcessEnv {
  if (config.inheritEnv) {
    return { ...process.env, ...config.env }
  }

  const allowed = new Set(ENV_ALLOWLIST.map((key) => key.toLowerCase()))
  const env: NodeJS.ProcessEnv = {}

  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && allowed.has(key.toLowerCase())) {
      env[key] = value
    }
  }

  for (const [key, value] of Object.entries(DEFAULT_ENV)) {
    if (!(key in env)) env[key] = value
  }

  return Object.assign(env, config.env)
}
