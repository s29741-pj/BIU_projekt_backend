import { DatabaseSync } from "node:sqlite";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = path.join(__dirname, "../../learnnow.db");

export const db = new DatabaseSync(DB_PATH);

// ─── Schemat ────────────────────────────────────────────────────────────────

db.exec(`
	CREATE TABLE IF NOT EXISTS users (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		email TEXT UNIQUE NOT NULL,
		password_hash TEXT NOT NULL,
		first_name TEXT NOT NULL,
		last_name TEXT NOT NULL,
		role TEXT NOT NULL DEFAULT 'student' CHECK(role IN ('student','instructor','admin')),
		avatar TEXT,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);

	CREATE TABLE IF NOT EXISTS refresh_tokens (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		token TEXT UNIQUE NOT NULL,
		expires_at TEXT NOT NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);

	CREATE TABLE IF NOT EXISTS courses (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		title TEXT NOT NULL,
		description TEXT,
		thumbnail TEXT,
		instructor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
		duration INTEGER DEFAULT 0,
		price REAL DEFAULT 0,
		level TEXT DEFAULT 'Początkujący',
		category TEXT,
		status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending','published','rejected')),
		rating REAL DEFAULT 0,
		reviews_count INTEGER DEFAULT 0,
		students_count INTEGER DEFAULT 0,
		revenue REAL DEFAULT 0,
		published_at TEXT,
		last_updated TEXT NOT NULL DEFAULT (datetime('now')),
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);

	CREATE TABLE IF NOT EXISTS lessons (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
		type TEXT NOT NULL CHECK(type IN ('video','text','quiz','assignment','codelab')),
		title TEXT NOT NULL,
		content TEXT,
		duration INTEGER,
		"order" INTEGER NOT NULL DEFAULT 0,
		extra_json TEXT
	);

	CREATE TABLE IF NOT EXISTS enrollments (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
		enrolled_at TEXT NOT NULL DEFAULT (datetime('now')),
		UNIQUE(user_id, course_id)
	);

	CREATE TABLE IF NOT EXISTS lesson_progress (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
		lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
		completed_at TEXT NOT NULL DEFAULT (datetime('now')),
		UNIQUE(user_id, lesson_id)
	);

	CREATE TABLE IF NOT EXISTS quiz_results (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
		passed INTEGER NOT NULL DEFAULT 0,
		completed_at TEXT NOT NULL DEFAULT (datetime('now'))
	);

	CREATE TABLE IF NOT EXISTS support_tickets (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		subject TEXT NOT NULL,
		message TEXT NOT NULL,
		category TEXT NOT NULL DEFAULT 'general' CHECK(category IN ('general','technical','course','suggestion')),
		priority TEXT NOT NULL DEFAULT 'medium' CHECK(priority IN ('low','medium','high')),
		status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','in_progress','resolved')),
		response TEXT,
		created_at TEXT NOT NULL DEFAULT (datetime('now')),
		updated_at TEXT NOT NULL DEFAULT (datetime('now'))
	);

	CREATE TABLE IF NOT EXISTS password_reset_tokens (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		token TEXT UNIQUE NOT NULL,
		expires_at TEXT NOT NULL,
		used INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);

	CREATE TABLE IF NOT EXISTS comments (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		content TEXT NOT NULL,
		is_community_note INTEGER NOT NULL DEFAULT 0,
		pending_approval INTEGER NOT NULL DEFAULT 0,
		approved_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	);

	CREATE TABLE IF NOT EXISTS comment_likes (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		UNIQUE(comment_id, user_id)
	);

	CREATE TABLE IF NOT EXISTS assignment_submissions (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
		course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
		user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
		description TEXT,
		file_name TEXT,
		file_size INTEGER,
		file_data TEXT,
		status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected')),
		feedback TEXT,
		submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
	);
`);

export function closeDb() {
	db.close();
}
