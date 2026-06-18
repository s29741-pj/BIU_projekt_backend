import jwt from "jsonwebtoken";
import crypto from "crypto";
import { db } from "../db/connection.js";

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? "dev-access-secret-change-in-production";
const ACCESS_EXPIRES_IN = "15m";
const REFRESH_EXPIRES_DAYS = 7;

export function generateAccessToken(user) {
	return jwt.sign(
		{ id: user.id, email: user.email, role: user.role },
		ACCESS_SECRET,
		{ expiresIn: ACCESS_EXPIRES_IN }
	);
}

export function generateRefreshToken(userId) {
	const token = crypto.randomBytes(40).toString("hex");
	const expiresAt = new Date(Date.now() + REFRESH_EXPIRES_DAYS * 24 * 60 * 60 * 1000).toISOString();

	db.prepare(
		"INSERT INTO refresh_tokens (user_id, token, expires_at) VALUES (?, ?, ?)"
	).run(userId, token, expiresAt);

	return token;
}

export function findRefreshToken(token) {
	return db.prepare(
		"SELECT * FROM refresh_tokens WHERE token = ? AND expires_at > datetime('now')"
	).get(token);
}

export function revokeRefreshToken(token) {
	db.prepare("DELETE FROM refresh_tokens WHERE token = ?").run(token);
}

export function revokeAllUserTokens(userId) {
	db.prepare("DELETE FROM refresh_tokens WHERE user_id = ?").run(userId);
}
