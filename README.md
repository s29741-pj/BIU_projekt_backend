# LearNow API

Backend dla aplikacji LearNow. Express + SQLite (przez wbudowany `node:sqlite`, bez zależności natywnych do kompilacji).

## Wymagania

- Node.js **22.5.0 lub nowszy** (potrzebny do `node:sqlite`)

## Instalacja

```bash
npm install
cp .env.example .env
```

Edytuj `.env` jeśli chcesz zmienić port lub origin frontendu (domyślnie `http://localhost:5173`).

## Uruchomienie

```bash
npm run dev    # z auto-restartem przy zmianach (node --watch)
npm start      # bez auto-restartu
```

Serwer wystartuje na `http://localhost:3001`. Baza danych `learnnow.db` zostanie utworzona automatycznie w katalogu głównym przy pierwszym uruchomieniu, razem z danymi startowymi (seed).

## Konta testowe (po seedzie)

Hasło dla wszystkich: `password123`

| E-mail | Rola |
|---|---|
| jan@example.com | student |
| anna@example.com | instructor |
| piotr@example.com | instructor |
| manager@example.com | manager |
| admin@example.com | admin |

## Endpointy

### Auth
- `POST /auth/register` — `{ email, password, firstName, lastName }`
- `POST /auth/login` — `{ email, password }` → `{ accessToken, user }`, ustawia cookie `refreshToken`
- `POST /auth/refresh` — odczytuje cookie, zwraca nowy `accessToken`
- `POST /auth/logout` — usuwa refresh token
- `GET /auth/me` — wymaga `Authorization: Bearer <token>`

### Kursy
- `GET /courses?category=&level=` — wszystkie opublikowane
- `GET /courses/enrolled` — kursy zalogowanego użytkownika (wymaga auth)
- `GET /courses/library` — kursy dostępne do zapisania (wymaga auth)
- `GET /courses/instructor/mine` — kursy zalogowanego instruktora (wymaga auth, rola instructor/admin)
- `GET /courses/pending` — kursy czekające na zatwierdzenie (wymaga auth, rola admin)
- `GET /courses/:id` — szczegóły kursu
- `GET /courses/:id/lessons` — lekcje kursu
- `POST /courses` — utwórz kurs (wymaga auth, rola instructor/admin)
- `PUT /courses/:id` — edytuj kurs (właściciel lub admin)
- `DELETE /courses/:id` — usuń kurs (właściciel lub admin)
- `POST /courses/:id/approve` — zatwierdź kurs (rola admin)
- `POST /courses/:id/reject` — odrzuć kurs (rola admin)
- `POST /courses/:id/enroll` — zapisz się na kurs (wymaga auth)

### Postęp
- `GET /progress/:courseId` — postęp zalogowanego użytkownika w kursie
- `POST /progress/:courseId/lessons/:lessonId/complete` — oznacz lekcję jako ukończoną
- `POST /progress/:courseId/quiz` — zapisz wynik quizu `{ passed: boolean }`

## Uwagi

- `node:sqlite` jest oznaczony jako eksperymentalny w Node 22 — ostrzeżenie w konsoli jest normalne i nieszkodliwe.
- Access token: 15 minut. Refresh token: 7 dni, w httpOnly cookie.
- W produkcji ZMIEŃ `JWT_ACCESS_SECRET` w `.env` na długi losowy ciąg.
