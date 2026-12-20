# Le verrou fixe les versions. Une modification du code réutilise cette couche.
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# TypeScript est nécessaire pour compiler, puis on retire les outils de développement.
FROM dependencies AS build
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && test -f dist/server.js && npm prune --omit=dev --no-audit --no-fund

# Node reçoit directement les signaux d’arrêt pour fermer Express et MongoDB.
FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
