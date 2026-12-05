.PHONY: install dev build generate preview lint format format-check typecheck test test-unit test-integration test-e2e db-generate icons

install:
	npm install

dev:
	npm run dev

build:
	npm run build

generate:
	npm run generate

preview:
	npm run preview

lint:
	npm run lint

format:
	npm run format

format-check:
	npm run format:check

typecheck:
	npm run typecheck

test:
	npm run test

test-unit:
	npm run test:unit

test-integration:
	npm run test:integration

test-e2e:
	npm run test:e2e

db-generate:
	npm run db:generate

icons:
	npm run icons
