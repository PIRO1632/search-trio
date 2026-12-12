MATCH (q:Query {id: $queryId})-[n:NEEDS]->(topic:Topic)
MATCH (q)-[:LANDS_ON]->(page:Page)
// Links say which topics matter; meaning finds the customer words nobody has labelled.
CALL (topic) {
  CALL db.index.vector.queryNodes('voice_embedding', 1, topic.embedding) YIELD node, score
  RETURN {id: node.id, text: node.text, score: score} AS voice
}
WITH q, n, topic, page, voice ORDER BY n.position
RETURN topic.name AS topic,
       NOT (page)-[:COVERS]->(topic) AS missing,
       [(topic)<-[:ABOUT]-(f:Fact) | {id: f.id, text: f.text}] AS facts,
       voice,
       [(topic)<-[:COVERS]-(other:Page) WHERE other <> page | other.title] AS related
