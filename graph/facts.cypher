// 試しに作った記事が同じ検索語に何本もあるため、検索語ごとに最新の1本だけを数える
CALL () {
  MATCH (q:Query)<-[:FOR]-(a:Article)
  WITH q, a ORDER BY a.createdAt DESC
  WITH q, head(collect(a)) AS newest
  RETURN collect(newest) AS latest
}
MATCH (f:Fact)
OPTIONAL MATCH (f)<-[:BASED_ON]-(s:Section)<-[:HAS]-(a:Article) WHERE a IN latest
RETURN f.id AS id, f.text AS text, [(f)-[:ABOUT]->(t:Topic) | t.name] AS topics, count(DISTINCT a) AS articles, count(DISTINCT s) AS sections
ORDER BY toInteger(substring(f.id, 1))
