import test from "node:test";
import assert from "node:assert/strict";
import { buildImportRows, cardsToCSV, detectDateOrder, normalizeImportDate, normalizeImportStatus, parseCSVText } from "../src/utils/importExport.js";
import { firstLetter, normalizeUrl } from "../src/utils/links.js";

const load = (csv, cards = [], dateOrder) => {
    const [headerRow, ...dataRows] = parseCSVText(csv);
    return buildImportRows({ headerRow, dataRows, cards, dateOrder });
};

test("dates: day/month by default, and impossible dates are refused", () => {
    assert.equal(normalizeImportDate("05/08/2027"), "2027-08-05");
    assert.equal(normalizeImportDate("05/08/2027", "mdy"), "2027-05-08");
    assert.equal(normalizeImportDate("15/08/2027", "mdy"), "2027-08-15");
    assert.equal(normalizeImportDate("08/15/2027"), "2027-08-15");
    assert.equal(normalizeImportDate("31.12.26"), "2026-12-31");
    assert.equal(normalizeImportDate("2027-08-05T10:00:00Z"), "2027-08-05");
    assert.equal(normalizeImportDate("15 Aug 2027"), "2027-08-15");
    assert.equal(normalizeImportDate(new Date(Date.UTC(2027, 7, 5))), "2027-08-05");
    for (const bad of ["2027-13-45", "31/02/2027", "soon", "Q3 2027", "46000"]) assert.equal(normalizeImportDate(bad), "", bad);
});

test("date order is worked out from the rest of the file", () => {
    assert.deepEqual(detectDateOrder(["05/08/2027", "08/15/2027"]), { order: "mdy", ambiguous: false });
    assert.deepEqual(detectDateOrder(["05/08/2027", "15/08/2027"]), { order: "dmy", ambiguous: false });
    assert.deepEqual(detectDateOrder(["05/08/2027"]), { order: "dmy", ambiguous: true });
    assert.deepEqual(detectDateOrder(["2027-08-05", null]), { order: "dmy", ambiguous: false });
});

test("statuses: common wording is understood, unknown wording is reported", () => {
    assert.equal(normalizeImportStatus("Interviewing"), "interview");
    assert.equal(normalizeImportStatus("Accepted"), "offer");
    assert.equal(normalizeImportStatus(""), "saved");
    assert.equal(normalizeImportStatus("banana"), null);
});

test("one bad row warns instead of blocking the file", () => {
    const { rows, skipped } = load("Company,Role,Deadline,Status\nA,x,2027-13-45,banana\nB,y,2027-01-01,applied\n,z,,\n");
    assert.equal(rows.length, 2);
    assert.equal(skipped, 1);
    assert.equal(rows[0].deadline, "");
    assert.equal(rows[0]._warnings.length, 2);
    assert.equal(rows[1]._warnings.length, 0);
});

test("duplicates are flagged against the board and within the file", () => {
    const { rows } = load("Company,Role\nA,x\nB,y\nb , Y\n", [{ company: "a", role: "X" }]);
    assert.deepEqual(rows.map(r => [r._dup, r._include]), [["Already exists", false], [null, true], ["Repeated in file", false]]);
});

test("semicolon files (European Excel) and a BOM are read", () => {
    const { rows } = load("\uFEFFCompany;Role;Notes\nA;x;\"one; two, three\"\n");
    assert.equal(rows[0].notes, "one; two, three");
});

test("missing Company/Role columns returns null", () => assert.equal(load("Foo,Bar\n1,2"), null));

test("export → import keeps everything", () => {
    const card = {
        company: 'Big "Co", Ltd', role: "Dev", location: "Paris", status: "interview", deadline: "2027-08-05", salary: "1200€/mo",
        job_links: ["https://a.com/1?x=1", "https://b.com/2"], tags: ["Remote", "Dream Job"],
        attachments: [{ label: "Resume", url: "https://x.supabase.co/storage/v1/object/public/resumes/u-resume.pdf" }, { label: "Cover Letter", url: "https://d.com/c.pdf" }],
        notes: "line one\nline two; more", created_at: "2026-03-04T12:00:00.000Z",
    };
    const { rows: [r] } = load(cardsToCSV([card]));
    for (const k of ["company", "role", "location", "status", "deadline", "salary", "job_links", "tags", "attachments", "notes"]) assert.deepEqual(r[k], card[k], k);
    assert.equal(r.dateApplied, "2026-03-04");
    assert.deepEqual(r._warnings, []);
});

test("links", () => {
    assert.equal(normalizeUrl("linkedin.com/jobs/1"), "https://linkedin.com/jobs/1");
    assert.equal(normalizeUrl(" http://a.com "), "http://a.com/");
    assert.equal(normalizeUrl("a.com:8080/x"), "https://a.com:8080/x");
    for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)//a.com", "data:text/html,x", "hello", "two words.com", ""]) assert.equal(normalizeUrl(bad), null, bad);
});

test("company letter", () => {
    assert.equal(firstLetter("  acme"), "A");
    assert.equal(firstLetter("🚀 Rockets"), "🚀");
    assert.equal(firstLetter(""), "?");
});
