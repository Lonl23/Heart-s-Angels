import { useMemo, useState } from 'react'
import { Card, Btn, F, Sel, Modal, Flash } from '@/components/ui'
import { debitLabel, heuresDues } from './medCalc'
import { nouvelUsageStup } from './stupefiantsSchema'
import {
  estNomStupefiant, trouverLigneStup, metaMed, libelleAvisMedecin,
  eventsPrn, heurePriseCellule,
} from './traitementsMission'

const nowHM = () => new Date().toTimeString().slice(0, 5)

const STOCK_OPTS = [
  { v: '', l: '— Stock —' },
  { v: 'patient', l: 'Stock patient' },
  { v: 'ambulance', l: 'Stock ambulance' },
]

const CANAL_OPTS = [
  { v: 'appel', l: 'Appel' },
  { v: 'sms', l: 'SMS' },
]

const SOURCE_MEDECIN_OPTS = [
  { v: 'referent', l: 'Référent du souhait' },
  { v: 'ha', l: 'Médecin HA / équipage' },
  { v: 'tiers', l: 'Médecin tiers' },
]

function prisesObj(m) {
  const p = m.prises
  if (Array.isArray(p)) {
    const o = {}
    p.forEach(x => {
      if (x?.prevue) o[x.prevue] = { donne: !!x.donne, reelle: x.heure || x.reelle, stock: x.stock || '' }
    })
    return o
  }
  return (p && typeof p === 'object') ? { ...p } : {}
}

function nid() {
  return (crypto.randomUUID && crypto.randomUUID()) || ('e-' + Math.random().toString(36).slice(2, 10))
}

/**
 * @param {object[]} meds
 * @param {(med, prises) => void} onSavePrises
 * @param {object} [opts]
 * @param {boolean} [opts.peutAjouter] — ajout pendant le souhait (avis médecin)
 * @param {(payload) => Promise<void>} [opts.onAjouterTraitement]
 * @param {Array<{v:string,l:string}>} [opts.medecinsSuggestions]
 * @param {object} [opts.stups] — { lignes }
 * @param {(nextStups) => Promise<void>} [opts.onSaveStups]
 */
export default function MedicamentsMAR({
  meds,
  onSavePrises,
  peutAjouter = false,
  onAjouterTraitement,
  medecinsSuggestions = [],
  stups,
  onSaveStups,
}) {
  const progr = meds.filter(m => m.type_admin !== 'si_necessaire')
  const prn = meds.filter(m => m.type_admin === 'si_necessaire')
  const cols = Array.from(new Set(progr.flatMap(heuresDues))).sort()
  const lignesStups = stups?.lignes || []

  const [editHeure, setEditHeure] = useState(null) // { med, label?, eventId?, heure, stock }
  const [ajout, setAjout] = useState(null)
  const [stupModal, setStupModal] = useState(null) // { med, nextPrises, ligneStup }
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)

  function sauverPrises(m, np) {
    onSavePrises(m, np)
  }

  function apresSaveOuvrirEdit(m, np, editSpec) {
    const run = () => {
      sauverPrises(m, np)
      setEditHeure(editSpec)
    }
    if (!onSaveStups || !estNomStupefiant(m.medicament, lignesStups)) {
      run()
      return
    }
    const ligne = trouverLigneStup(m.medicament, lignesStups)
    if (!ligne) {
      // Stup connu par le nom mais pas encore sur le registre de ce souhait.
      run()
      return
    }
    setStupModal({ med: m, nextPrises: np, ligneStup: ligne, apres: () => setEditHeure(editSpec) })
  }

  function toggle(m, label) {
    const po = prisesObj(m)
    const cur = po[label]?.donne
    if (cur) {
      sauverPrises(m, { ...po, [label]: { donne: false } })
      return
    }
    const heure = nowHM()
    const np = {
      ...po,
      [label]: { donne: true, reelle: heure, stock: po[label]?.stock || '' },
    }
    apresSaveOuvrirEdit(m, np, { kind: 'programme', med: { ...m, prises: np }, label, heure, stock: '' })
  }

  function adminPRN(m) {
    const po = prisesObj(m)
    const events = eventsPrn(po)
    const ev = { id: nid(), heure: nowHM(), stock: '' }
    const np = { ...po, events: [...events, ev] }
    apresSaveOuvrirEdit(m, np, { kind: 'prn', med: { ...m, prises: np }, eventId: ev.id, heure: ev.heure, stock: '' })
  }

  function retirerPRN(m, id) {
    const po = prisesObj(m)
    const events = eventsPrn(po).filter(e => e.id !== id)
    sauverPrises(m, { ...po, events })
  }

  function ouvrirEditProgramme(m, label) {
    const po = prisesObj(m)
    const cell = po[label] || {}
    if (!cell.donne) return
    setEditHeure({
      kind: 'programme',
      med: m,
      label,
      heure: heurePriseCellule(cell) || nowHM(),
      stock: cell.stock || '',
    })
  }

  function ouvrirEditPrn(m, ev) {
    setEditHeure({
      kind: 'prn',
      med: m,
      eventId: ev.id,
      heure: ev.heure || nowHM(),
      stock: ev.stock || '',
    })
  }

  function appliquerEditHeure() {
    if (!editHeure) return
    const { med, kind, label, eventId, heure, stock } = editHeure
    const po = prisesObj(med)
    if (kind === 'programme') {
      sauverPrises(med, {
        ...po,
        [label]: { ...(po[label] || {}), donne: true, reelle: heure, stock },
      })
    } else {
      const events = eventsPrn(po).map(e => (
        e.id === eventId ? { ...e, heure, stock } : e
      ))
      sauverPrises(med, { ...po, events })
    }
    setEditHeure(null)
  }

  async function confirmerDeductionStup({ mode, justification }) {
    if (!stupModal) return
    const { med, nextPrises, ligneStup } = stupModal
    setBusy(true)
    setErr(null)
    try {
      sauverPrises(med, nextPrises)
      stupModal.apres?.()
      if (onSaveStups && mode !== 'aucune') {
        const lignes = [...(stups?.lignes || [])]
        let cible = ligneStup
        if (!cible) {
          // Pas de ligne stups : on ne crée pas automatiquement (signatures/remise).
          setStupModal(null)
          setBusy(false)
          return
        }
        const idx = lignes.findIndex(l => l.id === cible.id)
        if (idx < 0) { setStupModal(null); setBusy(false); return }
        const usage = nouvelUsageStup({
          dose: med.dosage || '1',
          heure: nowHM(),
          notes: mode === 'manuelle'
            ? `Déduction manuelle (feuille traitements)${justification ? ` — ${justification}` : ''}`
            : 'Déduit automatiquement depuis la feuille de traitements',
        })
        const ligne = { ...lignes[idx] }
        ligne.usages = [...(ligne.usages || []), usage]
        if (mode === 'manuelle' && justification) {
          ligne.justification = [ligne.justification, justification].filter(Boolean).join(' · ')
        }
        lignes[idx] = ligne
        await onSaveStups({ ...(stups || {}), lignes })
      }
      setStupModal(null)
    } catch (e) {
      setErr(e.message || 'Déduction stup impossible.')
    }
    setBusy(false)
  }

  async function validerAjout() {
    if (!ajout || !onAjouterTraitement) return
    if (!String(ajout.medicament || '').trim()) {
      setErr('Nom du médicament requis.')
      return
    }
    if (!ajout.avis_canal || !ajout.avis_source || !String(ajout.avis_nom || '').trim()) {
      setErr('Précisez le canal (appel/SMS), la source et le nom du médecin.')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      await onAjouterTraitement({
        medicament: ajout.medicament.trim(),
        dosage: ajout.dosage || null,
        voie: ajout.voie || null,
        type_admin: ajout.type_admin || 'si_necessaire',
        horaires: ajout.type_admin === 'programme' && ajout.horaire ? [ajout.horaire] : null,
        posologie_max: ajout.posologie_max || null,
        notes: ajout.notes || null,
        meta: {
          ajoute_pendant_souhait: true,
          avis_medecin: {
            canal: ajout.avis_canal,
            source: ajout.avis_source,
            nom: ajout.avis_nom.trim(),
            encode_le: new Date().toISOString(),
          },
        },
      })
      setAjout(null)
    } catch (e) {
      setErr(e.message || 'Enregistrement impossible.')
    }
    setBusy(false)
  }

  const suggestionsMed = useMemo(() => {
    const base = medecinsSuggestions.filter(x => x?.l)
    return [{ v: '', l: '— Choisir —' }, ...base]
  }, [medecinsSuggestions])

  return (
    <Card>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
        <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--heading)' }}>Administration des médicaments</div>
        {peutAjouter && onAjouterTraitement && (
          <Btn kind="soft" onClick={() => setAjout({
            medicament: '', dosage: '', voie: '', type_admin: 'si_necessaire',
            horaire: '', posologie_max: '', notes: '',
            avis_canal: 'appel', avis_source: 'referent', avis_nom: medecinsSuggestions[0]?.l || '',
          })}>
            + Traitement (avis médecin)
          </Btn>
        )}
      </div>
      {err && <Flash kind="err">{err}</Flash>}
      <p style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 0, lineHeight: 1.45 }}>
        Touchez une case pour administrer. Sur une prise déjà encodée, touchez à nouveau l’heure pour la corriger
        et indiquer stock patient / ambulance.
      </p>

      {progr.length === 0 ? <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>Aucun médicament programmé.</div> : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ borderCollapse: 'collapse', width: '100%', minWidth: 260 + cols.length * 70 }}>
            <thead>
              <tr>
                <th style={{ ...th, position: 'sticky', left: 0, background: 'var(--card)', minWidth: 220, textAlign: 'left' }}>Médicament</th>
                {cols.map(c => <th key={c} style={{ ...th, minWidth: 64 }}>{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {progr.map(m => {
                const dues = new Set(heuresDues(m))
                const po = prisesObj(m)
                const avis = libelleAvisMedecin(metaMed(m))
                const stup = estNomStupefiant(m.medicament, lignesStups)
                return (
                  <tr key={m.id} style={{ borderTop: '1px solid var(--border)' }}>
                    <td style={{ ...td, position: 'sticky', left: 0, background: 'var(--card)', textAlign: 'left' }}>
                      <div style={{ fontWeight: 600, color: 'var(--text)', fontSize: 13.5 }}>
                        {m.medicament} {m.dosage && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>· {m.dosage}</span>}
                        {stup && <span style={{ marginLeft: 6, fontSize: 11, color: '#A32D2D', fontWeight: 700 }}>STUP</span>}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{[m.voie, debitLabel(m)].filter(Boolean).join(' · ')}</div>
                      {avis && <div style={{ fontSize: 11.5, color: '#185FA5', marginTop: 2 }}>{avis}</div>}
                    </td>
                    {cols.map(c => {
                      if (!dues.has(c)) return <td key={c} style={td}></td>
                      const on = po[c]?.donne
                      const stock = po[c]?.stock
                      return (
                        <td key={c} style={{ ...td, padding: 4 }}>
                          <button
                            type="button"
                            onClick={() => (on ? ouvrirEditProgramme(m, c) : toggle(m, c))}
                            onContextMenu={e => { e.preventDefault(); if (on) toggle(m, c) }}
                            title={on ? `Donné à ${heurePriseCellule(po[c]) || ''} — toucher pour modifier` : 'À administrer'}
                            style={{
                              width: '100%', minHeight: 48, borderRadius: 8,
                              border: `1.5px solid ${on ? '#3B6D11' : '#D9B'}`,
                              background: on ? '#EAF3DE' : '#FCEBEB',
                              color: on ? '#3B6D11' : '#A32D2D',
                              cursor: 'pointer', fontWeight: 700, fontSize: on ? 12 : 16, lineHeight: 1.1,
                            }}
                          >
                            {on ? (
                              <span>
                                ✓
                                <br />
                                <span style={{ fontSize: 10.5, fontWeight: 600 }}>{heurePriseCellule(po[c])}</span>
                                {stock ? <><br /><span style={{ fontSize: 9.5, fontWeight: 600 }}>{stock === 'patient' ? 'patient' : 'ambulance'}</span></> : null}
                              </span>
                            ) : '✕'}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {prn.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8 }}>
            Si nécessaire
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {prn.map(m => {
              const po = prisesObj(m)
              const events = eventsPrn(po)
              const meta = metaMed(m)
              const avis = libelleAvisMedecin(meta)
              const stup = estNomStupefiant(m.medicament, lignesStups)
              return (
                <div key={m.id} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 600, color: 'var(--text)' }}>
                        {m.medicament} {m.dosage && <span style={{ fontWeight: 400, color: 'var(--text-muted)' }}>· {m.dosage}</span>}
                        {meta.depuis_protocole_detresse && (
                          <span style={{ marginLeft: 6, fontSize: 11, color: '#A32D2D', fontWeight: 700 }}>DÉTRESSE → SN</span>
                        )}
                        {stup && <span style={{ marginLeft: 6, fontSize: 11, color: '#A32D2D', fontWeight: 700 }}>STUP</span>}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {[m.voie, debitLabel(m)].filter(Boolean).join(' · ')}{m.posologie_max ? ` · max ${m.posologie_max}` : ''}
                      </div>
                      {avis && <div style={{ fontSize: 11.5, color: '#185FA5', marginTop: 2 }}>{avis}</div>}
                    </div>
                    <button
                      type="button"
                      onClick={() => adminPRN(m)}
                      style={{ padding: '12px 16px', minHeight: 48, borderRadius: 9, border: 'none', background: '#3B6D11', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
                    >
                      + Administrer maintenant
                    </button>
                  </div>
                  {events.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
                      {events.map(ev => (
                        <span
                          key={ev.id}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#EAF3DE', color: '#3B6D11', borderRadius: 99, padding: '3px 10px', fontSize: 12.5, fontWeight: 600 }}
                        >
                          <button
                            type="button"
                            onClick={() => ouvrirEditPrn(m, ev)}
                            style={{ background: 'none', border: 'none', color: '#3B6D11', cursor: 'pointer', fontWeight: 700, padding: 0 }}
                            title="Modifier l’heure / le stock"
                          >
                            {ev.heure || '?'}{ev.stock ? ` · ${ev.stock === 'patient' ? 'patient' : 'ambulance'}` : ''}
                          </button>
                          <button type="button" onClick={() => retirerPRN(m, ev.id)} style={{ background: 'none', border: 'none', color: '#3B6D11', cursor: 'pointer' }}>✕</button>
                        </span>
                      ))}
                      <span style={{ fontSize: 12, color: 'var(--text-muted)', alignSelf: 'center' }}>
                        ({events.length} administration{events.length > 1 ? 's' : ''})
                      </span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {editHeure && (
        <Modal
          title="Corriger l’administration"
          onClose={() => setEditHeure(null)}
          footer={(
            <>
              <Btn kind="soft" onClick={() => setEditHeure(null)}>Annuler</Btn>
              <Btn onClick={appliquerEditHeure}>Enregistrer</Btn>
            </>
          )}
        >
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginTop: 0 }}>
            {editHeure.med.medicament}
            {editHeure.label ? ` · prévu ${editHeure.label}` : ''}
          </p>
          <F
            label="Heure réelle"
            type="time"
            value={editHeure.heure}
            set={v => setEditHeure(s => ({ ...s, heure: v }))}
          />
          <Sel
            label="Origine du médicament"
            value={editHeure.stock}
            set={v => setEditHeure(s => ({ ...s, stock: v }))}
            options={STOCK_OPTS}
          />
          {editHeure.kind === 'programme' && (
            <Btn
              kind="danger"
              style={{ marginTop: 8 }}
              onClick={() => {
                toggle(editHeure.med, editHeure.label)
                setEditHeure(null)
              }}
            >
              Annuler cette administration
            </Btn>
          )}
        </Modal>
      )}

      {ajout && (
        <Modal
          title="Ajouter un traitement (avis médecin)"
          xl
          onClose={() => !busy && setAjout(null)}
          footer={(
            <>
              <Btn kind="soft" onClick={() => setAjout(null)} disabled={busy}>Annuler</Btn>
              <Btn onClick={validerAjout} disabled={busy}>{busy ? '…' : 'Enregistrer'}</Btn>
            </>
          )}
        >
          <p style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 0, lineHeight: 1.45 }}>
            Pendant le souhait, uniquement sur avis médecin. Précisez appel ou SMS et quel médecin.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: '0 12px' }}>
            <F label="Médicament" value={ajout.medicament} set={v => setAjout(s => ({ ...s, medicament: v }))} required />
            <F label="Dosage" value={ajout.dosage} set={v => setAjout(s => ({ ...s, dosage: v }))} />
            <F label="Voie" value={ajout.voie} set={v => setAjout(s => ({ ...s, voie: v }))} />
          </div>
          <label style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>Type</label>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
            {[['si_necessaire', 'Si nécessaire'], ['programme', 'Programmé (1 heure)']].map(([v, l]) => (
              <button
                key={v}
                type="button"
                onClick={() => setAjout(s => ({ ...s, type_admin: v }))}
                style={{
                  padding: '7px 14px', borderRadius: 99,
                  border: `1.5px solid ${ajout.type_admin === v ? 'var(--accent)' : 'var(--border)'}`,
                  background: ajout.type_admin === v ? 'var(--accent)' : 'var(--card)',
                  color: ajout.type_admin === v ? '#fff' : 'var(--text-2)',
                  fontWeight: 600, cursor: 'pointer', fontSize: 13,
                }}
              >{l}</button>
            ))}
          </div>
          {ajout.type_admin === 'programme' && (
            <F label="Heure prévue" type="time" value={ajout.horaire} set={v => setAjout(s => ({ ...s, horaire: v }))} />
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: '0 12px', marginTop: 8 }}>
            <Sel label="Avis par" value={ajout.avis_canal} set={v => setAjout(s => ({ ...s, avis_canal: v }))} options={CANAL_OPTS} />
            <Sel label="Médecin" value={ajout.avis_source} set={v => setAjout(s => ({ ...s, avis_source: v }))} options={SOURCE_MEDECIN_OPTS} />
          </div>
          {suggestionsMed.length > 1 && (
            <Sel
              label="Nom (référents / équipage)"
              value={medecinsSuggestions.some(x => x.l === ajout.avis_nom) ? ajout.avis_nom : ''}
              set={v => setAjout(s => ({ ...s, avis_nom: v || s.avis_nom }))}
              options={suggestionsMed}
            />
          )}
          <F
            label="Nom du médecin (obligatoire)"
            value={ajout.avis_nom}
            set={v => setAjout(s => ({ ...s, avis_nom: v }))}
            placeholder="Prénom Nom — référent, HA ou tiers"
            required
          />
          <F label="Notes" value={ajout.notes} set={v => setAjout(s => ({ ...s, notes: v }))} />
        </Modal>
      )}

      {stupModal && (
        <Modal
          title="Déduction stupéfiants"
          onClose={() => !busy && setStupModal(null)}
          footer={<Btn kind="soft" onClick={() => setStupModal(null)} disabled={busy}>Fermer</Btn>}
        >
          <p style={{ fontSize: 13.5, lineHeight: 1.45, marginTop: 0 }}>
            « {stupModal.med.medicament} » figure comme stupéfiant.
            {stupModal.ligneStup
              ? ' Déduire du registre (auto) ou manuellement avec justification (casse…) ?'
              : ' Aucune ligne correspondante dans le registre de ce souhait : l’administration est quand même enregistrée sur la feuille.'}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {stupModal.ligneStup && (
              <>
                <Btn disabled={busy} onClick={() => confirmerDeductionStup({ mode: 'auto' })}>
                  Déduire automatiquement
                </Btn>
                <Btn
                  kind="soft"
                  disabled={busy}
                  onClick={() => {
                    const j = window.prompt('Justification (casse, perte…) ?') || ''
                    if (!j.trim()) return
                    confirmerDeductionStup({ mode: 'manuelle', justification: j.trim() })
                  }}
                >
                  Déduction manuelle + justification
                </Btn>
              </>
            )}
            <Btn
              kind="soft"
              disabled={busy}
              onClick={() => confirmerDeductionStup({ mode: 'aucune' })}
            >
              Administrer sans déduire du registre
            </Btn>
          </div>
        </Modal>
      )}
    </Card>
  )
}

const th = { padding: '8px 6px', textAlign: 'center', fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', background: 'var(--bg-alt)' }
const td = { padding: '8px 6px', textAlign: 'center', color: 'var(--text)', verticalAlign: 'middle' }
