# Provides Base Image
FROM node:22-slim

# Sets the Working Directory
WORKDIR /app

# Copy application files and assign ownership to the node user and group
COPY --chown=node:node package.json ./
COPY --chown=node:node server.js ./
COPY --chown=node:node public ./public/

# Runs as non-root user
USER node

# Document that the application listens on port 3000
EXPOSE 3000

# Start the Node.js application when the container starts
CMD ["node","server.js"]


