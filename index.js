import OpenAI from "openai"

const openai = new OpenAI({
    apiKey: import.meta.env.VITE_OPENAI_API_KEY,
    dangerouslyAllowBrowser: true
})

// Grab the elements from the page
const form = document.getElementById("prompt-form")
const input = document.getElementById("prompt-input")
const button = document.getElementById("submit-btn")
const clearButton = document.getElementById("clear-btn")
const langButton = document.getElementById("lang-btn")
const titleEl = document.getElementById("title")
const chatEl = document.getElementById("chat")

// All the text on the page, in both languages.
// "instructions" is the system message that tells the AI how to answer.
const texts = {
    en: {
        title: "Ask the AI",
        placeholder: "Type your question...",
        send: "Send",
        clear: "Clear",
        thinking: "Thinking...",
        error: "Something went wrong: ",
        memoryCleared: "Memory cleared. Your next question starts a new conversation.",
        switchTo: "Español", // the button shows the OTHER language
        instructions: "Answer briefly, in a few sentences at most. Always answer in English."
    },
    es: {
        title: "Pregúntale a la IA",
        placeholder: "Escribe tu pregunta...",
        send: "Enviar",
        clear: "Borrar",
        thinking: "Pensando...",
        error: "Algo salió mal: ",
        memoryCleared: "Memoria borrada. Tu próxima pregunta inicia una nueva conversación.",
        switchTo: "English",
        instructions: "Responde de forma breve, en pocas oraciones como máximo. Responde siempre en español."
    }
}

// Remember the chosen language even after closing the app
let lang = localStorage.getItem("lang") || "en"

// The AI's "memory": everything in this array is sent with each request
const systemMessage = { role: "system", content: texts[lang].instructions }
let messages = [systemMessage]

// How many questions have been answered in the current conversation.
// After 2 (the first question + one follow-up), the memory is reset.
const MAX_QUESTIONS = 2
let questionCount = 0

// Put the current language's text on the page
function applyLanguage() {
    const t = texts[lang]
    document.documentElement.lang = lang
    document.title = t.title
    titleEl.textContent = t.title
    input.placeholder = t.placeholder
    button.textContent = t.send
    clearButton.textContent = t.clear
    langButton.textContent = t.switchTo
    // Changing this also changes it inside "messages", so the next
    // answer comes in the new language, even in the middle of a chat
    systemMessage.content = t.instructions
}

// Forget the conversation and empty the chat on the page
function resetConversation() {
    messages = [systemMessage]
    questionCount = 0
    chatEl.innerHTML = ""
}

// Add one message bubble to the chat and return it
function addToChat(className, text) {
    const div = document.createElement("div")
    div.className = "message " + className
    div.textContent = text
    chatEl.appendChild(div)
    div.scrollIntoView({ behavior: "smooth", block: "end" }) // keep the newest message visible on phones
    return div
}

applyLanguage()

// Runs when the user presses "Español" / "English"
langButton.addEventListener("click", () => {
    lang = lang === "en" ? "es" : "en"
    localStorage.setItem("lang", lang)
    applyLanguage()
})

// Runs when the user presses "Clear"
clearButton.addEventListener("click", () => {
    input.value = ""
    resetConversation()
    input.focus() // put the cursor back in the input
})

// Runs when the user presses "Send" (or hits Enter)
form.addEventListener("submit", async (event) => {
    event.preventDefault() // stop the page from reloading

    const prompt = input.value.trim()
    if (!prompt) return

    // The last conversation already had its follow-up, so start a new one
    if (questionCount === MAX_QUESTIONS) {
        resetConversation()
    }

    const t = texts[lang]
    input.value = ""
    button.disabled = true

    addToChat("user", prompt)
    messages.push({ role: "user", content: prompt })
    const answerEl = addToChat("assistant", t.thinking)

    try {
        const response = await openai.chat.completions.create({
            model: "gpt-6-luna",
            messages: messages, // the whole conversation so far
            reasoning_effort: "none", // skip hidden "thinking" so all tokens go to the answer
            max_completion_tokens: 150
        })

        const answer = response.choices[0].message.content
        answerEl.textContent = answer
        messages.push({ role: "assistant", content: answer })
        questionCount++

        if (questionCount === MAX_QUESTIONS) {
            addToChat("note", t.memoryCleared)
        }
    } catch (err) {
        answerEl.textContent = t.error + err.message
        messages.pop() // forget the question that failed, so you can try it again
    } finally {
        button.disabled = false
        input.focus()
    }
})

// PWA: register the service worker. Only in the built app (npm run build),
// because during "npm run dev" it would cache files and hide your changes.
if ("serviceWorker" in navigator && import.meta.env.PROD) {
    navigator.serviceWorker.register("/sw.js")
}
