FROM node:20-alpine

WORKDIR /app

# Install dependencies
COPY package.json ./
RUN npm install --omit=dev

# Copy source
COPY src/ ./src/

# Create dirs
RUN mkdir -p data uploads backups

EXPOSE 3001

CMD ["node", "src/index.js"]
