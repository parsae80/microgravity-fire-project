FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Browser-side API URL is baked in at build time.
# Replace with your backend's Cloud Run URL after step A below.
ARG NEXT_PUBLIC_API_URL=https://REPLACE-WITH-BACKEND-URL.run.app
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app ./
CMD ["sh", "-c", "npx next start -H 0.0.0.0 -p ${PORT:-8080}"]
