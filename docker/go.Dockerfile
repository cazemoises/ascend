# Sandbox image for Go challenges. Every submission starts in a new container,
# and with the official image each one compiled the standard library again
# (about 20s in half a CPU). Here it's compiled once, when the image is built.
FROM golang:1.26-alpine
ENV CGO_ENABLED=0 GOCACHE=/opt/gocache GOFLAGS=-trimpath GOTOOLCHAIN=local GOTELEMETRY=off
RUN set -eu; \
    go build bufio bytes cmp container/... context encoding/... errors fmt hash/... io iter maps math/... os regexp \
      slices sort strconv strings sync/... text/... time unicode/... unsafe; \
    printf 'package main\n\nimport "fmt"\n\nfunc main() { fmt.Println("ok") }\n' > /tmp/smoke.go; \
    cd /tmp && go build -o smoke smoke.go && test "$(./smoke)" = ok && rm smoke smoke.go; \
    chmod -R a+rwX /opt/gocache
