'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { GraduationCap, Mail, KeyRound, AlertCircle, CheckCircle2, Clock, Copy, ArrowLeft } from 'lucide-react'
import { tx, useLang } from '@/lib/i18n'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Alert, AlertDescription } from '@/components/ui/alert'

const STORE_KEY = 'mx-pw-reset'

type Mode = 'request' | 'check'
type Result =
  | { kind: 'sent'; code: string }
  | { kind: 'pending' }
  | { kind: 'rejected'; reason: string | null }
  | { kind: 'approved'; password: string }

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(tx(json?.error || 'Xatolik yuz berdi'))
  return json
}

export default function ForgotPasswordPage() {
  useLang()
  const [mode, setMode] = useState<Mode>('request')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [copied, setCopied] = useState(false)

  // oldin yuborilgan so'rov bo'lsa — holatni tekshirish oynasini ochamiz
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null')
      if (saved?.email && saved?.code) {
        setEmail(saved.email)
        setCode(saved.code)
        setMode('check')
      }
    } catch {
      // ignore
    }
  }, [])

  const switchMode = (m: Mode) => {
    setMode(m)
    setError('')
    setResult(null)
  }

  const sendRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await post('/api/password-reset', { email: email.trim(), note: note.trim() })
      localStorage.setItem(STORE_KEY, JSON.stringify({ email: email.trim().toLowerCase(), code: res.code }))
      setCode(res.code)
      setResult({ kind: 'sent', code: res.code })
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const checkStatus = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await post('/api/password-reset/status', { email: email.trim(), code: code.trim() })
      if (res.status === 'approved') {
        localStorage.removeItem(STORE_KEY)
        setResult({ kind: 'approved', password: res.password })
      } else if (res.status === 'rejected') {
        localStorage.removeItem(STORE_KEY)
        setResult({ kind: 'rejected', reason: res.reason })
      } else {
        setResult({ kind: 'pending' })
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const copy = (text: string) => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary/5 to-primary/10 p-4">
      <Card className="w-full max-w-md shadow-lg">
        <div className="p-8">
          <div className="flex items-center justify-center gap-2 mb-6">
            <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
              <GraduationCap className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-2xl font-bold">MX SUITE</h1>
          </div>

          <h2 className="text-lg font-semibold text-center">{tx('Parolni tiklash')}</h2>
          <p className="text-center text-sm text-muted-foreground mt-1 mb-6">
            {tx('Yangi parolni Direktor yoki CTO tasdiqlagandan keyin olasiz.')}
          </p>

          <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 mb-6 text-sm">
            <button
              type="button"
              className={`rounded-lg py-2 ${mode === 'request' ? 'bg-background shadow-sm font-medium' : 'text-muted-foreground'}`}
              onClick={() => switchMode('request')}
            >
              {tx('1. So‘rov yuborish')}
            </button>
            <button
              type="button"
              className={`rounded-lg py-2 ${mode === 'check' ? 'bg-background shadow-sm font-medium' : 'text-muted-foreground'}`}
              onClick={() => switchMode('check')}
            >
              {tx('2. Yangi parolni olish')}
            </button>
          </div>

          {error && (
            <Alert className="mb-4 border-destructive/50 bg-destructive/10">
              <AlertCircle className="w-4 h-4 text-destructive" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {/* ===== natijalar ===== */}
          {result?.kind === 'sent' && (
            <div className="space-y-4">
              <Alert className="border-green-500/40 bg-green-500/10">
                <CheckCircle2 className="w-4 h-4 text-green-600" />
                <AlertDescription>{tx('So‘rovingiz Direktor va CTO ga yuborildi.')}</AlertDescription>
              </Alert>
              <div className="rounded-xl border p-4 text-center">
                <p className="text-xs text-muted-foreground">{tx('So‘rov kodingiz — saqlab qo‘ying:')}</p>
                <p className="mt-1 select-all text-2xl font-bold tracking-widest">{result.code}</p>
              </div>
              <p className="text-sm text-muted-foreground">
                {tx('Tasdiqlangach, shu sahifada «2. Yangi parolni olish» bo‘limiga email va shu kodni kiriting. Kod shu brauzerda eslab qolinadi.')}
              </p>
              <Button className="w-full" variant="outline" onClick={() => { setResult(null); setMode('check') }}>
                {tx('Holatni tekshirish')}
              </Button>
            </div>
          )}

          {result?.kind === 'pending' && (
            <div className="space-y-4">
              <Alert className="border-amber-500/40 bg-amber-500/10">
                <Clock className="w-4 h-4 text-amber-600" />
                <AlertDescription>{tx('So‘rovingiz hali ko‘rib chiqilmagan. Direktor yoki CTO tasdiqlashini kuting va keyinroq qayta tekshiring.')}</AlertDescription>
              </Alert>
              <Button className="w-full" variant="outline" disabled={loading} onClick={() => checkStatus()}>
                {tx('Qayta tekshirish')}
              </Button>
            </div>
          )}

          {result?.kind === 'rejected' && (
            <Alert className="border-destructive/50 bg-destructive/10">
              <AlertCircle className="w-4 h-4 text-destructive" />
              <AlertDescription>
                {tx('So‘rovingiz rad etildi.')}
                {result.reason ? ` ${tx('Sabab')}: ${result.reason}` : ''} {tx('Direktor yoki CTO bilan bog‘laning.')}
              </AlertDescription>
            </Alert>
          )}

          {result?.kind === 'approved' && (
            <div className="space-y-4">
              <Alert className="border-green-500/40 bg-green-500/10">
                <CheckCircle2 className="w-4 h-4 text-green-600" />
                <AlertDescription>{tx('Yangi parolingiz tayyor. U faqat hozir ko‘rsatiladi — yozib oling.')}</AlertDescription>
              </Alert>
              <div className="flex items-center gap-2 rounded-xl border bg-muted/40 p-3">
                <code className="flex-1 select-all text-xl font-bold tracking-wider">{result.password}</code>
                <Button size="icon" variant="outline" onClick={() => copy(result.password)} title={tx('Nusxalash')}>
                  {copied ? <CheckCircle2 className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                </Button>
              </div>
              <Button asChild className="w-full">
                <Link href="/auth/login">{tx('Kirish')}</Link>
              </Button>
            </div>
          )}

          {/* ===== formalar ===== */}
          {!result && mode === 'request' && (
            <form onSubmit={sendRequest} className="space-y-4">
              <div>
                <label className="text-sm font-medium">{tx('Email')}</label>
                <div className="relative mt-2">
                  <Mail className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                  <Input type="email" required value={email} onChange={e => setEmail(e.target.value)} className="pl-10" disabled={loading} />
                </div>
              </div>
              <div>
                <label className="text-sm font-medium">{tx('Izoh (ixtiyoriy)')}</label>
                <Textarea
                  className="mt-2"
                  maxLength={300}
                  value={note}
                  onChange={e => setNote(e.target.value)}
                  placeholder={tx('Masalan: telefon raqamingiz yoki qaysi filialdasiz')}
                  disabled={loading}
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? tx('Yuborilmoqda...') : tx('So‘rov yuborish')}
              </Button>
            </form>
          )}

          {!result && mode === 'check' && (
            <form onSubmit={checkStatus} className="space-y-4">
              <div>
                <label className="text-sm font-medium">{tx('Email')}</label>
                <div className="relative mt-2">
                  <Mail className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                  <Input type="email" required value={email} onChange={e => setEmail(e.target.value)} className="pl-10" disabled={loading} />
                </div>
              </div>
              <div>
                <label className="text-sm font-medium">{tx('So‘rov kodi')}</label>
                <div className="relative mt-2">
                  <KeyRound className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
                  <Input
                    required
                    value={code}
                    onChange={e => setCode(e.target.value.toUpperCase())}
                    placeholder="ABCD-EF23"
                    className="pl-10 tracking-widest"
                    maxLength={12}
                    disabled={loading}
                  />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading ? tx('Tekshirilmoqda...') : tx('Holatni tekshirish')}
              </Button>
            </form>
          )}

          <div className="mt-6 text-center">
            <Link href="/auth/login" className="inline-flex items-center gap-1 text-sm text-primary hover:underline">
              <ArrowLeft className="w-3.5 h-3.5" /> {tx('Kirish sahifasiga qaytish')}
            </Link>
          </div>
        </div>
      </Card>
    </div>
  )
}
