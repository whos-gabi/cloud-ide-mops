# Panoul de admin

Adminii văd toți utilizatorii, sesiunile fiecăruia, pe dispozitive, și workspace-urile lor. Pot deconecta un dispozitiv, pot șterge mediul unui proiect sau tot proiectul și pot revoca linkul de partajare al unui proiect.

## Cum faci un admin

Tabelul `users` are coloana `role`: `user` (implicit) sau `admin`. Nimeni nu se înregistrează ca admin. Contul se creează normal, apoi primește rolul printr-un script. Nu folosim o listă de emailuri în config: emailurile nu sunt verificate, deci primul care își face cont cu acel email ar deveni admin.

Local, din `backend/`, cu baza de date pornită:

```bash
npm run admin:grant -- email@exemplu.com    # devine admin
npm run admin:revoke -- email@exemplu.com   # redevine utilizator obișnuit
```

Pe server:

```bash
kubectl -n cloud-ide exec deploy/backend -- node dist/scripts/admin-role.js grant email@exemplu.com
```

Scriptul (`src/scripts/admin-role.ts`) aplică migrările care lipsesc și caută contul după email, fără să conteze literele mari. Dacă nu există un cont cu acel email, iese cu codul `1`. Același lucru în SQL: `UPDATE users SET role = 'admin' WHERE email = '…';`

Rolul nou se aplică de la următorul request, fără o nouă autentificare.

## Acces

- Rutele sunt sub `/api/admin` și trec prin `requireAuth`, apoi prin `requireAdmin`. Fără sesiune, răspunsul e `401 UNAUTHENTICATED`; fără rolul de admin, e `403 FORBIDDEN`.
- Rolul e citit din baza de date la fiecare request, deci un rol luat se aplică imediat.
- Login-ul și `GET /api/auth/me` întorc și `role`, ca frontend-ul să arate linkul spre panou doar adminilor. Protecția e însă în backend.

## Endpoint-uri

| Endpoint | Ce face | Răspuns |
|---|---|---|
| `GET /api/admin/users?search=&page=` | Utilizatorii, cei mai noi primii, câte 20 pe pagină; `search` caută în email | `200 { users, page, pageSize, total }` · `400 VALIDATION_ERROR` |
| `GET /api/admin/users/:userId` | Un utilizator | `200 { user }` · `404 USER_NOT_FOUND` |
| `GET /api/admin/users/:userId/sessions` | Sesiunile active, cea folosită cel mai recent prima | `200 { sessions }` |
| `DELETE /api/admin/users/:userId/sessions/:sessionId` | Deconectează acel dispozitiv | `204` · `404 SESSION_NOT_FOUND` |
| `GET /api/admin/users/:userId/workspaces?search=` | Proiectele, cu starea mediului; `search` caută în nume | `200 { workspaces }` |
| `DELETE /api/admin/users/:userId/workspaces/:projectId/environment` | Șterge mediul; proiectul și fișierele rămân | `204` · `404 PROJECT_NOT_FOUND` · `503` |
| `DELETE /api/admin/users/:userId/workspaces/:projectId/share` | Revocă linkul de partajare; proiectul rămâne | `204` · `404 PROJECT_NOT_FOUND` |
| `DELETE /api/admin/users/:userId/workspaces/:projectId` | Șterge proiectul, cu fișiere și mediu | `204` · `404 PROJECT_NOT_FOUND` · `503` (proiectul rămâne) |

- Un utilizator are `id`, `email`, `role`, `createdAt`, `activeSessions`, `projects`.
- O sesiune are `id`, `device`, `createdAt`, `lastSeenAt`, `expiresAt`, `current`.
- Un workspace are `id`, `name`, `language`, `createdAt`, `updatedAt`, `status` și `shareToken` (tokenul linkului de partajare activ sau `null`).
- Hash-ul parolei, hash-ul tokenului de sesiune și conținutul fișierelor nu apar niciodată.
- Căutarea nu ține cont de literele mari și găsește textul oriunde (`ILIKE`, din `src/database/like.ts`). `%` și `_` sunt căutate ca atare.
- Un ID care nu e UUID, un utilizator care nu există sau o resursă a altui utilizator primesc `404`.

## Sesiuni pe dispozitiv

- La autentificare se salvează header-ul `User-Agent`. La afișare, `src/utils/user-agent.ts` îl transformă în „Browser on Sistem”, de exemplu „Chrome on iOS”. Ce nu e recunoscut apare ca „Unknown device”.
- O sesiune înseamnă o autentificare dintr-un browser: dispozitivul fizic nu se poate recunoaște sigur. Un iPad cu Safari apare ca „Safari on macOS”, pentru că browserul spune că e un Mac.
- `lastSeenAt` se actualizează în `requireAuth`, cel mult o dată la 5 minute, ca să nu se scrie în baza de date la fiecare request.
- `current: true` marchează sesiunea adminului care se uită la listă.
- Revocarea șterge rândul din `sessions`, ca la deconectare: tokenul nu mai deschide nimic, iar celelalte sesiuni rămân.

## Workspace-uri

- Starea mediului (`starting`, `running`, `stopped`, `deleted`) vine de la workspace-manager. Dacă nu se poate citi, `status` e `null`, iar restul listei se încarcă normal.
- **Delete environment** șterge podul și eliberează resursele, dar fișierele rămân. Utilizatorul poate porni din nou mediul din pagina proiectului.
- **Delete project** șterge proiectul, fișierele și mediul, și nu se poate anula.
- **Revoke link** face aceeași revocare ca proprietarul (US20): linkul vechi întoarce `404`, iar proiectul și data ultimei modificări nu se schimbă. Proprietarul poate genera apoi un link nou, diferit. Cu `shareToken` din listă, adminul poate deschide pagina partajată înainte să decidă.

## Interfața

- Adminii văd linkul „Admin” în bara de sus și „Admin Panel” în meniul contului.
- `/admin` arată utilizatorii, cu căutare și paginare. `/admin/users/:userId` arată datele unui utilizator și butoanele **Sessions** și **Workspaces**.
- Fiecare acțiune cere confirmare. Cine nu e admin ajunge la `/dashboard`.

## Baza de date

| Migrare | Ce adaugă |
|---|---|
| `1795997760934-AddUserRole.ts` | `users.role` (implicit `'user'`; doar `'user'` sau `'admin'`) |
| `1795997760935-AddSessionDevice.ts` | `sessions.userAgent` și `sessions.lastSeenAt` |

## Cod

| Fișier | Rol |
|---|---|
| `src/routes/admin.routes.ts` | Rutele |
| `src/middleware/require-admin.ts` | `403` pentru cine nu e admin |
| `src/controllers/admin.controller.ts` | Validare și răspuns |
| `src/services/admin.service.ts` | Ce poate face un admin |
| `src/views/admin.view.ts` | Ce întoarce API-ul |
| `src/utils/user-agent.ts` | `User-Agent` → „Chrome on macOS” |
| `src/scripts/admin-role.ts` | `admin:grant` și `admin:revoke` |

## Teste

`test/admin.test.ts` și `test/user-agent.test.ts`:

```bash
node --import tsx --test --test-concurrency=1 test/admin.test.ts test/user-agent.test.ts
```
