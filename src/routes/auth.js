import express from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { db } from "../db/connection.js";
import {
	generateAccessToken,
	generateRefreshToken,
	findRefreshToken,
	revokeRefreshToken,
} from "../utils/tokens.js";
import { requireAuth } from "../middleware/auth.js";

export const authRouter = express.Router();

const SALT_ROUNDS = 10;
const REFRESH_COOKIE_OPTS = {
	httpOnly: true,
	sameSite: "lax",
	secure: process.env.NODE_ENV === "production",
	maxAge: 7 * 24 * 60 * 60 * 1000,
};

function toPublicUser(row) {
	return {
		id: row.id,
		email: row.email,
		firstName: row.first_name,
		lastName: row.last_name,
		role: row.role,
		avatar: row.avatar,
	};
}

// ─── POST /auth/register ──────────────────────────────────────────────────
authRouter.post("/register", (req, res) => {
	const { email, password, firstName, lastName } = req.body;

	if (!email || !password || !firstName || !lastName) {
		return res.status(400).json({ message: "Wypełnij wszystkie pola" });
	}
	if (password.length < 6) {
		return res.status(400).json({ message: "Hasło musi mieć co najmniej 6 znaków" });
	}

	const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
	if (existing) {
		return res.status(409).json({ message: "Konto z tym adresem e-mail już istnieje" });
	}

	const passwordHash = bcrypt.hashSync(password, SALT_ROUNDS);
	const result = db.prepare(`
		INSERT INTO users (email, password_hash, first_name, last_name, role)
		VALUES (?, ?, ?, ?, 'student')
	`).run(email, passwordHash, firstName, lastName);

	const user = db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid);

	res.status(201).json({ success: true, user: toPublicUser(user) });
});

// ─── POST /auth/login ──────────────────────────────────────────────────────
authRouter.post("/login", (req, res) => {
	const { email, password } = req.body;

	if (!email || !password) {
		return res.status(400).json({ message: "Podaj e-mail i hasło" });
	}

	const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
	if (!user || !bcrypt.compareSync(password, user.password_hash)) {
		return res.status(401).json({ message: "Nieprawidłowy e-mail lub hasło" });
	}

	const accessToken = generateAccessToken(user);
	const refreshToken = generateRefreshToken(user.id);

	res.cookie("refreshToken", refreshToken, REFRESH_COOKIE_OPTS);
	res.json({ accessToken, user: toPublicUser(user) });
});

// ─── POST /auth/refresh ────────────────────────────────────────────────────
authRouter.post("/refresh", (req, res) => {
	const token = req.cookies?.refreshToken;
	if (!token) {
		return res.status(401).json({ message: "Brak tokenu odświeżającego" });
	}

	const stored = findRefreshToken(token);
	if (!stored) {
		return res.status(401).json({ message: "Token odświeżający nieprawidłowy lub wygasł" });
	}

	const user = db.prepare("SELECT * FROM users WHERE id = ?").get(stored.user_id);
	if (!user) {
		return res.status(401).json({ message: "Użytkownik nie istnieje" });
	}

	const accessToken = generateAccessToken(user);
	res.json({ accessToken, user: toPublicUser(user) });
});

// ─── POST /auth/logout ─────────────────────────────────────────────────────
authRouter.post("/logout", (req, res) => {
	const token = req.cookies?.refreshToken;
	if (token) revokeRefreshToken(token);
	res.clearCookie("refreshToken", REFRESH_COOKIE_OPTS);
	res.json({ success: true });
});

// ─── POST /auth/forgot-password ──────────────────────────────────────────
// Brak serwera mailowego w tym projekcie — token resetu jest zwracany
// w odpowiedzi (i wypisywany w logu serwera) zamiast być wysyłany e-mailem.
// To wystarczające podejście do celów demonstracyjnych/uczelnianych.
authRouter.post("/forgot-password", (req, res) => {
	const { email } = req.body;
	if (!email) return res.status(400).json({ message: "Podaj adres e-mail" });

	const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
	// Nie zdradzamy, czy konto istnieje — zawsze odpowiadamy sukcesem
	if (!user) {
		return res.json({ success: true });
	}

	const token = crypto.randomBytes(32).toString("hex");
	const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString(); // 30 minut

	db.prepare(`
		INSERT INTO password_reset_tokens (user_id, token, expires_at)
		VALUES (?, ?, ?)
	`).run(user.id, token, expiresAt);

	console.log(`[reset-password] Token dla ${email}: ${token} (wygasa o ${expiresAt})`);

	res.json({ success: true, devToken: token });
});

// ─── POST /auth/reset-password ───────────────────────────────────────────
authRouter.post("/reset-password", (req, res) => {
	const { token, newPassword } = req.body;

	if (!token || !newPassword) {
		return res.status(400).json({ message: "Brak tokenu lub nowego hasła" });
	}
	if (newPassword.length < 6) {
		return res.status(400).json({ message: "Hasło musi mieć co najmniej 6 znaków" });
	}

	const record = db.prepare(`
		SELECT * FROM password_reset_tokens
		WHERE token = ? AND expires_at > datetime('now') AND used = 0
	`).get(token);

	if (!record) {
		return res.status(400).json({ message: "Token jest nieprawidłowy lub wygasł" });
	}

	const newHash = bcrypt.hashSync(newPassword, SALT_ROUNDS);
	db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(newHash, record.user_id);
	db.prepare("UPDATE password_reset_tokens SET used = 1 WHERE id = ?").run(record.id);

	res.json({ success: true });
});

// ─── GET /auth/me ──────────────────────────────────────────────────────────
authRouter.get("/me", requireAuth, (req, res) => {
	const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
	if (!user) return res.status(404).json({ message: "Użytkownik nie istnieje" });
	res.json(toPublicUser(user));
});

// ─── PUT /auth/me ───────────────────────────────────────────────────────────
// Edycja własnych danych profilu — tylko imię/nazwisko/avatar.
// Email nie jest tu zmieniany (wymagałby weryfikacji nowego adresu).
authRouter.put("/me", requireAuth, (req, res) => {
	const { firstName, lastName, avatar } = req.body;

	if (firstName !== undefined && !firstName.trim()) {
		return res.status(400).json({ message: "Imię nie może być puste" });
	}
	if (lastName !== undefined && !lastName.trim()) {
		return res.status(400).json({ message: "Nazwisko nie może być puste" });
	}

	db.prepare(`
		UPDATE users SET
			first_name = COALESCE(?, first_name),
			last_name = COALESCE(?, last_name),
			avatar = COALESCE(?, avatar)
		WHERE id = ?
	`).run(firstName ?? null, lastName ?? null, avatar ?? null, req.user.id);

	const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
	res.json(toPublicUser(user));
});

// ─── PUT /auth/me/password ────────────────────────────────────────────────
authRouter.put("/me/password", requireAuth, (req, res) => {
	const { currentPassword, newPassword } = req.body;

	if (!currentPassword || !newPassword) {
		return res.status(400).json({ message: "Podaj obecne i nowe hasło" });
	}
	if (newPassword.length < 6) {
		return res.status(400).json({ message: "Nowe hasło musi mieć co najmniej 6 znaków" });
	}

	const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
	if (!user || !bcrypt.compareSync(currentPassword, user.password_hash)) {
		return res.status(401).json({ message: "Obecne hasło jest nieprawidłowe" });
	}

	const newHash = bcrypt.hashSync(newPassword, SALT_ROUNDS);
	db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(newHash, req.user.id);

	res.json({ success: true });
});
