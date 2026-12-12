UNWIND $inputs AS item
MERGE (c:Campaign {name: item.ad})
CREATE (c)-[:TRIGGERED {clicks: item.ad_clicks, cost: item.ad_cost_jpy, leads: item.ad_inquiries}]->
       (q:Query {text: item.query, id: item.id, intent: item.intent})
CREATE (q)-[:LANDS_ON {impressions: item.organic_impressions, clicks: item.organic_clicks}]->
       (p:Page {title: item.page})
FOREACH (known IN item.sections |
  MERGE (s:Topic {name: known})
  MERGE (p)-[:COVERS]->(s))
FOREACH (i IN range(0, size(item.needs)-1) |
  MERGE (s:Topic {name: item.needs[i]})
  CREATE (q)-[:NEEDS {position: i}]->(s))
