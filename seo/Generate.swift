import Foundation
import FoundationModels

struct Insight: Decodable {
    let id, query, page, intent: String
    let missing: [String]
}

struct Section: Codable { let heading, text: String }
struct Article: Codable { let title, intro: String; let sections: [Section] }

// Optional authoring tool for a Mac with Apple Intelligence. No inference server.
@main struct Generate {
    static func main() async {
        do { try await generate() }
        catch { print("Generation failed: \(error)"); exit(1) }
    }

    static func generate() async throws {
        let model = SystemLanguageModel.default
        guard case .available = model.availability else {
            print("Apple Intelligence is unavailable. Use the reviewed copy in seo/articles.json.")
            exit(1)
        }
        let inputs = try JSONDecoder().decode([Insight].self, from: Data(contentsOf: URL(fileURLWithPath: "graph/results.json")))
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        var drafts: [String: Article] = [:]
        for row in inputs {
            func ask(_ question: String) async throws -> String {
                let session = LanguageModelSession(model: model, instructions: """
                あなたは街の自転車店のブログ編集者です。地域のお客様へ、丁寧な日本語で実用的な記事を書きます。
                架空の料金、時間、対応範囲、店名、連絡先、実績は書かず、確認方法を具体的に示します。
                整備の操作や故障診断は書かず、自転車店への相談に絞ります。見出しに番号や記号は付けません。
                検索順位、広告やマーケティングに関する記述は避けます。箇条書きやMarkdownは使わないでください。
                """)
                let prompt = "検索語「\(row.query)」。読者の目的「\(row.intent)」。\(question) 指示への返事や前置きは不要です。"
                let reply = try await session.respond(to: prompt, options: GenerationOptions(temperature: 0.45, maximumResponseTokens: 240))
                return reply.content.trimmingCharacters(in: .whitespacesAndNewlines)
            }
            let title = try await ask("検索語を自然に含めた具体的な記事タイトルを1つだけ。")
            let intro = try await ask("身近な場面から始め、結論を先に伝える導入文を2文だけ。")
            var sections: [Section] = []
            for topic in row.missing {
                let text = try await ask("記事内の「\(topic)」についてだけ、具体的な質問例を含めて3文の段落にしてください。見出しは不要です。")
                sections.append(Section(heading: topic, text: text))
            }
            print("Generated", row.id)
            drafts[row.id] = Article(title: title, intro: intro, sections: sections)
        }
        // Keep machine output separate until a human reviews it.
        try FileManager.default.createDirectory(atPath: "build", withIntermediateDirectories: true)
        try encoder.encode(drafts).write(to: URL(fileURLWithPath: "build/candidates.json"), options: .atomic)
    }
}
