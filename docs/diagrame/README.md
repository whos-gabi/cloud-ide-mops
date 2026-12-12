# Diagrame · Cloud IDE (MOPS)

Sursele sunt text (PlantUML și Mermaid), lângă imaginile generate din ele. Le schimbi în sursă, apoi regenerezi imaginile (vezi mai jos).

| Diagramă | Sursă | Imagine |
|---|---|---|
| Use Case | [`use-case.puml`](use-case.puml) | [`use-case.png`](use-case.png) · [svg](use-case.svg) |
| Workflow de dezvoltare (Trello) | [`workflow.mmd`](workflow.mmd) | [`workflow.png`](workflow.png) · [svg](workflow.svg) |
| ERD (PostgreSQL) | [`erd.mmd`](erd.mmd) | [`erd.png`](erd.png) · [svg](erd.svg) |
| Gantt | [`gantt.mmd`](gantt.mmd) | [`gantt.png`](gantt.png) · [svg](gantt.svg) |
| Matrice de trasabilitate | [`trasabilitate.md`](trasabilitate.md) | – |

## Use Case
![Use Case](use-case.png)

Actori: vizitatorul (fără cont), utilizatorul și administratorul (un utilizator cu rol `admin`). Kubernetes (prin `workspace-manager`) și Groq sunt sisteme externe. US02b (Google/GitHub) nu mai face parte din proiect.

## Workflow de dezvoltare
![Workflow](workflow.png)

Aceleași liste ca pe [Trello](https://trello.com/b/XLXXfWVw/cloud-ide-mops). Un card ajunge în Done doar când toate criteriile de acceptare sunt verificate pe site (Definition of Done).

## ERD
![ERD](erd.png)

Construit din migrările din `backend/src/database/migrations`. Fișierele proiectelor nu sunt în baza de date: stau pe volumul workspace-ului din Kubernetes (`workspaceId`).

## Gantt
![Gantt](gantt.png)

Datele realizate vin din istoricul git. Sarcinile marcate „planificat” sunt estimări; data prezentării (17.12) e o presupunere, de ajustat.

## Cum regenerezi imaginile

```bash
npx -p @mermaid-js/mermaid-cli mmdc -i gantt.mmd -o gantt.png -b white -s 2 -w 1600
java -jar plantuml.jar -tpng use-case.puml   # are nevoie de Graphviz
```

Sau lipește sursa în https://mermaid.live / https://www.plantuml.com/plantuml.
