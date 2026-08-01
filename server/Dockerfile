FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
# Keep devDependencies: NODE_ENV=development needs pino-pretty for structured logs.
RUN npm ci

COPY . .

RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh

EXPOSE 5000

ENTRYPOINT ["./docker-entrypoint.sh"]
