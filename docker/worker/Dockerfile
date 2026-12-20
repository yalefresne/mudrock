FROM node:22.21.1-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && chown -R node:node /app
USER node
EXPOSE 8787
CMD ["./node_modules/.bin/wrangler", "dev", "--ip", "0.0.0.0"]
