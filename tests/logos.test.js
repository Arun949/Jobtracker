import test from "node:test";
import assert from "node:assert/strict";
import { companyKey, domainFromLinks, matchDomains } from "../src/utils/logos.js";

const r = (...pairs) => pairs.map(([name, domain]) => ({ name, domain }));

test("company names lose legal endings and accents", () => {
    assert.equal(companyKey("Müller Holding GmbH & Co. KG"), "mueller");
    assert.equal(companyKey("SAP SE"), "sap");
    assert.equal(companyKey("Mercedes-Benz Group"), "mercedesbenz");
    assert.equal(companyKey("Group"), "group");
    assert.equal(companyKey("  🚀 "), "");
    assert.equal(companyKey(null), "");
});

test("picks the company's own website", () => {
    assert.equal(matchDomains("Bosch", r(["Bosch Global", "bosch.com"], ["Bosch Global", "bosch.de"], ["Bosch Power Tools NA", "boschtools.com"]))[0], "bosch.com");
    assert.equal(matchDomains("Allianz", r(["Allianz Travel USA", "allianztravelinsurance.com"], ["Allianz", "allianz.de"]))[0], "allianz.de");
    assert.equal(matchDomains("Deutsche Telekom", r(["Deutsche Telekom Healthcare", "telekom-healthcare.nl"], ["Deutsche Telekom", "telekom.com"]))[0], "telekom.com");
});

test("keeps other matching websites to try when the first has no icon", () => {
    assert.deepEqual(matchDomains("Zalando SE", r(["Zalando", "zalando.de"], ["Zalando", "zalando.com"], ["Zalando Lounge", "lounge.com"])), ["zalando.com", "zalando.de"]);
    assert.equal(matchDomains("BMW Group", r(["BMW China", "bmw.com.cn"], ["BMW Group", "bmwgroup.com"]))[0], "bmwgroup.com");
});

test("shows no logo rather than a wrong one", () => {
    assert.deepEqual(matchDomains("N26", r(["Netflix", "netflix.com"], ["Nike", "nike.com"])), []);
    assert.deepEqual(matchDomains("Mercedes-Benz", r(["Dan.com - a GoDaddy brand", "mercedes-benz.com"])), []);
    assert.deepEqual(matchDomains("Proseware", r(["Proseware3D", "proseware3d.com"])), []);
    assert.deepEqual(matchDomains("🚀", r(["Anything", "anything.com"])), []);
    assert.deepEqual(matchDomains("Bosch", []), []);
});

test("a job link on the company's site is used, job boards are not", () => {
    assert.equal(domainFromLinks("N26", ["https://www.linkedin.com/jobs/1", "https://careers.n26.com/x"]), "n26.com");
    assert.equal(domainFromLinks("Apollo Tyres", ["https://jobs.apollotyres.co.uk/1"]), "apollotyres.co.uk");
    assert.equal(domainFromLinks("Bosch", ["https://boards.greenhouse.io/bosch", "javascript:alert(1)", "not a link"]), null);
});
