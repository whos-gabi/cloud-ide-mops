# Scrum · Cloud IDE (MOPS)

Rezumatul procesului, pentru evaluare. Board: https://trello.com/b/XLXXfWVw/cloud-ide-mops

## Product Goal

Un IDE în browser în care oricine își creează un proiect în Python, JavaScript, Java sau C++, îl editează, îl rulează într-un mediu izolat și îl partajează printr-un link.

## Roluri

| Rol | Cine |
|---|---|
| Product Owner | Gabi |
| Scrum Master | [de completat] |
| Dezvoltatori | Tudor Constantin (backend), Bogdan Balasoiu (frontend), Teodora Popa (full-stack), Cătălin Toba (workspace-manager, Go), Gabi (infra k3s, CI/CD) |

## Iterații

Datele vin din istoricul git (vezi și [Gantt](../diagrame/gantt.png)).

| Iterație | Perioadă | Sprint Goal | Stories |
|---|---|---|---|
| 0 · Pregătire | 19.10 – 15.11 | Backlog estimat, repo, server k3s și CI/CD funcționale | Setup repo and VPS CI/CD |
| 1 · Conturi și proiecte | 16.11 – 17.11 | Un utilizator își face cont și creează un proiect cu fișiere | US01–US04, US08 |
| 2 · Editor și medii | 28.11 – 05.12 | Editez cod și îl rulez în mediul proiectului | US05–US07, US10, US11a/b, US16, US17, Admin Panel |
| 3 · Partajare și AI (final) | 06.12 – 14.12 | Demo cap-coadă: login → proiect → editez → salvez → rulez → partajez prin link | US09, US12–US15, US18–US22, Inline Autocomplete |

## Definition of Done

1. Codul e într-un PR, cu review de la un coleg.
2. Toate checks-urile CI sunt verzi: build, test-backend, test-go, infra-check, deploy-rehearsal.
3. După merge, versiunea a ajuns live pe ide.filegrid.cc.cd (se verifică la `/api/health`).
4. Fiecare criteriu de acceptare al cardului e verificat **pe site**, nu doar în API.
5. Cardul trece prin Code Review → Testing → Done pe Trello.

## Planning Poker

Estimări în story points, Fibonacci (1, 2, 3, 5, 8, 13). Un story de 13 a fost împărțit (US11 → US11a 8 + US11b 5). Total: **118 SP**, livrate **100 SP**.

| Story | SP | Stare |
|---|---|---|
| US01 Creare cont | 3 | Done |
| US02 Autentificare | 3 | Done |
| US03 Deconectare | 1 | Done |
| US04 Creare proiect cu limbaj | 3 | Done |
| US05 Lista proiectelor | 2 | Testing |
| US06 Redenumire / ștergere proiect | 3 | Testing |
| US07 Editor cu evidențiere | 5 | Testing |
| US08 Creare / ștergere fișiere | 5 | Done |
| US09 Redenumire / mutare fișiere | 3 | Done |
| US10 Salvare | 2 | Done |
| US11a Mediu Python / JS | 8 | Done |
| US11b Mediu Java / C++ | 5 | Done |
| US12 Rulare program | 5 | Done |
| US13 Afișarea erorilor | 3 | Done |
| US14 Starea mediului | 3 | Done |
| US15 Pornire / oprire mediu | 3 | Done |
| US16 Ștergere mediu | 2 | Testing |
| US17 Terminal integrat | 8 | Done |
| US18 Izolarea mediilor | 8 | Done |
| US19 Generare link | 3 | Done |
| US20 Revocare link | 1 | Done |
| US21 Vizualizare proiect partajat | 5 | Done |
| US22 Copiere proiect partajat | 3 | Done |
| Admin Panel | 8 | Done |
| Inline Autocomplete (AI) | 5 | Testing |
| TECH Siguranța mediilor | 8 | Backlog |
| US23 IDE fără cont | 5 | Backlog |
| US02b Login Google / GitHub | 5 | Scos din scope (decizie PO, 12.12) |

## Daily Scrum

Fiecare a spus ce a terminat, ce urmează și ce îl blochează. [De completat: unde și cât de des, de exemplu Slack sau la laborator.] Rezumat pe zilele cu activitate, reconstruit din commit-uri și din cardurile Trello:

| Zi | Ce s-a terminat | Blocaje discutate |
|---|---|---|
| 16.11 | Baza de date și MVC (Tudor), US01–US03 cu TDD (Tudor), frontend auth (Bogdan), workspace-manager (Cătălin), US04 și US08 (Teodora), deploy-rehearsal în CI (Gabi) | file-agent trebuia construit în Docker ca deploy-ul să nu pice |
| 28.11 | US05, US06, US07, US16 (Teodora), redesign tip VS Code cu Monaco | US09/US10/US14/US15 erau Done pe Trello dar existau doar în workspace-manager: mutate înapoi |
| 30.11 – 02.12 | Terminal prin WebSocket (Cătălin), Admin Panel (Tudor) | memoria proxy-ului de terminal, limitele mediilor |
| 04.12 – 06.12 | Runtime pe limbaje + Run (Cătălin), linkuri de partajare (Bogdan) | imaginea de runtime trebuia retaguită la fiecare deploy |
| 10.12 – 12.12 | Linkuri în admin (Tudor), autocomplete Groq (Cătălin, Tudor), US09/US12/US13/US15/US18 cu TDD, diagramele | autocomplete-ul scria direct în fișier: schimbat în ghost text |
| 14.12 | US21 vizualizare + US22 copie (Bogdan, Tudor), diagrame de arhitectură | – |

## Sprint Review (sprintul final)

- **Demonstrat:** fluxul din Sprint Goal, cap-coadă, pe site.
- **Livrat:** 100 din 118 SP; toate cerințele RF1–RF12, cu excepția login-ului Google/GitHub (scos din scope).
- **Rămas în backlog:** oprirea automată a mediilor inactive și un singur mediu pe utilizator (TECH), IDE fără cont (US23).
- **Feedback de luat:** autocomplete automat, nu doar la Ctrl+I; vizualizarea proiectului partajat să poată rula codul într-un mediu temporar.

## Retrospectivă

Propunere scrisă din istoricul proiectului; de confirmat și completat în echipă.

| Ce a mers bine | Ce n-a mers | Ce schimbăm |
|---|---|---|
| CI cu deploy-rehearsal: nimic n-a stricat site-ul după merge | Pauza 17.11 – 28.11: backlog-ul a stat, apoi totul s-a strâns în ultimele două săptămâni | Sprinturi fixe de o săptămână, cu Sprint Goal scris pe board |
| TDD pe conturi: a prins un timing attack la login și un `500` la logout fără sesiune | Carduri mutate în Done doar pe baza API-ului, nu a UI-ului | DoD cu „verificat pe site”, aplicat la fiecare card |
| Un PR per story, review înainte de merge | Unele PR-uri mari (US21: ~450 de linii într-un fișier) | PR-uri mai mici, un comportament pe PR |
| **AI:** documentație, diagrame și teste scrise rapid; audit util Trello vs. cod | **AI:** a trebuit verificat atent pe infrastructură (NetworkPolicy) și pe ce e „gata” | Codul generat trece prin aceleași teste și review ca al nostru |

## Contribuții

Propunere pe baza cardurilor, PR-urilor și commit-urilor; de confirmat în echipă înainte de prezentare.

| Membru | Rol | Contribuție |
|---|---|---|
| Gabi | Product Owner, infra k3s, CI/CD, coordonare | 22% |
| Teodora Popa | Full-stack: proiecte, fișiere, editor, mediu | 22% |
| Tudor Constantin | Backend: conturi (TDD), admin, terminal, partajare | 20% |
| Cătălin Toba | workspace-manager (Go), terminal, runtime, AI | 18% |
| Bogdan Balasoiu | Frontend: auth, partajare, vizualizare proiect | 18% |
| **Total** | | **100%** |
