FROM node:22-bookworm-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends \
    git \
    ca-certificates \
    python3 \
    make \
    g++ \
  && rm -rf /var/lib/apt/lists/*

RUN corepack enable && corepack prepare pnpm@latest --activate

WORKDIR /app

COPY package.json tsconfig.base.json ./
COPY packages/db/package.json packages/db/
COPY packages/stack-detector/package.json packages/stack-detector/
COPY packages/icp-deployer/package.json packages/icp-deployer/
COPY apps/runner/package.json apps/runner/
COPY apps/web/package.json apps/web/

RUN npm install

COPY packages/ packages/
COPY apps/ apps/

RUN npm run build

# Isolated build runner target
FROM base AS runner
ENV NODE_ENV=production
ENV RUNNER_PORT=4001
ENV RUNNER_HOST=0.0.0.0
ENV RUNNER_WORK_DIR=/tmp/falconcloud-runner
EXPOSE 4001
CMD ["npm", "run", "start", "--workspace=@falconcloud/runner"]

# Next.js web dashboard + API target
FROM base AS web
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
EXPOSE 3000
CMD ["npm", "run", "start", "--workspace=@falconcloud/web"]
