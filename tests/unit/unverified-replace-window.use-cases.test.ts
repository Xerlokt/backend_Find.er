import { RegisterUseCase } from '../../src/application/use-cases/auth/register.use-case'
import { RegisterCompanyUseCase } from '../../src/application/use-cases/auth/register-company.use-case'
import { ChangeUnverifiedEmailUseCase } from '../../src/application/use-cases/auth/change-unverified-email.use-case'
import { CODE_TTL_MINUTES, canReplaceUnverified, unverifiedReplaceCutoff } from '../../src/application/use-cases/auth/email-code'

const NOW = new Date('2026-12-28T12:00:00.000Z')
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000)
const CUTOFF = minutesAgo(CODE_TTL_MINUTES)

const token = () => ({
  signAccess: jest.fn().mockReturnValue('access'),
  generateRefreshToken: jest.fn().mockReturnValue({ raw: 'raw', hashed: 'h' }),
  verifyAccess: jest.fn(),
})
const refreshRepo = () => ({ create: jest.fn().mockResolvedValue({}) })
const hash = () => ({ hash: jest.fn().mockResolvedValue('hashed'), compare: jest.fn() })

beforeEach(() => {
  jest.useFakeTimers()
  jest.setSystemTime(NOW)
})
afterEach(() => jest.useRealTimers())

describe('regra da janela de segurança', () => {
  it('cutoff = agora - CODE_TTL_MINUTES', () => {
    expect(unverifiedReplaceCutoff(NOW)).toEqual(CUTOFF)
  })

  it('só conta não verificada e mais antiga que a janela pode ser substituída', () => {
    expect(canReplaceUnverified({ emailVerifiedAt: null, createdAt: minutesAgo(11) }, NOW)).toBe(true)
    expect(canReplaceUnverified({ emailVerifiedAt: null, createdAt: minutesAgo(9) }, NOW)).toBe(false)
    expect(canReplaceUnverified({ emailVerifiedAt: new Date(), createdAt: minutesAgo(60) }, NOW)).toBe(false)
  })
})

describe('RegisterUseCase — conta não verificada alheia', () => {
  const build = (createdAt: Date) => {
    const userRepo = {
      findByEmail: jest.fn().mockResolvedValue({ id: 'old', emailVerifiedAt: null, role: 'CANDIDATE', createdAt }),
      deleteUnverifiedByEmail: jest.fn().mockResolvedValue(true),
      create: jest.fn().mockResolvedValue({ id: 'u2', email: 'a@b.com', role: 'CANDIDATE' }),
    }
    return { userRepo, uc: new RegisterUseCase(userRepo as any, refreshRepo() as any, hash() as any, token() as any) }
  }

  it('dentro da janela: 409 e NÃO apaga a conta existente', async () => {
    const { uc, userRepo } = build(minutesAgo(2))
    await expect(uc.execute({ email: 'a@b.com', password: 'password1', role: 'CANDIDATE' })).rejects.toMatchObject({ code: 'CONFLICT', statusCode: 409 })
    expect(userRepo.deleteUnverifiedByEmail).not.toHaveBeenCalled()
    expect(userRepo.create).not.toHaveBeenCalled()
  })

  it('depois da janela: substitui, passando o cutoff ao repositório (checagem atômica)', async () => {
    const { uc, userRepo } = build(minutesAgo(11))
    await expect(uc.execute({ email: 'a@b.com', password: 'password1', role: 'CANDIDATE' })).resolves.toHaveProperty('accessToken')
    expect(userRepo.deleteUnverifiedByEmail).toHaveBeenCalledWith('a@b.com', CUTOFF)
  })

  it('se o repositório recusar apagar (corrida/ADMIN), 409', async () => {
    const { uc, userRepo } = build(minutesAgo(11))
    userRepo.deleteUnverifiedByEmail.mockResolvedValue(false)
    await expect(uc.execute({ email: 'a@b.com', password: 'password1', role: 'CANDIDATE' })).rejects.toMatchObject({ statusCode: 409 })
  })
})

describe('RegisterCompanyUseCase — conta não verificada alheia', () => {
  const build = (createdAt: Date) => {
    const userRepo = {
      findByEmail: jest.fn().mockResolvedValue({ id: 'old', emailVerifiedAt: null, role: 'RECRUITER', createdAt }),
      deleteUnverifiedByEmail: jest.fn().mockResolvedValue(true),
    }
    const companyRepo = {
      hasVerifiedOwner: jest.fn().mockResolvedValue(false),
      removeUnverifiedByCnpj: jest.fn().mockResolvedValue(true),
      createWithRecruiter: jest.fn().mockResolvedValue({ user: { id: 'u2', email: 'rh@acme.com', role: 'RECRUITER', emailVerifiedAt: null } }),
    }
    const cnpjLookup = { lookup: jest.fn().mockResolvedValue({ cnpj: '11222333000181', legalName: 'ACME', tradeName: 'Acme', status: 'ATIVA', city: 'SP', state: 'SP' }) }
    const uc = new RegisterCompanyUseCase(userRepo as any, companyRepo as any, refreshRepo() as any, hash() as any, token() as any, cnpjLookup as any)
    return { userRepo, companyRepo, uc }
  }
  const input = { email: 'rh@acme.com', password: 'password1', cnpj: '11222333000181' }

  it('dentro da janela: 409 e não apaga nada', async () => {
    const { uc, userRepo, companyRepo } = build(minutesAgo(1))
    await expect(uc.execute(input)).rejects.toMatchObject({ code: 'CONFLICT', statusCode: 409 })
    expect(userRepo.deleteUnverifiedByEmail).not.toHaveBeenCalled()
    expect(companyRepo.createWithRecruiter).not.toHaveBeenCalled()
  })

  it('depois da janela: substitui com o cutoff', async () => {
    const { uc, userRepo } = build(minutesAgo(30))
    await expect(uc.execute(input)).resolves.toHaveProperty('accessToken')
    expect(userRepo.deleteUnverifiedByEmail).toHaveBeenCalledWith('rh@acme.com', CUTOFF)
  })

  it('CNPJ preso por cadastro pendente: remove só com o cutoff da janela (mesma regra do email)', async () => {
    const { uc, companyRepo } = build(minutesAgo(30))
    await uc.execute(input)
    expect(companyRepo.removeUnverifiedByCnpj).toHaveBeenCalledWith('11222333000181', CUTOFF)
  })

  it('CNPJ ainda dentro da janela (repositório recusa): 409 CNPJ_ALREADY_REGISTERED e não cria nada', async () => {
    const { uc, companyRepo } = build(minutesAgo(30))
    companyRepo.removeUnverifiedByCnpj.mockResolvedValue(false)
    await expect(uc.execute(input)).rejects.toMatchObject({ code: 'CNPJ_ALREADY_REGISTERED', statusCode: 409 })
    expect(companyRepo.createWithRecruiter).not.toHaveBeenCalled()
  })
})

describe('ChangeUnverifiedEmailUseCase — email novo preso por conta não verificada alheia', () => {
  const build = (createdAt: Date) => {
    const users = {
      findById: jest.fn().mockResolvedValue({ id: 'u1', email: 'velho@x.com', role: 'RECRUITER', emailVerifiedAt: null, createdAt: minutesAgo(100) }),
      findByEmail: jest.fn().mockResolvedValue({ id: 'u2', emailVerifiedAt: null, role: 'CANDIDATE', createdAt }),
      updateEmail: jest.fn().mockResolvedValue(undefined),
      deleteUnverifiedByEmail: jest.fn().mockResolvedValue(true),
    }
    const verif = { deleteByUserId: jest.fn().mockResolvedValue(undefined) }
    const send = { execute: jest.fn().mockResolvedValue(undefined) }
    return { users, uc: new ChangeUnverifiedEmailUseCase(users as any, verif as any, refreshRepo() as any, token() as any, send) }
  }

  it('dentro da janela: 409 e não apaga a outra conta', async () => {
    const { uc, users } = build(minutesAgo(3))
    await expect(uc.execute('u1', 'preso@x.com')).rejects.toMatchObject({ code: 'CONFLICT', statusCode: 409 })
    expect(users.deleteUnverifiedByEmail).not.toHaveBeenCalled()
    expect(users.updateEmail).not.toHaveBeenCalled()
  })

  it('depois da janela: libera o email com o cutoff', async () => {
    const { uc, users } = build(minutesAgo(15))
    await uc.execute('u1', 'preso@x.com')
    expect(users.deleteUnverifiedByEmail).toHaveBeenCalledWith('preso@x.com', CUTOFF)
    expect(users.updateEmail).toHaveBeenCalledWith('u1', 'preso@x.com')
  })
})
