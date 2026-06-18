import express from "express";
import { db } from "../db/connection.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const assignmentsRouter = express.Router();

function toPublicSubmission(row) {
	return {
		id: row.id,
		lessonId: row.lesson_id,
		courseId: row.course_id,
		userId: row.user_id,
		userName: `${row.first_name} ${row.last_name}`,
		description: row.description,
		fileName: row.file_name,
		fileSize: row.file_size ? `${(row.file_size / 1024).toFixed(1)} KB` : null,
		// fileData (base64) celowo nie jest zwracane w listach — tylko na żądanie
		// pojedynczego zgłoszenia, żeby nie rozdymać odpowiedzi listy zgłoszeń.
		submittedAt: row.submitted_at,
		status: row.status,
		feedback: row.feedback,
	};
}

const SELECT_SUBMISSION_WITH_AUTHOR = `
	SELECT s.*, u.first_name, u.last_name
	FROM assignment_submissions s
	JOIN users u ON u.id = s.user_id
`;

function assertOwnsCourseOfLesson(req, res, lessonId) {
	const lesson = db.prepare(`
		SELECT l.*, c.instructor_id FROM lessons l
		JOIN courses c ON c.id = l.course_id
		WHERE l.id = ?
	`).get(lessonId);

	if (!lesson) {
		res.status(404).json({ message: "Lekcja nie istnieje" });
		return null;
	}
	if (lesson.instructor_id !== req.user.id && req.user.role !== "admin") {
		res.status(403).json({ message: "Tylko instruktor kursu może przeglądać zgłoszenia" });
		return null;
	}
	return lesson;
}

// ─── GET /lessons/:lessonId/assignments/mine ─────────────────────────────────
// Zgłoszenia zalogowanego studenta dla tej lekcji (do własnego widoku statusu)
assignmentsRouter.get("/lessons/:lessonId/assignments/mine", requireAuth, (req, res) => {
	const rows = db.prepare(`
		${SELECT_SUBMISSION_WITH_AUTHOR}
		WHERE s.lesson_id = ? AND s.user_id = ?
		ORDER BY s.submitted_at ASC
	`).all(req.params.lessonId, req.user.id);
	res.json(rows.map(toPublicSubmission));
});

// ─── GET /lessons/:lessonId/assignments ──────────────────────────────────────
// Wszystkie zgłoszenia dla lekcji — tylko instruktor kursu/admin
assignmentsRouter.get("/lessons/:lessonId/assignments", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const lesson = assertOwnsCourseOfLesson(req, res, req.params.lessonId);
	if (!lesson) return;

	const rows = db.prepare(`
		${SELECT_SUBMISSION_WITH_AUTHOR}
		WHERE s.lesson_id = ?
		ORDER BY s.submitted_at DESC
	`).all(req.params.lessonId);
	res.json(rows.map(toPublicSubmission));
});

// ─── POST /lessons/:lessonId/assignments ─────────────────────────────────────
assignmentsRouter.post("/lessons/:lessonId/assignments", requireAuth, (req, res) => {
	const { description, fileName, fileSize, fileData } = req.body;

	if (!description?.trim() && !fileName) {
		return res.status(400).json({ message: "Dodaj plik lub opis rozwiązania" });
	}

	const lesson = db.prepare("SELECT course_id FROM lessons WHERE id = ?").get(req.params.lessonId);
	if (!lesson) return res.status(404).json({ message: "Lekcja nie istnieje" });

	const result = db.prepare(`
		INSERT INTO assignment_submissions
			(lesson_id, course_id, user_id, description, file_name, file_size, file_data)
		VALUES (?, ?, ?, ?, ?, ?, ?)
	`).run(
		req.params.lessonId, lesson.course_id, req.user.id,
		description?.trim() ?? null, fileName ?? null, fileSize ?? null, fileData ?? null
	);

	const row = db.prepare(`${SELECT_SUBMISSION_WITH_AUTHOR} WHERE s.id = ?`).get(result.lastInsertRowid);
	res.status(201).json(toPublicSubmission(row));
});

// ─── PUT /assignments/:id ─────────────────────────────────────────────────
// Instruktor zalicza/odrzuca zgłoszenie z opcjonalnym komentarzem
assignmentsRouter.put("/assignments/:id", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const { status, feedback } = req.body;
	const validStatuses = ["pending", "accepted", "rejected"];
	if (!validStatuses.includes(status)) {
		return res.status(400).json({ message: "Nieprawidłowy status" });
	}

	const submission = db.prepare("SELECT * FROM assignment_submissions WHERE id = ?").get(req.params.id);
	if (!submission) return res.status(404).json({ message: "Zgłoszenie nie istnieje" });

	const lesson = assertOwnsCourseOfLesson(req, res, submission.lesson_id);
	if (!lesson) return;

	db.prepare(`
		UPDATE assignment_submissions SET status = ?, feedback = ? WHERE id = ?
	`).run(status, feedback?.trim() || null, req.params.id);

	const row = db.prepare(`${SELECT_SUBMISSION_WITH_AUTHOR} WHERE s.id = ?`).get(req.params.id);
	res.json(toPublicSubmission(row));
});

// ─── GET /assignments/:id/file ────────────────────────────────────────────
// Pobranie pliku zgłoszenia (base64) — tylko student-autor lub instruktor kursu
assignmentsRouter.get("/assignments/:id/file", requireAuth, (req, res) => {
	const submission = db.prepare("SELECT * FROM assignment_submissions WHERE id = ?").get(req.params.id);
	if (!submission) return res.status(404).json({ message: "Zgłoszenie nie istnieje" });

	const lesson = db.prepare(`
		SELECT c.instructor_id FROM lessons l JOIN courses c ON c.id = l.course_id WHERE l.id = ?
	`).get(submission.lesson_id);

	const isOwner = submission.user_id === req.user.id;
	const isCourseInstructor = lesson?.instructor_id === req.user.id;
	if (!isOwner && !isCourseInstructor && req.user.role !== "admin") {
		return res.status(403).json({ message: "Brak dostępu do tego pliku" });
	}

	if (!submission.file_data) {
		return res.status(404).json({ message: "To zgłoszenie nie ma załączonego pliku" });
	}

	res.json({
		fileName: submission.file_name,
		fileData: submission.file_data,
	});
});
