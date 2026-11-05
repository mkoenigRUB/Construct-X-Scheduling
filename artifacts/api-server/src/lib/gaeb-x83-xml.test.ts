import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { GaebX83Error, parseGaebX83Xml } from "./gaeb-x83-xml.ts";

const sampleX83 = `<?xml version="1.0" encoding="UTF-8"?>
<GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/DA83/3.3">
  <GAEBInfo><Version>3.3</Version><VersDate>2021-05</VersDate></GAEBInfo>
  <PrjInfo><NamePrj>Laborgebäude</NamePrj><PrjID>RUB-42</PrjID><Cur>EUR</Cur></PrjInfo>
  <Award>
    <DP>83</DP>
    <AwardInfo><OpenDate>2027-01-13</OpenDate><CnstStart>2027-02-01</CnstStart><CnstEnd>2027-10-31</CnstEnd></AwardInfo>
    <BoQ ID="B1">
      <BoQInfo><Name></Name><LblBoQ></LblBoQ></BoQInfo>
      <BoQBody>
        <BoQCtgy ID="C1" RNoPart="01">
          <LblTx><p><span>Ausbau</span></p></LblTx>
          <BoQBody>
            <BoQCtgy ID="C2" RNoPart="04">
              <LblTx><p><span>Innenausbau</span></p></LblTx>
              <BoQBody>
                <Itemlist>
                  <Remark ID="R1">
                    <Description><OutlineText><OutlTxt><TextOutlTxt><p><span>Hinweistext zum Titel.</span></p></TextOutlTxt></OutlTxt></OutlineText></Description>
                  </Remark>
                  <PerfDescr ID="P1"><PerfNo>01</PerfNo><PerfLbl>Allgemeine Ausführung</PerfLbl>
                    <Description><OutlineText><OutlTxt><TextOutlTxt><p><span>Ausführungsbeschreibung.</span></p></TextOutlTxt></OutlTxt></OutlineText></Description>
                  </PerfDescr>
                  <Item ID="I1" RNoPart="0010">
                    <Qty>12.5</Qty><QU>m²</QU>
                    <Description><CompleteText>
                      <DetailTxt><p><span>Ausführlicher Positionstext.</span></p></DetailTxt>
                      <OutlineText><OutlTxt><TextOutlTxt><p><span>Wandbeschichtung</span></p></TextOutlTxt></OutlTxt></OutlineText>
                    </CompleteText></Description>
                  </Item>
                  <Item ID="I2" RNoPart="0020"><TextItem/><QU></QU>
                    <Description><OutlineText><OutlTxt><TextOutlTxt><p><span>Nur Text, keine Menge.</span></p></TextOutlTxt></OutlTxt></OutlineText></Description>
                  </Item>
                  <Item ID="I3" RNoPart="0030"><ALNGroupNo>1</ALNGroupNo><ALNSerNo>2</ALNSerNo><Qty>3</Qty><QU>St</QU>
                    <Description><OutlineText><OutlTxt><TextOutlTxt><p><span>Alternativposition</span></p></TextOutlTxt></OutlTxt></OutlineText></Description>
                  </Item>
                  <Item ID="I4" RNoPart="0040"><Provis>WithoutTotal</Provis><Qty>2</Qty><QU>St</QU>
                    <Description><OutlineText><OutlTxt><TextOutlTxt><p><span>Bedarfsposition</span></p></TextOutlTxt></OutlTxt></OutlineText></Description>
                  </Item>
                  <Item ID="I5" RNoPart="0050"><LumpSumItem>Yes</LumpSumItem><QU></QU>
                    <Description><OutlineText><OutlTxt><TextOutlTxt><p><span>Pauschalposition</span></p></TextOutlTxt></OutlTxt></OutlineText></Description>
                  </Item>
                </Itemlist>
              </BoQBody>
            </BoQCtgy>
          </BoQBody>
        </BoQCtgy>
      </BoQBody>
    </BoQ>
  </Award>
</GAEB>`;

test("parses GAEB DA XML 3.3 X83 hierarchy, text, quantity, and position types", () => {
  const result = parseGaebX83Xml(sampleX83);
  const { document, issues } = result;

  assert.equal(document.version, "3.3");
  assert.equal(document.schemaDate, "2021-05");
  assert.equal(document.phase, "83");
  assert.equal(document.projectName, "Laborgebäude");
  assert.equal(document.projectNumber, "RUB-42");
  assert.equal(document.currency, "EUR");
  assert.equal(document.openingDate, "2027-01-13");
  assert.deepEqual(issues, []);

  const heading = document.entries.find((entry) => entry.label === "Innenausbau");
  assert.ok(heading);
  assert.equal(heading.ordinalNumber, "01.04");
  const positions = document.entries.filter((entry) => entry.kind === "position");
  assert.equal(positions.length, 5);
  assert.equal(positions[0]?.ordinalNumber, "01.04.0010");
  assert.equal(positions[0]?.shortText, "Wandbeschichtung");
  assert.equal(positions[0]?.longText, "Ausführlicher Positionstext.");
  assert.equal(positions[0]?.quantity, 12.5);
  assert.equal(positions[0]?.unit, "m²");
  assert.equal(positions[1]?.positionType, "text");
  assert.equal(positions[1]?.quantity, null);
  assert.equal(positions[2]?.positionType, "alternative");
  assert.equal(positions[3]?.positionType, "provisional");
  assert.equal(positions[4]?.positionType, "lump_sum");
  assert.ok(document.entries.some((entry) => entry.kind === "remark"));
  assert.ok(document.entries.some((entry) => entry.kind === "performanceDescription"));
});

test("rejects non-X83 phases and other GAEB versions", () => {
  assert.throws(
    () => parseGaebX83Xml(sampleX83.replace("<DP>83</DP>", "<DP>84</DP>")),
    (error: unknown) => error instanceof GaebX83Error && /X83/.test(error.message),
  );
  assert.throws(
    () => parseGaebX83Xml(sampleX83.replace("<Version>3.3</Version>", "<Version>3.2</Version>")),
    (error: unknown) => error instanceof GaebX83Error && /Version 3.3/.test(error.message),
  );
  assert.throws(
    () => parseGaebX83Xml(sampleX83.replace("/DA83/3.3", "/DA84/3.3")),
    (error: unknown) => error instanceof GaebX83Error && /Phase X83/.test(error.message),
  );
});

test("accepts namespace-prefixed GAEB roots", () => {
  const prefixedRoot = sampleX83
    .replace(
      '<GAEB xmlns="http://www.gaeb.de/GAEB_DA_XML/DA83/3.3">',
      '<g:GAEB xmlns:g="http://www.gaeb.de/GAEB_DA_XML/DA83/3.3" xmlns="http://www.gaeb.de/GAEB_DA_XML/DA83/3.3">',
    )
    .replace("</GAEB>", "</g:GAEB>");
  assert.equal(parseGaebX83Xml(prefixedRoot).document.phase, "83");
});

test("rejects malformed XML and external entity declarations", () => {
  assert.throws(() => parseGaebX83Xml("<GAEB><Award></GAEB>"), GaebX83Error);
  assert.throws(
    () => parseGaebX83Xml(`<!DOCTYPE GAEB [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>${sampleX83}`),
    (error: unknown) => error instanceof GaebX83Error && /Entitäten oder DTDs/.test(error.message),
  );
});

test("returns blocking validation issues for missing ordinals and invalid quantities", () => {
  const malformedPosition = sampleX83
    .replace('ID="I1" RNoPart="0010"', 'ID="I1"')
    .replace("<Qty>12.5</Qty>", "<Qty>unbekannt</Qty>");
  const result = parseGaebX83Xml(malformedPosition);
  assert.ok(result.issues.some((issue) => issue.code === "missing_ordinal_number" && issue.severity === "error"));
  assert.ok(result.issues.some((issue) => issue.code === "invalid_quantity" && issue.severity === "error"));
});

test("parses the official BVBS GAEB 3.3 construction-execution X83 test file", async () => {
  const xml = await readFile(
    new URL("./fixtures/bvbs-gaeb-3-3-bauausfuehrung-v04-04-2024.x83", import.meta.url),
    "utf8",
  );
  const result = parseGaebX83Xml(xml);
  const headings = result.document.entries.filter((entry) => entry.kind === "heading");
  const positions = result.document.entries.filter((entry) => entry.kind === "position");

  assert.equal(result.document.version, "3.3");
  assert.equal(result.document.phase, "83");
  assert.ok(headings.length > 0, "certification fixture should contain LV titles");
  assert.ok(positions.length > 0, "certification fixture should contain positions");
  assert.equal(result.issues.filter((issue) => issue.severity === "error").length, 0);
  assert.ok(
    result.issues.some((issue) => issue.code === "duplicate_ordinal_number" && issue.severity === "warning"),
    "the certification fixture deliberately contains repeated ordinals",
  );
});

test("parses the Campuslabor test LV with its PSP/LBS-aligned hierarchy", async () => {
  const xml = await readFile(
    new URL("./fixtures/campuslabor-msproject-test-lv.x83", import.meta.url),
    "utf8",
  );
  const result = parseGaebX83Xml(xml);
  const headings = result.document.entries.filter((entry) => entry.kind === "heading");
  const positions = result.document.entries.filter((entry) => entry.kind === "position");

  assert.equal(result.document.version, "3.3");
  assert.equal(result.document.phase, "83");
  assert.equal(result.document.projectName, "Musterprojekt – Campuslabor");
  assert.equal(result.document.projectNumber, "DEMO-01");
  assert.equal(result.document.constructionStartDate, "2027-02-01");
  assert.equal(result.document.constructionFinishDate, "2027-05-19");
  assert.ok(headings.some((entry) => entry.label.includes("Erdgeschoss")));
  assert.ok(headings.some((entry) => entry.label.includes("1. Obergeschoss")));
  assert.ok(headings.some((entry) => entry.label.includes("2. Obergeschoss")));
  assert.equal(positions.length, 24);
  assert.ok(positions.some((entry) => entry.shortText?.includes("Vorgang 2.5")));
  assert.ok(positions.some((entry) => entry.shortText?.includes("Vorgang 11.5")));
  assert.ok(positions.some((entry) => entry.shortText?.includes("Vorgang 19.5")));
  assert.equal(result.issues.filter((issue) => issue.severity === "error").length, 0);
});
