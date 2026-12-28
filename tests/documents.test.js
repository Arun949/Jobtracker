import test from "node:test";
import assert from "node:assert/strict";
import { matchDocuments, memoryKey, readName, savedKey } from "../src/utils/documents.js";

const at = (day, hour = 12) => new Date(Date.UTC(2026, 11, day, hour)).getTime();
let n = 0;
const card = (company, role, day = 28, extra = {}) => ({ id: `c${++n}`, company, role, status: "applied", attachments: [], created_at: new Date(at(day)).toISOString(), ...extra });
const cv = (rest, day = 28, hour = 11) => ({ name: `Ada_Byron_Resume_${rest}.pdf`, kind: "Resume", modified: at(day, hour) });
const letter = (rest, day = 28) => ({ name: `Ada_Byron_Cover_Letter_${rest}.pdf`, kind: "Cover Letter", modified: at(day, 11) });
const brief = ({ save, ask }) => ({
    save: save.map(s => `${s.card.id} ${s.file.name.replace("Ada_Byron_", "")}`),
    ask: ask.map(a => `${a.card.id} ${a.kind} ${a.files.length}`),
});

test("each application gets its own resume and cover letter", () => {
    const sap = card("SAP SE", "Junior Machine Learning Engineer – Enterprise Performance Management"), data = card("Dataiku", "Associate GenAI Engineer"), gal = card("Galadrim", "Unknown role");
    const files = [cv("SAP_Junior_ML_Engineer"), cv("Dataiku_Associate_GenAI_Engineer"), letter("Dataiku"), cv("Volue_AI_Developer"),
        { name: "Ada_Byron_CV_Galadrim_AI_Engineer_FR.pdf", kind: "Resume", modified: at(28, 9) }];
    assert.deepEqual(brief(matchDocuments([sap, data, gal], files)), {
        save: [`${sap.id} Resume_SAP_Junior_ML_Engineer.pdf`, `${data.id} Resume_Dataiku_Associate_GenAI_Engineer.pdf`, `${data.id} Cover_Letter_Dataiku.pdf`, `${gal.id} CV_Galadrim_AI_Engineer_FR.pdf`],
        ask: [],
    });
});

test("company names are found in different spellings", () => {
    for (const [company, file] of [["Samsøe Samsøe", "Samsoe_Samsoe_AI_Integrations_Engineer"], ["Projective Group", "Projective_Group_AI_Engineer"], ["Tech Wolf", "TechWolf_Junior_AI_Engineer"],
        ["Société Générale", "Societe_Generale_Analyst"], ["Menhir", "Menhir_AI_Junior_AI_Engineer"], ["Müller GmbH", "Muller_Analyst"]])
        assert.equal(matchDocuments([card(company, "Whatever")], [cv(file)]).save.length, 1, company);
    assert.equal(matchDocuments([card("Dataiku", "x")], [{ name: "Dataiku_Resume.pdf", kind: "Resume", modified: at(28) }]).save.length, 1);
});

test("a company is not mistaken for a job title or a longer name", () => {
    assert.deepEqual(brief(matchDocuments([card("Engineer", "AI")], [cv("SAP_Junior_Engineer")])), { save: [], ask: [] });
    assert.deepEqual(brief(matchDocuments([card("SAP", "Engineer")], [cv("Sapient_Engineer")])), { save: [], ask: [] });
    const airbus = card("Airbus", "Analyst"), heli = card("Airbus Helicopters", "MLOps Engineer");
    assert.deepEqual(brief(matchDocuments([airbus, heli], [cv("Airbus_Helicopters_MLOps_Engineer")])).save, [`${heli.id} Resume_Airbus_Helicopters_MLOps_Engineer.pdf`]);
});

test("two jobs at one company: the title decides, otherwise the user does", () => {
    const a = card("SAP", "Data Engineer"), b = card("SAP", "Product Manager");
    assert.deepEqual(brief(matchDocuments([a, b], [cv("SAP_Data_Engineer"), cv("SAP_Product_Manager"), letter("SAP")])), {
        save: [`${a.id} Resume_SAP_Data_Engineer.pdf`, `${b.id} Resume_SAP_Product_Manager.pdf`],
        ask: [`${a.id} Cover Letter 1`, `${b.id} Cover Letter 1`],
    });
});

test("an old application doesn't get a new resume", () => {
    const old = card("Airbus", "Data Intern", 28, { created_at: "2026-03-01T10:00:00Z" });
    assert.deepEqual(brief(matchDocuments([old], [cv("Airbus_MLOps_Engineer")])), { save: [], ask: [] });
    assert.deepEqual(brief(matchDocuments([old], [cv("Airbus_Data_Intern")])).ask, [`${old.id} Resume 1`]);
});

test("the newest version for the same job is used", () => {
    const c = card("SAP", "Data Engineer");
    assert.equal(matchDocuments([c], [cv("SAP_Data_Engineer", 28, 9), cv("SAP_Data_Engineer_v2", 28, 11)]).save[0].file.name, "Ada_Byron_Resume_SAP_Data_Engineer_v2.pdf");
    assert.equal(matchDocuments([c], [cv("SAP_Welder"), cv("SAP_Nurse")]).ask.length, 1);
});

test("documents already there, removed ones and jobs not applied to are left alone", () => {
    const has = card("SAP", "x", 28, { attachments: [{ label: "Resume", url: "u" }] });
    const older = card("SAP", "x", 28, { resume_url: "https://drive.example/cv" });
    const c = card("SAP", "x"), f = cv("SAP_x");
    assert.equal(matchDocuments([has], [f]).save.length, 0);
    assert.equal(matchDocuments([older], [f]).save.length, 0);
    assert.equal(matchDocuments([card("SAP", "x", 28, { status: "saved" })], [f]).save.length, 0);
    assert.deepEqual(brief(matchDocuments([c], [f], new Set([memoryKey(c, "Resume", f)]))), { save: [], ask: [] });
});

test("the file name says what it is, even in the wrong folder", () => {
    assert.equal(readName("Ada_Lettre_de_motivation_Galadrim.pdf").kind, "Cover Letter");
    assert.equal(matchDocuments([card("SAP", "x")], [{ ...letter("SAP"), kind: "Resume" }]).save[0].kind, "Cover Letter");
});

test("a file under another company name is suggested when the job and date fit, never saved", () => {
    const nord = card("Nord Security", "Data Scientist | Junior-Mid | Saily"), step = card("STEP Consulting", "Data Scientist - Ingénieur IA / Agentic");
    const saily = cv("Saily_Data_Scientist"), d3s = { name: "Ada_Byron_CV_D3S_Data_Scientist_IA_FR.pdf", kind: "Resume", modified: at(28, 12) };
    const { save, ask } = matchDocuments([nord], [saily, letter("Saily"), cv("Volue_AI_Developer"), letter("Volue")]);
    assert.equal(save.length, 0);
    assert.deepEqual(ask.map(a => [a.kind, a.guess, a.files.map(f => f.name)]), [
        ["Resume", true, [saily.name]], ["Cover Letter", true, ["Ada_Byron_Cover_Letter_Saily.pdf"]],
    ]);
    assert.equal(matchDocuments([step], [d3s, letter("D3S")]).ask.length, 2); // the letter follows its resume
    assert.equal(matchDocuments([step], [saily, d3s]).ask[0].files[0], d3s);  // closest in time first
});

test("suggestions stop once a file is used, turned down, too old, or for a company on the board", () => {
    const nord = card("Nord Security", "Data Scientist"), f = cv("Saily_Data_Scientist");
    assert.equal(matchDocuments([nord], [f], new Set([savedKey("Resume", f)])).ask.length, 0);
    assert.equal(matchDocuments([nord], [f, cv("Other_Data_Scientist")], new Set([memoryKey(nord, "Resume", f)])).ask.length, 0);
    assert.equal(matchDocuments([nord], [cv("Saily_Data_Scientist", 20)]).ask.length, 0);
    assert.equal(matchDocuments([nord, card("Saily", "Data Scientist")], [f]).ask.length, 0);
    assert.equal(matchDocuments([card("Nord Security", "Unknown role")], [f]).ask.length, 0);
});
