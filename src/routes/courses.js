import express from "express";
import jwt from "jsonwebtoken";
import { db } from "../db/connection.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? "dev-access-secret-change-in-production";

// Dekoduje token jeśli jest obecny, ale nie wymaga go — używane w endpointach
// publicznych, które chcą dodatkowo zwrócić dane specyficzne dla zalogowanego
// usera (np. isEnrolled), bez blokowania dostępu niezalogowanym.
function getOptionalUser(req) {
	const header = req.headers.authorization;
	const token = header?.startsWith("Bearer ") ? header.slice(7) : null;
	if (!token) return null;
	try {
		return jwt.verify(token, ACCESS_SECRET);
	} catch {
		return null;
	}
}

export const coursesRouter = express.Router();

function toPublicCourse(row, extra = {}) {
	return {
		id: row.id,
		title: row.title,
		description: row.description,
		thumbnail: row.thumbnail,
		instructorId: row.instructor_id,
		instructor: row.instructor_first_name
			? `${row.instructor_first_name} ${row.instructor_last_name}`
			: null,
		instructorAvatar: row.instructor_avatar,
		duration: row.duration,
		price: row.price,
		level: row.level,
		category: row.category,
		status: row.status,
		rating: row.rating,
		reviewsCount: row.reviews_count,
		studentsCount: row.students_count,
		revenue: row.revenue,
		publishedAt: row.published_at,
		lastUpdated: row.last_updated,
		lessonsCount: row.lessons_count ?? 0,
		...extra,
	};
}

const SELECT_COURSE_BASE = `
	SELECT c.*, u.first_name as instructor_first_name, u.last_name as instructor_last_name,
	       u.avatar as instructor_avatar,
	       (SELECT COUNT(*) FROM lessons WHERE course_id = c.id) as lessons_count
	FROM courses c
	LEFT JOIN users u ON u.id = c.instructor_id
`;

// ─── GET /courses ───────────────────────────────────────────────────────────
// Query params: enrolled=true|false (wymaga auth), category, level
coursesRouter.get("/", (req, res) => {
	const { enrolled, category, level } = req.query;

	let sql = SELECT_COURSE_BASE;
	const conditions = [];
	const params = [];

	if (enrolled !== undefined) {
		const authHeader = req.headers.authorization;
		if (!authHeader) {
			return res.status(401).json({ message: "Wymagane uwierzytelnienie do filtrowania po zapisach" });
		}
		// Uproszczenie: id użytkownika dekodowane przez middleware niżej w realnym razie;
		// tu dla czytelności zakładamy nagłówek X-User-Id ustawiany przez frontend po refresh.
	}

	if (category) {
		conditions.push("c.category = ?");
		params.push(category);
	}
	if (level) {
		conditions.push("c.level = ?");
		params.push(level);
	}
	if (conditions.length) {
		sql += " WHERE " + conditions.join(" AND ");
	}

	const rows = db.prepare(sql).all(...params);
	res.json(rows.map(r => toPublicCourse(r)));
});

// ─── GET /courses/enrolled ──────────────────────────────────────────────────
coursesRouter.get("/enrolled", requireAuth, (req, res) => {
	const rows = db.prepare(`
		${SELECT_COURSE_BASE}
		JOIN enrollments e ON e.course_id = c.id
		WHERE e.user_id = ?
	`).all(req.user.id);
	res.json(rows.map(r => toPublicCourse(r, { isEnrolled: true })));
});

// ─── GET /courses/library ───────────────────────────────────────────────────
// Kursy opublikowane, na które użytkownik NIE jest zapisany
coursesRouter.get("/library", requireAuth, (req, res) => {
	const rows = db.prepare(`
		${SELECT_COURSE_BASE}
		WHERE c.status = 'published'
		AND c.id NOT IN (SELECT course_id FROM enrollments WHERE user_id = ?)
	`).all(req.user.id);
	res.json(rows.map(r => toPublicCourse(r, { isEnrolled: false })));
});

// ─── GET /courses/instructor/mine ───────────────────────────────────────────
coursesRouter.get("/instructor/mine", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const rows = db.prepare(`${SELECT_COURSE_BASE} WHERE c.instructor_id = ?`).all(req.user.id);
	res.json(rows.map(r => toPublicCourse(r)));
});

// ─── GET /courses/pending ────────────────────────────────────────────────────
coursesRouter.get("/pending", requireAuth, requireRole("admin"), (req, res) => {
	const rows = db.prepare(`${SELECT_COURSE_BASE} WHERE c.status = 'pending'`).all();
	res.json(rows.map(r => toPublicCourse(r)));
});

// ─── GET /courses/admin/stats ────────────────────────────────────────────────
// Zagregowane statystyki dla panelu admina — liczone na bazie, nie na froncie
coursesRouter.get("/admin/stats", requireAuth, requireRole("admin"), (req, res) => {
	const usersCount = db.prepare("SELECT COUNT(*) as count FROM users").get().count;
	const publishedCoursesCount = db.prepare(
		"SELECT COUNT(*) as count FROM courses WHERE status = 'published'"
	).get().count;
	const totalRevenue = db.prepare(
		"SELECT COALESCE(SUM(revenue), 0) as total FROM courses"
	).get().total;
	const completedLessonsCount = db.prepare(
		"SELECT COUNT(*) as count FROM lesson_progress"
	).get().count;

	res.json({
		usersCount,
		publishedCoursesCount,
		totalRevenue,
		completedLessonsCount,
	});
});

// ─── GET /courses/:id ────────────────────────────────────────────────────────
coursesRouter.get("/:id", (req, res) => {
	const row = db.prepare(`${SELECT_COURSE_BASE} WHERE c.id = ?`).get(req.params.id);
	if (!row) return res.status(404).json({ message: "Kurs nie istnieje" });

	const user = getOptionalUser(req);
	if (!user) return res.json(toPublicCourse(row));

	const isEnrolled = !!db.prepare(
		"SELECT 1 FROM enrollments WHERE user_id = ? AND course_id = ?"
	).get(user.id, req.params.id);

	res.json(toPublicCourse(row, { isEnrolled }));
});

// ─── POST /courses ───────────────────────────────────────────────────────────
coursesRouter.post("/", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const { title, description, thumbnail, duration, price, level, category } = req.body;

	if (!title?.trim()) return res.status(400).json({ message: "Wpisz tytuł kursu" });
	if (!description?.trim()) return res.status(400).json({ message: "Wpisz opis kursu" });

	const result = db.prepare(`
		INSERT INTO courses (title, description, thumbnail, instructor_id, duration, price, level, category, status)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft')
	`).run(title, description, thumbnail ?? null, req.user.id, duration ?? 0, price ?? 0, level ?? "Początkujący", category ?? null);

	const row = db.prepare(`${SELECT_COURSE_BASE} WHERE c.id = ?`).get(result.lastInsertRowid);
	res.status(201).json(toPublicCourse(row));
});

// ─── PUT /courses/:id ────────────────────────────────────────────────────────
coursesRouter.put("/:id", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const course = db.prepare("SELECT * FROM courses WHERE id = ?").get(req.params.id);
	if (!course) return res.status(404).json({ message: "Kurs nie istnieje" });
	if (course.instructor_id !== req.user.id && req.user.role !== "admin") {
		return res.status(403).json({ message: "Nie możesz edytować tego kursu" });
	}

	const { title, description, thumbnail, duration, price, level, category } = req.body;
	db.prepare(`
		UPDATE courses SET
			title = COALESCE(?, title),
			description = COALESCE(?, description),
			thumbnail = COALESCE(?, thumbnail),
			duration = COALESCE(?, duration),
			price = COALESCE(?, price),
			level = COALESCE(?, level),
			category = COALESCE(?, category),
			last_updated = datetime('now')
		WHERE id = ?
	`).run(
		title ?? null, description ?? null, thumbnail ?? null,
		duration ?? null, price ?? null, level ?? null, category ?? null,
		req.params.id
	);

	const row = db.prepare(`${SELECT_COURSE_BASE} WHERE c.id = ?`).get(req.params.id);
	res.json(toPublicCourse(row));
});

// ─── DELETE /courses/:id ─────────────────────────────────────────────────────
coursesRouter.delete("/:id", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const course = db.prepare("SELECT * FROM courses WHERE id = ?").get(req.params.id);
	if (!course) return res.status(404).json({ message: "Kurs nie istnieje" });
	if (course.instructor_id !== req.user.id && req.user.role !== "admin") {
		return res.status(403).json({ message: "Nie możesz usunąć tego kursu" });
	}

	db.prepare("DELETE FROM courses WHERE id = ?").run(req.params.id);
	res.json({ success: true });
});

// ─── POST /courses/:id/submit ─────────────────────────────────────────────────
// Autor zgłasza kurs roboczy (draft) do weryfikacji przez admina — przenosi go
// na status "pending", widoczny potem przez GET /courses/pending.
coursesRouter.post("/:id/submit", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const course = db.prepare("SELECT * FROM courses WHERE id = ?").get(req.params.id);
	if (!course) return res.status(404).json({ message: "Kurs nie istnieje" });
	if (course.instructor_id !== req.user.id && req.user.role !== "admin") {
		return res.status(403).json({ message: "Nie możesz zgłosić tego kursu do weryfikacji" });
	}
	if (course.status !== "draft" && course.status !== "rejected") {
		return res.status(400).json({ message: "Tylko kursy w wersji roboczej lub odrzucone można zgłosić do weryfikacji" });
	}

	const lessonsCount = db.prepare("SELECT COUNT(*) as count FROM lessons WHERE course_id = ?").get(req.params.id).count;
	if (lessonsCount === 0) {
		return res.status(400).json({ message: "Kurs musi mieć przynajmniej jedną lekcję, aby zgłosić go do weryfikacji" });
	}

	db.prepare(`
		UPDATE courses SET status = 'pending', last_updated = datetime('now')
		WHERE id = ?
	`).run(req.params.id);

	res.json({ success: true });
});

// ─── POST /courses/:id/approve ───────────────────────────────────────────────
coursesRouter.post("/:id/approve", requireAuth, requireRole("admin"), (req, res) => {
	db.prepare(`
		UPDATE courses SET status = 'published', published_at = datetime('now'), last_updated = datetime('now')
		WHERE id = ?
	`).run(req.params.id);
	const row = db.prepare(`${SELECT_COURSE_BASE} WHERE c.id = ?`).get(req.params.id);
	if (!row) return res.status(404).json({ message: "Kurs nie istnieje" });
	res.json(toPublicCourse(row));
});

// ─── POST /courses/:id/reject ─────────────────────────────────────────────────
coursesRouter.post("/:id/reject", requireAuth, requireRole("admin"), (req, res) => {
	db.prepare(`UPDATE courses SET status = 'rejected', last_updated = datetime('now') WHERE id = ?`).run(req.params.id);
	const row = db.prepare(`${SELECT_COURSE_BASE} WHERE c.id = ?`).get(req.params.id);
	if (!row) return res.status(404).json({ message: "Kurs nie istnieje" });
	res.json(toPublicCourse(row));
});

// ─── POST /courses/:id/enroll ──────────────────────────────────────────────────
coursesRouter.post("/:id/enroll", requireAuth, (req, res) => {
	const course = db.prepare("SELECT id FROM courses WHERE id = ?").get(req.params.id);
	if (!course) return res.status(404).json({ message: "Kurs nie istnieje" });

	try {
		db.prepare("INSERT INTO enrollments (user_id, course_id) VALUES (?, ?)").run(req.user.id, req.params.id);
		db.prepare("UPDATE courses SET students_count = students_count + 1 WHERE id = ?").run(req.params.id);
	} catch {
		// UNIQUE constraint — już zapisany, ignorujemy
	}
	res.json({ success: true });
});

// ─── GET /courses/:id/lessons ────────────────────────────────────────────────
coursesRouter.get("/:id/lessons", (req, res) => {
	const rows = db.prepare(`SELECT * FROM lessons WHERE course_id = ? ORDER BY "order" ASC`).all(req.params.id);
	res.json(rows.map(l => ({
		id: l.id,
		courseId: l.course_id,
		type: l.type,
		title: l.title,
		content: l.content,
		duration: l.duration,
		order: l.order,
		...(l.extra_json ? JSON.parse(l.extra_json) : {}),
	})));
});
