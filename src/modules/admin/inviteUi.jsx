import { useState } from 'react'
import { Card, Btn, F, Sel, PhoneF } from '@/components/ui'
import { copierTexte, messageInvitation, urlInvitation } from '@/lib/urls'
import { envoyerInvitationEmail } from '@/lib/envoyerInvitation'

export function genCode() {
  const s = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const p = () => Array.from({ length: 4 }, () => s[Math.floor(Math.random() * s.length)]).join('')
  return `HA-${p()}-${p()}`
}

async function marquerCopie(setCopie, cle, texte) {
  const ok = await copierTexte(texte)
  if (!ok) return false
  setCopie(cle)
  setTimeout(() => setCopie(null), 1800)
  return true
}

export function BtnCopierLien({ code, email, partenaire, style }) {
  const [copie, setCopie] = useState(null)
  const lien = urlInvitation(code, email, { partenaire })
  return (
    <Btn
      kind="soft"
      onClick={() => marquerCopie(setCopie, 'lien', lien)}
      style={{ padding: '4px 10px', ...style }}
      title={lien}
    >
      {copie === 'lien' ? '✓ Lien copié' : 'Copier le lien'}
    </Btn>
  )
}

export function BtnEnvoyerInvitation({ code, onDone, style }) {
  const [etat, setEtat] = useState(null)
  async function go() {
    setEtat('busy')
    const r = await envoyerInvitationEmail(code)
    if (r.ok) {
      setEtat('ok')
      onDone?.()
      setTimeout(() => setEtat(null), 4000)
      return
    }
    setEtat(r.error)
  }
  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
      <Btn onClick={go} disabled={etat === 'busy' || etat === 'ok'} style={{ padding: '4px 10px', ...style }}>
        {etat === 'busy' ? 'Envoi…' : etat === 'ok' ? '✓ Mail envoyé' : 'Envoyer le mail'}
      </Btn>
      {etat && etat !== 'busy' && etat !== 'ok' && (
        <span style={{ color: '#C8435A', fontSize: 12, maxWidth: 320, lineHeight: 1.4 }}>{etat}</span>
      )}
    </span>
  )
}

export function CodeBox({ code, email, prenom, partenaire, nomInstitution, typeBenevole, embedded, mailEnvoye, mailErreur }) {
  const [copie, setCopie] = useState(null)
  const lien = urlInvitation(code, email, { partenaire })
  const message = messageInvitation({ prenom, lien, partenaire, nomInstitution, typeBenevole })
  const inner = (
    <>
      {mailEnvoye && (
        <div style={{ fontSize: 13, color: '#3B6D11', fontWeight: 600, marginBottom: 8 }}>
          Mail envoyé à {email}.
        </div>
      )}
      {mailErreur && (
        <div style={{ fontSize: 13, color: '#C8435A', marginBottom: 8, lineHeight: 1.4 }}>
          Le mail n’est pas parti : {mailErreur}
        </div>
      )}
      {!mailEnvoye && !mailErreur && (
        <div style={{ fontSize: 13, color: '#C26A12', fontWeight: 600, marginBottom: 8 }}>
          Invitation prête — le mail n’a pas encore été envoyé.
        </div>
      )}
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 6 }}>
        {partenaire
          ? 'Envoi depuis app@heartsangels.be : bouton « Activer l’accès » (valable 7 jours), vers app.heartsangels.be. Copier le lien reste possible.'
          : 'Vous pouvez envoyer ce mail maintenant, ou plus tard en lot depuis « Invitations en attente ». Valable 7 jours après envoi / activation.'}
      </div>
      <div style={{
        width: '100%', padding: '9px 12px', border: '1px solid var(--border)', borderRadius: 9,
        fontSize: 12.5, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        boxSizing: 'border-box', marginBottom: 8, wordBreak: 'break-all', lineHeight: 1.45,
        background: 'var(--surface)', color: 'var(--text)', userSelect: 'all',
      }}>{lien}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'flex-start' }}>
        <BtnEnvoyerInvitation code={code} />
        <Btn kind="soft" onClick={() => marquerCopie(setCopie, 'lien', lien)}>{copie === 'lien' ? '✓ Lien copié' : 'Copier le lien'}</Btn>
        <Btn kind="soft" onClick={() => marquerCopie(setCopie, 'message', message)}>{copie === 'message' ? '✓ Message copié' : 'Copier le message'}</Btn>
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 6 }}>Code de secours (si le lien ne s’ouvre pas) :</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: 'monospace', fontSize: '1.15rem', fontWeight: 700, color: 'var(--accent-blue)', letterSpacing: 1 }}>{code}</span>
        <Btn kind="soft" onClick={() => marquerCopie(setCopie, 'code', code)}>{copie === 'code' ? '✓ Code copié' : 'Copier le code'}</Btn>
      </div>
    </>
  )
  if (embedded) return inner
  return <Card style={{ marginBottom: 14, background: '#E6F7FA', border: '1px solid rgba(27,176,206,.3)' }}>{inner}</Card>
}

export function FormInvit({ form, setForm, onSave, roles, roleLabel, orgs, titre, embedded, emailFacultatif, sansEnvoiImmediat }) {
  const set = (k, v) => setForm(s => ({ ...s, [k]: v }))
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const roleOpts = (roles || []).map(r => (typeof r === 'object' ? r : { v: r, l: r }))
  const titreForm = titre || (roles ? 'Ajouter un volontaire' : 'Inviter un partenaire')
  const aUnEmail = !!(form.email || '').trim()
  async function go() {
    if (roles && (!form.prenom || !form.nom)) { setErr('Prénom et nom requis.'); return }
    if (roles && !emailFacultatif && !aUnEmail) { setErr('Prénom, nom et e-mail requis.'); return }
    if (orgs && !form.partenaire_id) { setErr('Choisissez une organisation.'); return }
    if (orgs && !form.email) { setErr('E-mail professionnel de l’institution requis.'); return }
    setBusy(true); setErr(null); await onSave(form); setBusy(false)
  }
  const libelleSubmit = (() => {
    if (busy) return '…'
    if (roles && emailFacultatif && !aUnEmail) return '✓ Ajouter sans compte'
    if (roles && sansEnvoiImmediat) return aUnEmail ? '✓ Enregistrer (mail plus tard)' : '✓ Ajouter sans compte'
    return '✓ Générer le lien d\'invitation'
  })()
  const inner = (
    <>
      {!embedded && (
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ fontWeight: 600, color: 'var(--text)' }}>{titreForm}</div>
        <Btn kind="soft" onClick={() => setForm(null)}>Annuler</Btn>
      </div>
      )}
      {roles && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <F label="Prénom" value={form.prenom} set={v => set('prenom', v)} required />
          <F label="Nom" value={form.nom} set={v => set('nom', v)} required />
        </div>
      )}
      {roles && (
        <PhoneF label="Téléphone (optionnel)" value={form.telephone || ''} set={v => set('telephone', v)} />
      )}
      <F
        label={roles
          ? (emailFacultatif || sansEnvoiImmediat
            ? 'E-mail (optionnel — encodé maintenant, envoi plus tard)'
            : 'E-mail')
          : 'E-mail professionnel (identifiant de connexion)'}
        type="email"
        value={form.email}
        set={v => set('email', v)}
        required={!emailFacultatif && !sansEnvoiImmediat}
      />
      {roles && (emailFacultatif || sansEnvoiImmediat) && (
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '-4px 0 12px', lineHeight: 1.45 }}>
          {sansEnvoiImmediat
            ? 'Avec un e-mail, l’invitation est préparée sans envoyer le mail. Vous pourrez tout envoyer d’un coup ensuite.'
            : 'Sans e-mail, la fiche est créée tout de suite (sans accès). Vous pourrez envoyer l’invitation plus tard via « Configurer le compte ».'}
        </div>
      )}
      {roles && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 8 }}>{roleLabel || 'Type de volontaire'}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {roleOpts.map(o => {
              const on = form.role === o.v
              return (
                <button
                  key={o.v}
                  type="button"
                  onClick={() => set('role', o.v)}
                  style={{
                    textAlign: 'left',
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: on ? '2px solid var(--accent)' : '1px solid var(--border)',
                    background: on ? '#E6F7FA' : 'var(--card)',
                    color: 'var(--heading)',
                    fontWeight: 700,
                    fontSize: 15,
                    fontFamily: 'inherit',
                    cursor: 'pointer',
                  }}
                >
                  {o.l}
                </button>
              )
            })}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 8 }}>
            Uniquement médical ou non médical. Les fonctions (président, trésorier…) se choisissent ensuite dans la fiche.
          </div>
        </div>
      )}
      {orgs && (
        <Sel
          label="Organisation"
          value={form.partenaire_id || ''}
          set={v => {
            const o = orgs.find(x => x.id === v)
            setForm(s => ({ ...s, partenaire_id: v, email: (o?.email_general || o?.contact_email || s.email || '') }))
          }}
          options={[{ v: '', l: '— Choisir —' }, ...orgs.map(o => ({ v: o.id, l: o.nom }))]}
        />
      )}
      {err && <div style={{ color: '#C8435A', fontSize: 13, marginBottom: 8 }}>{err}</div>}
      <Btn onClick={go} disabled={busy} style={{ width: '100%' }}>
        {libelleSubmit}
      </Btn>
    </>
  )
  if (embedded) return inner
  return <Card style={{ marginBottom: 14 }}>{inner}</Card>
}

export function FormOrg({ form, setForm, onSave }) {
  const set = (k, v) => setForm(s => ({ ...s, [k]: v }))
  const [busy, setBusy] = useState(false)
  async function go() { if (!form.nom) return; setBusy(true); await onSave(form); setBusy(false) }
  return (
    <Card style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <div style={{ fontWeight: 600, color: 'var(--text)' }}>{form.id ? 'Modifier l\'organisation' : 'Nouvelle organisation'}</div>
        <Btn kind="soft" onClick={() => setForm(null)}>Annuler</Btn>
      </div>
      <F label="Nom" value={form.nom} set={v => set('nom', v)} required />
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <Sel label="Type" value={form.type || ''} set={v => set('type', v)} options={[{ v: '', l: '—' }, { v: 'hopital', l: 'Hôpital' }, { v: 'maison_repos', l: 'Maison de repos' }, { v: 'soins_palliatifs', l: 'Soins palliatifs' }, { v: 'domicile', l: 'Domicile' }, { v: 'institution', l: 'Institution' }, { v: 'autre', l: 'Autre' }]} />
        <F label="Ville" value={form.ville} set={v => set('ville', v)} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <F label="Contact (nom)" value={form.contact_nom} set={v => set('contact_nom', v)} />
        <PhoneF label="Numéro général" value={form.tel_general || form.contact_tel} set={v => set('tel_general', v)} />
      </div>
      <F label="E-mail professionnel (identifiant de connexion)" type="email" value={form.email_general || form.contact_email} set={v => set('email_general', v)} />
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: 'var(--text-2)', cursor: 'pointer', margin: '4px 0 12px' }}>
        <input type="checkbox" checked={!!form.fictif} onChange={e => set('fictif', e.target.checked)} />
        <span>Partenaire fictif — toutes ses demandes et missions sont des démonstrations.</span>
      </label>
      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: 'var(--text-2)', cursor: 'pointer', margin: '0 0 12px' }}>
        <input type="checkbox" checked={!!form.email_pro_derogation} onChange={e => set('email_pro_derogation', e.target.checked)} disabled={!!form.fictif} />
        <span>Autoriser un e-mail personnel (dérogation IT) — uniquement si l’institution n’a pas de boîte professionnelle.</span>
      </label>
      <Btn onClick={go} disabled={busy} style={{ width: '100%' }}>{busy ? '…' : '✓ Enregistrer'}</Btn>
    </Card>
  )
}

export function Msg({ msg }) {
  return <Card style={{ marginBottom: 12, padding: '10px 14px', background: msg.ok ? '#F0FAF0' : '#FEF2F2', border: `1px solid ${msg.ok ? '#C3E6C3' : '#FCD5D5'}`, color: msg.ok ? '#1E5C1E' : '#991B1B' }}>{msg.t}</Card>
}

export const tbl = { width: '100%', minWidth: 620, borderCollapse: 'collapse', fontSize: 13.5 }
export const th = { padding: '10px 14px', textAlign: 'left', fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', whiteSpace: 'nowrap' }
export const td = { padding: '10px 14px', color: 'var(--text)' }
