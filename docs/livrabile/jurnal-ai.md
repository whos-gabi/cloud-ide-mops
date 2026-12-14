# Jurnal de folosire a AI

Cerința: unealtă, scop, prompt, rezultat, ce am schimbat, cum am validat. Intrările de mai jos vin din istoricul git și din sesiunile de lucru cu Claude ale lui Gabi. **Fiecare membru își adaugă propriile intrări** în tabelul de la final.

## Reguli pe care le-am urmat

- Codul scris cu AI intră pe `main` doar prin PR, cu review uman și CI verde, la fel ca orice cod.
- Pentru cod nou, testul se scrie întâi (Red), apoi codul (Green); AI-ul nu poate „trece” un test schimbând testul.
- Criteriile de acceptare le verificăm noi, pe site, nu AI-ul.
- Nu dăm AI-ului parole, token-uri sau date ale utilizatorilor.

## Intrări

| Data | Cine | Unealtă | Scop | Prompt (pe scurt) | Rezultat | Ce am schimbat | Cum am validat |
|---|---|---|---|---|---|---|---|
| 28.11 | Gabi | Claude | Plan de sprint | „Ce e gata pe main față de Trello, și cum împărțim ultimul sprint” | Plan de sprint (Claude Doc), draft de mesaj pentru echipă | A găsit US09/US10/US14/US15 marcate Done fără UI: le-am mutat înapoi | Verificat manual pe site |
| 28.11 | Gabi | Claude Code | UI tip VS Code | „Fă pagina proiectului să arate și să meargă ca VS Code; înlocuiește CodeMirror cu Monaco” | Commit-urile `db3546c`, `5ecd491`, `d099b01` | Textele trecute în engleză la cererea PO | Review, CI, verificat pe site |
| 11.12 | Cătălin, Tudor | Groq (`gpt-oss-20b`) | **Funcționalitate în produs**: Inline Autocomplete | Promptul de sistem din `backend/src/services/code-completion.service.ts` | Sugestii la Ctrl+I | Răspunsul era scris direct în fișier: trecut pe ghost text (`36fd395`) | `ai-completion.test.ts` (6 teste), încercat pe site |
| 12.12 | Gabi | Claude Code | Diagrame | „Fă Use Case, workflow, ERD, Gantt și matricea de trasabilitate din cod și Trello” | `docs/diagrame/` (PlantUML, Mermaid) | Data prezentării din Gantt marcată ca presupusă | ERD comparat cu migrările; matricea verificată pe fișiere |
| 12.12 | Gabi | Claude Code | US09, US12, US13, US15 cu TDD | „Închide golurile din audit, test întâi” | Perechi de commit-uri `test(...): (red)` → `feat(...): (green)` | Limita de rulare aleasă: 30 s | 262 de teste verzi, CI, criterii bifate pe site |
| 12.12 | Gabi | Claude Code | US18 izolare | „Workspace-urile să nu ajungă în cluster, doar DNS și internet” | `k8s/workspace-network-policy.yaml` | IP-ul public al nodului rămâne deschis (decizie PO) | Pasul „Workspace network isolation” din deploy-rehearsal |
| 14.12 | Gabi | Claude | Livrabile | „Fă slide-urile, scriptul de demo, completează Planning Poker” | Prezentarea, acest jurnal, `scrum.md`, `demo-script.md`, story points pe Trello | Procentele de contribuție și retro-ul sunt propuneri, confirmate în echipă | Recitite de echipă înainte de prezentare |

## De completat de fiecare membru

| Data | Cine | Unealtă | Scop | Prompt | Rezultat | Ce am schimbat | Cum am validat |
|---|---|---|---|---|---|---|---|
| | Tudor | | | | | | |
| | Bogdan | | | | | | |
| | Teodora | | | | | | |
| | Cătălin | | | | | | |
