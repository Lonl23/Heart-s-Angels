import { useMemo, useState } from 'react'
import { Modal, Btn, inp } from '@/components/ui'
import { BESOINS_HENDERSON, filtrerCiblesHenderson } from './hendersonBesoins'

const sel = {
  ...inp,
  appearance: 'auto',
  WebkitAppearance: 'menulist',
  cursor: 'pointer',
}

/**
 * Popup : 1) besoin Henderson 2) sous-catégorie, ou recherche directe.
 */
export default function ModalNouveauDar({ onClose, onPick, busy }) {
  const [q, setQ] = useState('')
  const [besoinN, setBesoinN] = useState('')
  const [cible, setCible] = useState('')
  const recherche = q.trim().length > 0
  const resultats = useMemo(() => filtrerCiblesHenderson(q), [q])

  const besoin = useMemo(
    () => BESOINS_HENDERSON.find(b => String(b.n) === String(besoinN)) || null,
    [besoinN],
  )

  function choisir(item) {
    if (busy) return
    onPick?.({
      probleme: item.cible,
      besoin_n: item.besoin_n,
      besoin_libelle: item.besoin_libelle,
    })
  }

  function libre() {
    const t = q.trim()
    if (!t || busy) return
    onPick?.({ probleme: t, besoin_n: null, besoin_libelle: null })
  }

  function validerListes() {
    if (!besoin || !cible || busy) return
    choisir({
      cible,
      besoin_n: besoin.n,
      besoin_libelle: besoin.libelle,
    })
  }

  return (
    <Modal
      title="Nouveau tableau DAR"
      onClose={busy ? undefined : onClose}
      wide
      showClose={!busy}
      closeOnScrim={!busy}
    >
      <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
        Choisissez un besoin de Virginia Henderson puis une sous-catégorie, ou cherchez directement la cible.
        Votre nom et l’heure sont enregistrés à la création.
      </p>

      <div style={{ marginBottom: 14 }}>
        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 5 }}>
          Recherche rapide
        </label>
        <input
          autoFocus
          value={q}
          onChange={e => {
            setQ(e.target.value)
            if (e.target.value.trim()) {
              setBesoinN('')
              setCible('')
            }
          }}
          placeholder="Ex. douleur, incontinence, respiration…"
          style={{ ...inp }}
          disabled={busy}
        />
      </div>

      {recherche ? (
        <div>
          <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 8 }}>
            {resultats.length} résultat{resultats.length > 1 ? 's' : ''}
          </div>
          {resultats.length === 0 ? (
            <div style={{
              padding: 14, border: '1.5px dashed var(--border)', borderRadius: 12,
              background: 'var(--bg-alt)',
            }}>
              <div style={{ fontSize: 13.5, marginBottom: 10 }}>
                Aucune cible du référentiel. Créer un tableau libre :
              </div>
              <Btn onClick={libre} disabled={busy}>{busy ? '…' : `Créer « ${q.trim()} »`}</Btn>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '50vh', overflow: 'auto' }}>
              {resultats.map(r => (
                <button
                  key={`${r.besoin_n}:${r.cible}`}
                  type="button"
                  disabled={busy}
                  onClick={() => choisir(r)}
                  style={{
                    textAlign: 'left', padding: '10px 12px', borderRadius: 10,
                    border: '1px solid var(--border)', background: 'var(--card)', cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  <div style={{ fontWeight: 650, fontSize: 13.5, color: 'var(--text)' }}>{r.cible}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                    {r.besoin_n}. {r.besoin_libelle}
                  </div>
                </button>
              ))}
              <div style={{ marginTop: 8 }}>
                <Btn kind="soft" onClick={libre} disabled={busy}>
                  Utiliser le texte libre « {q.trim()} »
                </Btn>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 5 }}>
              1. Besoin (Virginia Henderson)
            </label>
            <select
              value={besoinN}
              disabled={busy}
              onChange={e => {
                setBesoinN(e.target.value)
                setCible('')
              }}
              style={sel}
            >
              <option value="">Choisir un besoin…</option>
              {BESOINS_HENDERSON.map(b => (
                <option key={b.n} value={String(b.n)}>
                  {b.n}. {b.libelle}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 5 }}>
              2. Sous-catégorie (cible)
            </label>
            <select
              value={cible}
              disabled={busy || !besoin}
              onChange={e => setCible(e.target.value)}
              style={{
                ...sel,
                opacity: besoin ? 1 : 0.65,
              }}
            >
              <option value="">
                {besoin ? 'Choisir une sous-catégorie…' : 'Sélectionnez d’abord un besoin'}
              </option>
              {(besoin?.cibles || []).map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
            <Btn kind="soft" onClick={onClose} disabled={busy}>Annuler</Btn>
            <Btn onClick={validerListes} disabled={busy || !besoin || !cible}>
              {busy ? '…' : 'Créer le tableau'}
            </Btn>
          </div>
        </div>
      )}

      {recherche ? (
        <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
          <Btn kind="soft" onClick={onClose} disabled={busy}>Annuler</Btn>
        </div>
      ) : null}
    </Modal>
  )
}
