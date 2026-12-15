import { useEffect, useRef, useState } from 'react'
import { izApi } from './api'
import { Mic, MicOff, Send, Volume2, VolumeX, X, Bot } from 'lucide-react'

type Message = { role: 'user' | 'assistant'; content: string }

export function AssistantWidget() {
  const [open, setOpen] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const [waking, setWaking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const recognitionRef = useRef<any>(null)
  const finalTranscriptRef = useRef('')
  const listRef = useRef<HTMLDivElement>(null)
  const greetedRef = useRef(false)

  const speechSupported =
    typeof window !== 'undefined' &&
    ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window)
  const synthSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [messages, busy])

  useEffect(() => {
    if (!open || greetedRef.current) return
    greetedRef.current = true
    const greeting = "Bonjour, je suis l'assistant de la gestion des bus. Comment puis-je vous aider ?"
    setMessages([{ role: 'assistant', content: greeting }])
    speak(greeting)
  }, [open])

  function speak(text: string) {
    if (!voiceEnabled || !synthSupported) return
    window.speechSynthesis.cancel()
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'fr-FR'
    window.speechSynthesis.speak(utterance)
  }

  function startListening() {
    if (!speechSupported) {
      setError("La reconnaissance vocale n'est pas disponible sur ce navigateur.")
      return
    }
    const SR: any =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    const rec = new SR()
    rec.lang = 'fr-FR'
    rec.interimResults = true
    rec.continuous = false
    finalTranscriptRef.current = ''
    rec.onresult = (event: any) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript
        if (event.results[i].isFinal) finalTranscriptRef.current += transcript
        else interim += transcript
      }
      setInput((finalTranscriptRef.current + interim).trim())
    }
    rec.onend = () => {
      setListening(false)
      const text = finalTranscriptRef.current.trim()
      if (text) send(text)
    }
    rec.onerror = (event: any) => {
      setListening(false)
      setError(`Micro : ${event?.error ?? 'erreur'}`)
    }
    recognitionRef.current = rec
    rec.start()
    setListening(true)
    setError(null)
  }

  function stopListening() {
    recognitionRef.current?.stop()
    setListening(false)
  }

  async function send(text: string) {
    const trimmed = text.trim()
    if (!trimmed || busy) return
    const next: Message[] = [...messages, { role: 'user', content: trimmed }]
    setMessages(next)
    setInput('')
    setBusy(true)
    setWaking(false)
    setError(null)
    const wakingTimer = setTimeout(() => setWaking(true), 3000)
    try {
      const result = await izApi.assistant(next)
      const reply = result.reply
      setMessages([...next, { role: 'assistant', content: reply }])
      speak(reply)
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Erreur inconnue'
      setError(message)
    } finally {
      clearTimeout(wakingTimer)
      setWaking(false)
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Ouvrir l'assistant"
        onClick={() => setOpen(true)}
        style={{
          position: 'fixed',
          right: 18,
          bottom: 18,
          width: 56,
          height: 56,
          borderRadius: '50%',
          border: 'none',
          background: 'rgb(34 120 74)',
          color: '#fff',
          boxShadow: '0 8px 24px rgba(0,0,0,.25)',
          cursor: 'pointer',
          display: 'grid',
          placeItems: 'center',
          zIndex: 1000,
        }}
      >
        <Bot size={26} />
      </button>
    )
  }

  return (
    <div
      style={{
        position: 'fixed',
        right: 18,
        bottom: 18,
        width: 360,
        maxWidth: 'calc(100vw - 36px)',
        height: 520,
        maxHeight: 'calc(100vh - 36px)',
        background: '#fff',
        borderRadius: 16,
        boxShadow: '0 12px 40px rgba(0,0,0,.25)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        zIndex: 1000,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 14px',
          background: 'rgb(34 120 74)',
          color: '#fff',
        }}
      >
        <strong>Assistant bus</strong>
        <div style={{ display: 'flex', gap: 8 }}>
          {synthSupported && (
            <button
              type="button"
              aria-label={voiceEnabled ? 'Désactiver la voix' : 'Activer la voix'}
              onClick={() => setVoiceEnabled((v) => !v)}
              style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}
            >
              {voiceEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
          )}
          <button
            type="button"
            aria-label="Fermer"
            onClick={() => setOpen(false)}
            style={{ background: 'transparent', border: 'none', color: '#fff', cursor: 'pointer' }}
          >
            <X size={18} />
          </button>
        </div>
      </div>

      <div
        ref={listRef}
        style={{ flex: 1, overflowY: 'auto', padding: 12, background: '#f7f7f7' }}
      >
        {messages.length === 0 && (
          <p style={{ color: '#666', fontSize: 13, margin: 0 }}>
            Posez une question à l'assistant (texte ou micro). Offre gratuite :
            réponses limitées et quotas journaliers.
          </p>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            style={{
              margin: '8px 0',
              display: 'flex',
              justifyContent: m.role === 'user' ? 'flex-end' : 'flex-start',
            }}
          >
            <div
              style={{
                maxWidth: '85%',
                padding: '8px 12px',
                borderRadius: 12,
                background: m.role === 'user' ? 'rgb(34 120 74)' : '#fff',
                color: m.role === 'user' ? '#fff' : '#222',
                fontSize: 14,
                whiteSpace: 'pre-wrap',
              }}
            >
              {m.content}
            </div>
          </div>
        ))}
        {busy && (
          <div style={{ color: '#666', fontSize: 13, margin: '8px 0' }}>
            {waking ? 'Le serveur se réveille, patientez…' : 'Assistant réfléchit…'}
          </div>
        )}
        {error && (
          <div style={{ color: '#b00020', fontSize: 13, margin: '8px 0' }}>{error}</div>
        )}
      </div>

      <div style={{ display: 'flex', gap: 8, padding: 10, borderTop: '1px solid #eee' }}>
        {speechSupported && (
          <button
            type="button"
            aria-label={listening ? 'Arrêter' : 'Parler'}
            onClick={listening ? stopListening : startListening}
            disabled={busy}
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              border: '1px solid #ddd',
              background: listening ? '#ffe5e5' : '#fff',
              cursor: busy ? 'not-allowed' : 'pointer',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            {listening ? <MicOff size={18} color="#b00020" /> : <Mic size={18} />}
          </button>
        )}
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') send(input)
          }}
          placeholder="Votre question…"
          style={{
            flex: 1,
            border: '1px solid #ddd',
            borderRadius: 10,
            padding: '0 12px',
            fontSize: 14,
          }}
        />
        <button
          type="button"
          aria-label="Envoyer"
          onClick={() => send(input)}
          disabled={busy || !input.trim()}
          style={{
            width: 40,
            height: 40,
            borderRadius: 10,
            border: 'none',
            background: 'rgb(34 120 74)',
            color: '#fff',
            cursor: busy || !input.trim() ? 'not-allowed' : 'pointer',
            display: 'grid',
            placeItems: 'center',
            flexShrink: 0,
          }}
        >
          <Send size={18} />
        </button>
      </div>
    </div>
  )
}
