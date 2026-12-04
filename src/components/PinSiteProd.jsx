import { useState } from 'react'
import { Btn, lbl, inp } from '@/components/ui'
import { PIN_SITE_LONGUEUR, PIN_SITE_REGLES, chiffresPinSite, validerPinSiteProd } from '@/lib/pinSiteProd'

export function ChampPinSite({ label, value, set }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={lbl}>{label} *</label>
      <input
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={PIN_SITE_LONGUEUR}
        value={value}
        onChange={e => set(chiffresPinSite(e.target.value))}
        placeholder={'•'.repeat(PIN_SITE_LONGUEUR)}
        style={{ ...inp, letterSpacing: 5, fontFamily: 'ui-monospace, monospace' }}
      />
    </div>
  )
}

/** Définir / changer le PIN dans le profil. */
export function FormPinSiteProdFiche({ aPin, onSauver, saving, msg }) {
  const [ancien, setAncien] = useState('')
  const [pin, setPin] = useState('')
  const [confirm, setConfirm] = useState('')
  const err = validerPinSiteProd(pin)
  const mismatch = pin.length === PIN_SITE_LONGUEUR && confirm.length === PIN_SITE_LONGUEUR && pin !== confirm
  const disabled = saving || !!err || pin !== confirm || pin.length !== PIN_SITE_LONGUEUR
    || (aPin && ancien.length !== PIN_SITE_LONGUEUR)

  return (
    <div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.45 }}>
        {aPin
          ? 'Vous avez déjà un code. Pour le changer, indiquez l’ancien puis le nouveau.'
          : 'Code personnel à 7 chiffres pour déverrouiller le site officiel pendant une maintenance.'}
        {' '}{PIN_SITE_REGLES}
      </div>
      {aPin && <ChampPinSite label="Ancien code" value={ancien} set={setAncien} />}
      <ChampPinSite label={aPin ? 'Nouveau code' : 'Code PIN'} value={pin} set={setPin} />
      <ChampPinSite label="Confirmer le code" value={confirm} set={setConfirm} />
      {pin.length === PIN_SITE_LONGUEUR && err && (
        <div style={{ fontSize: 12.5, color: '#A32D2D', marginBottom: 8 }}>{err}</div>
      )}
      {mismatch && (
        <div style={{ fontSize: 12.5, color: '#A32D2D', marginBottom: 8 }}>Les deux codes ne correspondent pas.</div>
      )}
      {msg && (
        <div style={{ fontSize: 12.5, color: msg.ok ? '#3B6D11' : '#A32D2D', marginBottom: 8 }}>{msg.t}</div>
      )}
      <Btn
        disabled={disabled}
        onClick={async () => {
          const ok = await onSauver({ pin, ancien: aPin ? ancien : null })
          if (ok) { setAncien(''); setPin(''); setConfirm('') }
        }}
      >
        {saving ? 'Enregistrement…' : (aPin ? 'Changer le code' : 'Enregistrer le code')}
      </Btn>
    </div>
  )
}

/** Saisie du PIN sur l’écran de maintenance. */
export function FormPinSiteProdOuverture({ onOuvrir, saving, msg }) {
  const [pin, setPin] = useState('')
  return (
    <div style={{ marginTop: 18, textAlign: 'left' }}>
      <div style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 10, lineHeight: 1.45 }}>
        Accès informatique — code PIN à 7 chiffres (défini dans votre profil).
      </div>
      <ChampPinSite label="Code PIN" value={pin} set={setPin} />
      {msg && (
        <div style={{ fontSize: 12.5, color: msg.ok ? '#3B6D11' : '#A32D2D', marginBottom: 8 }}>{msg.t}</div>
      )}
      <Btn disabled={saving || pin.length !== PIN_SITE_LONGUEUR} onClick={() => onOuvrir(pin)}>
        {saving ? 'Vérification…' : 'Déverrouiller'}
      </Btn>
    </div>
  )
}
