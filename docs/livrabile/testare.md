# Testare și coverage

Măsurat pe 14.12.2026, pe `main` (`2b902fa`).

## Rezultate

| Componentă | Runner | Teste | Rezultat | Coverage |
|---|---|---|---|---|
| backend (Node, Express) | `node:test` + PostgreSQL real | 262 | toate verzi | **94,99% linii · 91,77% ramuri · 91,84% funcții** |
| frontend | `node:test` | 7 (`run-command.test.ts`) | toate verzi | – |
| workspace-manager (Go) | `go test` | 63 de funcții de test | toate verzi | `internal/workspace` 76,7% · `cmd` 64,2% · `internal/clientkube` 24,5% |

Cum le rulezi:

```bash
cd backend && npm test                                   # are nevoie de PostgreSQL local (docker compose up -d db)
node --import tsx --test --test-concurrency=1 --experimental-test-coverage \
  --test-coverage-include='src/**' "test/**/*.test.ts"    # coverage
cd frontend && npm test
cd workspace-manager && go test -cover ./...
```

În CI rulează la fiecare PR, împreună cu `deploy-rehearsal`: un k3s temporar pe care se face deploy-ul complet și se creează un proiect real cu fișiere.

## Cazuri de test documentate

Fiecare story are testele în fișierul din [matricea de trasabilitate](../diagrame/trasabilitate.md). Ciclurile TDD pentru US01–US03, cu motivul pentru care a picat fiecare Red, sunt în [`backend/docs/tdd.md`](../../backend/docs/tdd.md). Pentru US09, US12, US13 și US15, perechile de commit-uri `test(...): (red)` → `feat(...): (green)` se văd cu:

```bash
git log --oneline --grep='(red)' --grep='(green)'
```

## TDD vs. dezvoltare tradițională

| | TDD (US01–US03, US09, US12, US13, US15) | Tradițional + pair programming (restul) |
|---|---|---|
| Ce am prins | Email necunoscut care răspundea în 2 ms față de 130 ms la parolă greșită (se puteau afla conturile); `500` la logout fără sesiune; suprascrierea unui fișier la rename | Bug-uri găsite mai târziu, în review sau pe site (de exemplu US09/US10/US14/US15 „Done” fără UI) |
| Viteză | Început mai lent pe fiecare story | Mai rapid la început, mai multe fix-uri după (`fix(us07)` ×4, `fix(us16)` ×2) |
| Refactor | Sigur: suita rămâne verde | Riscant fără teste: s-au adăugat teste după |
| Lecție | Cicluri mici, un comportament pe ciclu (la US01 am scris 12 teste deodată, prea mult) | Pair programming a ajutat la cod de infrastructură greu de testat unitar (terminal, Kubernetes) |
