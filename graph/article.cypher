MATCH (q:Query {id: $queryId})
CREATE (a:Article {id: $article.id, title: $article.title, body: $article.body, createdAt: datetime()})
CREATE (a)-[:FOR]->(q)
WITH a
CALL (a) {
  UNWIND $steps AS step
  CREATE (a)-[:MADE_BY {position: step.position}]->
         (:Step {agent: step.agent, name: step.name, model: step.model, ms: step.ms, output: step.output})
}
CALL (a) {
  UNWIND range(0, size($article.sections) - 1) AS i
  WITH a, i, $article.sections[i] AS item
  CREATE (a)-[:HAS {position: i}]->(s:Section {heading: item.heading, text: item.text})
  WITH s, item
  UNWIND item.sources AS sourceId
  MATCH (source:Fact|Voice {id: sourceId})
  CREATE (s)-[:BASED_ON]->(source)
}
