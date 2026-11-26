/**
 * A-08 — la firma del token developer NO puede caer a MASTER_KEY_ENCRYPTED ni
 * a SUPABASE_SERVICE_ROLE_KEY; en producción exige DEV_TOKEN_SECRET >= 32.
 *
 * @jest-environment node
 */
import { createDevToken, verifyDevToken, DEV_TOKEN_MAX_AGE } from '../dev-auth'

const ENV_BACKUP = { ...process.env }

function setEnv(values: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
}

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ENV_BACKUP)) delete process.env[key]
  }
  Object.assign(process.env, ENV_BACKUP)
})

describe('dev-auth — A-08', () => {
  it('en producción sin DEV_TOKEN_SECRET falla cerrado aunque existan otros secretos', () => {
    setEnv({
      NODE_ENV: 'production',
      DEV_TOKEN_SECRET: undefined,
      MASTER_KEY_ENCRYPTED: 'master-secret-que-no-debe-usarse',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key-filtrada-en-git',
    })
    expect(createDevToken()).toBeNull()
  })

  it('en producción ignora un DEV_TOKEN_SECRET corto', () => {
    setEnv({ NODE_ENV: 'production', DEV_TOKEN_SECRET: 'corto', MASTER_KEY_ENCRYPTED: 'x' })
    expect(createDevToken()).toBeNull()
  })

  it('en producción firma y verifica con DEV_TOKEN_SECRET >= 32', () => {
    setEnv({ NODE_ENV: 'production', DEV_TOKEN_SECRET: 'a'.repeat(32) })
    const token = createDevToken()
    expect(token).not.toBeNull()
    expect(verifyDevToken(token)).toBe(true)
  })

  it('mantiene un fallback efímero solo en desarrollo local', () => {
    setEnv({ NODE_ENV: 'development', DEV_TOKEN_SECRET: undefined })
    const token = createDevToken()
    expect(token).not.toBeNull()
    expect(verifyDevToken(token)).toBe(true)
    expect(DEV_TOKEN_MAX_AGE).toBeGreaterThan(0)
  })
})
