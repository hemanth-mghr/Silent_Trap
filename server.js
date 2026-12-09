const express = require("express");
const mysql = require("mysql2/promise");
const cors = require("cors");

const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const pool = mysql.createPool({
    host: "127.0.0.1",
    user: "nb_user",
    password: "StrongPassword123!",
    database: "national_bank",
    waitForConnections: true,
    connectionLimit: 10
});

async function initDb() {
    const conn = await pool.getConnection();
    try {
        await conn.query("DROP TABLE IF EXISTS login_logs");
        await conn.query(`
            CREATE TABLE IF NOT EXISTS accounts (
                id INT AUTO_INCREMENT PRIMARY KEY,
                account_number VARCHAR(20) UNIQUE NOT NULL,
                name VARCHAR(120) NOT NULL,
                password VARCHAR(255) NOT NULL,
                age INT NOT NULL,
                amount DOUBLE NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
        `);
        console.log("Connected to MySQL & verified 'accounts' table.");
    } finally {
        conn.release();
    }
}

app.get("/api/check-acc/:accNum", async (req, res) => {
    const [rows] = await pool.query(
        "SELECT account_number FROM accounts WHERE account_number = ?",
        [req.params.accNum]
    );
    res.json({ exists: rows.length > 0 });
});

app.post("/api/accounts", async (req, res) => {
    const { account_number, name, password, age, amount } = req.body;
    if (!account_number || !name || !password || !age || amount < 500) {
        return res.status(400).json({ error: "Invalid account data." });
    }

    const conn = await pool.getConnection();
    try {
        const [existing] = await conn.query(
            "SELECT id FROM accounts WHERE LOWER(name) = LOWER(?)",
            [name]
        );
        if (existing.length > 0) {
            return res.status(409).json({ error: "An account under this name already exists." });
        }

        const safeAcc = String(account_number).replace(/[^a-zA-Z0-9_]/g, "");
        const dynamicCol = `ledger_${safeAcc}`;

        await conn.query(`ALTER TABLE accounts ADD COLUMN \`${dynamicCol}\` DOUBLE DEFAULT 0`);

        await conn.query(
            `INSERT INTO accounts (account_number, name, password, age, amount, \`${dynamicCol}\`) VALUES (?, ?, ?, ?, ?, ?)`,
            [safeAcc, name, password, Number(age), Number(amount), Number(amount)]
        );

        res.status(201).json({ account_number: safeAcc });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "MySQL error creating account." });
    } finally {
        conn.release();
    }
});

app.post("/api/login", async (req, res) => {
    const { name, password } = req.body;
    try {
        const [rows] = await pool.query(
            "SELECT account_number, name FROM accounts WHERE LOWER(name) = LOWER(?) AND password = ?",
            [name, password]
        );
        if (rows.length === 0) {
            return res.status(401).json({ error: "Invalid credentials." });
        }

        res.json({ account_number: rows[0].account_number });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "MySQL login error." });
    }
});

app.get("/api/accounts/:accNum", async (req, res) => {
    try {
        const [rows] = await pool.query(
            "SELECT * FROM accounts WHERE account_number = ?",
            [req.params.accNum]
        );
        if (rows.length === 0) return res.status(404).json({ error: "Account not found." });
        res.json(rows[0]);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "MySQL query error." });
    }
});

app.post("/api/transactions", async (req, res) => {
    const { account_number, type, amount } = req.body;
    const val = Number(amount);
    if (!account_number || !["deposit", "withdraw"].includes(type) || isNaN(val) || val <= 0) {
        return res.status(400).json({ error: "Invalid transaction request." });
    }

    const conn = await pool.getConnection();
    try {
        const [rows] = await conn.query(
            "SELECT amount, name FROM accounts WHERE account_number = ?",
            [account_number]
        );
        if (rows.length === 0) return res.status(404).json({ error: "Account not found." });

        const currentBalance = Number(rows[0].amount);
        if (type === "withdraw" && val > currentBalance) {
            return res.status(400).json({ error: "Insufficient cleared funds." });
        }

        const newBalance = type === "deposit" ? currentBalance + val : currentBalance - val;
        const safeAcc = String(account_number).replace(/[^a-zA-Z0-9_]/g, "");
        const dynamicCol = `ledger_${safeAcc}`;

        await conn.query(
            `UPDATE accounts SET amount = ?, \`${dynamicCol}\` = ? WHERE account_number = ?`,
            [newBalance, newBalance, account_number]
        );

        res.json({ balance: newBalance });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "MySQL transaction error." });
    } finally {
        conn.release();
    }
});

app.get("/api/schema-dump", async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT * FROM accounts");
        const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
        res.json({ columns, rows });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "MySQL dump error." });
    }
});
initDb().then(() => {
    app.listen(PORT, () => {
        console.log(`National Bank server running at http://localhost:${PORT}`);
    });
});
