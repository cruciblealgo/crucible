# ==============================================================================
# Crucible Community Edition — Multi-Stage Production Dockerfile
# ==============================================================================
FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# 1. Install dependencies
FROM base AS deps
RUN apk add --no-cache libc6-compat python3 make g++
COPY package.json package-lock.json ./
RUN npm ci

# 2. Build Next.js Studio + Backend API
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV SELF_HOSTED=true
ENV NEXT_PUBLIC_SELF_HOSTED=true
ENV PAPER_TRADING=true
RUN npm run build

# 3. Lean Runtime Image (shared by `web` and `worker` services)
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV SELF_HOSTED=true
ENV NEXT_PUBLIC_SELF_HOSTED=true
ENV PAPER_TRADING=true

RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 nextjs

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/src ./src

RUN mkdir -p /app/data && chown -R nextjs:nodejs /app/data
USER nextjs

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

CMD ["npm", "run", "start"]
