// ============================================================
//  EduPay - Google Apps Script Backend (Code.gs)
//  Deploy as Web App: Execute as Me, Access: Anyone
//
//  Sheet setup:
//  - Sheet1 নাম = "Students"  | Headers (Row 1): rowId | studentId | name | class | mobile | monthlyFee
//  - Sheet2 নাম = "Payments"  | Headers (Row 1): payId | studentRowId | studentId | month | year | amount | status | paidDate
// ============================================================

function doGet(e) {
  const params = e.parameter;
  const action = params.action;

  try {
    if (action === "getData") return respond(getData());
    return respond({ success: false, error: "Unknown action: " + action });
  } catch (err) {
    return respond({ success: false, error: err.message });
  }
}

function doPost(e) {
  const params = e.parameter;
  const action = params.action;

  try {
    if (action === "syncStudents") {
      const students = JSON.parse(params.students || "[]");
      return respond(syncStudents(students));
    }
    if (action === "syncPayments") {
      const payments = JSON.parse(params.payments || "[]");
      return respond(syncPayments(payments));
    }
    return respond({ success: false, error: "Unknown action: " + action });
  } catch (err) {
    return respond({ success: false, error: err.message });
  }
}

function respond(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// doPost এ CORS issue হলে এই helper use করুন (redirect mode)
function doOptions(e) {
  return ContentService
    .createTextOutput("")
    .setMimeType(ContentService.MimeType.TEXT);
}

// ==================== GET ALL DATA ====================
function getData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  // Students
  const sSheet = ss.getSheetByName("Students");
  const sRows  = sSheet.getDataRange().getValues();
  sRows.shift();
  const sKeys = ["rowId", "studentId", "name", "class", "mobile", "monthlyFee"];
  const students = sRows
    .filter(r => r[0] !== "")
    .map(r => Object.fromEntries(sKeys.map((k, i) => [k, String(r[i] ?? "")])));

  // Payments
  const pSheet = ss.getSheetByName("Payments");
  const pRows  = pSheet.getDataRange().getValues();
  pRows.shift();
  const pKeys = ["payId", "studentRowId", "studentId", "month", "year", "amount", "status", "paidDate"];
  const payments = pRows
    .filter(r => r[0] !== "")
    .map(r => Object.fromEntries(pKeys.map((k, i) => [k, String(r[i] ?? "")])));

  return { success: true, students, payments };
}

// ==================== SYNC STUDENTS ====================
// পুরো Students sheet clear করে নতুন data লিখবে
function syncStudents(students) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Students");

  // Header row রেখে বাকি সব clear
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, 6).clearContent();
  }

  if (students.length === 0) return { success: true };

  const rows = students.map(s => [
    String(s.rowId       || ""),
    String(s.studentId   || ""),
    String(s.name        || ""),
    String(s.class       || ""),
    String(s.mobile      || ""),
    String(s.monthlyFee  || "")
  ]);

  sheet.getRange(2, 1, rows.length, 6).setValues(rows);
  return { success: true };
}

// ==================== SYNC PAYMENTS ====================
// পুরো Payments sheet clear করে নতুন data লিখবে
function syncPayments(payments) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Payments");

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, 8).clearContent();
  }

  if (payments.length === 0) return { success: true };

  const rows = payments.map(p => [
    String(p.payId        || ""),
    String(p.studentRowId || ""),
    String(p.studentId    || ""),
    String(p.month        || ""),
    String(p.year         || ""),
    String(p.amount       || ""),
    String(p.status       || ""),
    String(p.paidDate     || "")
  ]);

  sheet.getRange(2, 1, rows.length, 8).setValues(rows);
  return { success: true };
}
