import "dotenv/config";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";

import { seedDatabase } from "./db/seed.js";
import { authRouter } from "./routes/auth.js";
import { coursesRouter } from "./routes/courses.js";
import { lessonsRouter } from "./routes/lessons.js";
import { commentsRouter } from "./routes/comments.js";
import { assignmentsRouter } from "./routes/assignments.js";
import { progressRouter } from "./routes/progress.js";
import { usersRouter } from "./routes/users.js";
import { supportRouter } from "./routes/support.js";

const PORT = process.env.PORT ?? 3001;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:5173";

seedDatabase();

const app = express();

app.use(cors({ origin: CLIENT_ORIGIN, credentials: true }));
// Limit zwiększony z domyślnych ~100kb — zgłoszenia zadań mogą zawierać
// pliki zakodowane jako base64 (do MAX_SIZE_MB z frontendu, patrz AssignmentSubmit.jsx)
app.use(express.json({ limit: "15mb" }));
app.use(cookieParser());

app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use("/auth", authRouter);
app.use("/courses", coursesRouter);
app.use("/courses", lessonsRouter);
app.use("/", commentsRouter);
app.use("/", assignmentsRouter);
app.use("/progress", progressRouter);
app.use("/admin/users", usersRouter);
app.use("/support", supportRouter);

// ─── Obsługa błędów ───────────────────────────────────────────────────────
app.use((req, res) => {
	res.status(404).json({ message: "Endpoint nie istnieje" });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
	console.error(err);
	res.status(500).json({ message: "Błąd serwera" });
});

app.listen(PORT, () => {
	console.log(`LearNow API running on http://localhost:${PORT}`);
});
