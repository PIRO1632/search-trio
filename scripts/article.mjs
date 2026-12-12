import { createArticle } from '../server/article.ts'

const { article, steps } = await createArticle(process.argv[2] ?? 'puncture')
for (const step of steps) console.error(`${step.name}: ${step.model} ${(step.ms / 1000).toFixed(1)}秒`)
for (const section of article.sections)
  console.error(`「${section.heading}」の根拠: ${section.sources.join('、') || 'なし'}`)
console.log(`# ${article.title}\n\n${article.body}`)
