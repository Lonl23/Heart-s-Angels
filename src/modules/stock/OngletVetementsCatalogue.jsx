import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { Card, Btn, F, Sel, Empty, Loading, Modal } from '@/components/ui'
import {
  CLES_VETEMENT,
  TAILLES_STD,
  lblCleVetement,
  parentsVetements,
  variantesDe,
  payloadParentVetement,
  payloadVarianteVetement,
  prixEffectif,
} from './catalogueVetements'

function fmtEuro(n) {
  const v = Number(n)
  if (!Number.isFinite(v)) return '—'
  return v.toLocaleString('fr-BE', { style: 'currency', currency: 'EUR' })
}

export default function OngletVetementsCatalogue({ fournisseurs, onChange, onOk, onErr, gerer }) {
  const [cats, setCats] = useState([])
  const [loading, setLoading] = useState(true)
  const [edit, setEdit] = useState(null)
  const [varianteForm, setVarianteForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [montreInactifs, setMontreInactifs] = useState(false)

  async function chargerCatalogue() {
    setLoading(true)
    const { data, error } = await supabase
      .from('stock_catalogue')
      .select('*')
      .eq('dotation_personnel', true)
      .order('nom')
    if (error) onErr?.(error.message)
    setCats(data || [])
    setLoading(false)
  }

  useEffect(() => { chargerCatalogue() }, [])

  async function apresMutation() {
    await chargerCatalogue()
    onChange?.()
  }

  const parents = useMemo(
    () => parentsVetements(cats, { inclureInactifs: montreInactifs }),
    [cats, montreInactifs],
  )
  const optsFour = useMemo(
    () => [{ v: '', l: '— Aucun —' }, ...(fournisseurs || []).map(f => ({ v: f.id, l: f.nom }))],
    [fournisseurs],
  )

  function ouvrirNouvelArticle() {
    setEdit({
      nom: '',
      cle_dotation: 'polo',
      prix_unitaire: 28,
      disponible_commande: true,
      fournisseur_id: '',
      ref_fournisseur: '',
      actif: true,
    })
  }

  function ouvrirModifier(p) {
    setEdit({
      ...p,
      fournisseur_id: p.fournisseur_id || '',
      ref_fournisseur: p.ref_fournisseur || '',
      prix_unitaire: p.prix_unitaire ?? '',
    })
  }

  function ouvrirTaille(parentId) {
    setVarianteForm({
      parent_id: parentId || parents[0]?.id || '',
      variante: '',
      prix_unitaire: '',
    })
  }

  async function sauverParent(e) {
    e?.preventDefault?.()
    if (!gerer || !edit) return
    if (!String(edit.nom || '').trim()) { onErr?.('Nom requis.'); return }
    setBusy(true)
    const payload = payloadParentVetement(edit)
    let error
    if (edit.id) {
      ;({ error } = await supabase.from('stock_catalogue').update(payload).eq('id', edit.id))
      if (!error) {
        await supabase.from('stock_catalogue').update({
          disponible_commande: !!payload.disponible_commande,
          cle_dotation: payload.cle_dotation,
        }).eq('parent_id', edit.id)
      }
    } else {
      ;({ error } = await supabase.from('stock_catalogue').insert(payload))
    }
    setBusy(false)
    if (error) { onErr?.(error.message); return }
    onOk?.(edit.id ? 'Article mis à jour.' : 'Article ajouté.')
    setEdit(null)
    await apresMutation()
  }

  async function ajouterVariante(e) {
    e?.preventDefault?.()
    if (!gerer || !varianteForm?.parent_id) return
    const label = String(varianteForm.variante || '').trim()
    if (!label) { onErr?.('Indiquez la taille / variante.'); return }
    const parent = (cats || []).find(c => c.id === varianteForm.parent_id)
    if (!parent) return
    const deja = variantesDe(cats, parent.id, { inclureInactifs: true })
      .some(v => String(v.variante || '').toLowerCase() === label.toLowerCase())
    if (deja) { onErr?.(`La variante « ${label} » existe déjà.`); return }
    setBusy(true)
    const { error } = await supabase.from('stock_catalogue').insert(
      payloadVarianteVetement(parent, label, { prix_unitaire: varianteForm.prix_unitaire }),
    )
    setBusy(false)
    if (error) { onErr?.(error.message); return }
    onOk?.(`Taille « ${label} » ajoutée.`)
    setVarianteForm(null)
    await apresMutation()
  }

  async function ajouterTaillesStd(parent) {
    if (!gerer || !parent) return
    const existantes = new Set(
      variantesDe(cats, parent.id, { inclureInactifs: true }).map(v => String(v.variante || '').toUpperCase()),
    )
    const aCreer = TAILLES_STD.filter(t => !existantes.has(t))
    if (!aCreer.length) { onOk?.('Toutes les tailles XS–XXL sont déjà là.'); return }
    setBusy(true)
    const rows = aCreer.map(t => payloadVarianteVetement(parent, t))
    const { error } = await supabase.from('stock_catalogue').insert(rows)
    setBusy(false)
    if (error) { onErr?.(error.message); return }
    onOk?.(`${aCreer.length} taille(s) ajoutée(s) : ${aCreer.join(', ')}.`)
    await apresMutation()
  }

  async function majVariante(row, patch) {
    if (!gerer) return
    setBusy(true)
    const { error } = await supabase.from('stock_catalogue').update(patch).eq('id', row.id)
    setBusy(false)
    if (error) { onErr?.(error.message); return }
    await apresMutation()
  }

  async function desactiver(row) {
    if (!gerer) return
    setBusy(true)
    const { error } = await supabase.from('stock_catalogue').update({ actif: false }).eq('id', row.id)
    if (!error && !row.parent_id) {
      await supabase.from('stock_catalogue').update({ actif: false }).eq('parent_id', row.id)
    }
    setBusy(false)
    if (error) { onErr?.(error.message); return }
    onOk?.('Article désactivé.')
    await apresMutation()
  }

  if (loading) return <Loading />

  return (
    <div>
      <p style={{ color: 'var(--text-muted)', marginTop: 0, lineHeight: 1.45 }}>
        Catalogue des vêtements proposés aux volontaires (commandes payantes).
        Ajout et modification dans une fenêtre. Logistique et informatique peuvent modifier.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14, alignItems: 'center' }}>
        {gerer && <Btn onClick={ouvrirNouvelArticle}>+ Article</Btn>}
        {gerer && parents.length > 0 && (
          <Btn kind="soft" onClick={() => ouvrirTaille(parents[0].id)}>+ Taille</Btn>
        )}
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: 'var(--text-2)' }}>
          <input type="checkbox" checked={montreInactifs} onChange={e => setMontreInactifs(e.target.checked)} />
          Afficher inactifs
        </label>
      </div>

      {edit && (
        <Modal
          title={edit.id ? 'Modifier l’article' : 'Nouveau vêtement'}
          onClose={() => !busy && setEdit(null)}
          footer={(
            <>
              <Btn onClick={sauverParent} disabled={busy}>{busy ? '…' : 'Enregistrer'}</Btn>
              <Btn kind="soft" onClick={() => setEdit(null)} disabled={busy}>Annuler</Btn>
            </>
          )}
        >
          <F label="Nom" value={edit.nom || ''} set={v => setEdit(s => ({ ...s, nom: v }))} placeholder="Polo Heart's Angels" required />
          <Sel
            label="Famille"
            value={edit.cle_dotation || 'autre'}
            set={v => setEdit(s => ({ ...s, cle_dotation: v }))}
            options={CLES_VETEMENT}
          />
          <F
            label="Prix unitaire (€)"
            type="number"
            value={edit.prix_unitaire ?? ''}
            set={v => setEdit(s => ({ ...s, prix_unitaire: v }))}
            placeholder="28"
          />
          <Sel
            label="Fournisseur"
            value={edit.fournisseur_id || ''}
            set={v => setEdit(s => ({ ...s, fournisseur_id: v }))}
            options={optsFour}
          />
          <F
            label="Réf. fournisseur"
            value={edit.ref_fournisseur || ''}
            set={v => setEdit(s => ({ ...s, ref_fournisseur: v }))}
            placeholder="Condor…"
          />
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '4px 0 4px', fontSize: 13.5, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={!!edit.disponible_commande}
              onChange={e => setEdit(s => ({ ...s, disponible_commande: e.target.checked }))}
            />
            Proposé à la commande volontaire
          </label>
        </Modal>
      )}

      {varianteForm && (
        <Modal
          title="Ajouter une taille / variante"
          onClose={() => !busy && setVarianteForm(null)}
          footer={(
            <>
              <Btn onClick={ajouterVariante} disabled={busy}>{busy ? '…' : 'Créer'}</Btn>
              <Btn kind="soft" onClick={() => setVarianteForm(null)} disabled={busy}>Annuler</Btn>
            </>
          )}
        >
          <Sel
            label="Article"
            value={varianteForm.parent_id}
            set={v => setVarianteForm(s => ({ ...s, parent_id: v }))}
            options={parents.map(p => ({ v: p.id, l: p.nom }))}
          />
          <F
            label="Taille / variante"
            value={varianteForm.variante || ''}
            set={v => setVarianteForm(s => ({ ...s, variante: v }))}
            placeholder="M, 42, coupe femme…"
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '0 0 10px' }}>
            {TAILLES_STD.map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setVarianteForm(s => ({ ...s, variante: t }))}
                style={{
                  border: '1px solid var(--border)', borderRadius: 8, padding: '4px 10px',
                  background: varianteForm.variante === t ? 'var(--accent)' : 'var(--bg-alt)',
                  color: varianteForm.variante === t ? '#fff' : 'var(--text)',
                  cursor: 'pointer', fontWeight: 700, fontSize: 13,
                }}
              >{t}</button>
            ))}
          </div>
          <F
            label="Prix spécifique (€, optionnel)"
            type="number"
            value={varianteForm.prix_unitaire ?? ''}
            set={v => setVarianteForm(s => ({ ...s, prix_unitaire: v }))}
            placeholder="Vide = prix de l’article"
          />
          {varianteForm.parent_id && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '4px 0 0' }}>
              Déjà présentes : {variantesDe(cats, varianteForm.parent_id, { inclureInactifs: true }).map(v => v.variante || v.nom).join(', ') || 'aucune'}
            </p>
          )}
        </Modal>
      )}

      {parents.length === 0 ? (
        <Empty title="Aucun vêtement au catalogue" hint="Ajoutez un polo, une veste… puis leurs tailles." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {parents.map(p => {
            const vars = variantesDe(cats, p.id, { inclureInactifs: montreInactifs })
            return (
              <Card key={p.id} style={{ marginBottom: 0, opacity: p.actif === false ? 0.65 : 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--heading)' }}>{p.nom}</div>
                    <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>
                      {lblCleVetement(p.cle_dotation)}
                      {' · '}{fmtEuro(p.prix_unitaire)}
                      {p.disponible_commande ? ' · commandable' : ' · hors commande'}
                      {p.actif === false ? ' · inactif' : ''}
                      {p.ref_fournisseur ? ` · réf. ${p.ref_fournisseur}` : ''}
                    </div>
                  </div>
                  {gerer && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <Btn kind="soft" style={{ padding: '5px 10px' }} onClick={() => ouvrirModifier(p)}>Modifier</Btn>
                      <Btn kind="soft" style={{ padding: '5px 10px' }} onClick={() => ouvrirTaille(p.id)}>+ Taille</Btn>
                      <Btn kind="soft" style={{ padding: '5px 10px' }} disabled={busy} onClick={() => ajouterTaillesStd(p)}>
                        + XS–XXL
                      </Btn>
                      {p.actif !== false && (
                        <Btn kind="danger" style={{ padding: '5px 10px' }} disabled={busy} onClick={() => desactiver(p)}>
                          Désactiver
                        </Btn>
                      )}
                    </div>
                  )}
                </div>

                {vars.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 10 }}>
                    Aucune taille. Ajoutez XS–XXL ou une variante libre (pantalon, chaussures…).
                  </div>
                ) : (
                  <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {vars.map(v => (
                      <div
                        key={v.id}
                        style={{
                          display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap',
                          alignItems: 'center', padding: '6px 8px', borderRadius: 8,
                          background: 'var(--bg-alt)', opacity: v.actif === false ? 0.6 : 1,
                        }}
                      >
                        <div style={{ fontSize: 13.5 }}>
                          <strong>{v.variante || v.nom}</strong>
                          {' · '}
                          {v.prix_unitaire != null
                            ? fmtEuro(v.prix_unitaire)
                            : <span style={{ color: 'var(--text-muted)' }}>{fmtEuro(prixEffectif(v, p))} (article)</span>}
                        </div>
                        {gerer && (
                          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                            <input
                              type="number"
                              step="0.01"
                              placeholder="Prix"
                              defaultValue={v.prix_unitaire ?? ''}
                              onBlur={e => {
                                const val = e.target.value
                                const next = val === '' ? null : Number(val)
                                const cur = v.prix_unitaire == null ? null : Number(v.prix_unitaire)
                                if (next === cur) return
                                majVariante(v, { prix_unitaire: next })
                              }}
                              style={{
                                width: 88, padding: '4px 8px', borderRadius: 8,
                                border: '1px solid var(--border)', background: 'var(--surface)',
                                color: 'var(--text)', font: 'inherit', fontSize: 13,
                              }}
                            />
                            {v.actif !== false && (
                              <Btn kind="danger" style={{ padding: '3px 8px' }} disabled={busy}
                                onClick={() => majVariante(v, { actif: false })}>
                                Masquer
                              </Btn>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
