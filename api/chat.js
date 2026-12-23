// Vercel serverless function: runs on Vercel's server, never in the browser.
// The browser sends the conversation to /api/chat, this function adds the
// secret API key, asks OpenAI, and sends back only the answer (+ sources).
import OpenAI from "openai"

// OPENAI_API_KEY has no "VITE_" in front, so it never reaches the browser
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

// How the AI should answer, per language. Kept here on the server so
// nobody can change these instructions from the browser.
const instructions = {
    en: "Answer briefly, in a few sentences at most. Always answer in English. Do not use markdown formatting.",
    es: "Responde de forma breve, en pocas oraciones como máximo. Responde siempre en español. No uses formato markdown."
}

// Limits, because anyone who finds this URL can call it (and you pay)
const MAX_MESSAGES = 4          // first question + answer + follow-up (+ 1 spare)
const MAX_MESSAGE_LENGTH = 1000 // characters per message
const MAX_SOURCES = 5           // links shown under a web answer

// Answer length: web answers get more room for what they found
const TOKENS_NORMAL = 150
const TOKENS_WEB = 300

export async function POST(request) {
    let body
    try {
        body = await request.json()
    } catch {
        return Response.json({ error: "Invalid request." }, { status: 400 })
    }

    const { messages, lang, webSearch } = body

    // Check the conversation looks right before spending money on it
    const isValid =
        Array.isArray(messages) &&
        messages.length > 0 &&
        messages.length <= MAX_MESSAGES &&
        messages.every((m) =>
            (m.role === "user" || m.role === "assistant") &&
            typeof m.content === "string" &&
            m.content.length <= MAX_MESSAGE_LENGTH
        )

    if (!isValid) {
        return Response.json({ error: "Invalid conversation." }, { status: 400 })
    }

    const useWeb = webSearch === true

    try {
        const response = await openai.responses.create({
            model: "gpt-6-luna",
            instructions: instructions[lang] || instructions.en,
            // copy only role and content, ignore anything else sent
            input: messages.map((m) => ({ role: m.role, content: m.content })),
            reasoning: { effort: "none" }, // skip hidden "thinking" so tokens go to the answer
            max_output_tokens: useWeb ? TOKENS_WEB : TOKENS_NORMAL,

            // Only when the user turned on "Web": force one web search
            ...(useWeb && {
                tools: [{ type: "web_search" }],
                tool_choice: "required",
                include: ["web_search_call.action.sources"] // list of pages it searched
            })
        })

        const { answer, sources } = cleanAnswer(response)
        return Response.json({ answer, sources })
    } catch (err) {
        console.error("OpenAI error:", err) // shows in Vercel's logs
        return Response.json({ error: "The AI could not answer right now." }, { status: 500 })
    }
}

// The model puts links inside the text, like "([axios.com](https://...))",
// and sometimes **bold** marks. Our page shows plain text, so we take those
// out of the answer and return the links separately as "sources".
function cleanAnswer(response) {
    const message = response.output.find((item) => item.type === "message")
    const part = message?.content.find((c) => c.type === "output_text")
    if (!part) return { answer: response.output_text || "", sources: [] }

    // Positions count characters the way Array.from() does (emoji-safe)
    let chars = Array.from(part.text)
    const citations = (part.annotations || []).filter((a) => a.type === "url_citation")

    // Cut out cited link text, starting from the end so positions stay right
    const sorted = [...citations].sort((a, b) => b.start_index - a.start_index)
    for (const c of sorted) {
        chars.splice(c.start_index, c.end_index - c.start_index)
    }

    const answer = chars.join("")
        .replace(/\*\*/g, "")           // remove **bold** marks
        .replace(/\(\s*\)/g, "")        // remove empty "()" left behind
        .replace(/[ \t]+([.,;:!?])/g, "$1") // no space before punctuation
        .replace(/[ \t]{2,}/g, " ")
        .trim()

    // Sources: the links it cited, or else the pages its search found
    let sources = citations.map((c) => ({ url: c.url, title: c.title }))
    if (sources.length === 0) {
        const search = response.output.find((item) => item.type === "web_search_call")
        sources = (search?.action?.sources || []).map((s) => ({ url: s.url }))
    }

    // Keep only real web links, no duplicates, at most MAX_SOURCES
    const seen = new Set()
    sources = sources.filter((s) => {
        if (!/^https?:\/\//.test(s.url) || seen.has(s.url)) return false
        seen.add(s.url)
        return true
    }).slice(0, MAX_SOURCES)

    return { answer, sources }
}
