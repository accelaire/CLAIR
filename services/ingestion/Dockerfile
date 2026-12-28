# Build stage
FROM node:24-alpine AS builder

# Install OpenSSL for Prisma client generation
RUN apk add --no-cache openssl

# pnpm : version de packageManager (package.json), téléchargée par corepack au premier appel
RUN corepack enable

WORKDIR /app

# Copy package files from monorepo root
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json ./apps/api/
COPY services/ingestion/package.json ./services/ingestion/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source code
COPY apps/api/prisma ./apps/api/prisma
COPY services/ingestion ./services/ingestion
# Explications des articles de la Constitution : table du site, aussi donnée au
# modèle des résumés IA (src/llm/articles-constitution.ts), intégrée au build.
COPY apps/web/lib/constitution.json ./apps/web/lib/constitution.json

# Generate Prisma client
RUN pnpm --filter @clair/api db:generate

# Build ingestion service
RUN pnpm --filter @clair/ingestion build

# Production stage
FROM node:24-alpine AS runner

# OpenSSL pour Prisma ; poppler-utils pour `pdftotext`, seul moyen de lire les
# comptes rendus de réunion de commission de l'Assemblée, que le portail ne
# publie qu'en PDF (cf. sources/assemblee-nationale/compte-rendu-commission-parser.ts).
RUN apk add --no-cache openssl poppler-utils

# pnpm : version de packageManager (package.json), téléchargée par corepack au premier appel
RUN corepack enable

WORKDIR /app

ENV NODE_ENV=production
ENV TZ=Europe/Paris

# Copy workspace config and package files
COPY --from=builder /app/package.json /app/pnpm-lock.yaml /app/pnpm-workspace.yaml ./
COPY --from=builder /app/services/ingestion/package.json ./services/ingestion/
COPY --from=builder /app/apps/api/package.json ./apps/api/

# Dépendances de production seules ; aucun script d'installation n'est utile ici,
# le client Prisma est copié depuis le builder juste après.
RUN pnpm install --prod --frozen-lockfile --ignore-scripts

# Copy built artifacts and prisma schema
COPY --from=builder /app/services/ingestion/dist ./services/ingestion/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma

# Copy the generated Prisma client from builder
COPY --from=builder /app/node_modules/.pnpm/@prisma+client@5.22.0_prisma@5.22.0/node_modules/@prisma/client ./node_modules/.pnpm/@prisma+client@5.22.0_prisma@5.22.0/node_modules/@prisma/client
COPY --from=builder /app/node_modules/.pnpm/@prisma+client@5.22.0_prisma@5.22.0/node_modules/.prisma ./node_modules/.pnpm/@prisma+client@5.22.0_prisma@5.22.0/node_modules/.prisma

CMD ["node", "--max-old-space-size=6144", "services/ingestion/dist/cli.js", "smart-sync", "--all"]
