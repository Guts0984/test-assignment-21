import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `generate` needs no database, so a missing URL is only an error for commands that connect.
  datasource: { url: process.env['DATABASE_URL'] ?? '' },
});
