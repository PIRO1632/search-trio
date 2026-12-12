// Which topics does the searcher need but the current landing page omit?
MATCH (c:Campaign)-[a:TRIGGERED]->(q:Query)-[o:LANDS_ON]->(p:Page)
OPTIONAL MATCH (q)-[r:NEEDS]->(topic:Topic)
WHERE NOT (p)-[:COVERS]->(topic)
WITH c, a, q, o, p, topic, r ORDER BY r.position
WITH c, a, q, o, p, collect(topic.name) AS missing,
     CASE WHEN o.impressions > 0 THEN 100.0 * o.clicks / o.impressions END AS ctr
RETURN q.id AS id, q.text AS query, q.intent AS intent, c.name AS campaign,
       a.leads AS leads, a.clicks AS paid, a.cost AS cost,
       p.title AS page, o.impressions AS impressions, o.clicks AS organic,
       ctr, missing,
       CASE WHEN a.leads > 0 AND ctr < 5 AND size(missing) > 0 THEN 'article'
            WHEN ctr >= 5 AND a.leads > 0 THEN 'ad'
            ELSE 'review' END AS action
ORDER BY CASE action WHEN 'article' THEN 1 WHEN 'ad' THEN 2 ELSE 3 END, leads DESC, ctr, id
