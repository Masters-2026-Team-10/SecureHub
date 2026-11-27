FROM node:22.13.0-alpine AS build
WORKDIR /app
ARG AUTH_PROVIDER=database
ARG COGNITO_USER_POOL_ID
ARG COGNITO_USER_POOL_CLIENT_ID
ARG VITE_OTEL_ENABLED=false
ARG VITE_OTEL_SAMPLE_RATE=1
ENV AUTH_PROVIDER=$AUTH_PROVIDER \
    COGNITO_USER_POOL_ID=$COGNITO_USER_POOL_ID \
    COGNITO_USER_POOL_CLIENT_ID=$COGNITO_USER_POOL_CLIENT_ID \
    VITE_OTEL_ENABLED=$VITE_OTEL_ENABLED \
    VITE_OTEL_SAMPLE_RATE=$VITE_OTEL_SAMPLE_RATE
COPY package.json package-lock.json tsconfig.json vite.config.ts eslint.config.js index.html ./
COPY src ./src
COPY public ./public
RUN npm ci --ignore-scripts && npm run build
FROM nginx:1.27.1-alpine
RUN apk add --no-cache gettext
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf.template
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh
ENTRYPOINT ["/docker-entrypoint.sh"]
