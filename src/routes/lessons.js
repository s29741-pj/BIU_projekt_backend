import express from "express";
import { db } from "../db/connection.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const lessonsRouter = express.Router();

function toPublicLesson(row) {
	return {
		id: row.id,
		courseId: row.course_id,
		type: row.type,
		title: row.title,
		content: row.content,
		duration: row.duration,
		order: row.order,
		...(row.extra_json ? JSON.parse(row.extra_json) : {}),
	};
}

// Sprawdza, czy zalogowany użytkownik jest właścicielem kursu (lub adminem)
function assertCanEditCourse(req, res, courseId) {
	const course = db.prepare("SELECT * FROM courses WHERE id = ?").get(courseId);
	if (!course) {
		res.status(404).json({ message: "Kurs nie istnieje" });
		return null;
	}
	if (course.instructor_id !== req.user.id && req.user.role !== "admin") {
		res.status(403).json({ message: "Nie możesz edytować lekcji w tym kursie" });
		return null;
	}
	return course;
}

// ─── POST /courses/:courseId/lessons ─────────────────────────────────────────
lessonsRouter.post("/:courseId/lessons", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const course = assertCanEditCourse(req, res, req.params.courseId);
	if (!course) return;

	const { type, title, content, duration, order, ...extra } = req.body;

	if (!type) return res.status(400).json({ message: "Podaj typ lekcji" });
	if (!title?.trim()) return res.status(400).json({ message: "Wpisz tytuł lekcji" });

	const validTypes = ["video", "text", "quiz", "assignment", "codelab"];
	if (!validTypes.includes(type)) {
		return res.status(400).json({ message: "Nieprawidłowy typ lekcji" });
	}

	// Domyślnie nowa lekcja idzie na koniec listy
	const maxOrder = db.prepare(
		'SELECT COALESCE(MAX("order"), -1) as max FROM lessons WHERE course_id = ?'
	).get(req.params.courseId).max;

	const extraJson = Object.keys(extra).length > 0 ? JSON.stringify(extra) : null;

	const result = db.prepare(`
		INSERT INTO lessons (course_id, type, title, content, duration, "order", extra_json)
		VALUES (?, ?, ?, ?, ?, ?, ?)
	`).run(
		req.params.courseId, type, title, content ?? null, duration ?? null,
		order ?? (maxOrder + 1), extraJson
	);

	const row = db.prepare("SELECT * FROM lessons WHERE id = ?").get(result.lastInsertRowid);
	res.status(201).json(toPublicLesson(row));
});

// ─── PUT /courses/:courseId/lessons/reorder ──────────────────────────────────
// Body: { order: [lessonId1, lessonId2, ...] } — nowa kolejność lekcji
lessonsRouter.put("/:courseId/lessons/reorder", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const course = assertCanEditCourse(req, res, req.params.courseId);
	if (!course) return;

	const { order } = req.body;
	if (!Array.isArray(order)) {
		return res.status(400).json({ message: "Podaj tablicę z nową kolejnością id lekcji" });
	}

	const updateOrder = db.prepare(
		'UPDATE lessons SET "order" = ? WHERE id = ? AND course_id = ?'
	);
	order.forEach((lessonId, index) => {
		updateOrder.run(index, lessonId, req.params.courseId);
	});

	const rows = db.prepare(
		'SELECT * FROM lessons WHERE course_id = ? ORDER BY "order" ASC'
	).all(req.params.courseId);
	res.json(rows.map(toPublicLesson));
});

// ─── PUT /courses/:courseId/lessons/:lessonId ────────────────────────────────
lessonsRouter.put("/:courseId/lessons/:lessonId", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const course = assertCanEditCourse(req, res, req.params.courseId);
	if (!course) return;

	const lesson = db.prepare(
		"SELECT * FROM lessons WHERE id = ? AND course_id = ?"
	).get(req.params.lessonId, req.params.courseId);
	if (!lesson) return res.status(404).json({ message: "Lekcja nie istnieje" });

	const { type, title, content, duration, order, ...extra } = req.body;

	if (type !== undefined) {
		const validTypes = ["video", "text", "quiz", "assignment", "codelab"];
		if (!validTypes.includes(type)) {
			return res.status(400).json({ message: "Nieprawidłowy typ lekcji" });
		}
	}

	// Scalamy istniejące dodatkowe pola (extra_json) z nowymi, żeby częściowa
	// aktualizacja (np. tylko duration) nie wymazała innych pól typu hint/tests.
	const existingExtra = lesson.extra_json ? JSON.parse(lesson.extra_json) : {};
	const mergedExtra = { ...existingExtra, ...extra };
	const extraJson = Object.keys(mergedExtra).length > 0 ? JSON.stringify(mergedExtra) : null;

	db.prepare(`
		UPDATE lessons SET
			type = COALESCE(?, type),
			title = COALESCE(?, title),
			content = COALESCE(?, content),
			duration = COALESCE(?, duration),
			"order" = COALESCE(?, "order"),
			extra_json = ?
		WHERE id = ?
	`).run(
		type ?? null, title ?? null, content ?? null, duration ?? null,
		order ?? null, extraJson, req.params.lessonId
	);

	const row = db.prepare("SELECT * FROM lessons WHERE id = ?").get(req.params.lessonId);
	res.json(toPublicLesson(row));
});

// ─── DELETE /courses/:courseId/lessons/:lessonId ─────────────────────────────
lessonsRouter.delete("/:courseId/lessons/:lessonId", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const course = assertCanEditCourse(req, res, req.params.courseId);
	if (!course) return;

	const lesson = db.prepare(
		"SELECT id FROM lessons WHERE id = ? AND course_id = ?"
	).get(req.params.lessonId, req.params.courseId);
	if (!lesson) return res.status(404).json({ message: "Lekcja nie istnieje" });

	db.prepare("DELETE FROM lessons WHERE id = ?").run(req.params.lessonId);
	res.json({ success: true });
});

