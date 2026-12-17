# syntax=docker/dockerfile:1

FROM alpine:3.21
RUN apk add --no-cache pgbouncer postgresql-client \
  && adduser -D -u 1000 pgbouncer
COPY docker/pgbouncer/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN sed -i 's/\r$//' /usr/local/bin/entrypoint.sh && chmod +x /usr/local/bin/entrypoint.sh
USER pgbouncer
EXPOSE 6432

HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=3 \
  CMD pg_isready -h 127.0.0.1 -p 6432 -U apiwatch_app -d apiwatch || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
