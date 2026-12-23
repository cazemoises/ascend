-include .env
export

.PHONY: dev sandboxes down build test migrate

dev:
	docker compose up -d --build

sandboxes:
	docker compose build sqlite go cpp csharp

down:
	docker compose down

build:
	docker compose build

migrate:
	go run ./cmd/migrate up

test:
	go test ./...
	cd web && npm test -- --run

lint:
	golangci-lint run
	cd web && npm run lint
