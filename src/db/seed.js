import bcrypt from "bcryptjs";
import { db } from "./connection.js";

const SALT_ROUNDS = 10;

function isEmpty() {
	const row = db.prepare("SELECT COUNT(*) as count FROM users").get();
	return row.count === 0;
}

export function seedDatabase() {
	if (!isEmpty()) {
		console.log("[seed] Baza już zawiera dane — pomijam seedowanie.");
		return;
	}

	console.log("[seed] Wypełniam bazę danymi startowymi...");

	const insertUser = db.prepare(`
		INSERT INTO users (email, password_hash, first_name, last_name, role, avatar)
		VALUES (?, ?, ?, ?, ?, ?)
	`);

	const passwordHash = bcrypt.hashSync("password123", SALT_ROUNDS);

	const users = [
		["jan@example.com", "Jan", "Kowalski", "student", "https://i.pravatar.cc/150?img=12"],
		["anna@example.com", "Anna", "Nowak", "instructor", "https://i.pravatar.cc/150?img=5"],
		["piotr@example.com", "Piotr", "Wiśniewski", "instructor", "https://i.pravatar.cc/150?img=13"],
		["admin@example.com", "Admin", "Systemowy", "admin", "https://i.pravatar.cc/150?img=33"],
		["maria@example.com", "Maria", "Lewandowska", "admin", "https://i.pravatar.cc/150?img=9"],
	];

	const userIds = {};
	for (const [email, firstName, lastName, role, avatar] of users) {
		const result = insertUser.run(email, passwordHash, firstName, lastName, role, avatar);
		userIds[email] = Number(result.lastInsertRowid);
	}

	const insertCourse = db.prepare(`
		INSERT INTO courses (
			title, description, thumbnail, instructor_id, duration, price,
			level, category, status, rating, reviews_count, students_count,
			revenue, published_at
		) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`);

	const courses = [
		{
			title: "Kompletny kurs JavaScript od podstaw do zaawansowanych",
			description: "Naucz się JavaScript od zera. Obejmuje ES6+, asynchroniczność, DOM manipulation i wiele więcej.",
			thumbnail: "https://images.unsplash.com/photo-1579468118864-1b9ea3c0db4a?w=800&h=450&fit=crop",
			instructor: "anna@example.com",
			duration: 720, price: 199, level: "Średni", category: "Frontend",
			status: "published", rating: 4.8, reviewsCount: 3241, studentsCount: 15420,
			revenue: 3200, publishedAt: "2024-06-15",
		},
		{
			title: "React.js - Tworzenie nowoczesnych aplikacji webowych",
			description: "Kompletny przewodnik po React.js. Hooks, Context API, React Router i najlepsze praktyki.",
			thumbnail: "https://images.unsplash.com/photo-1633356122544-f134324a6cee?w=800&h=450&fit=crop",
			instructor: "anna@example.com",
			duration: 540, price: 249, level: "Ekspert", category: "Frontend",
			status: "published", rating: 4.9, reviewsCount: 1876, studentsCount: 8932,
			revenue: 3500, publishedAt: "2024-05-10",
		},
		{
			title: "Wprowadzenie do Python - Programowanie dla początkujących",
			description: "Najlepszy kurs Python dla początkujących. Podstawy, struktury danych i programowanie obiektowe.",
			thumbnail: "https://images.unsplash.com/photo-1526379095098-d400fd0bf935?w=800&h=450&fit=crop",
			instructor: "piotr@example.com",
			duration: 480, price: 0, level: "Początkujący", category: "Backend",
			status: "published", rating: 4.7, reviewsCount: 5621, studentsCount: 23451,
			revenue: 0, publishedAt: "2024-02-01",
		},
		{
			title: "Node.js i Express - Backend Development",
			description: "Buduj potężne aplikacje backendowe z Node.js i Express. REST API, bazy danych i autentykacja.",
			thumbnail: "https://images.unsplash.com/photo-1558494949-ef010cbdcc31?w=800&h=450&fit=crop",
			instructor: "piotr@example.com",
			duration: 600, price: 229, level: "Średni", category: "Bazy danych",
			status: "published", rating: 4.8, reviewsCount: 456, studentsCount: 1243,
			revenue: 4100, publishedAt: "2024-03-10",
		},
		{
			title: "Advanced TypeScript Patterns",
			description: "Zaawansowane wzorce projektowe w TypeScript dla doświadczonych programistów.",
			thumbnail: "https://images.unsplash.com/photo-1579468118864-1b9ea3c0db4a?w=800&h=450&fit=crop",
			instructor: "anna@example.com",
			duration: 320, price: 199, level: "Ekspert", category: "Frontend",
			status: "pending", rating: 0, reviewsCount: 0, studentsCount: 0,
			revenue: 0, publishedAt: null,
		},
		{
			title: "Docker i Kubernetes dla programistów",
			description: "Konteneryzacja i orkiestracja aplikacji w praktyce.",
			thumbnail: "https://images.unsplash.com/photo-1605745341112-85968b19335b?w=800&h=450&fit=crop",
			instructor: "piotr@example.com",
			duration: 420, price: 299, level: "Średni", category: "DevOps",
			status: "published", rating: 4.7, reviewsCount: 189, studentsCount: 657,
			revenue: 1150, publishedAt: "2024-09-20",
		},
	];

	const courseIds = [];
	for (const c of courses) {
		const result = insertCourse.run(
			c.title, c.description, c.thumbnail, userIds[c.instructor],
			c.duration, c.price, c.level, c.category, c.status,
			c.rating, c.reviewsCount, c.studentsCount, c.revenue, c.publishedAt
		);
		courseIds.push(Number(result.lastInsertRowid));
	}

	// Lekcje — insertLesson dla prostych typów (video/text), insertLessonExtra
	// dla typów z dodatkowymi polami w extra_json (quiz, assignment).
	const insertLesson = db.prepare(`
		INSERT INTO lessons (course_id, type, title, content, duration, "order")
		VALUES (?, ?, ?, ?, ?, ?)
	`);
	const insertLessonExtra = db.prepare(`
		INSERT INTO lessons (course_id, type, title, content, duration, "order", extra_json)
		VALUES (?, ?, ?, ?, ?, ?, ?)
	`);

	// courseIds[0] — Kompletny kurs JavaScript
	const jsLessons = [
		["video", "Zmienne i typy danych", "https://www.youtube.com/embed/W6NZfCO5SIk", 18, 1],
		["video", "Funkcje i zakresy", "https://www.youtube.com/embed/W6NZfCO5SIk", 22, 2],
		["text", "Asynchroniczność - Promises i async/await", "# Promises i async/await\n\nPromises to fundamentalny koncept w JavaScript. Pozwalają obsłużyć operacje asynchroniczne w czytelny sposób, zastępując zagnieżdżone callbacki.\n\n## Składnia async/await\n\nasync/await to syntaktyczny cukier nad Promises, który pozwala pisać kod asynchroniczny tak, jakby był synchroniczny.", null, 3],
		["video", "DOM Manipulation", "https://www.youtube.com/embed/W6NZfCO5SIk", 25, 4],
	];
	for (const [type, title, content, duration, order] of jsLessons) {
		insertLesson.run(courseIds[0], type, title, content, duration, order);
	}
	insertLessonExtra.run(
		courseIds[0], "quiz", "Quiz: Podstawy JavaScript", null, null, 5,
		JSON.stringify({
			questions: [
				{ id: 1, question: "Jaki operator służy do porównania wartości i typu w JS?", options: ["==", "===", "=", "!="], correctAnswer: 1 },
				{ id: 2, question: "Co zwraca typeof dla zmiennej niezadeklarowanej?", options: ["null", "undefined", "\"undefined\"", "error"], correctAnswer: 2 },
				{ id: 3, question: "Która metoda dodaje element na koniec tablicy?", options: ["push()", "pop()", "shift()", "unshift()"], correctAnswer: 0 },
			],
			passingScore: 70,
		})
	);

	// courseIds[1] — React.js
	const reactLessons = [
		["video", "Wprowadzenie do React i JSX", "https://www.youtube.com/embed/W6NZfCO5SIk", 20, 1],
		["video", "Komponenty funkcyjne i props", "https://www.youtube.com/embed/W6NZfCO5SIk", 24, 2],
		["text", "Hooks - useState i useEffect", "# Hooks w React\n\nHooks pozwalają używać stanu i innych funkcji React bez pisania klas.\n\n## useState\n\nuseState zwraca parę: aktualną wartość stanu i funkcję do jej aktualizacji.\n\n## useEffect\n\nuseEffect pozwala wykonywać efekty boczne (side effects) w komponentach funkcyjnych — np. pobieranie danych, subskrypcje, ręczne modyfikacje DOM.", null, 3],
		["video", "Context API i zarządzanie stanem globalnym", "https://www.youtube.com/embed/W6NZfCO5SIk", 28, 4],
		["video", "React Router - nawigacja w SPA", "https://www.youtube.com/embed/W6NZfCO5SIk", 22, 5],
	];
	for (const [type, title, content, duration, order] of reactLessons) {
		insertLesson.run(courseIds[1], type, title, content, duration, order);
	}
	insertLessonExtra.run(
		courseIds[1], "assignment", "Zadanie: Zbuduj listę zadań (TODO app)",
		"Zaimplementuj prostą aplikację TODO w React z użyciem hooków useState. Aplikacja powinna umożliwiać dodawanie, oznaczanie jako wykonane i usuwanie zadań. Prześlij kod jako plik .zip lub link do repozytorium w opisie.",
		null, 6, null
	);

	// courseIds[2] — Python dla początkujących
	const pythonLessons = [
		["video", "Instalacja Pythona i pierwszy program", "https://www.youtube.com/embed/W6NZfCO5SIk", 15, 1],
		["text", "Zmienne, typy danych i operatory", "# Podstawy Pythona\n\nPython jest językiem z dynamicznym typowaniem — nie musisz deklarować typu zmiennej.\n\n## Podstawowe typy\n\nint, float, str, bool, list, dict, tuple, set.", null, 2],
		["video", "Struktury danych - listy, słowniki, zbiory", "https://www.youtube.com/embed/W6NZfCO5SIk", 26, 3],
		["video", "Funkcje i programowanie obiektowe", "https://www.youtube.com/embed/W6NZfCO5SIk", 30, 4],
	];
	for (const [type, title, content, duration, order] of pythonLessons) {
		insertLesson.run(courseIds[2], type, title, content, duration, order);
	}
	insertLessonExtra.run(
		courseIds[2], "quiz", "Quiz: Składnia Pythona", null, null, 5,
		JSON.stringify({
			questions: [
				{ id: 1, question: "Jak deklaruje się funkcję w Pythonie?", options: ["function foo()", "def foo():", "func foo()", "void foo()"], correctAnswer: 1 },
				{ id: 2, question: "Który typ jest niemutowalny?", options: ["list", "dict", "tuple", "set"], correctAnswer: 2 },
			],
			passingScore: 60,
		})
	);

	// courseIds[3] — Node.js i Express
	const nodeLessons = [
		["video", "Wprowadzenie do Node.js i npm", "https://www.youtube.com/embed/W6NZfCO5SIk", 18, 1],
		["video", "Tworzenie serwera REST API z Express", "https://www.youtube.com/embed/W6NZfCO5SIk", 32, 2],
		["text", "Middleware i obsługa błędów", "# Middleware w Express\n\nMiddleware to funkcje wykonywane pomiędzy odebraniem żądania a wysłaniem odpowiedzi. Mają dostęp do obiektów req, res oraz funkcji next().\n\n## Obsługa błędów\n\nExpress pozwala definiować dedykowane middleware do obsługi błędów, przyjmujące czwarty argument: err.", null, 3],
		["video", "Połączenie z bazą danych i autentykacja JWT", "https://www.youtube.com/embed/W6NZfCO5SIk", 35, 4],
	];
	for (const [type, title, content, duration, order] of nodeLessons) {
		insertLesson.run(courseIds[3], type, title, content, duration, order);
	}

	// courseIds[4] — Advanced TypeScript Patterns (status: pending — używany do testów weryfikacji)
	const tsLessons = [
		["video", "Typy generyczne i ich zastosowania", "https://www.youtube.com/embed/W6NZfCO5SIk", 24, 1],
		["text", "Typy warunkowe i mapowane", "# Zaawansowane typy w TypeScript\n\nTypy warunkowe (conditional types) pozwalają definiować typy zależne od warunku w postaci T extends U ? X : Y.\n\n## Typy mapowane\n\nMapped types pozwalają tworzyć nowe typy poprzez transformację właściwości istniejącego typu, np. Partial<T>, Readonly<T>.", null, 2],
		["video", "Wzorce projektowe z wykorzystaniem typów", "https://www.youtube.com/embed/W6NZfCO5SIk", 28, 3],
	];
	for (const [type, title, content, duration, order] of tsLessons) {
		insertLesson.run(courseIds[4], type, title, content, duration, order);
	}

	// courseIds[5] — Docker i Kubernetes
	const dockerLessons = [
		["video", "Wprowadzenie do konteneryzacji i Docker", "https://www.youtube.com/embed/W6NZfCO5SIk", 20, 1],
		["text", "Dockerfile i budowanie obrazów", "# Dockerfile\n\nDockerfile to plik tekstowy zawierający instrukcje budowania obrazu Dockera krok po kroku — od bazowego obrazu, przez instalację zależności, do uruchomienia aplikacji.\n\n## Najlepsze praktyki\n\nUżywaj multi-stage builds, minimalizuj liczbę warstw, nie uruchamiaj kontenerów jako root.", null, 2],
		["video", "Docker Compose - orkiestracja wielu kontenerów", "https://www.youtube.com/embed/W6NZfCO5SIk", 25, 3],
		["video", "Podstawy Kubernetes - pody, deploymenty, serwisy", "https://www.youtube.com/embed/W6NZfCO5SIk", 33, 4],
	];
	for (const [type, title, content, duration, order] of dockerLessons) {
		insertLesson.run(courseIds[5], type, title, content, duration, order);
	}

	// Zapisy (enrollments) — Jan zapisany na JS i React
	const insertEnrollment = db.prepare(`
		INSERT INTO enrollments (user_id, course_id) VALUES (?, ?)
	`);
	insertEnrollment.run(userIds["jan@example.com"], courseIds[0]);
	insertEnrollment.run(userIds["jan@example.com"], courseIds[1]);
	insertEnrollment.run(userIds["jan@example.com"], courseIds[2]);

	console.log(`[seed] Gotowe: ${users.length} użytkowników, ${courses.length} kursów.`);
	console.log("[seed] Hasło testowe dla wszystkich kont: password123");

	// Przykładowe zgłoszenia supportu
	const insertTicket = db.prepare(`
		INSERT INTO support_tickets (user_id, subject, message, category, priority, status)
		VALUES (?, ?, ?, ?, ?, ?)
	`);

	insertTicket.run(
		userIds["jan@example.com"], "Problem z płatnością",
		"Nie mogę dokonać płatności za kurs. Wyskakuje błąd 'Payment failed'. Próbowałem dwóch różnych kart.",
		"general", "high", "open"
	);
	insertTicket.run(
		userIds["jan@example.com"], "Pytanie o certyfikat",
		"Ukończyłem kurs React.js tydzień temu. Kiedy otrzymam certyfikat ukończenia?",
		"general", "medium", "open"
	);
	insertTicket.run(
		userIds["maria@example.com"], "Błąd odtwarzacza wideo",
		"Wideo w lekcji 5 nie odtwarza się. Po kliknięciu play nic się nie dzieje.",
		"technical", "high", "in_progress"
	);
}
