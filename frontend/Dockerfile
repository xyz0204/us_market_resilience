# ── Stage 1: build ────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Copy package files and .npmrc (uses npmmirror registry)
COPY package*.json .npmrc ./

RUN npm ci --registry https://registry.npmmirror.com

COPY . .

RUN npm run build

# ── Stage 2: serve ────────────────────────────────────────────────────
FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
