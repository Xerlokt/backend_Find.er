// Cria (ou promove) um usuário ADMIN. Credenciais SEMPRE via env — nada fixo no código.
// Uso: ADMIN_EMAIL=admin@empresa.com ADMIN_PASSWORD='senha-forte-aqui' npm run seed:admin
import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { prisma } from '../src/infrastructure/database/prisma'

async function main() {
  const email = process.env.ADMIN_EMAIL
  const password = process.env.ADMIN_PASSWORD
  if (!email || !password) throw new Error('Defina ADMIN_EMAIL e ADMIN_PASSWORD')
  if (password.length < 12) throw new Error('ADMIN_PASSWORD deve ter pelo menos 12 caracteres')

  const passwordHash = await bcrypt.hash(password, 12)
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, passwordHash, role: 'ADMIN', emailVerifiedAt: new Date() },
    update: { passwordHash, role: 'ADMIN', emailVerifiedAt: new Date() },
  })
  console.log('admin pronto:', user.id)
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1 })
  .finally(() => prisma.$disconnect())
