FROM node:24-alpine AS dependencies
WORKDIR /app
RUN apk add --no-cache openssl

COPY package.json package-lock.json ./
COPY frontend/customer/package.json ./frontend/customer/package.json
COPY frontend/admin/package.json ./frontend/admin/package.json
COPY backend/package.json ./backend/package.json
COPY shared/types/package.json ./shared/types/package.json
RUN npm ci --include=dev --no-audit --no-fund

FROM dependencies AS backend-builder
COPY backend ./backend
COPY shared/types ./shared/types
RUN npm run prisma:generate
RUN npm run build:backend

FROM dependencies AS admin-builder
ARG VITE_SOURCE_URL
COPY frontend/UacLogin.tsx frontend/userSession.ts frontend/endpoints.ts frontend/SourceLink.tsx ./frontend/
COPY frontend/admin ./frontend/admin
COPY shared/types ./shared/types
RUN npm run lint:tsc -w ticktock-admin
RUN npm run build:admin

FROM dependencies AS customer-builder
ARG VITE_SOURCE_URL
COPY backend/src/utils/taskSchedule.ts backend/src/utils/workCalendar.ts ./backend/src/utils/
COPY deployment/keycloak/themes/ticktock/login/resources/css/mobile-login.css ./deployment/keycloak/themes/ticktock/login/resources/css/mobile-login.css
COPY frontend/UacLogin.tsx frontend/userSession.ts frontend/endpoints.ts frontend/SourceLink.tsx ./frontend/
COPY frontend/customer ./frontend/customer
COPY shared/types ./shared/types
RUN npm run lint:tsc -w ticktock-facing
RUN npm run build:customer

FROM node:24-alpine AS runner
WORKDIR /app

RUN apk add --no-cache nginx supervisor openssl

COPY --from=backend-builder /app/node_modules ./node_modules
COPY --from=backend-builder /app/backend/dist ./dist
COPY --from=backend-builder /app/backend/prisma/schema.prisma ./prisma/schema.prisma
COPY --from=backend-builder /app/backend/prisma/migrations ./prisma/migrations
COPY deployment/self-host ./self-host

COPY --from=admin-builder /app/frontend/admin/dist /usr/share/nginx/html/console
COPY --from=customer-builder /app/frontend/customer/dist /usr/share/nginx/html/customer

COPY deployment/nginx/nginx.conf /etc/nginx/nginx.conf
COPY deployment/supervisor/supervisord.conf /etc/supervisord.conf

EXPOSE 80
CMD ["/usr/bin/supervisord", "-c", "/etc/supervisord.conf"]
