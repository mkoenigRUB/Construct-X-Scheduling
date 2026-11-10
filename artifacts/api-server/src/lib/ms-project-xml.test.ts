import assert from "node:assert/strict";
import test from "node:test";
import { parseMsProjectXml } from "./ms-project-xml.ts";
import { constructXTaskIri, withConstructXTaskIris } from "./construct-x-task-iri.ts";

function projectXml(predecessorLinks: string): string {
  return `<Project>
    <Name>Beispielplan</Name>
    <Tasks>
      <Task><UID>1</UID><ID>1</ID><Name>Vorgänger 1</Name></Task>
      <Task><UID>2</UID><ID>2</ID><Name>Vorgänger 2</Name></Task>
      <Task><UID>3</UID><ID>3</ID><Name>Vorgänger 3</Name></Task>
      <Task><UID>4</UID><ID>4</ID><Name>Vorgänger 4</Name></Task>
      <Task>
        <UID>5</UID><ID>5</ID><Name>Nachfolger</Name>
        ${predecessorLinks}
      </Task>
    </Tasks>
  </Project>`;
}

test("MS-Project-Vorgängerbeziehungen übernehmen alle vier Beziehungstypen", () => {
  const parsed = parseMsProjectXml(projectXml(`
    <PredecessorLink><PredecessorUID>1</PredecessorUID><Type>0</Type></PredecessorLink>
    <PredecessorLink><PredecessorUID>2</PredecessorUID><Type>1</Type></PredecessorLink>
    <PredecessorLink><PredecessorUID>3</PredecessorUID><Type>2</Type></PredecessorLink>
    <PredecessorLink><PredecessorUID>4</PredecessorUID><Type>3</Type></PredecessorLink>
  `), "test-project");

  assert.equal(parsed.tasks[0].iri, constructXTaskIri("test-project", "1"));
  assert.equal(
    parsed.tasks[0].iri,
    "https://www.construct-x.org/id/project/test-project/activity/1",
  );
  assert.deepEqual(parsed.tasks[4].predecessorRelationships, [
    { predecessorUid: "1", relationshipType: "FinishToFinish", lag: null },
    { predecessorUid: "2", relationshipType: "FinishToStart", lag: null },
    { predecessorUid: "3", relationshipType: "StartToFinish", lag: null },
    { predecessorUid: "4", relationshipType: "StartToStart", lag: null },
  ]);
});

test("bestehende Vorgänge erhalten stabile IRIs; gespeicherte IRIs bleiben unverändert", () => {
  const iri = "https://data.construct-x.example/project/project-1/activity/saved";
  const result = withConstructXTaskIris("project-1", [
    { uid: "legacy-1", id: "1" },
    { uid: "legacy-2", id: "2", iri: null },
    { uid: "saved", id: "3", iri },
  ]);

  assert.deepEqual(result, [
    { uid: "legacy-1", id: "1", iri: constructXTaskIri("project-1", "legacy-1") },
    { uid: "legacy-2", id: "2", iri: constructXTaskIri("project-1", "legacy-2") },
    { uid: "saved", id: "3", iri },
  ]);
  assert.deepEqual(withConstructXTaskIris("project-1", result), result);
});

test("MS-Project-LinkLag wird unabhängig vom LagFormat als ISO-Dauer importiert", () => {
  const parsed = parseMsProjectXml(projectXml(`
    <PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>4800</LinkLag><LagFormat>7</LagFormat></PredecessorLink>
    <PredecessorLink><PredecessorUID>2</PredecessorUID><Type>1</Type><LinkLag>-600</LinkLag><LagFormat>5</LagFormat></PredecessorLink>
    <PredecessorLink><PredecessorUID>3</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink>
    <PredecessorLink><PredecessorUID>4</PredecessorUID><Type>1</Type></PredecessorLink>
  `), "test-project");

  assert.deepEqual(parsed.tasks[4].predecessorRelationships, [
    { predecessorUid: "1", relationshipType: "FinishToStart", lag: "PT8H" },
    { predecessorUid: "2", relationshipType: "FinishToStart", lag: "-PT1H" },
    { predecessorUid: "3", relationshipType: "FinishToStart", lag: null },
    { predecessorUid: "4", relationshipType: "FinishToStart", lag: null },
  ]);
});
