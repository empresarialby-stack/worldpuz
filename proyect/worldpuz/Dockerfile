FROM node:20-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

# Dependencias de ambos workspaces (server + client) con el lockfile de la raíz
COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/
RUN npm ci --no-audit --no-fund

# Código fuente y build del frontend
COPY server/ ./server/
COPY client/ ./client/
COPY tools/ ./tools/
RUN npm run build

ENV PORT=4000
EXPOSE 4000
CMD ["npm", "start"]
