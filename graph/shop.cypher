// Voices arrive as raw words from customers, so they carry no topic link.
CALL (*) {
  UNWIND $facts AS item
  MERGE (f:Fact {id: item.id})
  SET f.text = item.text
  FOREACH (name IN item.topics |
    MERGE (t:Topic {name: name})
    MERGE (f)-[:ABOUT]->(t))
}
CALL (*) {
  UNWIND $voices AS item
  MERGE (v:Voice {id: item.id})
  SET v.text = item.text
  WITH v, item CALL db.create.setNodeVectorProperty(v, 'embedding', item.embedding)
}
UNWIND $topics AS item
MATCH (t:Topic {name: item.name})
CALL db.create.setNodeVectorProperty(t, 'embedding', item.embedding)
