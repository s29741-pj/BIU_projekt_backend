import express from "express";
import { db } from "../db/connection.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const usersRouter = express.Router();

function toPublicUser(row) {
	return {
		id: row.id,
		email: row.email,
		firstName: row.first_name,
		lastName: row.last_name,
		role: row.role,
		avatar: row.avatar,
		createdAt: row.created_at,
		coursesCount: row.courses_count ?? 0,
	};
}

const SELECT_USER_WITH_COURSES = `
	SELECT u.*,
	       (SELECT COUNT(*) FROM enrollments WHERE user_id = u.id) as courses_count
	FROM users u
`;

// ─── GET /admin/users ────────────────────────────────────────────────────────
usersRouter.get("/", requireAuth, requireRole("admin"), (req, res) => {
	const rows = db.prepare(`${SELECT_USER_WITH_COURSES} ORDER BY u.created_at DESC`).all();
	res.json(rows.map(toPublicUser));
});

// ─── PUT /admin/users/:id ────────────────────────────────────────────────────
// Aktualizacja roli lub danych podstawowych użytkownika
usersRouter.put("/:id", requireAuth, requireRole("admin"), (req, res) => {
	const { role, firstName, lastName } = req.body;

	const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.params.id);
	if (!user) return res.status(404).json({ message: "Użytkownik nie istnieje" });

	if (role && !["student", "instructor", "admin"].includes(role)) {
		return res.status(400).json({ message: "Nieprawidłowa rola" });
	}

	db.prepare(`
		UPDATE users SET
			role = COALESCE(?, role),
			first_name = COALESCE(?, first_name),
			last_name = COALESCE(?, last_name)
		WHERE id = ?
	`).run(role ?? null, firstName ?? null, lastName ?? null, req.params.id);

	const row = db.prepare(`${SELECT_USER_WITH_COURSES} WHERE u.id = ?`).get(req.params.id);
	res.json(toPublicUser(row));
});

// ─── DELETE /admin/users/:id ─────────────────────────────────────────────────
usersRouter.delete("/:id", requireAuth, requireRole("admin"), (req, res) => {
	const user = db.prepare("SELECT id FROM users WHERE id = ?").get(req.params.id);
	if (!user) return res.status(404).json({ message: "Użytkownik nie istnieje" });

	if (Number(req.params.id) === req.user.id) {
		return res.status(400).json({ message: "Nie możesz usunąć własnego konta" });
	}

	db.prepare("DELETE FROM users WHERE id = ?").run(req.params.id);
	res.json({ success: true });
});
