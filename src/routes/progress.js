import express from "express";
import { db } from "../db/connection.js";
import { requireAuth } from "../middleware/auth.js";

export const progressRouter = express.Router();

// ─── GET /progress/:courseId ─────────────────────────────────────────────────
progressRouter.get("/:courseId", requireAuth, (req, res) => {
	const { courseId } = req.params;

	const completedLessons = db.prepare(`
		SELECT lesson_id FROM lesson_progress WHERE user_id = ? AND course_id = ?
	`).all(req.user.id, courseId).map(r => r.lesson_id);

	const quizResult = db.prepare(`
		SELECT passed FROM quiz_results WHERE user_id = ? AND course_id = ?
		ORDER BY completed_at DESC LIMIT 1
	`).get(req.user.id, courseId);

	const totalLessons = db.prepare(
		"SELECT COUNT(*) as count FROM lessons WHERE course_id = ?"
	).get(courseId).count;

	const progressPercent = totalLessons > 0
		? Math.round((completedLessons.length / totalLessons) * 100)
		: 0;

	res.json({
		courseId: Number(courseId),
		completedLessons,
		quizCompleted: Boolean(quizResult?.passed),
		progress: progressPercent,
	});
});

// ─── POST /progress/:courseId/lessons/:lessonId/complete ────────────────────
progressRouter.post("/:courseId/lessons/:lessonId/complete", requireAuth, (req, res) => {
	const { courseId, lessonId } = req.params;

	try {
		db.prepare(`
			INSERT INTO lesson_progress (user_id, course_id, lesson_id) VALUES (?, ?, ?)
		`).run(req.user.id, courseId, lessonId);
	} catch {
		// już oznaczone jako ukończone — idempotentne
	}

	res.json({ courseId: Number(courseId), lessonId: Number(lessonId), completed: true });
});

// ─── POST /progress/:courseId/quiz ───────────────────────────────────────────
progressRouter.post("/:courseId/quiz", requireAuth, (req, res) => {
	const { courseId } = req.params;
	const { passed } = req.body;

	db.prepare(`
		INSERT INTO quiz_results (user_id, course_id, passed) VALUES (?, ?, ?)
	`).run(req.user.id, courseId, passed ? 1 : 0);

	res.json({ success: true, passed: Boolean(passed) });
});
