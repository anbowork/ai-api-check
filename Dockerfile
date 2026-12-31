FROM node:22-alpine

ARG VERSION=0.5.0

LABEL org.opencontainers.image.title="AnBoWork AI API & Proxy Diagnostics CLI & MCP Server" \
      org.opencontainers.image.description="Zero-dependency Node.js CLI and MCP server to diagnose proxy env conflicts, Fake-IP, TLS MITM, HTTP/2 ALPN, 7 AI IDE/CLI configs, and connectivity across 36 AI APIs." \
      org.opencontainers.image.url="https://www.anbowork.com/tools/ai-api-check" \
      org.opencontainers.image.documentation="https://www.anbowork.com/tools/ai-api-check" \
      org.opencontainers.image.source="https://github.com/anbowork/ai-api-check" \
      org.opencontainers.image.vendor="AnBoWork" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.version="${VERSION}"

WORKDIR /app

COPY package.json LICENSE ./
COPY bin ./bin
COPY src ./src

RUN sed -i 's/\r$//' /app/bin/ai-api-check.mjs \
    && chmod +x /app/bin/ai-api-check.mjs \
    && ln -s /app/bin/ai-api-check.mjs /usr/local/bin/ai-api-check

USER node

ENTRYPOINT ["node", "/app/bin/ai-api-check.mjs"]
CMD ["mcp"]
