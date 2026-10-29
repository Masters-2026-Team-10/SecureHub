FROM node:22.13.0-alpine AS build
WORKDIR /app
ARG VITE_AUTH_PROVIDER=database
ARG VITE_COGNITO_USER_POOL_ID
ARG VITE_COGNITO_USER_POOL_CLIENT_ID
ARG VITE_COGNITO_SIGNUP
ENV VITE_AUTH_PROVIDER=$VITE_AUTH_PROVIDER \
    VITE_COGNITO_USER_POOL_ID=$VITE_COGNITO_USER_POOL_ID \
    VITE_COGNITO_USER_POOL_CLIENT_ID=$VITE_COGNITO_USER_POOL_CLIENT_ID \
    VITE_COGNITO_SIGNUP=$VITE_COGNITO_SIGNUP
COPY package.json package-lock.json tsconfig.json vite.config.ts eslint.config.js index.html ./
COPY src ./src
COPY public ./public
RUN npm ci --ignore-scripts && npm run build
FROM nginx:1.27.1-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
