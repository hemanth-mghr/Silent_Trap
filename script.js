const API_BASE = "/api";
let currentUserAccNum = null;

const HONEYPOT_CONFIG = {
    trapUrl: "/admin-portal/db-backup-v2",
    initTrap: function () {
        const hpLink = document.getElementById("honeypot-link");
        if (hpLink && this.trapUrl) {
            hpLink.setAttribute("href", this.trapUrl);
        }
    }
};

window.addEventListener("DOMContentLoaded", () => {
    HONEYPOT_CONFIG.initTrap();
});

async function generateUniqueAccountNumber() {
    while (true) {
        const randomDigits = Math.floor(1000000000 + Math.random() * 9000000000);
        const accNum = `NB${randomDigits}`;
        const res = await fetch(`${API_BASE}/check-acc/${encodeURIComponent(accNum)}`);
        const data = await res.json();
        if (!data.exists) {
            return accNum;
        }
    }
}

async function handleCreateAccount(event) {
    event.preventDefault();
    const errorEl = document.getElementById("regError");
    errorEl.textContent = "";

    const name = document.getElementById("regName").value.trim();
    const age = parseInt(document.getElementById("regAge").value, 10);
    const password = document.getElementById("regPassword").value;
    const amount = parseFloat(document.getElementById("regAmount").value);

    if (!name || isNaN(age) || age < 18 || !password || isNaN(amount) || amount < 500) {
        errorEl.textContent = "Please fill all fields accurately (Age 18+, Min Deposit ₹500).";
        return;
    }

    try {
        const accountNumber = await generateUniqueAccountNumber();

        const response = await fetch(`${API_BASE}/accounts`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                account_number: accountNumber,
                name,
                password,
                age,
                amount
            })
        });

        const result = await response.json();
        if (!response.ok) {
            errorEl.textContent = result.error || "Failed to save account to MySQL.";
            return;
        }

        document.getElementById("registerForm").reset();
        closeModal("registerModal");
        await loadUserDashboard(result.account_number);
    } catch (err) {
        console.error(err);
        errorEl.textContent = "Cannot reach backend. Run 'node server.js' first.";
    }
}

async function handleLogin(event) {
    event.preventDefault();
    const errorEl = document.getElementById("loginError");
    errorEl.textContent = "";

    const name = document.getElementById("loginName").value.trim();
    const password = document.getElementById("loginPassword").value;

    try {
        const response = await fetch(`${API_BASE}/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name, password })
        });

        const result = await response.json();
        if (!response.ok) {
            errorEl.textContent = result.error || "Invalid credentials.";
            return;
        }

        document.getElementById("loginForm").reset();
        closeModal("loginModal");
        await loadUserDashboard(result.account_number);
    } catch (err) {
        console.error(err);
        errorEl.textContent = "Cannot reach backend. Run 'node server.js' first.";
    }
}

async function loadUserDashboard(accountNumber) {
    currentUserAccNum = accountNumber;

    try {
        const response = await fetch(`${API_BASE}/accounts/${encodeURIComponent(accountNumber)}`);
        if (!response.ok) return;
        const user = await response.json();

        document.getElementById("welcomeHeading").textContent = `Welcome back, ${user.name}`;
        document.getElementById("dashName").textContent = user.name;
        document.getElementById("dashAge").textContent = user.age;
        document.getElementById("dashAccNum").textContent = user.account_number;
        document.getElementById("dashBalance").textContent = formatCurrency(user.amount);

        document.getElementById("landingView").classList.add("hidden");
        document.getElementById("dashboardView").classList.remove("hidden");
        document.getElementById("navLoginBtn").classList.add("hidden");
        document.getElementById("navLogoutBtn").classList.remove("hidden");

        await renderSqlTable();
    } catch (err) {
        console.error("Failed to load account from MySQL:", err);
    }
}

async function processTransaction(type) {
    const amountInput = document.getElementById("txAmount");
    const msgEl = document.getElementById("txMessage");
    const val = parseFloat(amountInput.value);

    if (isNaN(val) || val <= 0 || !currentUserAccNum) {
        msgEl.style.color = "var(--danger)";
        msgEl.textContent = "Enter a valid positive amount.";
        return;
    }

    try {
        const response = await fetch(`${API_BASE}/transactions`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                account_number: currentUserAccNum,
                type,
                amount: val
            })
        });

        const result = await response.json();
        if (!response.ok) {
            msgEl.style.color = "var(--danger)";
            msgEl.textContent = result.error || "Transaction failed.";
            return;
        }

        amountInput.value = "";
        msgEl.style.color = "var(--success)";
        msgEl.textContent = `${type === "deposit" ? "Deposited" : "Withdrew"} ${formatCurrency(val)} successfully in MySQL.`;

        await loadUserDashboard(currentUserAccNum);
    } catch (err) {
        console.error(err);
        msgEl.style.color = "var(--danger)";
        msgEl.textContent = "Error updating balance in MySQL.";
    }
}

async function renderSqlTable() {
    try {
        const response = await fetch(`${API_BASE}/schema-dump`);
        if (!response.ok) return;
        const { columns, rows } = await response.json();

        const thead = document.getElementById("sqlTableHead");
        const tbody = document.getElementById("sqlTableBody");
        thead.innerHTML = "";
        tbody.innerHTML = "";

        if (columns && columns.length > 0) {
            const headRow = document.createElement("tr");
            columns.forEach(col => {
                const th = document.createElement("th");
                th.textContent = col;
                headRow.appendChild(th);
            });
            thead.appendChild(headRow);

            rows.forEach(rowObj => {
                const tr = document.createElement("tr");
                columns.forEach(col => {
                    const td = document.createElement("td");
                    td.textContent = col === "password" ? "••••••••" : rowObj[col];
                    tr.appendChild(td);
                });
                tbody.appendChild(tr);
            });
        }
    } catch (err) {
        console.error("Failed to fetch MySQL table inspector:", err);
    }
}

function toggleSqlInspector() {
    document.getElementById("sqlInspector").classList.toggle("hidden");
}

function logoutUser() {
    currentUserAccNum = null;
    document.getElementById("dashboardView").classList.add("hidden");
    document.getElementById("landingView").classList.remove("hidden");
    document.getElementById("navLogoutBtn").classList.add("hidden");
    document.getElementById("navLoginBtn").classList.remove("hidden");
    document.getElementById("txMessage").textContent = "";
}

function showHome() {
    if (!currentUserAccNum) {
        document.getElementById("dashboardView").classList.add("hidden");
        document.getElementById("landingView").classList.remove("hidden");
    }
}

function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
}

function switchModal(closeId, openId) {
    closeModal(closeId);
    openModal(openId);
}

function formatCurrency(num) {
    return "₹" + Number(num).toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}
