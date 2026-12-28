import { RegisterUseCase } from '../../src/application/use-cases/auth/register.use-case'
import { LoginUseCase } from '../../src/application/use-cases/auth/login.use-case'
import { LoginWithGoogleUseCase } from '../../src/application/use-cases/auth/login-with-google.use-case'
import { ChangeUnverifiedEmailUseCase } from '../../src/application/use-cases/auth/change-unverified-email.use-case'
import { RegisterCompanyUseCase } from '../../src/application/use-cases/auth/register-company.use-case'
import { normalizeEmail } from '../../src/application/utils/email'

const token = () => ({
  signAccess: jest.fn().mockReturnValue('access'),
  generateRefreshToken: jest.fn().mockReturnValue({ raw: 'raw', hashed: 'h' }),
  verifyAccess: jest.fn(),
})
const refreshRepo = () => ({ create: jest.fn().mockResolvedValue({}) })
const hash = () => ({ hash: jest.fn().mockResolvedValue('hashed'), compare: jest.fn().mockResolvedValue(true) })

describe('normalizeEmail', () => {
  it('faz trim e lowercase', () => {
    expect(normalizeEmail('  Ana@Test.COM ')).toBe('ana@test.com')
  })
})

describe('normalização de email nos use cases', () => {
  it('RegisterUseCase consulta e grava o email normalizado', async () => {
    const userRepo = {
      findByEmail: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 'u1', email: 'ana@test.com', role: 'CANDIDATE' }),
    }
    const uc = new RegisterUseCase(userRepo as any, refreshRepo() as any, hash() as any, token() as any)
    await uc.execute({ email: ' Ana@Test.com ', password: 'password1', role: 'CANDIDATE' })
    expect(userRepo.findByEmail).toHaveBeenCalledWith('ana@test.com')
    expect(userRepo.create).toHaveBeenCalledWith(expect.objectContaining({ email: 'ana@test.com' }))
  })

  it('LoginUseCase consulta pelo email normalizado', async () => {
    const userRepo = { findByEmail: jest.fn().mockResolvedValue({ id: 'u1', email: 'ana@test.com', role: 'CANDIDATE', passwordHash: 'h', emailVerifiedAt: null }) }
    const uc = new LoginUseCase(userRepo as any, refreshRepo() as any, hash() as any, token() as any)
    await uc.execute({ email: 'ANA@test.com', password: 'x' })
    expect(userRepo.findByEmail).toHaveBeenCalledWith('ana@test.com')
  })

  it('LoginWithGoogleUseCase normaliza o email vindo do Google', async () => {
    const userRepo = {
      findOrCreateGoogle: jest.fn().mockResolvedValue({ user: { id: 'u1', email: 'a@b.com', role: 'CANDIDATE', emailVerifiedAt: new Date() }, isNew: false }),
    }
    const verifier = { verify: jest.fn().mockResolvedValue({ sub: 'g1', email: 'A@B.com', email_verified: true }) }
    const uc = new LoginWithGoogleUseCase(userRepo as any, refreshRepo() as any, token() as any, verifier as any)
    await uc.execute({ idToken: 't', role: 'CANDIDATE' })
    expect(userRepo.findOrCreateGoogle).toHaveBeenCalledWith(expect.objectContaining({ email: 'a@b.com' }))
  })

  it('ChangeUnverifiedEmailUseCase normaliza o email novo', async () => {
    const users = {
      findById: jest.fn().mockResolvedValue({ id: 'u1', email: 'velho@x.com', role: 'RECRUITER', emailVerifiedAt: null }),
      findByEmail: jest.fn().mockResolvedValue(null),
      updateEmail: jest.fn().mockResolvedValue(undefined),
      deleteUnverifiedByEmail: jest.fn(),
    }
    const verif = { deleteByUserId: jest.fn().mockResolvedValue(undefined) }
    const send = { execute: jest.fn().mockResolvedValue(undefined) }
    const uc = new ChangeUnverifiedEmailUseCase(users as any, verif as any, refreshRepo() as any, token() as any, send)
    await uc.execute('u1', ' Novo@X.com')
    expect(users.findByEmail).toHaveBeenCalledWith('novo@x.com')
    expect(users.updateEmail).toHaveBeenCalledWith('u1', 'novo@x.com')
  })

  it('RegisterCompanyUseCase consulta e grava o email normalizado', async () => {
    const userRepo = { findByEmail: jest.fn().mockResolvedValue(null), deleteUnverifiedByEmail: jest.fn() }
    const companyRepo = {
      hasVerifiedOwner: jest.fn().mockResolvedValue(false),
      removeUnverifiedByCnpj: jest.fn().mockResolvedValue(true),
      createWithRecruiter: jest.fn().mockResolvedValue({ user: { id: 'u1', email: 'rh@acme.com', role: 'RECRUITER', emailVerifiedAt: null } }),
    }
    const cnpjLookup = { lookup: jest.fn().mockResolvedValue({ cnpj: '11222333000181', legalName: 'ACME', tradeName: 'Acme', status: 'ATIVA', city: 'SP', state: 'SP' }) }
    const uc = new RegisterCompanyUseCase(userRepo as any, companyRepo as any, refreshRepo() as any, hash() as any, token() as any, cnpjLookup as any)
    await uc.execute({ email: 'RH@Acme.com', password: 'password1', cnpj: '11222333000181' })
    expect(userRepo.findByEmail).toHaveBeenCalledWith('rh@acme.com')
    expect(companyRepo.createWithRecruiter).toHaveBeenCalledWith(expect.objectContaining({ email: 'rh@acme.com' }))
  })
})
