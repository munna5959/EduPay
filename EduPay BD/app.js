/* ============================================================
   EduPay - app.js
   - Primary storage: localStorage (কাজ করে offline-এও)
   - Secondary: Google Sheet sync (Sync button দিয়ে)
   ============================================================
   GOOGLE SHEET SETUP:
   1. Sheet1 নাম = "Students"  | Headers: rowId | studentId | name | class | mobile | monthlyFee
   2. Sheet2 নাম = "Payments"  | Headers: payId | studentRowId | studentId | month | year | amount | status | paidDate
   3. Code.gs deploy করুন (Execute as: Me, Access: Anyone)
   4. নিচে API_URL-এ আপনার Web App URL বসান
   ============================================================ */

const API_URL = "https://script.google.com/macros/s/AKfycbwO2th9_06uYLRSzjGiZJe_rzSsMxNe4Idwkd_5N-cEbrL9NrPaDrTCZXUVslvYR19G4g/exec";

const ADMIN_USER = "admin";
const ADMIN_PASS = "admin123";

// ==================== LOCAL STORAGE KEYS ====================
const LS_STUDENTS = "edupay_students";
const LS_PAYMENTS = "edupay_payments";

// ==================== STATE ====================
let allStudents      = [];
let allPayments      = [];
let deleteTargetId   = null;
let editingRowId     = null;
let payTargetStudent = null;

// ==================== LOCAL STORAGE ====================
function saveLocal() {
  localStorage.setItem(LS_STUDENTS, JSON.stringify(allStudents));
  localStorage.setItem(LS_PAYMENTS, JSON.stringify(allPayments));
}

function loadLocal() {
  try {
    allStudents = JSON.parse(localStorage.getItem(LS_STUDENTS) || "[]");
    allPayments = JSON.parse(localStorage.getItem(LS_PAYMENTS) || "[]");
  } catch (e) {
    allStudents = [];
    allPayments = [];
  }
}

// ==================== LOGIN ====================
function doLogin() {
  const user = document.getElementById("loginUser").value.trim();
  const pass = document.getElementById("loginPass").value.trim();
  const err  = document.getElementById("loginError");

  if (user === ADMIN_USER && pass === ADMIN_PASS) {
    document.getElementById("loginScreen").classList.add("hidden");
    document.getElementById("mainApp").classList.remove("hidden");
    err.classList.add("hidden");
    initApp();
  } else {
    err.classList.remove("hidden");
  }
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("loginPass").addEventListener("keydown", e => {
    if (e.key === "Enter") doLogin();
  });
  document.getElementById("loginUser").addEventListener("keydown", e => {
    if (e.key === "Enter") doLogin();
  });
  const months = ["January","February","March","April","May","June",
                  "July","August","September","October","November","December"];
  document.getElementById("globalMonth").value = months[new Date().getMonth()];
});

function doLogout() {
  document.getElementById("mainApp").classList.add("hidden");
  document.getElementById("loginScreen").classList.remove("hidden");
  document.getElementById("loginUser").value = "";
  document.getElementById("loginPass").value = "";
}

// ==================== INIT ====================
function initApp() {
  loadLocal();
  refreshAll();
  updateSyncStatus("local");
}

function refreshAll() {
  renderDashboard();
  renderStudentsTable();
  renderPaymentsTable();
  renderHistory();
  const m = getSelectedMonth();
  document.getElementById("dashMonth").textContent = m;
  document.getElementById("payMonth").textContent  = m;
}

function getSelectedMonth() {
  return document.getElementById("globalMonth").value;
}

// ==================== UI HELPERS ====================
function showLoading(text = "Loading...") {
  document.getElementById("loadingText").textContent = text;
  document.getElementById("loadingOverlay").classList.remove("hidden");
}
function hideLoading() {
  document.getElementById("loadingOverlay").classList.add("hidden");
}

function showToast(msg, type = "success") {
  const t = document.getElementById("toast");
  t.textContent = (type === "success" ? "✓ " : "✗ ") + msg;
  t.className   = `toast ${type}`;
  t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), 3500);
}

function updateSyncStatus(status) {
  const el = document.getElementById("syncStatus");
  if (status === "synced") {
    el.innerHTML = `<i class="fas fa-cloud-check"></i>`;
    el.title = "Google Sheet-এ sync হয়েছে";
    el.className = "sync-status synced";
  } else if (status === "error") {
    el.innerHTML = `<i class="fas fa-cloud-slash"></i>`;
    el.title = "Sync ব্যর্থ হয়েছে";
    el.className = "sync-status error";
  } else {
    el.innerHTML = `<i class="fas fa-database"></i>`;
    el.title = "Local storage এ সেভ আছে";
    el.className = "sync-status local";
  }
}

// ==================== GOOGLE SHEET SYNC ====================
async function syncToSheet() {
  if (!API_URL || !API_URL.startsWith("https://script.google.com/macros/s/")) {
    showToast("API URL সেট করা নেই! app.js-এ API_URL বসান।", "error");
    return;
  }

  showLoading("Google Sheet-এ sync হচ্ছে...");

  try {
    // Students sync
    const sRes = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: buildFormData("syncStudents", { students: allStudents })
    });
    const sText = await sRes.text();
    const sJson = JSON.parse(sText);

    if (!sJson.success) {
      hideLoading();
      updateSyncStatus("error");
      showToast("Students sync ব্যর্থ: " + (sJson.error || "unknown"), "error");
      return;
    }

    // Payments sync
    const pRes = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: buildFormData("syncPayments", { payments: allPayments })
    });
    const pText = await pRes.text();
    const pJson = JSON.parse(pText);

    hideLoading();

    if (pJson.success) {
      updateSyncStatus("synced");
      showToast("Google Sheet-এ সফলভাবে sync হয়েছে!");
    } else {
      updateSyncStatus("error");
      showToast("Payments sync ব্যর্থ: " + (pJson.error || "unknown"), "error");
    }

  } catch (err) {
    hideLoading();
    updateSyncStatus("error");
    showToast("Network error। API URL চেক করুন।", "error");
  }
}

// Sheet থেকে data load করুন (optional — sync button দিয়েও করা যায়)
async function loadFromSheet() {
  if (!API_URL || !API_URL.startsWith("https://script.google.com/macros/s/")) return;

  showLoading("Google Sheet থেকে লোড হচ্ছে...");

  try {
    const url = `${API_URL}?action=getData`;
    const res  = await fetch(url);
    const text = await res.text();
    const json = JSON.parse(text);

    hideLoading();

    if (json.success) {
      allStudents = json.students || [];
      allPayments = json.payments || [];
      saveLocal();
      refreshAll();
      updateSyncStatus("synced");
      showToast("Google Sheet থেকে data লোড হয়েছে!");
    } else {
      showToast("Sheet থেকে লোড ব্যর্থ: " + (json.error || ""), "error");
    }
  } catch (err) {
    hideLoading();
    showToast("Network error।", "error");
  }
}

function buildFormData(action, data) {
  // URLSearchParams use করতে হবে — FormData Google Apps Script-এ CORS error দেয়
  const params = new URLSearchParams();
  params.append("action", action);
  for (const key in data) {
    params.append(key, JSON.stringify(data[key]));
  }
  return params;
}

// ==================== HELPER ====================
function getPayment(studentRowId, month) {
  const year = new Date().getFullYear().toString();
  return allPayments.find(
    p => String(p.studentRowId) === String(studentRowId) &&
         p.month === month &&
         String(p.year) === year
  );
}

function generateRowId() {
  return Date.now().toString() + Math.floor(Math.random() * 1000);
}

function getInitials(name) {
  if (!name) return "?";
  return name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
}

// ==================== DASHBOARD ====================
function renderDashboard() {
  const month = getSelectedMonth();
  const total = allStudents.length;

  let paid = 0, unpaid = 0, collected = 0, due = 0;
  allStudents.forEach(s => {
    const p = getPayment(s.rowId, month);
    if (p && p.status === "Paid") {
      paid++;
      collected += parseFloat(p.amount || s.monthlyFee || 0);
    } else {
      unpaid++;
      due += parseFloat(s.monthlyFee || 0);
    }
  });

  document.getElementById("statTotal").textContent     = total;
  document.getElementById("statPaid").textContent      = paid;
  document.getElementById("statUnpaid").textContent    = unpaid;
  document.getElementById("statCollected").textContent = "৳" + collected.toLocaleString();
  document.getElementById("statDue").textContent       = "৳" + due.toLocaleString();

  const classMap = {};
  allStudents.forEach(s => {
    if (!classMap[s.class]) classMap[s.class] = { students: [], paid: 0, unpaid: 0 };
    classMap[s.class].students.push(s);
    const p = getPayment(s.rowId, month);
    if (p && p.status === "Paid") classMap[s.class].paid++;
    else classMap[s.class].unpaid++;
  });

  const grid = document.getElementById("classDashboard");
  if (Object.keys(classMap).length === 0) {
    grid.innerHTML = `<div class="empty-state"><i class="fas fa-school"></i><p>কোনো ছাত্র নেই। প্রথমে ছাত্র যোগ করুন।</p></div>`;
    return;
  }

  grid.innerHTML = Object.entries(classMap).map(([cls, info]) => {
    const avatarsHtml = info.students.slice(0, 5).map(s =>
      `<div class="class-avatar" title="${s.name}">${getInitials(s.name)}</div>`
    ).join("") + (info.students.length > 5
      ? `<div class="class-avatar more">+${info.students.length - 5}</div>` : "");

    const pct = info.students.length ? Math.round((info.paid / info.students.length) * 100) : 0;

    return `
      <div class="class-card">
        <div class="class-card-header">
          <span class="class-name">${cls}</span>
          <span class="class-count">${info.students.length} জন</span>
        </div>
        <div class="class-avatars">${avatarsHtml}</div>
        <div class="class-progress-bar"><div class="class-progress-fill" style="width:${pct}%"></div></div>
        <div class="class-stats">
          <div class="class-stat paid"><i class="fas fa-check-circle"></i>${info.paid} paid</div>
          <div class="class-stat unpaid"><i class="fas fa-times-circle"></i>${info.unpaid} unpaid</div>
          <div class="class-stat pct">${pct}%</div>
        </div>
      </div>`;
  }).join("");
}

// ==================== STUDENTS TABLE ====================
function updateClassFilters() {
  const classes = [...new Set(allStudents.map(s => s.class))].sort();
  ["classFilter","payClassFilter"].forEach(id => {
    const sel = document.getElementById(id);
    const cur = sel.value;
    sel.innerHTML = `<option value="">All Classes</option>` +
      classes.map(c => `<option value="${c}">${c}</option>`).join("");
    sel.value = cur;
  });
}

function renderStudentsTable() {
  updateClassFilters();
  filterStudents();
}

function filterStudents() {
  const q   = document.getElementById("studentSearch").value.toLowerCase();
  const cls = document.getElementById("classFilter").value;
  const filtered = allStudents.filter(s => {
    const matchQ   = !q || s.name.toLowerCase().includes(q) || s.studentId.toLowerCase().includes(q);
    const matchCls = !cls || s.class === cls;
    return matchQ && matchCls;
  });
  renderStudentRows(filtered);
}

function renderStudentRows(list) {
  const tbody = document.getElementById("studentsBody");
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">কোনো ছাত্র পাওয়া যায়নি।</td></tr>`;
    return;
  }
  tbody.innerHTML = list.map((s, i) => `
    <tr>
      <td><div class="table-avatar-placeholder">${getInitials(s.name)}</div></td>
      <td><span class="badge badge-class">${s.studentId}</span></td>
      <td class="font-medium">${s.name}</td>
      <td>${s.class}</td>
      <td>${s.mobile || "—"}</td>
      <td>৳${parseFloat(s.monthlyFee || 0).toLocaleString()}</td>
      <td>
        <button class="btn-icon" onclick="openStudentModal('${s.rowId}')" title="Edit"><i class="fas fa-edit"></i></button>
        <button class="btn-icon danger" onclick="openConfirm('${s.rowId}')" title="Delete"><i class="fas fa-trash"></i></button>
      </td>
    </tr>`).join("");
}

// ==================== PAYMENTS TABLE ====================
function renderPaymentsTable() {
  updateClassFilters();
  filterPayments();
}

function filterPayments() {
  const q      = document.getElementById("paySearch").value.toLowerCase();
  const cls    = document.getElementById("payClassFilter").value;
  const status = document.getElementById("payStatusFilter").value;
  const month  = getSelectedMonth();

  const filtered = allStudents.filter(s => {
    const matchQ   = !q || s.name.toLowerCase().includes(q) || s.studentId.toLowerCase().includes(q);
    const matchCls = !cls || s.class === cls;
    if (!matchQ || !matchCls) return false;
    if (status) {
      const p  = getPayment(s.rowId, month);
      const st = (p && p.status) || "Unpaid";
      return st === status;
    }
    return true;
  });
  renderPaymentRows(filtered, month);
}

function renderPaymentRows(list, month) {
  const tbody = document.getElementById("paymentsBody");
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">কোনো ছাত্র পাওয়া যায়নি।</td></tr>`;
    return;
  }
  tbody.innerHTML = list.map(s => {
    const p      = getPayment(s.rowId, month);
    const status = (p && p.status) || "Unpaid";
    const date   = p ? p.paidDate : "—";
    const amt    = p ? `৳${parseFloat(p.amount || 0).toLocaleString()}` : `৳${parseFloat(s.monthlyFee || 0).toLocaleString()}`;
    return `
      <tr>
        <td><span class="badge badge-class">${s.studentId}</span></td>
        <td class="font-medium">${s.name}</td>
        <td>${s.class}</td>
        <td>${amt}</td>
        <td><span class="badge badge-${status.toLowerCase()}">${status}</span></td>
        <td>${date}</td>
        <td>
          <button class="btn-icon pay" onclick="openPayModal('${s.rowId}')" title="Mark Payment">
            <i class="fas fa-${status === 'Paid' ? 'edit' : 'money-bill'}"></i>
          </button>
          <button class="btn-icon print" onclick="printFeeSlip('${s.rowId}')" title="Fee Slip Download/Print">
            <i class="fas fa-file-invoice"></i>
          </button>
        </td>
      </tr>`;
  }).join("");
}

// ==================== HISTORY ====================
function renderHistory() {
  filterHistory();
}

function filterHistory() {
  const q = document.getElementById("histSearch").value.toLowerCase();
  const months = ["January","February","March","April","May","June",
                  "July","August","September","October","November","December"];
  const filtered = allStudents.filter(s =>
    !q || s.name.toLowerCase().includes(q) || s.studentId.toLowerCase().includes(q)
  );
  const el = document.getElementById("historyList");
  if (filtered.length === 0) {
    el.innerHTML = `<div class="empty-state"><i class="fas fa-history"></i><p>কোনো ছাত্র পাওয়া যায়নি।</p></div>`;
    return;
  }
  el.innerHTML = filtered.map(s => {
    const studentPayments = allPayments.filter(
      p => String(p.studentRowId) === String(s.rowId) &&
           String(p.year) === new Date().getFullYear().toString()
    );
    const pillsHtml = months.map(m => {
      const p  = studentPayments.find(x => x.month === m);
      const st = (p && p.status) || "Unpaid";
      const amt = p ? `৳${parseFloat(p.amount || 0).toLocaleString()}` : "৳0";
      return `<div class="history-month-pill ${st.toLowerCase()}">
        <strong>${m.slice(0, 3)}</strong>
        <span>${amt}</span>
        <span>${st}</span>
      </div>`;
    }).join("");
    const paidCount = studentPayments.filter(p => p.status === "Paid").length;

    return `
      <div class="history-card">
        <div class="history-card-header" onclick="toggleHistory(this)">
          <div class="table-avatar-placeholder">${getInitials(s.name)}</div>
          <div class="history-student-info">
            <div class="history-student-name">${s.name}</div>
            <div class="history-student-sub">${s.class} · ${s.studentId} · ${paidCount}/12 মাস paid</div>
          </div>
          <i class="fas fa-chevron-down history-toggle"></i>
        </div>
        <div class="history-months" style="display:none">${pillsHtml}</div>
      </div>`;
  }).join("");
}

function toggleHistory(header) {
  const months = header.nextElementSibling;
  const icon   = header.querySelector(".history-toggle");
  const isOpen = months.style.display !== "none";
  months.style.display = isOpen ? "none" : "grid";
  icon.classList.toggle("open", !isOpen);
}

// ==================== STUDENT MODAL ====================
function openStudentModal(rowId = null) {
  editingRowId = rowId;
  const modal  = document.getElementById("studentModal");
  modal.classList.remove("hidden");

  if (rowId) {
    document.getElementById("modalTitle").textContent = "Edit Student";
    const s = allStudents.find(x => x.rowId === rowId);
    if (s) {
      document.getElementById("fId").value     = s.studentId;
      document.getElementById("fName").value   = s.name;
      document.getElementById("fClass").value  = s.class;
      document.getElementById("fMobile").value = s.mobile || "";
      document.getElementById("fFee").value    = s.monthlyFee || "";
    }
  } else {
    document.getElementById("modalTitle").textContent = "Add Student";
    document.getElementById("fId").value     = "";
    document.getElementById("fName").value   = "";
    document.getElementById("fClass").value  = "";
    document.getElementById("fMobile").value = "";
    document.getElementById("fFee").value    = "";
  }
}

function closeStudentModal() {
  document.getElementById("studentModal").classList.add("hidden");
  editingRowId = null;
}

function saveStudent() {
  const studentId = document.getElementById("fId").value.trim();
  const name      = document.getElementById("fName").value.trim();
  const cls       = document.getElementById("fClass").value.trim();
  const mobile    = document.getElementById("fMobile").value.trim();
  const fee       = document.getElementById("fFee").value.trim();

  if (!studentId || !name || !cls || !fee) {
    showToast("সব required field পূরণ করুন।", "error");
    return;
  }

  if (!editingRowId && allStudents.some(s => s.studentId === studentId)) {
    showToast("এই Student ID আগে থেকেই আছে!", "error");
    return;
  }

  if (editingRowId) {
    const idx = allStudents.findIndex(s => s.rowId === editingRowId);
    if (idx !== -1) {
      allStudents[idx] = { ...allStudents[idx], studentId, name, class: cls, mobile, monthlyFee: fee };
    }
    showToast("Student আপডেট হয়েছে!");
  } else {
    allStudents.push({
      rowId: generateRowId(),
      studentId, name,
      class: cls,
      mobile,
      monthlyFee: fee
    });
    showToast("Student যোগ হয়েছে!");
  }

  saveLocal();
  closeStudentModal();
  refreshAll();
  updateSyncStatus("local");
}

// ==================== DELETE ====================
function openConfirm(rowId) {
  deleteTargetId = rowId;
  document.getElementById("confirmModal").classList.remove("hidden");
}

function closeConfirm() {
  document.getElementById("confirmModal").classList.add("hidden");
  deleteTargetId = null;
}

function confirmDelete() {
  if (!deleteTargetId) return;
  allStudents = allStudents.filter(s => s.rowId !== deleteTargetId);
  allPayments = allPayments.filter(p => String(p.studentRowId) !== String(deleteTargetId));
  saveLocal();
  showToast("Student মুছে ফেলা হয়েছে।");
  closeConfirm();
  refreshAll();
  updateSyncStatus("local");
}

// ==================== PAYMENT MODAL ====================
function openPayModal(studentRowId) {
  const s = allStudents.find(x => x.rowId === studentRowId);
  if (!s) return;
  payTargetStudent = s;

  const month = getSelectedMonth();
  const p     = getPayment(studentRowId, month);

  document.getElementById("payStudentInfo").innerHTML =
    `<strong>${s.name}</strong> · ${s.class} · ID: ${s.studentId}<br/>
     মাসিক ফি: <strong>৳${parseFloat(s.monthlyFee || 0).toLocaleString()}</strong>`;

  document.getElementById("payModalMonth").value   = month;
  document.getElementById("payDate").value         = p ? p.paidDate : new Date().toISOString().split("T")[0];
  document.getElementById("payAmount").value       = p ? p.amount   : s.monthlyFee;
  document.getElementById("payStatus").value       = p ? p.status   : "Paid";
  document.getElementById("payStudentRowId").value = studentRowId;

  document.getElementById("payModal").classList.remove("hidden");
}

function closePayModal() {
  document.getElementById("payModal").classList.add("hidden");
  payTargetStudent = null;
}

function savePayment() {
  const studentRowId = document.getElementById("payStudentRowId").value;
  const month        = document.getElementById("payModalMonth").value;
  const paidDate     = document.getElementById("payDate").value;
  const amount       = document.getElementById("payAmount").value;
  const status       = document.getElementById("payStatus").value;
  const year         = new Date().getFullYear().toString();
  const s            = allStudents.find(x => x.rowId === studentRowId);

  // Check if payment exists for this month+year
  const existingIdx = allPayments.findIndex(
    p => String(p.studentRowId) === String(studentRowId) &&
         p.month === month &&
         String(p.year) === year
  );

  const payment = {
    payId: existingIdx !== -1 ? allPayments[existingIdx].payId : generateRowId(),
    studentRowId,
    studentId: s ? s.studentId : "",
    month, year, amount, status, paidDate
  };

  if (existingIdx !== -1) {
    allPayments[existingIdx] = payment;
  } else {
    allPayments.push(payment);
  }

  saveLocal();
  showToast("Payment সেভ হয়েছে!");
  closePayModal();
  refreshAll();
  updateSyncStatus("local");
}

// ==================== NAVIGATION ====================
function showPage(name, el) {
  document.querySelectorAll(".page").forEach(p => p.classList.remove("active"));
  document.getElementById("page-" + name).classList.add("active");
  document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
  if (el) el.classList.add("active");
  if (window.innerWidth < 768) {
    document.getElementById("sidebar").classList.remove("open");
  }
}

function toggleSidebar() {
  document.getElementById("sidebar").classList.toggle("open");
}

// ==================== FEE SLIP PRINT / DOWNLOAD ====================
function printFeeSlip(studentRowId) {
  const s = allStudents.find(x => x.rowId === studentRowId);
  if (!s) return;

  const month = getSelectedMonth();
  const year  = new Date().getFullYear();
  const p     = getPayment(studentRowId, month);

  const status   = p ? p.status   : "Unpaid";
  const amount   = p ? parseFloat(p.amount || s.monthlyFee || 0) : parseFloat(s.monthlyFee || 0);
  const paidDate = p ? p.paidDate : "—";
  const slipNo   = p ? p.payId.slice(-6).toUpperCase() : "PENDING";

  const statusColor = status === "Paid" ? "#166534" : "#991b1b";
  const statusBg    = status === "Paid" ? "#f0fdf4" : "#fef2f2";
  const statusBorder= status === "Paid" ? "#bbf7d0" : "#fecaca";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>Fee Slip — ${s.name} — ${month} ${year}</title>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&family=Syne:wght@700;800&display=swap" rel="stylesheet"/>
  <style>
    *{box-sizing:border-box;margin:0;padding:0;}
    body{font-family:'DM Sans',sans-serif;background:#f0f2f8;display:flex;justify-content:center;align-items:flex-start;min-height:100vh;padding:30px 20px;}
    .slip{background:#fff;border-radius:16px;width:100%;max-width:480px;box-shadow:0 8px 32px rgba(0,0,0,0.12);overflow:hidden;}
    .slip-header{background:#0f172a;padding:28px 28px 20px;color:#fff;position:relative;}
    .slip-header-top{display:flex;align-items:center;gap:12px;margin-bottom:16px;}
    .logo-icon{width:42px;height:42px;background:#3b82f6;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:18px;}
    .brand{font-family:'Syne',sans-serif;font-size:24px;font-weight:800;color:#fff;}
    .brand-sub{font-size:12px;color:#94a3b8;margin-top:1px;}
    .slip-title{font-family:'Syne',sans-serif;font-size:13px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;}
    .slip-period{font-family:'Syne',sans-serif;font-size:22px;font-weight:800;color:#fff;margin-top:4px;}
    .slip-no{position:absolute;top:28px;right:28px;background:rgba(255,255,255,0.1);padding:6px 12px;border-radius:8px;font-size:12px;color:#cbd5e1;}
    .slip-body{padding:24px 28px;}
    .section-label{font-size:11px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:12px;}
    .info-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:20px;}
    .info-item label{font-size:11px;color:#6b7280;display:block;margin-bottom:3px;}
    .info-item span{font-size:14px;font-weight:500;color:#1a1d2e;}
    .divider{border:none;border-top:1px solid #e5e7eb;margin:20px 0;}
    .amount-row{display:flex;justify-content:space-between;align-items:center;padding:16px 20px;background:#eff6ff;border-radius:10px;margin-bottom:16px;}
    .amount-label{font-size:13px;color:#3b82f6;font-weight:500;}
    .amount-value{font-family:'Syne',sans-serif;font-size:26px;font-weight:800;color:#1e40af;}
    .status-badge{display:inline-flex;align-items:center;gap:6px;padding:8px 16px;border-radius:20px;font-size:13px;font-weight:600;border:1.5px solid ${statusBorder};background:${statusBg};color:${statusColor};margin-bottom:20px;}
    .paid-date{font-size:13px;color:#6b7280;margin-bottom:20px;}
    .paid-date span{color:#1a1d2e;font-weight:500;}
    .slip-footer{background:#f8fafc;border-top:1px solid #e5e7eb;padding:16px 28px;display:flex;justify-content:space-between;align-items:center;}
    .footer-note{font-size:11px;color:#94a3b8;}
    .footer-stamp{font-size:11px;color:#94a3b8;text-align:right;}
    .print-btn-area{text-align:center;margin-top:20px;display:flex;gap:10px;justify-content:center;}
    .btn-print{background:#0f172a;color:#fff;border:none;padding:10px 24px;border-radius:8px;font-family:'DM Sans',sans-serif;font-size:14px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;gap:8px;}
    .btn-download{background:#3b82f6;color:#fff;border:none;padding:10px 24px;border-radius:8px;font-family:'DM Sans',sans-serif;font-size:14px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;gap:8px;}
    @media print{
      body{background:#fff;padding:0;}
      .slip{box-shadow:none;border-radius:0;max-width:100%;}
      .print-btn-area{display:none;}
    }
  </style>
</head>
<body>
  <div>
    <div class="slip">
      <div class="slip-header">
        <div class="slip-header-top">
          <div class="logo-icon">🎓</div>
          <div>
            <div class="brand">EduPay</div>
            <div class="brand-sub">Student Payment Management</div>
          </div>
        </div>
        <div class="slip-title">Monthly Fee Receipt</div>
        <div class="slip-period">${month} ${year}</div>
        <div class="slip-no">SLIP #${slipNo}</div>
      </div>

      <div class="slip-body">
        <div class="section-label">Student Information</div>
        <div class="info-grid">
          <div class="info-item">
            <label>Student Name</label>
            <span>${s.name}</span>
          </div>
          <div class="info-item">
            <label>Student ID</label>
            <span>${s.studentId}</span>
          </div>
          <div class="info-item">
            <label>Class</label>
            <span>${s.class}</span>
          </div>
          <div class="info-item">
            <label>Mobile</label>
            <span>${s.mobile || "—"}</span>
          </div>
        </div>

        <hr class="divider"/>

        <div class="section-label">Payment Details</div>
        <div class="amount-row">
          <div class="amount-label">Amount Due / Paid</div>
          <div class="amount-value">৳${amount.toLocaleString()}</div>
        </div>

        <div class="status-badge">
          ${status === 'Paid' ? '✓ Paid' : '✗ Unpaid'}
        </div>

        <div class="paid-date">
          Payment Date: <span>${paidDate}</span>
        </div>
      </div>

      <div class="slip-footer">
        <div class="footer-note">EduPay — Automated Receipt</div>
        <div class="footer-stamp">Generated: ${new Date().toLocaleDateString('en-GB')}</div>
      </div>
    </div>

    <div class="print-btn-area">
      <button class="btn-print" onclick="window.print()">🖨️ Print Slip</button>
      <button class="btn-download" onclick="downloadSlip()">⬇️ Download PDF</button>
    </div>
  </div>

  <script>
    function downloadSlip() {
      window.print(); // browser print → Save as PDF
    }
  </script>
</body>
</html>`;

  const win = window.open("", "_blank", "width=600,height=750");
  if (!win) {
    showToast("Popup blocked! Browser-এ popup allow করুন।", "error");
    return;
  }
  win.document.open();
  win.document.write(html);
  win.document.close();
}
