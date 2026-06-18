import express from "express";
import { db } from "../db/connection.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const commentsRouter = express.Router();

function toPublicComment(row, currentUserId) {
	const likesCount = db.prepare(
		"SELECT COUNT(*) as count FROM comment_likes WHERE comment_id = ?"
	).get(row.id).count;
	const isLiked = !!db.prepare(
		"SELECT 1 FROM comment_likes WHERE comment_id = ? AND user_id = ?"
	).get(row.id, currentUserId);

	return {
		id: row.id,
		lessonId: row.lesson_id,
		userId: row.user_id,
		user: `${row.first_name} ${row.last_name}`,
		userAvatar: row.avatar,
		content: row.content,
		createdAt: row.created_at,
		likes: likesCount,
		isLiked,
		isCommunityNote: !!row.is_community_note,
		pendingApproval: !!row.pending_approval,
		approvedBy: row.approved_by_first_name
			? `${row.approved_by_first_name} ${row.approved_by_last_name}`
			: null,
	};
}

const SELECT_COMMENT_WITH_AUTHOR = `
	SELECT c.*, u.first_name, u.last_name, u.avatar,
	       a.first_name as approved_by_first_name, a.last_name as approved_by_last_name
	FROM comments c
	JOIN users u ON u.id = c.user_id
	LEFT JOIN users a ON a.id = c.approved_by_user_id
`;

// Sprawdza czy zalogowany user jest instruktorem-właścicielem kursu danej lekcji (lub adminem)
function assertCanModerate(req, res, lessonId) {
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
		res.status(403).json({ message: "Tylko instruktor kursu może moderować komentarze" });
		return null;
	}
	return lesson;
}

// ─── GET /lessons/:lessonId/comments ─────────────────────────────────────────
commentsRouter.get("/lessons/:lessonId/comments", requireAuth, (req, res) => {
	const rows = db.prepare(`${SELECT_COMMENT_WITH_AUTHOR} WHERE c.lesson_id = ? ORDER BY c.created_at ASC`)
		.all(req.params.lessonId);
	res.json(rows.map(row => toPublicComment(row, req.user.id)));
});

// ─── POST /lessons/:lessonId/comments ────────────────────────────────────────
commentsRouter.post("/lessons/:lessonId/comments", requireAuth, (req, res) => {
	const { content } = req.body;
	if (!content?.trim()) {
		return res.status(400).json({ message: "Wpisz treść komentarza" });
	}

	const lesson = db.prepare("SELECT id FROM lessons WHERE id = ?").get(req.params.lessonId);
	if (!lesson) return res.status(404).json({ message: "Lekcja nie istnieje" });

	const result = db.prepare(`
		INSERT INTO comments (lesson_id, user_id, content)
		VALUES (?, ?, ?)
	`).run(req.params.lessonId, req.user.id, content.trim());

	const row = db.prepare(`${SELECT_COMMENT_WITH_AUTHOR} WHERE c.id = ?`).get(result.lastInsertRowid);
	res.status(201).json(toPublicComment(row, req.user.id));
});

// ─── POST /comments/:id/like ──────────────────────────────────────────────
// Toggle — jeśli user już polubił, usuwa polubienie; inaczej dodaje.
commentsRouter.post("/comments/:id/like", requireAuth, (req, res) => {
	const comment = db.prepare("SELECT id FROM comments WHERE id = ?").get(req.params.id);
	if (!comment) return res.status(404).json({ message: "Komentarz nie istnieje" });

	const existing = db.prepare(
		"SELECT id FROM comment_likes WHERE comment_id = ? AND user_id = ?"
	).get(req.params.id, req.user.id);

	if (existing) {
		db.prepare("DELETE FROM comment_likes WHERE id = ?").run(existing.id);
	} else {
		db.prepare("INSERT INTO comment_likes (comment_id, user_id) VALUES (?, ?)")
			.run(req.params.id, req.user.id);
	}

	const row = db.prepare(`${SELECT_COMMENT_WITH_AUTHOR} WHERE c.id = ?`).get(req.params.id);
	res.json(toPublicComment(row, req.user.id));
});

// ─── POST /comments/:id/propose-note ─────────────────────────────────────────
// Student proponuje swój komentarz jako notkę społeczności
commentsRouter.post("/comments/:id/propose-note", requireAuth, (req, res) => {
	const comment = db.prepare("SELECT * FROM comments WHERE id = ?").get(req.params.id);
	if (!comment) return res.status(404).json({ message: "Komentarz nie istnieje" });
	if (comment.user_id !== req.user.id) {
		return res.status(403).json({ message: "Możesz proponować tylko własne komentarze" });
	}

	db.prepare("UPDATE comments SET pending_approval = 1 WHERE id = ?").run(req.params.id);

	const row = db.prepare(`${SELECT_COMMENT_WITH_AUTHOR} WHERE c.id = ?`).get(req.params.id);
	res.json(toPublicComment(row, req.user.id));
});

// ─── POST /comments/:id/approve ──────────────────────────────────────────────
// Instruktor zatwierdza propozycję notki społeczności
commentsRouter.post("/comments/:id/approve", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const comment = db.prepare("SELECT * FROM comments WHERE id = ?").get(req.params.id);
	if (!comment) return res.status(404).json({ message: "Komentarz nie istnieje" });

	const lesson = assertCanModerate(req, res, comment.lesson_id);
	if (!lesson) return;

	db.prepare(`
		UPDATE comments SET is_community_note = 1, pending_approval = 0, approved_by_user_id = ?
		WHERE id = ?
	`).run(req.user.id, req.params.id);

	const row = db.prepare(`${SELECT_COMMENT_WITH_AUTHOR} WHERE c.id = ?`).get(req.params.id);
	res.json(toPublicComment(row, req.user.id));
});

// ─── POST /comments/:id/reject ───────────────────────────────────────────────
// Instruktor odrzuca propozycję notki społeczności
commentsRouter.post("/comments/:id/reject", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const comment = db.prepare("SELECT * FROM comments WHERE id = ?").get(req.params.id);
	if (!comment) return res.status(404).json({ message: "Komentarz nie istnieje" });

	const lesson = assertCanModerate(req, res, comment.lesson_id);
	if (!lesson) return;

	db.prepare("UPDATE comments SET pending_approval = 0 WHERE id = ?").run(req.params.id);

	const row = db.prepare(`${SELECT_COMMENT_WITH_AUTHOR} WHERE c.id = ?`).get(req.params.id);
	res.json(toPublicComment(row, req.user.id));
});

// ─── DELETE /comments/:id/revoke-note ────────────────────────────────────────
// Instruktor cofa wcześniej zatwierdzoną notkę społeczności
commentsRouter.delete("/comments/:id/revoke-note", requireAuth, requireRole("instructor", "admin"), (req, res) => {
	const comment = db.prepare("SELECT * FROM comments WHERE id = ?").get(req.params.id);
	if (!comment) return res.status(404).json({ message: "Komentarz nie istnieje" });

	const lesson = assertCanModerate(req, res, comment.lesson_id);
	if (!lesson) return;

	db.prepare(`
		UPDATE comments SET is_community_note = 0, approved_by_user_id = NULL
		WHERE id = ?
	`).run(req.params.id);

	const row = db.prepare(`${SELECT_COMMENT_WITH_AUTHOR} WHERE c.id = ?`).get(req.params.id);
	res.json(toPublicComment(row, req.user.id));
});
