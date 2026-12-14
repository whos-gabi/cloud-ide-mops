# Matrice de trasabilitate

Cerință → User Story → implementare → teste. Construită din cardurile Trello și din codul de pe `main` (după PR #30, 12.12.2026). US02b (Google/GitHub) a fost scos din proiect și nu apare.

Legendă stare: ✅ gata și verificat pe site · 🟡 parțial (vezi nota) · ⏳ în Sprint Backlog.

| Cerință | User Story | Implementare (fișiere principale) | Teste automate | Stare |
|---|---|---|---|---|
| RF1 | US01 · Creare cont | `backend/src/services/auth.service.ts`, `validators/auth.validator.ts`, `utils/password.ts`; `frontend/src/pages/RegisterPage.tsx` | `backend/test/auth.register.test.ts` (12), `password.test.ts` (5) | ✅ TDD |
| RF1 | US02 · Autentificare | `auth.service.ts`, `services/session.service.ts`, `middleware/require-auth.ts`; `pages/LoginPage.tsx`, `components/ProtectedRoute.tsx` | `auth.login.test.ts` (15) | ✅ TDD |
| RF1 | US03 · Deconectare | `controllers/auth.controller.ts` (logout), `utils/session-cookie.ts`; `components/ProtectedRoute.tsx` | `auth.logout.test.ts` (8) | ✅ TDD |
| RF2 | US04 · Creare proiect cu limbaj | `services/project.service.ts`, `services/starter-files.ts`, `clients/workspace-manager.client.ts`; `components/CreateProjectForm.tsx`; WM `internal/workspace/service.go` | `projects.test.ts` (27), WM `cmd/main_test.go` | ✅ |
| RF2 | US05 · Lista proiectelor | `project.service.ts`, `repositories/project.repository.ts`; `pages/DashboardPage.tsx`, `components/ProjectList.tsx` | `projects.test.ts` | ✅ |
| RF2 | US06 · Redenumire / ștergere proiect | `project.service.ts` (rename, delete); `components/ProjectList.tsx`, `ConfirmDialog.tsx` | `projects.manage.test.ts` (14) | ✅ |
| RF3 | US07 · Editor cu evidențiere | `frontend/src/components/CodeEditor.tsx` (Monaco), `hooks/useOpenFiles.ts` | `file-content.test.ts` (16) | ✅ |
| RF3 | Inline Autocomplete (AI) | `services/code-completion.service.ts`, `clients/groq.client.ts`, `middleware/code-completion-rate-limit.ts`; `api/ai.api.ts` | `ai-completion.test.ts` (6) | 🟡 la cerere (Ctrl+I), nu automat |
| RF4 | US08 · Creare / ștergere fișiere | `services/file.service.ts`, `controllers/file.controller.ts`; `components/FileTree.tsx`; WM `file-agent/file-agent.go` | `files.test.ts` (27), `file-agent_test.go` | ✅ |
| RF4 | US09 · Redenumire / mutare fișiere | `file.service.ts` (`move`, `POST /files/move`); `FileTree.tsx` (F2, drag & drop), `useOpenFiles.ts` (`relocate`); WM `file-agent.go` | `files.move.test.ts` (8), `file-agent_test.go` (7) | ✅ TDD, de verificat pe site |
| RF4 | US10 · Salvare | `file.service.ts` (`PUT /files/content`); `CodeEditor.tsx` (Ctrl+S) | `file-content.test.ts` | ✅ |
| RF5 | US11a · Mediu Python / JS | `workspace-runtime/Dockerfile`, WM `internal/workspace/resources.go` | `resources_test.go`, `service_integration_test.go` | ✅ |
| RF5 | US11b · Mediu Java / C++ | `workspace-runtime/Dockerfile` (JDK, g++) | `resources_test.go` | ✅ |
| RF6 | US12 · Rulare program | `frontend/src/utils/run-command.ts` (limită 30 s, mesaj explicit), `pages/ProjectPage.tsx`, `TerminalPanel.tsx` | `frontend/test/run-command.test.ts` (7) | ✅ TDD, de verificat pe site |
| RF6 | US13 · Afișarea erorilor | `run-command.ts` (stderr în roșu, codul de ieșire, „Compilation failed”) | `run-command.test.ts` | ✅ TDD, de verificat pe site |
| RF7 | US14 · Starea mediului | `services/environment.service.ts`; `components/EnvironmentBadge.tsx`, `hooks/useEnvironment.ts` | `environment.test.ts` (13) | ✅ |
| RF7 | US15 · Pornire / oprire mediu | `environment.service.ts` (`start`, `stop`); `EnvironmentControl.tsx` (Start / Stop Environment); WM `/stop` | `environment.test.ts` (7 pentru stop) | ✅ TDD, de verificat pe site |
| RF7 | US16 · Ștergere mediu | `environment.service.ts` (delete); `EnvironmentControl.tsx` | `environment.test.ts` | ✅ |
| RF8 | US17 · Terminal integrat | `services/terminal-proxy.ts`, WM `terminal/terminal.go`; `TerminalPanel.tsx` (xterm.js) | `terminal.test.ts` (3), `main_test.go` | ✅ |
| RF9, RNF3 | US18 · Izolarea mediilor | verificare proprietar în `project.service.ts`; `k8s/workspace-network-policy.yaml` (ingress + egress); limite în `resources.go` | `files.test.ts` (404 pe proiectul altuia), `resources_test.go`, pasul „Workspace network isolation” din deploy-rehearsal | 🟡 de verificat pe VPS (IP-ul public al nodului) |
| RF10 | US19 · Generare link | `project.service.ts` (share), migrarea `AddProjectShareToken` | `projects.share.test.ts` (10) | ✅ (în Testing) |
| RF10 | US20 · Revocare link | `project.service.ts` (revoke); `admin.service.ts` | `projects.share.test.ts`, `admin.test.ts` | ✅ (în Testing) |
| RF11 | US21 · Vizualizare proiect partajat | `pages/SharedProjectPage.tsx` (arbore + editor read-only), `GET /api/shared/:token` | `projects.share.test.ts` | ✅ |
| RF12 | US22 · Copiere proiect partajat | `project.service.ts` (copy), `POST /api/shared/:token/copy`; buton „Save a copy” în `SharedProjectPage.tsx` | – (fără teste automate, verificat manual) | ✅ |
| RNF3 | Admin Panel | `services/admin.service.ts`, `middleware/require-admin.ts`; `pages/AdminUsersPage.tsx`, `AdminUserPage.tsx` | `admin.test.ts` (31), `user-agent.test.ts` | ✅ |

„De verificat pe site”: codul și testele sunt gata, iar criteriile de acceptare se bifează pe ide.filegrid.cc.cd după deploy, înainte de Done (DoD).
