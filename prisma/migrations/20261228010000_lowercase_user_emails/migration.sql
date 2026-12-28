-- Normaliza para minúsculas os emails já cadastrados com maiúsculas (a aplicação passou a gravar/buscar em minúsculas).
-- Não-destrutivo: emails que colidiriam ao virar minúsculos (duas contas "A@x.com" e "a@x.com") ficam como estão;
-- o UserRepository.findByEmail ainda os encontra por busca case-insensitive.
UPDATE "User" AS u
SET "email" = lower(u."email")
WHERE u."email" <> lower(u."email")
  AND NOT EXISTS (
    SELECT 1 FROM "User" AS o
    WHERE o."id" <> u."id" AND lower(o."email") = lower(u."email")
  );
