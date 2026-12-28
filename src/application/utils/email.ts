/** Forma canônica do email: sem espaços nas pontas e em minúsculas ("A@x.com" e "a@x.com" são a mesma conta). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}
