import React, { useState } from 'react'
import { useStore, signIn, LoginError, setLang } from '../store/store.js'
import { getApi } from '../api/index.js'
import { useT } from '../i18n.js'
import { Btn, Field, Note } from '../ui/kit.jsx'

// Extra sign-in messages kept here so this screen can be updated on its own.
const MSG = {
  emailNotConfirmed: ['This email is not confirmed yet. In Supabase, turn off "Confirm email" and confirm this account.', 'এই ইমেইল এখনো নিশ্চিত হয়নি। Supabase-এ "Confirm email" বন্ধ করে এই অ্যাকাউন্ট নিশ্চিত করুন।'],
  signUpFailed: ['The account could not be created.', 'অ্যাকাউন্ট খোলা যায়নি।'],
  created: ['Account created. Now sign in with the same email and password.', 'অ্যাকাউন্ট খোলা হয়েছে। এখন একই ইমেইল ও পাসওয়ার্ড দিয়ে সাইন ইন করুন।']
}

const DEMO = [
  ['counter.c@demo.aw', 'role.counter'], ['checker.c@demo.aw', 'role.checker'], ['uhfpo.c@demo.aw', 'role.uhfpo'],
  ['mo.c@demo.aw', 'role.supervisor'], ['provider.c@demo.aw', 'role.corner_provider'], ['civil.surgeon@demo.aw', 'role.civil_surgeon'], ['admin@demo.aw', 'role.admin']
]

export default function Login() {
  const s = useStore(); const t = useT()
  const [email, setEmail] = useState(localStorage.getItem('aw-last-email') || '')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const [create, setCreate] = useState(false)
  const demo = s.mode === 'demo'
  const preparing = demo && s.demoStage !== 'ready'
  async function submit(e, em = email, p = pw) {
    e?.preventDefault(); setErr(null); setBusy(true)
    try {
      if (create) { const api = await getApi(); await api.signUp(em, p); setCreate(false); setErr({ ok: true, msg: MSG.created[s.lang === 'bn' ? 1 : 0] }); return }
      localStorage.setItem('aw-last-email', em.trim().toLowerCase())
      await signIn(em, p)
    } catch (x) {
      const code = x instanceof LoginError ? x.code : 'wrong_login'
      // show the server's own reason when it is not a plain wrong email/password, so problems can be fixed
      const why = String((x instanceof LoginError ? x.extra : x.message) || '')
      const plain = !why || /invalid login credentials/i.test(why)
      const base = code === 'first_online' ? t('firstOnline') : code === 'offline_expired' ? t('offlineExpired', { n: x.extra }) : code === 'wrong_password' ? t('wrongPassword')
        : /email not confirmed/i.test(why) ? MSG.emailNotConfirmed[s.lang === 'bn' ? 1 : 0] : create ? MSG.signUpFailed[s.lang === 'bn' ? 1 : 0] : t('wrongLogin')
      setErr({ msg: plain || code === 'first_online' || code === 'offline_expired' ? base : base + ' (' + why + ')' })
    } finally { setBusy(false) }
  }
  return (<main className="login">
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <div><h1 style={{ margin: 0 }}>{t('app')}</h1><div className="mut">{t('tagline')}</div></div>
      <Btn onClick={() => setLang(s.lang === 'bn' ? 'en' : 'bn')}>{t('language')}</Btn>
    </div>
    <form className="card" onSubmit={submit} style={{ marginTop: 16 }}>
      <h2>{create ? t('createBtn') : t('loginTitle')}</h2>
      <Field label={t('email')}><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
      <Field label={t('password')}><input type="password" autoComplete={create ? 'new-password' : 'current-password'} value={pw} onChange={(e) => setPw(e.target.value)} required minLength={6} /></Field>
      {err && <Note kind={err.ok ? 'ok' : 'bad'}>{err.msg}</Note>}
      <Btn kind="pri" block type="submit" disabled={busy || preparing}>{busy ? t('loading') : create ? t('createBtn') : t('signIn')}</Btn>
      {!demo && <p><a href="#" onClick={(e) => { e.preventDefault(); setCreate(!create) }}>{create ? t('back') : t('createAccount')}</a></p>}
    </form>
    {demo && (<section className="card">
      {preparing && <Note>{t('demoPreparing')}</Note>}
      <p className="mut">{t('demoAccounts')}</p>
      <div className="choices">{DEMO.map(([em, r]) => (
        <button key={em} type="button" className="choice" disabled={busy || preparing} onClick={() => { setEmail(em); setPw('demo1234'); submit(null, em, 'demo1234') }}>
          <b>{t(r)}</b><div className="small mut">{em}</div></button>))}</div>
    </section>)}
  </main>)
}
