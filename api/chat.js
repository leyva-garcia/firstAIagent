// Vercel serverless function: runs on Vercel's server, never in the browser.
// The browser sends the conversation to /api/chat, this function adds the
// secret API key, asks OpenAI, and sends back only the answer.
import OpenAI from "openai"

// OPENAI_API_KEY has no "VITE_" in front, so it never reaches the browser
const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

// How the AI should answer, per language. Kept here on the server so
// nobody can change these instructions from the browser.
const instructions = {
    en: "Answer briefly, in a few sentences at most. Always answer in English.",
    es: "Responde de forma breve, en pocas oraciones como máximo. Responde siempre en español."
}

// Limits, because anyone who finds this URL can call it (and you pay)
const MAX_MESSAGES = 4         // first question + answer + follow-up (+ 1 spare)
const MAX_MESSAGE_LENGTH = 1000 // characters per message

export async function POST(request) {
    let body
    try {
        body = await request.json()
    } catch {
        return Response.json({ error: "Invalid request." }, { status: 400 })
    }

    const { messages, lang } = body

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

    try {
        const response = await openai.chat.completions.create({
            model: "gpt-6-luna",
            messages: [
                { role: "system", content: instructions[lang] || instructions.en },
                // copy only role and content, ignore anything else sent
                ...messages.map((m) => ({ role: m.role, content: m.content }))
            ],
            reasoning_effort: "none", // skip hidden "thinking" so all tokens go to the answer
            max_completion_tokens: 150
        })

        return Response.json({ answer: response.choices[0].message.content })
    } catch (err) {
        console.error("OpenAI error:", err) // shows in Vercel's logs
        return Response.json({ error: "The AI could not answer right now." }, { status: 500 })
    }
}
