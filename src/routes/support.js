import express from "express";
import { db } from "../db/connection.js";
import { requireAuth, requireRole } from "../middleware/auth.js";

export const supportRouter = express.Router();

function toPublicTicket(row) {
	return {
		id: row.id,
		user: row.user_first_name ? `${row.user_first_name} ${row.user_last_name}` : null,
		userEmail: row.user_email,
		subject: row.subject,
		message: row.message,
		category: row.category,
		priority: row.priority,
		status: row.status,
		response: row.response,
		createdAt: row.created_at,
		updatedAt: row.updated_at,
	};
}

const SELECT_TICKET_BASE = `
	SELECT t.*, u.first_name as user_first_name, u.last_name as user_last_name,
	       u.email as user_email
	FROM support_tickets t
	JOIN users u ON u.id = t.user_id
`;

// ─── GET /support/tickets ────────────────────────────────────────────────────
// Admin widzi wszystkie zgłoszenia; zwykły użytkownik tylko swoje
supportRouter.get("/tickets", requireAuth, (req, res) => {
	const sql = req.user.role === "admin"
		? `${SELECT_TICKET_BASE} ORDER BY t.created_at DESC`
		: `${SELECT_TICKET_BASE} WHERE t.user_id = ? ORDER BY t.created_at DESC`;

	const rows = req.user.role === "admin"
		? db.prepare(sql).all()
		: db.prepare(sql).all(req.user.id);

	res.json(rows.map(toPublicTicket));
});

// ─── POST /support/tickets ───────────────────────────────────────────────────
supportRouter.post("/tickets", requireAuth, (req, res) => {
	const { subject, message, category, priority } = req.body;

	if (!subject?.trim() || !message?.trim()) {
		return res.status(400).json({ message: "Podaj temat i treść zgłoszenia" });
	}

	const result = db.prepare(`
		INSERT INTO support_tickets (user_id, subject, message, category, priority)
		VALUES (?, ?, ?, ?, ?)
	`).run(req.user.id, subject, message, category ?? "general", priority ?? "medium");

	const row = db.prepare(`${SELECT_TICKET_BASE} WHERE t.id = ?`).get(result.lastInsertRowid);
	res.status(201).json(toPublicTicket(row));
});

// ─── PUT /support/tickets/:id ────────────────────────────────────────────────
// Admin odpowiada na zgłoszenie i/lub zmienia status
supportRouter.put("/tickets/:id", requireAuth, requireRole("admin"), (req, res) => {
	const { status, response } = req.body;

	const ticket = db.prepare("SELECT id FROM support_tickets WHERE id = ?").get(req.params.id);
	if (!ticket) return res.status(404).json({ message: "Zgłoszenie nie istnieje" });

	if (status && !["open", "in_progress", "resolved"].includes(status)) {
		return res.status(400).json({ message: "Nieprawidłowy status" });
	}

	db.prepare(`
		UPDATE support_tickets SET
			status = COALESCE(?, status),
			response = COALESCE(?, response),
			updated_at = datetime('now')
		WHERE id = ?
	`).run(status ?? null, response ?? null, req.params.id);

	const row = db.prepare(`${SELECT_TICKET_BASE} WHERE t.id = ?`).get(req.params.id);
	res.json(toPublicTicket(row));
});
