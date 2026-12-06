import { useEffect, useState, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { Card, Btn, TA, Pill, Loading, Tabs, fmtAdresse, AdresseAffichee } from '@/components/ui'
import { lblRoleMission } from '@/modules/fiche/ficheSchema'
import { fmtDatesSouhait } from './datesSouhait'
import { ticketsCarburantMission, TicketVue, PhotosCotesVue, photoDataUrl } from './TerrainPhotos'
import { ApercuPartenaire } from './RapportPartenaire'
import {
  lblStatutBase, estSurPlace, PARCOURS_TERRAIN, heureEtapeVecteur,
  protocoleDetresse, injectionsDetresse, lblVoieDetresse,
  CHECKLISTS, itemsChecklistTous, snapshotHorairesPartenaire,
} from './missionSchema'
import { imprimerHtml, telechargerHtml, imprimerApercuIframe } from './documentA4'
import {
  cheminsPhotosMission, cheminsPhotosLogistique,
  htmlRapportAsbl, htmlRapportPartenaire, htmlRapportLogistique, nomFichierRapport,
} from './rapportMissionHtml'

function fmtDt(v) {
  if (!v) return ''
  return new Date(v).toLocaleString('fr-BE', { dateStyle: 'short', timeStyle: 'short' }).replace(' ', ' · ')
}

function prisesAdministrees(md) {
  const p = md.prises
  if (Array.isArray(p)) return p.filter(x => x?.heure || x?.donne)
  if (p && typeof p === 'object') {
    if (Array.isArray(p.events)) {
      return p.events.map(h => (
        typeof h === 'string'
          ? { heure: h }
          : { heure: h?.heure || h?.reelle || '', stock: h?.stock || '' }
      ))
    }
    return Object.entries(p).filter(([, x]) => x?.donne).map(([h, x]) => ({ heure: x.reelle || h, stock: x.stock || '' }))
  }
  return []
}

function vide(v) {
  return v == null || v === ''
}

export default function RapportJournee({ s, souhaitId, flash, onMission }) {
  const { profile } = useAuth()
  const [m, setM] = useState(s?.mission || {})
  const [equipe, setEquipe] = useState([])
  const [meds, setMeds] = useState([])
  const [rows, setRows] = useState([])
  const [conso, setConso] = useState([])
  const [loading, setLoading] = useState(true)
  const [vue, setVue] = useState('asbl')
  const [medical, setMedical] = useState(s?.mission?.rapport_medical || '')
  const [notes, setNotes] = useState(s?.mission?.rapport_observations || '')
  const [saving, setSaving] = useState(false)
  const [f, setF] = useState({ deroulement: '', etat_patient: '', observations: '' })
  const [apercu, setApercu] = useState(null)
  const [busyDoc, setBusyDoc] = useState(false)
  const apercuRef = useRef(null)
  const set = (k, v) => setF(x => ({ ...x, [k]: v }))

  useEffect(() => { charger() }, [souhaitId])
  useEffect(() => {
    document.body.classList.toggle('ha-fiche-ouverte', !!apercu)
    return () => document.body.classList.remove('ha-fiche-ouverte')
  }, [apercu])
  useEffect(() => {
    setM(s?.mission || {})
    setMedical(s?.mission?.rapport_medical || '')
    setNotes(s?.mission?.rapport_observations || '')
  }, [s?.id, s?.mission?.rapport_medical, s?.mission?.rapport_observations])

  async function charger() {
    setLoading(true)
    const [{ data: eq }, { data: ints }, { data: dem }, { data: rap }, { data: so }, { data: stock }] = await Promise.all([
      supabase.from('souhait_personnel').select('*, profiles(prenom,nom,role)').eq('souhait_id', souhaitId),
      supabase.from('souhait_medicaments').select('*').eq('souhait_id', souhaitId),
      supabase.from('demandes_souhaits').select('id').eq('souhait_id', souhaitId).limit(1),
      supabase.from('souhait_rapports').select('*').eq('souhait_id', souhaitId).order('created_at', { ascending: false }),
      supabase.from('souhaits').select('mission').eq('id', souhaitId).single(),
      supabase.rpc('stock_conso_souhait', { p_souhait: souhaitId }),
    ])
    let all = ints || []
    if (dem?.[0]) {
      const { data: pm } = await supabase.from('souhait_medicaments').select('*').eq('demande_id', dem[0].id)
      all = [...all, ...(pm || [])]
    }
    setEquipe(eq || [])
    setMeds(all)
    setRows(rap || [])
    if (so?.mission) setM(so.mission)
    setConso(stock?.items || [])
    setLoading(false)
  }

  async function patchMission(extra) {
    const { data: fresh } = await supabase.from('souhaits').select('mission').eq('id', souhaitId).single()
    const mission = { ...(fresh?.mission || m || {}), ...extra }
    const { error } = await supabase.from('souhaits').update({ mission }).eq('id', souhaitId)
    if (error) { alert('Erreur : ' + error.message); return false }
    setM(mission)
    onMission?.(mission)
    return true
  }

  async function sauverTerrain() {
    setSaving(true)
    const ok = await patchMission({
      rapport_medical: medical.trim() || null,
      rapport_observations: notes.trim() || null,
    })
    setSaving(false)
    if (ok) flash('Compte-rendu de la journée enregistré.')
  }

  async function publierPartenaire() {
    if (!f.deroulement.trim() && !f.observations.trim() && !f.etat_patient.trim()) {
      alert('Renseignez au moins comment s’est passée la journée, visible du partenaire.')
      return
    }
    setSaving(true)
    const { error } = await supabase.from('souhait_rapports').insert({
      souhait_id: souhaitId,
      profile_id: profile?.id,
      auteur_nom: `${profile?.prenom || ''} ${profile?.nom || ''}`.trim(),
      role_auteur: profile?.role,
      deroulement: f.deroulement.trim() || null,
      etat_patient: f.etat_patient.trim() || null,
      observations: f.observations.trim() || null,
      horaires: snapshotHorairesPartenaire(m),
    })
    setSaving(false)
    if (error) { alert('Erreur : ' + error.message); return }
    setF({ deroulement: '', etat_patient: '', observations: '' })
    charger()
    flash('Rapport partenaire ajouté (brouillon). Publiez-le pour qu’il soit visible.')
  }

  async function togglePublie(r) {
    const nv = !r.publie
    const patch = { publie: nv, publie_le: nv ? new Date().toISOString() : null }
    if (nv && (!r.horaires || (Array.isArray(r.horaires) && !r.horaires.length))) {
      patch.horaires = snapshotHorairesPartenaire(m)
    }
    await supabase.from('souhait_rapports').update(patch).eq('id', r.id)
    charger()
    flash(nv ? 'Rapport publié (visible du partenaire).' : 'Rapport dépublié.')
  }

  function reprendreJournee() {
    setF({
      deroulement: medical.trim(),
      etat_patient: f.etat_patient,
      observations: f.observations,
    })
  }

  async function imagesPourDocument() {
    const chemins = vue === 'asbl'
      ? cheminsPhotosMission(m)
      : vue === 'logistique'
        ? cheminsPhotosLogistique(m)
        : []
    const images = {}
    await Promise.all(chemins.map(async path => {
      images[path] = await photoDataUrl(path)
    }))
    return images
  }

  async function htmlCourant(images) {
    if (vue === 'partenaire') {
      const publie = rows.find(r => r.publie) || rows[0]
      return htmlRapportPartenaire({
        s,
        vecteursHoraires: Array.isArray(publie?.horaires) && publie.horaires.length
          ? publie.horaires
          : snapshotHorairesPartenaire(m),
        deroulement: (publie?.deroulement || f.deroulement || medical).trim(),
        etat: (publie?.etat_patient || f.etat_patient).trim(),
        observations: (publie?.observations || f.observations).trim(),
      })
    }
    if (vue === 'logistique') {
      return htmlRapportLogistique({ s, m, equipe, conso, images, notes })
    }
    return htmlRapportAsbl({ s, m, equipe, meds, conso, images, medical, notes })
  }

  function nomFichierCourant() {
    if (vue === 'partenaire') return nomFichierRapport(s, 'partenaire')
    if (vue === 'logistique') return nomFichierRapport(s, 'logistique')
    return nomFichierRapport(s, 'ASBL')
  }

  async function ouvrirRapportA4() {
    setBusyDoc(true)
    try {
      const images = await imagesPourDocument()
      const { html } = await htmlCourant(images)
      imprimerHtml(html, setApercu)
    } catch (e) {
      alert('Impossible de préparer le document : ' + (e?.message || e))
    }
    setBusyDoc(false)
  }

  async function telechargerRapportA4() {
    setBusyDoc(true)
    try {
      const images = await imagesPourDocument()
      const { html } = await htmlCourant(images)
      telechargerHtml(nomFichierCourant(), html)
    } catch (e) {
      alert('Impossible de préparer le document : ' + (e?.message || e))
    }
    setBusyDoc(false)
  }

  if (loading) return <Loading />

  const vecteurs = Array.isArray(m.vecteurs) ? m.vecteurs : []
  const tickets = ticketsCarburantMission(m)
  const patient = `${s?.beneficiaire_prenom || ''} ${s?.beneficiaire_nom || ''}`.trim() || 'Bénéficiaire'
  const ddn = s?.beneficiaire_ddn ? new Date(s.beneficiaire_ddn).toLocaleDateString('fr-BE') : ''
  const pec = m.pec_type === 'Domicile du patient' ? m.patient_adresse : m.pec_adresse

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="no-print">
        <Tabs
          value={vue}
          onChange={setVue}
          items={[
            { v: 'asbl', l: 'Rapport ASBL' },
            { v: 'logistique', l: 'Rapport logistique' },
            { v: 'partenaire', l: 'Rapport partenaire' },
          ]}
        />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', margin: '4px 0 12px' }}>
          <Btn onClick={ouvrirRapportA4} disabled={busyDoc}>{busyDoc ? 'Préparation du document…' : 'Ouvrir le rapport A4'}</Btn>
          <Btn kind="soft" onClick={telechargerRapportA4} disabled={busyDoc}>Télécharger</Btn>
          <span style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
            Document A4 généré — pas une capture d’écran de l’application.
          </span>
        </div>
      </div>

      {vue === 'asbl' && (
        <div className="ha-rapport-print">
          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 4 }}>Rapport de la journée — ASBL</div>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 10px' }}>
              Compte-rendu interne : tout ce qui s’est passé sur le terrain (photos, horaires des deux vecteurs, km, essence, soins). Ce n’est pas la fiche de préparation.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '8px 18px', fontSize: 13.5 }}>
              <Ligne k="Patient" v={patient} />
              {ddn && <Ligne k="Né(e) le" v={ddn} />}
              <Ligne k="Date" v={fmtDatesSouhait(s)} />
              <Ligne k="Statut" v={s?.statut === 'realise' ? 'Réalisé' : s?.statut === 'en_cours' ? 'En cours' : s?.statut} />
              <Ligne k="Démarré" v={fmtDt(m.demarre_le) || '—'} />
              <Ligne k="Clôturé" v={fmtDt(m.cloture_le) || '—'} />
            </div>
            {s?.description && (
              <div style={{ fontSize: 14, color: 'var(--text)', fontStyle: 'italic', marginTop: 10 }}>« {s.description} »</div>
            )}
          </Card>

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>Lieux du jour</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 12, fontSize: 13.5 }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--heading)', textTransform: 'uppercase', letterSpacing: .4, marginBottom: 6 }}>Prise en charge</div>
                <Ligne k="Lieu" v={m.pec_type || '—'} />
                {m.pec_institution && <Ligne k="Institution" v={m.pec_institution} />}
                {fmtAdresse(pec) ? <AdresseAffichee value={pec} compact /> : null}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--heading)', textTransform: 'uppercase', letterSpacing: .4, marginBottom: 6 }}>Destination</div>
                {fmtAdresse(m.dest_adresse) ? <AdresseAffichee value={m.dest_adresse} compact /> : <Ligne k="Adresse" v="—" />}
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--heading)', textTransform: 'uppercase', letterSpacing: .4, marginBottom: 6 }}>Retour</div>
                <Ligne k="Type" v={m.retour_type || '—'} />
                {m.retour_precisions && <Ligne k="Précisions" v={m.retour_precisions} />}
              </div>
            </div>
          </Card>

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>Équipage</div>
            {equipe.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun volontaire affecté.</div>}
            {equipe.map(e => {
              const stPerso = m.personnel_statuts?.[e.user_id]
              const heureSurPlace = m.personnel_heures?.[e.user_id]
              const role = lblRoleMission(e.role_mission) || e.role_mission
              const vec = vecteurs.find(v => v.id === e.vecteur_id)
              return (
                <div key={e.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', fontSize: 13.5, marginBottom: 8, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>{e.profiles?.prenom} {e.profiles?.nom}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {[role, vec?.nom, vec?.plaque].filter(Boolean).join(' · ') || 'Rôle non précisé'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <Pill color={estSurPlace(stPerso) ? '#3B6D11' : '#7A7470'} bg={estSurPlace(stPerso) ? '#EAF3DE' : '#F3F1EF'}>
                      {lblStatutBase(stPerso) || '—'}
                    </Pill>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 4 }}>
                      Sur place base : {fmtDt(heureSurPlace) || '—'}
                    </div>
                  </div>
                </div>
              )
            })}
          </Card>

          {vecteurs.length === 0 && (
            <Card><div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun vecteur encodé.</div></Card>
          )}
          {vecteurs.map(v => (
            <BlocVecteurAsbl key={v.id} v={v} m={m} equipe={equipe} />
          ))}

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 4 }}>Comment s’est passée la journée</div>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 10px' }}>
              Récit de la mission (émotions, soins donnés, incidents). La pathologie et le dossier médical restent dans « Préparer le dossier » — ne les recopiez pas ici.
            </p>
            <TA
              label="Récit de la journée"
              value={medical}
              set={setMedical}
              rows={8}
              placeholder="Ex. : belle journée, repas en famille, 2 changes, tous les traitements donnés…"
            />
            <TA
              label="Notes logistiques (interne)"
              value={notes}
              set={setNotes}
              rows={3}
              placeholder="Véhicule, matériel, incidents pratiques…"
            />
            <div className="no-print">
              <Btn onClick={sauverTerrain} disabled={saving}>{saving ? '…' : 'Enregistrer le récit'}</Btn>
            </div>
          </Card>

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>Traitements administrés pendant la journée</div>
            {meds.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun traitement encodé.</div>}
            {meds.map(md => {
              const prises = prisesAdministrees(md)
              return (
                <div key={md.id} style={{ borderLeft: '3px solid var(--accent)', padding: '2px 0 6px 10px', marginBottom: 6 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{md.medicament}{md.dosage ? ` · ${md.dosage}` : ''}</div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                    {prises.length
                      ? `Administré : ${prises.map(p => p.heure || '?').join(', ')}`
                      : 'Non administré'}
                  </div>
                </div>
              )
            })}
          </Card>

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>Protocole de détresse</div>
            {(() => {
              const proto = protocoleDetresse(m)
              const lignes = proto.lignes.filter(r => (r.medicament || '').trim() || (r.dosage || '').trim())
              const injs = injectionsDetresse(m)
              return (
                <>
                  {lignes.length === 0
                    ? <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 8 }}>Aucun protocole encodé.</div>
                    : lignes.map((r, i) => (
                      <div key={r.id || i} style={{ borderLeft: '3px solid #A32D2D', padding: '2px 0 6px 10px', marginBottom: 6 }}>
                        <div style={{ fontSize: 13.5, fontWeight: 600 }}>{r.medicament || '—'}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                          {[r.dosage && `Dosage ${r.dosage}`, r.voie && `voie ${lblVoieDetresse(r.voie)}`].filter(Boolean).join(' · ') || 'Dosage / voie non précisés'}
                        </div>
                      </div>
                    ))}
                  {proto.notes ? <p style={{ fontSize: 13, color: 'var(--text-2)', margin: '0 0 10px', whiteSpace: 'pre-wrap' }}>{proto.notes}</p> : null}
                  <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .4, margin: '10px 0 6px' }}>Injections du jour</div>
                  {injs.length === 0
                    ? <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucune injection enregistrée.</div>
                    : injs.map(inj => (
                      <div key={inj.id} style={{ fontSize: 13.5, marginBottom: 8, padding: '8px 10px', background: '#FCEBEB', borderRadius: 10 }}>
                        <div style={{ fontWeight: 700, color: '#A32D2D' }}>Injecté {fmtDt(inj.injecte_le) || '—'}</div>
                        <div style={{ fontSize: 12.5, color: 'var(--text-2)', marginTop: 4 }}>
                          {[inj.par_nom, inj.medecin_coordinateur_prevenu && 'médecin coordinateur prévenu', inj.coordinateur_medical_prevenu && 'coordinateur médical (président) prévenu', inj.traitements_revus && 'traitements revus'].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    ))}
                </>
              )
            })()}
          </Card>

          {conso.length > 0 && (
            <Card>
              <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>Matériel utilisé</div>
              {conso.map((it, i) => (
                <div key={i} style={{ fontSize: 13.5, marginBottom: 4 }}>
                  {it.nom}
                  {it.mode === 'oxygene' && it.pression_bar != null ? ` · ${it.pression_bar} bar` : ''}
                  {it.quantite != null && it.mode !== 'oxygene' ? ` · qté ${it.quantite}` : ''}
                </div>
              ))}
            </Card>
          )}

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 4 }}>Carburant — tickets à rembourser / carte</div>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 12px' }}>
              Tickets (carte essence non utilisée) à envoyer à la société qui prête l’ambulance. Carte essence : pas de photo.
            </p>
            {tickets.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun plein enregistré.</div>}
            {tickets.map(t => (
              <div key={t.id} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>{t.nom}{t.essence != null && t.essence !== '' ? ` · essence au départ ${t.essence} %` : ''}</div>
                {t.matin?.carte_essence && <div style={{ fontSize: 13, color: '#3B6D11', marginBottom: 6 }}>Plein du matin — carte essence</div>}
                {t.matin?.path && <TicketVue meta={t.matin} titre="Plein du matin" />}
                {t.soir?.carte_essence && <div style={{ fontSize: 13, color: '#3B6D11', marginBottom: 6 }}>Plein du retour — carte essence</div>}
                {t.soir?.path && <TicketVue meta={t.soir} titre="Plein du retour" />}
              </div>
            ))}
          </Card>
        </div>
      )}

      {vue === 'logistique' && (
        <div className="ha-rapport-print">
          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 4 }}>Rapport logistique — fin de mission</div>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 10px' }}>
              Synthèse véhicule et matériel : km, checklists, carrosserie / dégâts, consommables, O₂, essence.
              Sans récit médical ni traitements (ceux-ci restent dans le rapport ASBL).
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '8px 18px', fontSize: 13.5 }}>
              <Ligne k="Patient" v={patient} />
              <Ligne k="Date" v={fmtDatesSouhait(s)} />
              <Ligne k="Démarré" v={fmtDt(m.demarre_le) || '—'} />
              <Ligne k="Clôturé" v={fmtDt(m.cloture_le) || '—'} />
            </div>
          </Card>

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>Équipage</div>
            {equipe.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun volontaire affecté.</div>}
            {equipe.map(e => {
              const role = lblRoleMission(e.role_mission) || e.role_mission
              const vec = vecteurs.find(v => v.id === e.vecteur_id)
              return (
                <div key={e.id} style={{ fontSize: 13.5, marginBottom: 6 }}>
                  <strong>{e.profiles?.prenom} {e.profiles?.nom}</strong>
                  <span style={{ color: 'var(--text-muted)' }}>
                    {' · '}{[role, vec?.nom, vec?.plaque].filter(Boolean).join(' · ')}
                  </span>
                </div>
              )
            })}
          </Card>

          {vecteurs.length === 0 && (
            <Card><div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun vecteur encodé.</div></Card>
          )}
          {vecteurs.map(v => (
            <BlocVecteurLogistique key={v.id} v={v} m={m} equipe={equipe} />
          ))}

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>Consommables et O₂ utilisés</div>
            {conso.length === 0 && (
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun consommable / O₂ enregistré.</div>
            )}
            {conso.map((it, i) => (
              <div key={i} style={{ fontSize: 13.5, marginBottom: 4 }}>
                {it.nom}
                {it.mode === 'oxygene' && it.pression_bar != null ? ` · ${it.pression_bar} bar` : ''}
                {it.quantite != null && it.mode !== 'oxygene' ? ` · qté ${it.quantite}` : ''}
                {it.mode === 'oxygene' ? ' (O₂)' : ''}
              </div>
            ))}
          </Card>

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 4 }}>Essence — plein / carte / tickets</div>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 12px' }}>
              Tickets à rembourser si la carte essence n’a pas été utilisée.
            </p>
            {tickets.length === 0 && <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Aucun plein enregistré.</div>}
            {tickets.map(t => (
              <div key={t.id} style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>
                  {t.nom}{t.essence != null && t.essence !== '' ? ` · essence au départ ${t.essence} %` : ''}
                </div>
                {t.matin?.carte_essence && <div style={{ fontSize: 13, color: '#3B6D11', marginBottom: 6 }}>Plein du matin — carte essence</div>}
                {t.matin?.path && <TicketVue meta={t.matin} titre="Plein du matin" />}
                {t.soir?.carte_essence && <div style={{ fontSize: 13, color: '#3B6D11', marginBottom: 6 }}>Plein du retour — carte essence</div>}
                {t.soir?.path && <TicketVue meta={t.soir} titre="Plein du retour" />}
              </div>
            ))}
          </Card>

          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 4 }}>Notes logistiques</div>
            <TA
              label="Notes (interne)"
              value={notes}
              set={setNotes}
              rows={3}
              placeholder="Véhicule, matériel, incidents pratiques…"
            />
            <div className="no-print">
              <Btn onClick={sauverTerrain} disabled={saving}>{saving ? '…' : 'Enregistrer les notes'}</Btn>
            </div>
          </Card>
        </div>
      )}

      {vue === 'partenaire' && (
        <div className="ha-rapport-print">
          <Card>
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 4 }}>Rapport pour le partenaire</div>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 10px' }}>
              Ce que l’institution ou la famille doit voir : le patient, comment s’est passée la journée, et les heures sur le trajet (prise en charge, destination, retour). Pas l’état du véhicule, pas les km, pas la base.
            </p>
            <ApercuPartenaire
              patient={s?.beneficiaire_prenom || patient}
              dateTxt={fmtDatesSouhait(s)}
              souhait={s?.description}
              vecteurs={snapshotHorairesPartenaire(m)}
              deroulement={f.deroulement || medical}
              etat={f.etat_patient}
              observations={f.observations}
            />
          </Card>

          <Card className="no-print">
            <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 4 }}>Texte à publier</div>
            <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '0 0 10px' }}>
              Les horaires ci-dessus sont repris automatiquement. Rédigez seulement le récit — sans pathologie de dossier, sans km, sans photos de véhicule.
            </p>
            {medical.trim() && (
              <div style={{ marginBottom: 10 }}>
                <Btn kind="soft" onClick={reprendreJournee}>Reprendre le récit interne</Btn>
              </div>
            )}
            <TA label="Comment s’est passée la journée" value={f.deroulement} set={v => set('deroulement', v)} rows={5} placeholder="Accueil, émotions, repas, déroulement…" />
            <TA label="État du patient au retour" value={f.etat_patient} set={v => set('etat_patient', v)} rows={2} />
            <TA label="Observations pour le partenaire" value={f.observations} set={v => set('observations', v)} rows={2} />
            <Btn onClick={publierPartenaire} disabled={saving}>{saving ? '…' : 'Ajouter le rapport partenaire'}</Btn>
            {rows.length === 0 && (
              <p style={{ fontSize: 12.5, color: 'var(--text-muted)', margin: '10px 0 0' }}>Pas encore de version partenaire. Le rapport ASBL reste interne.</p>
            )}
          </Card>

          {rows.map(r => (
            <Card key={r.id}>
              <div className="no-print" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>{r.auteur_nom} · {new Date(r.created_at).toLocaleDateString('fr-BE')}</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Pill color={r.publie ? '#3B6D11' : '#BA7517'} bg={r.publie ? '#EAF3DE' : '#FAEEDA'}>{r.publie ? 'Publié' : 'Brouillon'}</Pill>
                  <Btn kind={r.publie ? 'soft' : 'ok'} onClick={() => togglePublie(r)} style={{ padding: '5px 10px' }}>{r.publie ? 'Dépublier' : 'Publier'}</Btn>
                </div>
              </div>
              <ApercuPartenaire
                patient={s?.beneficiaire_prenom || patient}
                dateTxt={fmtDatesSouhait(s)}
                souhait={s?.description}
                vecteurs={Array.isArray(r.horaires) && r.horaires.length ? r.horaires : snapshotHorairesPartenaire(m)}
                deroulement={r.deroulement}
                etat={r.etat_patient}
                observations={r.observations}
              />
            </Card>
          ))}
        </div>
      )}

      {apercu && (
        <div className="ha-fiche-apercu">
          <div className="ha-fiche-apercu-bar no-print">
            <Btn onClick={() => imprimerApercuIframe(apercuRef.current)}>🖨 Imprimer / PDF</Btn>
            <Btn kind="soft" onClick={telechargerRapportA4}>Télécharger</Btn>
            <Btn kind="soft" onClick={() => setApercu(null)}>Fermer</Btn>
            <span style={{ fontSize: 12.5, color: 'var(--text-muted)', alignSelf: 'center' }}>
              C’est le rapport A4 généré. Si l’app capture l’écran, utilisez Télécharger puis imprimez le fichier.
            </span>
          </div>
          <iframe ref={apercuRef} title="Rapport de mission" srcDoc={apercu} />
        </div>
      )}
    </div>
  )
}

function BlocVecteurLogistique({ v, m, equipe }) {
  const photos = (m.terrain_photos || {})[v.id] || {}
  const crew = (equipe || []).filter(e => e.vecteur_id === v.id)
  const vc = (m.vecteur_checklists || {})[v.id] || {}
  const dep = Number(v.kms_depart)
  const ret = Number(v.kms_retour)
  const delta = Number.isFinite(dep) && Number.isFinite(ret) ? String(Math.round(ret - dep)) : null
  return (
    <Card>
      <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>
        {[v.nom, v.type_transport, v.plaque].filter(Boolean).join(' · ') || 'Véhicule'}
      </div>
      {crew.length > 0 && (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
          {crew.map(e => `${e.profiles?.prenom || ''} ${e.profiles?.nom || ''}`.trim()).filter(Boolean).join(' · ')}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: '6px 14px', fontSize: 13, marginBottom: 12 }}>
        <Ligne k="KM départ" v={vide(v.kms_depart) ? '—' : String(v.kms_depart)} />
        <Ligne k="KM retour" v={vide(v.kms_retour) ? '—' : String(v.kms_retour)} />
        <Ligne k="KM parcourus" v={delta || '—'} />
        <Ligne k="Essence au départ" v={vide(v.essence_pct) ? '—' : `${v.essence_pct} %`} />
      </div>
      <ChecklistsVecteur m={m} vc={vc} />
      <CarrosserieResume snap={photos.carrosserie_depart} titre="Carrosserie — départ" />
      <CarrosserieResume snap={photos.carrosserie_retour} titre="Carrosserie — retour" />
      <PhotosCotesVue coins={photos.coins || {}} titre="Photos des 4 côtés — départ" />
      <PhotosCotesVue coins={photos.coins_retour || {}} titre="Photos des 4 côtés — retour" />
    </Card>
  )
}

function CarrosserieResume({ snap, titre }) {
  const marks = (snap?.marks || []).filter(mk => mk && !mk.ancien)
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .4, marginBottom: 6 }}>
        {titre}
      </div>
      {snap?.confirme && marks.length === 0 && (
        <div style={{ fontSize: 13, color: '#3B6D11' }}>Confirmé sans dégât nouveau.</div>
      )}
      {!snap?.confirme && marks.length === 0 && (
        <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>Non renseigné.</div>
      )}
      {marks.length > 0 && (
        <div style={{ fontSize: 13.5 }}>
          <strong>{marks.length} zone{marks.length > 1 ? 's' : ''} endommagée{marks.length > 1 ? 's' : ''}</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {marks.map((mk, i) => (
              <li key={mk.id || i}>
                {mk.zoneLabel || mk.zoneId || mk.vue || 'Zone'}
                {mk.photo?.path ? ' · photo' : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function BlocVecteurAsbl({ v, m, equipe }) {
  const photos = (m.terrain_photos || {})[v.id] || {}
  const crew = (equipe || []).filter(e => e.vecteur_id === v.id)
  const vc = (m.vecteur_checklists || {})[v.id] || {}
  return (
    <Card>
      <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 8 }}>
        {[v.nom, v.type_transport, v.plaque].filter(Boolean).join(' · ') || 'Véhicule'}
      </div>
      {crew.length > 0 && (
        <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 10 }}>
          {crew.map(e => `${e.profiles?.prenom || ''} ${e.profiles?.nom || ''}`.trim()).filter(Boolean).join(' · ')}
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: '6px 14px', fontSize: 13, marginBottom: 12 }}>
        <Ligne k="KM départ" v={vide(v.kms_depart) ? '—' : String(v.kms_depart)} />
        <Ligne k="KM retour" v={vide(v.kms_retour) ? '—' : String(v.kms_retour)} />
        <Ligne k="Essence au départ" v={vide(v.essence_pct) ? '—' : `${v.essence_pct} %`} />
      </div>

      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .4, margin: '4px 0 8px' }}>
        Horaires de tous les statuts
      </div>
      <table className="ha-rapport-heures">
        <tbody>
          {PARCOURS_TERRAIN.map(e => (
            <tr key={e.id}>
              <td>{e.l}</td>
              <td>{fmtDt(heureEtapeVecteur(m, v.id, e.id)) || '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <PhotosCotesVue coins={photos.coins || {}} titre="Photos des 4 côtés — départ" />
      <PhotosCotesVue coins={photos.coins_retour || {}} titre="Photos des 4 côtés — rentrée" />

      <ChecklistsVecteur m={m} vc={vc} />
    </Card>
  )
}

function ChecklistsVecteur({ m, vc }) {
  const secs = Object.entries(CHECKLISTS).map(([sec, def]) => {
    const etat = vc[sec] || {}
    const faits = itemsChecklistTous(sec, m).filter(it => etat[it])
    return { titre: def.titre, faits }
  }).filter(x => x.faits.length)
  if (!secs.length) return null
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: .4, marginBottom: 6 }}>Checklists cochées</div>
      {secs.map(s => (
        <div key={s.titre} style={{ fontSize: 13, marginBottom: 6 }}>
          <span style={{ color: 'var(--text-muted)' }}>{s.titre} : </span>{s.faits.join(', ')}
        </div>
      ))}
    </div>
  )
}

function Ligne({ k, v }) {
  if (v == null || v === '') return null
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{k}</div>
      <div>{v}</div>
    </div>
  )
}
