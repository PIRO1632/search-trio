MATCH (f:Fact {id: $id})
CALL (f) {
  MATCH (q:Query)<-[:FOR]-(a:Article)
  WITH f, q, a ORDER BY a.createdAt DESC
  WITH f, q, head(collect(a)) AS a
  MATCH (a)-[has:HAS]->(s:Section)-[:BASED_ON]->(f)
  WITH q, a, s, has ORDER BY has.position
  WITH q, a, collect({heading: s.heading, text: s.text}) AS sections
  ORDER BY q.text
  RETURN collect({id: a.id, title: a.title, query: q.text, sections: sections}) AS articles
}
RETURN f.id AS id, f.text AS text, [(f)-[:ABOUT]->(t:Topic) | t.name] AS topics, articles
