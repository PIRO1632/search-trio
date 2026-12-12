UNWIND $inputs AS item
MERGE (c:Campaign {name: item.ad})
MERGE (q:Query {id: item.id})
SET q.text = item.query, q.intent = item.intent
MERGE (p:Page {title: item.page})
MERGE (c)-[t:TRIGGERED]->(q)
SET t.clicks = item.ad_clicks, t.cost = item.ad_cost_jpy, t.leads = item.ad_inquiries
MERGE (q)-[l:LANDS_ON]->(p)
SET l.impressions = item.organic_impressions, l.clicks = item.organic_clicks
FOREACH (known IN item.sections |
  MERGE (s:Topic {name: known})
  MERGE (p)-[:COVERS]->(s))
FOREACH (i IN range(0, size(item.needs)-1) |
  MERGE (s:Topic {name: item.needs[i]})
  MERGE (q)-[n:NEEDS]->(s)
  SET n.position = i)
