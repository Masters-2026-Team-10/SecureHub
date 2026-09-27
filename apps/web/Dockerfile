FROM node:22.9.0-alpine AS build
WORKDIR /app
COPY package.json index.html src.tsx style.css workflows.css ./
RUN npm install --ignore-scripts && npm run build
FROM nginx:1.27.1-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
