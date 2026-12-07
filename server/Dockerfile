# syntax=docker/dockerfile:1

FROM golang:1.24-alpine AS builder
WORKDIR /src

ENV GOTOOLCHAIN=auto
RUN apk add --no-cache ca-certificates

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/khemify-server ./cmd/server

FROM alpine:3.21
WORKDIR /app

RUN apk add --no-cache ca-certificates tzdata && mkdir -p /data
COPY --from=builder /out/khemify-server /app/khemify-server

ENV PORT=8080
ENV DATA_DIR=/data

EXPOSE 8080
ENTRYPOINT ["/app/khemify-server"]
