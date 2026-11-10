import assert from "node:assert/strict";
import test from "node:test";
import { parseMsProjectXml } from "./ms-project-xml.ts";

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
  `));

  assert.deepEqual(parsed.tasks[4].predecessorRelationships, [
    { predecessorUid: "1", relationshipType: "FinishToFinish", lag: null },
    { predecessorUid: "2", relationshipType: "FinishToStart", lag: null },
    { predecessorUid: "3", relationshipType: "StartToFinish", lag: null },
    { predecessorUid: "4", relationshipType: "StartToStart", lag: null },
  ]);
});

test("MS-Project-LinkLag wird unabhängig vom LagFormat als ISO-Dauer importiert", () => {
  const parsed = parseMsProjectXml(projectXml(`
    <PredecessorLink><PredecessorUID>1</PredecessorUID><Type>1</Type><LinkLag>4800</LinkLag><LagFormat>7</LagFormat></PredecessorLink>
    <PredecessorLink><PredecessorUID>2</PredecessorUID><Type>1</Type><LinkLag>-600</LinkLag><LagFormat>5</LagFormat></PredecessorLink>
    <PredecessorLink><PredecessorUID>3</PredecessorUID><Type>1</Type><LinkLag>0</LinkLag><LagFormat>7</LagFormat></PredecessorLink>
    <PredecessorLink><PredecessorUID>4</PredecessorUID><Type>1</Type></PredecessorLink>
  `));

  assert.deepEqual(parsed.tasks[4].predecessorRelationships, [
    { predecessorUid: "1", relationshipType: "FinishToStart", lag: "PT8H" },
    { predecessorUid: "2", relationshipType: "FinishToStart", lag: "-PT1H" },
    { predecessorUid: "3", relationshipType: "FinishToStart", lag: null },
    { predecessorUid: "4", relationshipType: "FinishToStart", lag: null },
  ]);
});
