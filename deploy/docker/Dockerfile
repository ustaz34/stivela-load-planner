# The whole program in one small image, for your own use: engine, web app and server. From the root of the repository:
#   docker build -f deploy/docker/Dockerfile -t loadplan .
#   docker run -d --restart unless-stopped -p 127.0.0.1:8080:8080 -e LOADPLAN_API_KEYS=depo:<key> loadplan

FROM node:26-trixie-slim AS node

FROM rust:1.97-trixie AS build
COPY --from=node /usr/local /usr/local
WORKDIR /loadplan
# What changes rarely comes first, so that Docker keeps it between builds.
COPY Cargo.lock .
RUN rustup target add wasm32-unknown-unknown \
 && cargo install wasm-bindgen-cli --locked --version "$(grep -A1 'name = "wasm-bindgen"' Cargo.lock | sed -n 's/^version = "\(.*\)"/\1/p')"
COPY web/package.json web/package-lock.json web/
RUN cd web && npm ci --no-audit --no-fund
COPY . .
RUN web/build-engine.sh && (cd web && npm run build) && node deploy/pack.mjs
# Linked statically, the server needs nothing else in its image.
RUN host="$(rustc -vV | sed -n 's/^host: //p')" \
 && LOADPLAN_WEB_DIST=web/dist RUSTFLAGS='-C target-feature=+crt-static' cargo build --locked --profile server -p loadplan-server --target "$host" \
 && cp "target/$host/server/loadplan-server" /loadplan-server

FROM scratch
COPY --from=build /loadplan-server /loadplan-server
# A number, as there is no list of users in here. It may not write anywhere and need not.
USER 65532:65532
ENV LOADPLAN_LISTEN=0.0.0.0:8080
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s CMD ["/loadplan-server", "health"]
ENTRYPOINT ["/loadplan-server"]
