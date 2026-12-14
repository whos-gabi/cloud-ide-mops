# Script demo · 10 minute

Prezentarea are 20 de minute: 5 min slide-uri, **10 min demo**, 5 min întrebări. Fiecare pas spune cine vorbește, ce se face pe ecran și ce trebuie să se vadă. Timpii sunt cumulați.

## Înainte de prezentare (cu 15 minute înainte)

- Deschide `https://ide.filegrid.cc.cd/api/health`: trebuie să arate commit-ul de pe `main` și baza de date `ok`.
- **Fereastra A** (normală): logat cu contul de admin. Un proiect Python `Demo` deja creat, cu mediul pornit (bara de jos: `Environment: Running`).
- **Fereastra B** (incognito): pagina de înregistrare, pentru contul nou din pasul 1.
- Tab-uri deschise: Trello (board-ul), GitHub Actions (ultimul run verde), un PR închis cu checks (de exemplu #31).
- Pregătește în clipboard codul de la pasul 5 (mai jos), ca să nu tastezi live.
- Zoom în browser la 125%, ca să se vadă din sală.

## Scriptul

| Timp | Cine | Ce faci pe ecran | Ce trebuie să se vadă / ce spui |
|---|---|---|---|
| 0:00–1:00 | Bogdan | **Fereastra B:** creezi cont cu un email nou și o parolă scurtă (`abc`), apoi cu una corectă. Login. | Parola sub 8 caractere e respinsă cu mesaj clar (US01). După login ajungi pe lista de proiecte (US02). |
| 1:00–2:00 | Teodora | **New project** → nume `Salut`, limbaj **Python**. | Proiectul se creează în câteva secunde, cu `main.py` deja în el (US04). În bara de jos apare starea mediului (US14). |
| 2:00–3:15 | Teodora | În Explorer: fișier nou `utils.py`, director nou `src`. Redenumești `utils.py` cu **F2** în `helpers.py`, apoi îl tragi în `src`. | Arborele se actualizează imediat (US08, US09). Un nume deja folosit e refuzat. |
| 3:15–4:30 | Bogdan | Deschizi `main.py`, lipești codul de mai jos. Arăți evidențierea sintaxei, tab-ul cu punct de „nesalvat”, apoi **Ctrl+I** pentru o sugestie AI și **Ctrl+S**. | Editor Monaco (US07); sugestia apare ca text gri, se acceptă cu Tab; după Ctrl+S dispare marcajul (US10). |
| 4:30–5:45 | Cătălin | Butonul **Run** (▶, sus în editor). Apoi strici codul (de exemplu șterge o paranteză) și dai iar Run. | Output-ul apare în panou (US12). Eroarea apare separat, în roșu, cu codul de ieșire (US13). Spune: fiecare proiect rulează în podul lui din Kubernetes, cu limite de CPU/RAM. |
| 5:45–6:45 | Cătălin | Deschizi **Terminal**: `python3 --version`, `ls`, `echo hi > nou.txt`. | Terminal real în mediul proiectului (US17); `nou.txt` apare în Explorer după comandă. |
| 6:45–7:30 | Cătălin | Meniul din bara de stare: **Stop Environment**, apoi **Start Environment**. | Starea trece în `Stopped`, apoi înapoi în `Running`; fișierele rămân (US15, US16). |
| 7:30–8:45 | Gabi | În lista de proiecte, **Share** pe proiect → copiezi linkul. În **Fereastra B** (alt cont) deschizi linkul → **Save a copy**. Înapoi în A, tot în listă: **Revoke**, apoi reîncarci linkul în B. | Vizitatorul vede proiectul doar pentru citire (US19, US21), copia apare în proiectele lui (US22). După revocare, linkul spune că proiectul nu mai e disponibil (US20). Aceasta e partea de inovare. |
| 8:45–9:30 | Tudor | **Admin Panel** din meniul contului: lista de utilizatori → contul creat la pasul 1 → sesiunile pe dispozitive, mediile de lucru, linkurile de partajare. | Adminul vede tot și poate deconecta un dispozitiv sau revoca un link. |
| 9:30–10:00 | Gabi | Tab-ul **GitHub Actions** / PR #31: cele 5 checks verzi. Apoi `/api/health`. | Orice merge pe `main` ajunge live în 1–2 minute, după build, teste, deploy-rehearsal. Cardurile Trello urmează PR-ul. |

### Codul pentru pasul 4

```python
def greet(name):
    return f"Salut, {name}!"

for name in ["Ana", "Mihai", "MOPS"]:
    print(greet(name))
```

Pentru eroare (pasul 5), șterge `)` de la ultimul `print`.

## Dacă ceva nu merge

- **Proiectul nou nu pornește în 60 s** (`503`): treci pe proiectul `Demo` din fereastra A, care are mediul deja pornit, și continuă de acolo.
- **Groq nu răspunde la Ctrl+I**: spune că serviciul e limitat pe cereri și că editorul merge normal fără el (asta e și criteriul de acceptare). Treci mai departe.
- **Site-ul e jos**: arată înregistrarea de rezervă (fă una cu o zi înainte, cu exact pașii de mai sus) și GitHub Actions.
- **Se termină timpul**: sari peste pasul de Admin (8:45), nu peste partajare.

## Întrebări probabile (5 minute)

- *De ce nu VS Code complet în browser?* ~1 GB RAM pe utilizator (4–6 utilizatori pe server) și licența Microsoft nu permite găzduirea `code serve-web` ca serviciu. Am construit IDE-ul în jurul lui Monaco.
- *Cum e izolat codul unui utilizator?* Un pod pe proiect, limite CPU/RAM, NetworkPolicy care blochează accesul în cluster; doar backend-ul ajunge la workspace-manager, cu token.
- *De ce nu login cu Google/GitHub?* US02b a fost scos din scope de PO, ca să livrăm partajarea (inovarea) și rularea.
- *Ce ați face mai departe?* Oprirea automată a mediilor inactive (cardul TECH), IDE fără cont (US23), autocomplete automat, nu doar la Ctrl+I.
