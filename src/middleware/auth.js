import jwt from "jsonwebtoken";

const ACCESS_SECRET = process.env.JWT_ACCESS_SECRET ?? "dev-access-secret-change-in-production";

export function requireAuth(req, res, next) {
	const header = req.headers.authorization;
	const token = header?.startsWith("Bearer ") ? header.slice(7) : null;

	if (!token) {
		return res.status(401).json({ message: "Brak tokenu uwierzytelniającego" });
	}

	try {
		const payload = jwt.verify(token, ACCESS_SECRET);
		req.user = payload; // { id, email, role }
		next();
	} catch {
		return res.status(401).json({ message: "Token nieprawidłowy lub wygasł" });
	}
}

export function requireRole(...roles) {
	return (req, res, next) => {
		if (!req.user || !roles.includes(req.user.role)) {
			return res.status(403).json({ message: "Brak uprawnień do tej operacji" });
		}
		next();
	};
}
