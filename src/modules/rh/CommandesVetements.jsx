import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Page, Card, Btn, F, Sel, Empty, Loading, Pill } from '@/components/ui'
import { taillesNormalisees } from '@/modules/fiche/adhesionFiche'
import {
  chargerCommandesVetements,
  chargerCatalogueVetements,
  creerCommandeVetement,
  annulerCommandeVetement,
  marquerPayee,
  marquerCommandee,
  livrerCommandeVetement,
  formCommandeDepuisCatalogue,
  optionsArticlesCommande,
  optionsTaillePourParent,
  fmtEuro,
  pillStatut,
  lblTypeVetement,
  lblStatutCommandeVetement,
} from './commandesVetements'
import { ouvrirPaiementBancontact } from './paiementVetement'

function nomProfil(p) {
  return [p?.prenom, p?.nom].filter(Boolean).join(' ') || p?.email || 'Volontaire'
}

export default function CommandesVetements() {
  const { profile, user, peutGererFiches, peutGererStock } = useAuth()
  const rh = peutGererFiches()
  const logistique = peutGererStock()
  const [searchParams, setSearchParams] = useSearchParams()
  const [rows, setRows] = useState([])
  const [cats, setCats] = useState([])
  const [profils, setProfils] = useState({})
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState(null)
  const [info, setInfo] = useState(null)
  const [filtre, setFiltre] = useState(rh ? 'ouvertes' : 'miennes')
  const [busy, setBusy] = useState(null)
  const [form, setForm] = useState(null)

  const articles = useMemo(() => optionsArticlesCommande(cats), [cats])

  useEffect(() => { charger() }, [profile?.id, rh])

  useEffect(() => {
    const p = searchParams.get('paiement')
    if (!p) return
    if (p === 'ok') {
      setInfo('Paiement Bancontact envoyé. Le statut passe à « payée » dès confirmation Stripe (parfois quelques secondes).')
      setFiltre('ouvertes')
    } else if (p === 'annule') {
      setInfo('Paiement annulé — la demande reste ouverte.')
    }
    setSearchParams({}, { replace: true })
    charger()
  }, [])

  async function charger() {
    if (!profile?.id) return
    setLoading(true)
    setErr(null)
    try {
      const [data, catalogue] = await Promise.all([
        chargerCommandesVetements({ toutes: rh, profileId: profile.id }),
        chargerCatalogueVetements(),
      ])
      setRows(data)
      setCats(catalogue)
      const ids = [...new Set(data.map(r => r.profile_id).filter(Boolean))]
      if (ids.length) {
        const { data: ps } = await supabase.from('profiles').select('id,prenom,nom,email,fiche').in('id', ids)
        setProfils(Object.fromEntries((ps || []).map(p => [p.id, p])))
      } else {
        setProfils({ [profile.id]: profile })
      }
    } catch (e) {
      setErr(e.message || 'Chargement impossible.')
    }
    setLoading(false)
  }

  const visibles = useMemo(() => rows.filter(r => {
    if (filtre === 'miennes') return r.profile_id === profile?.id
    if (filtre === 'ouvertes') return ['demande', 'payee', 'commandee'].includes(r.statut)
    if (filtre === 'demande') return r.statut === 'demande'
    if (filtre === 'payee') return r.statut === 'payee'
    if (filtre === 'commandee') return r.statut === 'commandee'
    if (filtre === 'livree') return r.statut === 'livree'
    if (filtre === 'annulee') return r.statut === 'annulee'
    return true
  }), [rows, filtre, profile?.id])

  async function agir(id, fn) {
    if (busy) return
    setBusy(id)
    setErr(null)
    try {
      await fn()
      await charger()
    } catch (e) {
      setErr(e.message || 'Action impossible.')
    }
    setBusy(null)
  }

  async function payerBancontact(id) {
    if (busy) return
    setBusy(id)
    setErr(null)
    setInfo(null)
    const res = await ouvrirPaiementBancontact(id)
    if (!res.ok) {
      setErr(res.nonConfigure
        ? 'Bancontact pas encore branché : il manque les secrets Stripe côté Supabase (voir NOTICE_stripe_bancontact.md). La RH peut marquer payée à la main.'
        : (res.error || 'Paiement impossible.'))
      setBusy(null)
    }
    // Si ok : redirection Stripe — pas de setBusy(null)
  }

  function ouvrirFormulaire() {
    if (!articles.length) {
      setErr('Aucun vêtement commandable. Logistique / IT doit les activer dans Stock → Vêtements.')
      return
    }
    const tailles = taillesNormalisees(profile?.fiche?.tailles, profile?.fiche?.dotation)
    const parent = cats.find(c => c.id === articles[0].v)
    const taillePref = parent?.cle_dotation ? tailles[parent.cle_dotation] : ''
    setForm({
      profile_id: profile.id,
      ...formCommandeDepuisCatalogue(cats, articles[0].v, taillePref),
    })
  }

  function changerArticle(parentId) {
    const tailles = taillesNormalisees(profile?.fiche?.tailles, profile?.fiche?.dotation)
    const parent = cats.find(c => c.id === parentId)
    const taillePref = parent?.cle_dotation ? tailles[parent.cle_dotation] : ''
    setForm(f => ({
      ...f,
      ...formCommandeDepuisCatalogue(cats, parentId, taillePref),
      profile_id: f.profile_id,
      notes: f.notes || '',
      quantite: f.quantite || 1,
    }))
  }

  function changerTaille(taille) {
    const opts = optionsTaillePourParent(cats, form.catalogue_parent_id)
    const choix = opts.find(o => o.v === taille)
    setForm(f => ({
      ...f,
      taille,
      catalogue_id: choix?.catalogue_id || f.catalogue_parent_id,
      prix_unitaire: choix?.prix ?? f.prix_unitaire,
    }))
  }

  async function soumettre() {
    if (!form || busy) return
    setBusy('new')
    setErr(null)
    try {
      await creerCommandeVetement({
        ...form,
        created_by: user?.id,
      })
      setForm(null)
      await charger()
    } catch (e) {
      setErr(e.message || 'Création impossible.')
    }
    setBusy(null)
  }

  if (loading) return <Page title="Commandes vêtements"><Loading /></Page>

  const optsTaille = form?.catalogue_parent_id
    ? optionsTaillePourParent(cats, form.catalogue_parent_id)
    : []

  return (
    <Page
      title="Commandes vêtements"
      subtitle="Les vêtements sont payants. Le catalogue (articles, tailles, prix) se configure dans Logistique → Stock → Vêtements."
    >
      {err && <div style={{ color: '#A32D2D', fontSize: 13, marginBottom: 10 }}>{err}</div>}
      {info && <div style={{ color: 'var(--heading)', fontSize: 13, marginBottom: 10 }}>{info}</div>}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <Btn onClick={ouvrirFormulaire} disabled={!articles.length}>+ Nouvelle commande</Btn>
        <Link to="/app/profil" style={{ fontSize: 13.5 }}>Mes tailles sur ma fiche ›</Link>
        {logistique && (
          <Link to="/app/stock" style={{ fontSize: 13.5 }}>Configurer le catalogue (Stock) ›</Link>
        )}
      </div>

      {!articles.length && (
        <Card style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 13.5, color: 'var(--text-muted)' }}>
            Aucun article proposé à la commande. Un coordinateur logistique ou l’informatique doit activer des vêtements dans <strong>Stock → Vêtements</strong>.
          </div>
        </Card>
      )}

      {form && (
        <Card style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 700, marginBottom: 8, color: 'var(--heading)' }}>Nouvelle commande</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: '0 12px' }}>
            <Sel
              label="Article"
              value={form.catalogue_parent_id}
              set={changerArticle}
              options={articles}
            />
            <Sel
              label="Taille"
              value={form.taille}
              set={changerTaille}
              options={optsTaille.length ? optsTaille : [{ v: '', l: '—' }]}
            />
            <F label="Quantité" type="number" value={form.quantite} set={v => setForm(f => ({ ...f, quantite: v }))} />
            <F label="Prix unitaire (€)" type="number" value={form.prix_unitaire} set={v => setForm(f => ({ ...f, prix_unitaire: v }))} />
            <F label="Notes" value={form.notes} set={v => setForm(f => ({ ...f, notes: v }))} placeholder="Couleur, coupe…" />
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '8px 0' }}>
            Total estimé : <strong>{fmtEuro((Number(form.prix_unitaire) || 0) * Math.max(1, Number(form.quantite) || 1))}</strong>
            {' '}— à régler à l’ASBL avant commande fournisseur.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Btn onClick={soumettre} disabled={!!busy}>{busy === 'new' ? 'Envoi…' : 'Envoyer la demande'}</Btn>
            <Btn kind="soft" onClick={() => setForm(null)} disabled={!!busy}>Annuler</Btn>
          </div>
        </Card>
      )}

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {(rh
          ? [
            { v: 'ouvertes', l: 'Ouvertes' },
            { v: 'demande', l: 'Demandes' },
            { v: 'payee', l: 'Payées' },
            { v: 'commandee', l: 'Chez fournisseur' },
            { v: 'livree', l: 'Livrées' },
            { v: 'toutes', l: 'Toutes' },
          ]
          : [
            { v: 'miennes', l: 'Mes commandes' },
            { v: 'ouvertes', l: 'En cours' },
            { v: 'livree', l: 'Livrées' },
          ]
        ).map(o => (
          <Btn key={o.v} kind={filtre === o.v ? undefined : 'soft'} onClick={() => setFiltre(o.v)} style={{ padding: '6px 12px' }}>
            {o.l}
          </Btn>
        ))}
      </div>

      {visibles.length === 0 ? (
        <Empty title="Aucune commande" hint="Passez une commande après avoir encodé vos tailles." />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visibles.map(r => {
            const p = profils[r.profile_id]
            const pill = pillStatut(r.statut)
            const mienne = r.profile_id === profile?.id
            return (
              <Card key={r.id} style={{ marginBottom: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--heading)' }}>
                      {r.libelle || lblTypeVetement(r.type)}
                      {r.taille ? ` · ${r.taille}` : ''}
                      {r.quantite > 1 ? ` ×${r.quantite}` : ''}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 2 }}>
                      {rh ? <>{nomProfil(p)} · </> : null}
                      {fmtEuro(r.montant)}
                      {r.paye_le ? ` · payée le ${r.paye_le}` : ''}
                      {r.mode_paiement === 'bancontact' ? ' · Bancontact' : r.mode_paiement === 'manuel' ? ' · manuel' : ''}
                      {r.commandee_le ? ` · commandée le ${r.commandee_le}` : ''}
                      {r.livree_le ? ` · livrée le ${r.livree_le}` : ''}
                    </div>
                    {r.notes && <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>{r.notes}</div>}
                  </div>
                  <Pill bg={pill.bg} color={pill.fg}>{lblStatutCommandeVetement(r.statut)}</Pill>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
                  {(mienne || rh) && r.statut === 'demande' && (
                    <Btn style={{ padding: '4px 10px' }} disabled={busy === r.id}
                      onClick={() => payerBancontact(r.id)}>
                      {busy === r.id ? 'Redirection…' : 'Payer Bancontact'}
                    </Btn>
                  )}
                  {mienne && r.statut === 'demande' && (
                    <Btn kind="danger" style={{ padding: '4px 10px' }} disabled={busy === r.id}
                      onClick={() => agir(r.id, () => annulerCommandeVetement(r.id))}>
                      Annuler ma demande
                    </Btn>
                  )}
                  {rh && r.statut === 'demande' && (
                    <Btn kind="soft" style={{ padding: '4px 10px' }} disabled={busy === r.id}
                      onClick={() => agir(r.id, () => marquerPayee(r.id))}>
                      Marquer payée (manuel)
                    </Btn>
                  )}
                  {rh && r.statut === 'payee' && (
                    <Btn style={{ padding: '4px 10px' }} disabled={busy === r.id}
                      onClick={() => agir(r.id, () => marquerCommandee(r.id))}>
                      Commandée fournisseur
                    </Btn>
                  )}
                  {rh && (r.statut === 'commandee' || r.statut === 'payee') && (
                    <Btn style={{ padding: '4px 10px' }} disabled={busy === r.id}
                      onClick={() => agir(r.id, () => livrerCommandeVetement(r.id))}>
                      Remise / livrée
                    </Btn>
                  )}
                  {rh && ['demande', 'payee', 'commandee'].includes(r.statut) && (
                    <Btn kind="soft" style={{ padding: '4px 10px' }} disabled={busy === r.id}
                      onClick={() => agir(r.id, () => annulerCommandeVetement(r.id))}>
                      Annuler
                    </Btn>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </Page>
  )
}
