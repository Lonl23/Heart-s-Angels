import { useMemo, useState } from 'react'
import { Modal, Btn, inp } from '@/components/ui'
import { BESOINS_HENDERSON, filtrerCiblesHenderson } from './hendersonBesoins'

/**
 * Popup : choisir une cible DAR via les 14 besoins Henderson, ou recherche directe.
 */
export default function ModalNouveauDar({ onClose, onPick, busy }) {
  const [q, setQ] = useState('')
  const recherche = q.trim().length > 0
  const resultats = useMemo(() => filtrerCiblesHenderson(q), [q])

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

  return (
    <Modal
      title="Nouveau tableau DAR"
      onClose={busy ? undefined : onClose}
      xl
      showClose={!busy}
      closeOnScrim={!busy}
    >
      <p style={{ margin: '0 0 12px', fontSize: 13.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
        Ciblez une transmission selon les 14 besoins de Virginia Henderson, ou cherchez directement.
        Votre nom et l’heure sont enregistrés à la création.
      </p>

      <div style={{ marginBottom: 14 }}>
        <label style={{ display: 'block', fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 5 }}>
          Recherche rapide
        </label>
        <input
          autoFocus
          value={q}
          onChange={e => setQ(e.target.value)}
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '55vh', overflow: 'auto' }}>
              {resultats.map(r => (
                <button
                  key={`${r.besoin_n}:${r.cible}`}
                  type="button"
                  disabled={busy}
                  onClick={() => choisir(r)}
                  style={{
                    textAlign: 'left', padding: '10px 12px', borderRadius: 10,
                    border: '1px solid var(--border)', background: '#fff', cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  <div style={{ fontWeight: 650, fontSize: 13.5, color: 'var(--text)' }}>{r.cible}</div>
                  <div style={{ fontSize: 12, color: r.couleur, marginTop: 2, fontWeight: 600 }}>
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
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
          gap: 10,
          maxHeight: '58vh',
          overflow: 'auto',
          paddingBottom: 4,
        }}>
          {BESOINS_HENDERSON.map(b => (
            <div
              key={b.n}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 12,
                overflow: 'hidden',
                background: '#fff',
              }}
            >
              <div style={{
                display: 'flex', alignItems: 'center', gap: 8,
                padding: '10px 12px', background: `${b.couleur}18`,
              }}>
                <span style={{
                  width: 26, height: 26, borderRadius: 99, background: b.couleur,
                  color: '#fff', fontWeight: 800, fontSize: 12,
                  display: 'inline-grid', placeItems: 'center', flexShrink: 0,
                }}>
                  {b.n}
                </span>
                <span style={{ fontWeight: 700, fontSize: 13, color: 'var(--heading)', lineHeight: 1.25 }}>
                  {b.libelle}
                </span>
              </div>
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {b.cibles.map((c, i) => (
                  <li key={c}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => choisir({
                        cible: c,
                        besoin_n: b.n,
                        besoin_libelle: b.libelle,
                      })}
                      style={{
                        width: '100%', textAlign: 'left', padding: '9px 12px 9px 14px',
                        border: 'none', borderTop: i === 0 ? '1px solid var(--border)' : '1px solid #eee',
                        background: 'transparent', cursor: busy ? 'default' : 'pointer',
                        fontFamily: 'inherit', fontSize: 12.5, color: 'var(--text)',
                        lineHeight: 1.35, display: 'flex', gap: 8, alignItems: 'flex-start',
                      }}
                    >
                      <span style={{ color: '#9AA3A8', marginTop: 1 }}>▸</span>
                      <span>{c}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end' }}>
        <Btn kind="soft" onClick={onClose} disabled={busy}>Annuler</Btn>
      </div>
    </Modal>
  )
}
