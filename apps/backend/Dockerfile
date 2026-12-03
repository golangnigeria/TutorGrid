# syntax=docker/dockerfile:1.7
FROM golang:1.26-alpine AS builder

WORKDIR /src
RUN apk add --no-cache ca-certificates git

# Download dependencies first for better Docker layer caching
COPY apps/backend/go.mod apps/backend/go.sum ./
RUN go mod download

COPY apps/backend/ ./

# Build both the API server and the forward-only migrator binary
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o /out/tutorgrid ./cmd/tutorgrid \
 && CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o /out/migrate ./cmd/migrate

FROM alpine:3.21 AS runtime

RUN apk add --no-cache ca-certificates tzdata wget \
 && addgroup -S tutorgrid \
 && adduser -S -G tutorgrid -u 10001 tutorgrid

WORKDIR /app
COPY --from=builder /out/tutorgrid /usr/local/bin/tutorgrid
COPY --from=builder /out/migrate /usr/local/bin/migrate
COPY --from=builder /src/templates ./templates
COPY --from=builder /src/static ./static

USER tutorgrid
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT:-8080}/healthz || exit 1

ENTRYPOINT ["/usr/local/bin/tutorgrid"]
